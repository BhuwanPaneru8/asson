import "server-only";
import { queueBackInStock } from "./stock-alerts";
import { restockOrder } from "./stock";
import type { OrderStatus, Prisma } from "@prisma/client";
import { db } from "./db";
import { NOTICE_FOR_STATUS, PICKUP_NOTICE_FOR_STATUS, queueOrderNotice } from "./notifications";
import { earnForOrder, refundRedeemed, reverseForReturn } from "./loyalty";
import { audit } from "./audit";
import { reverseReferral, rewardReferrer } from "./referrals";
import { formatOrderNumber, formatPrice } from "./utils";
import { cancelExchangeFor } from "./exchanges";
import { returnToGiftCards } from "./gift-cards";
import { creditRemainder, issueInvoice } from "./invoices";
import { alreadyBack, refundOwed } from "./refunds";

export { STATUS_LABEL, TRANSITIONS, CUSTOMER_CANCELLABLE } from "./order-status";
import { statusLabel, transitionsFor } from "./order-status";

export class TransitionError extends Error {}

export async function transitionOrder(opts: {
  orderId: string;
  to: OrderStatus;
  actor: string;
  actorId?: string;
  message?: string;
  shipping?: { carrier?: string; trackingNumber?: string };
  /** extra writes that must commit with the status change (e.g. payment taken at pickup) */
  within?: (tx: Prisma.TransactionClient) => Promise<void>;
  /** set only by the till's pickup hand-over, which records the payment */
  handover?: boolean;
  /** set only by the deliveries desk: a parcel coming back undelivered, and (on receipt) where its units go back
   *  on sale — null when it came back damaged or was lost */
  rto?: { restockTo: string | null };
}, outer?: Prisma.TransactionClient) {
  const { orderId, to, actor, actorId } = opts;
  // inside a caller's transaction (e.g. a courier hand-over moving many orders at once) or in its own
  const body = async (tx: Prisma.TransactionClient) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { returnItems: { select: { quantity: true } } } } } });
    if (!order) throw new TransitionError("Order not found.");
    const pickup = !!order.pickupStoreId;
    const label = (s: OrderStatus) => statusLabel(s, pickup);
    if (!transitionsFor(order.status, pickup).includes(to)) throw new TransitionError(`Can't move an order from ${label(order.status)} to ${label(to)}.`);
    if ((to === "RETURNING" || order.status === "RETURNING") && !opts.rto) throw new TransitionError("Undelivered parcels are handled in Fulfilment → Deliveries, so they're counted back in where they arrive.");
    if (to === "RETURN_REQUESTED") {
      const ex = await tx.exchange.count({ where: { OR: [{ replacementId: orderId }, { orderId, status: { not: "CANCELLED" } }] } });
      if (ex) throw new TransitionError("Items from a size exchange can be exchanged again but not returned for a refund. Ask us if something's wrong.");
    }
    if (pickup && to === "DELIVERED" && !opts.handover) throw new TransitionError("Hand pickup orders over at the shop's till (Point of sale → Pickups) so the payment is recorded.");

    const data: Prisma.OrderUpdateManyMutationInput = { status: to };
    if (to === "SHIPPED" && opts.shipping) {
      data.carrier = opts.shipping.carrier || order.carrier;
      data.trackingNumber = opts.shipping.trackingNumber || order.trackingNumber;
    }
    if (to === "DELIVERED" && order.paymentMethod === "COD") data.paymentStatus = "PAID";

    // optimistic concurrency: only succeeds if nobody else moved the order meanwhile
    const res = await tx.order.updateMany({ where: { id: orderId, status: order.status }, data });
    if (res.count === 0) throw new TransitionError("This order was just updated by someone else. Refresh and try again.");
    if (opts.within) await opts.within(tx);

    // packing implies picking: clear anything still on a pick list
    if (to === "PACKED") await tx.orderAllocation.updateMany({ where: { orderId, pickedAt: null }, data: { pickedAt: new Date(), pickedById: actorId ?? null } });

    if (to === "CANCELLED" || to === "RETURNED") {
      // units already handled by a store return were restocked (or quarantined) there
      const back = order.items.map((it) => ({ id: it.id, variantId: it.variantId, productId: it.productId, quantity: it.quantity - it.returnItems.reduce((s, r) => s + r.quantity, 0) }));
      // a pickup order that was ready (or collected) is physically at the pickup shop now
      const atShop = pickup && ["PACKED", "DELIVERED", "RETURN_REQUESTED"].includes(order.status) ? order.pickupStoreId! : undefined;
      // a parcel back from the courier goes on sale where it arrived; damaged or lost ones don't (the desk records them)
      const restockTo = order.status === "RETURNING" ? opts.rto!.restockTo : atShop;
      if (order.status !== "RETURNING" || restockTo) {
        await restockOrder(tx, { orderId, items: back, reason: to === "CANCELLED" ? "CANCEL_RESTOCK" : "RETURN_RESTOCK", actorId, to: restockTo ?? undefined });
        await queueBackInStock(tx, order.items.flatMap((i) => (i.variantId ? [i.variantId] : [])));
      }
      for (const it of back) if (it.variantId && it.quantity > 0) await tx.product.update({ where: { id: it.productId }, data: { soldCount: { decrement: it.quantity } } });
    }

    const shipNote = to === "SHIPPED" && (data.carrier || data.trackingNumber) ? ` via ${data.carrier ?? "courier"}${data.trackingNumber ? ` (${data.trackingNumber})` : ""}` : "";
    await tx.orderEvent.create({ data: { orderId, status: to, actor, message: opts.message || `${label(to)}${shipNote}` } });
    // staff changes go to the audit trail too (customers' own cancellations are on the order timeline)
    if (actorId) {
      const who = await tx.user.findUnique({ where: { id: actorId }, select: { id: true, name: true, role: true } });
      await audit(tx, who, { action: "order.status", entity: ["Order", orderId], summary: `${formatOrderNumber(order.number)} (${formatPrice(order.total)}): ${label(order.status)} → ${label(to)}${shipNote}${opts.message ? ` — ${opts.message.slice(0, 120)}` : ""}`, changes: { status: [order.status, to] } });
    }
    // loyalty: earn on delivery, give back spent points on cancel, take back earned points on return
    if (to === "DELIVERED") { await earnForOrder(tx, orderId); await rewardReferrer(tx, orderId); }
    // the tax invoice is issued when the goods reach the customer (delivered, or collected at the shop); a
    // whole return is a credit note for what till returns haven't already credited
    if (to === "DELIVERED") await issueInvoice(tx, orderId, { actorId });
    if (to === "RETURNED") await creditRemainder(tx, orderId, actorId);
    if (to === "CANCELLED") { await refundRedeemed(tx, orderId); await cancelExchangeFor(tx, orderId); }
    if (to === "RETURNED") {
      await reverseReferral(tx, orderId);
      const alreadyRefunded = await tx.returnItem.aggregate({ where: { orderItem: { orderId } }, _sum: { amount: true } });
      await reverseForReturn(tx, orderId, Math.max(0, order.total - order.shippingFee - (alreadyRefunded._sum.amount ?? 0)));
    }
    // what gift cards paid goes back on them: all of it for an order that never reached the customer, otherwise
    // up to the value of the goods coming back (delivery isn't refunded)
    if (order.giftCardAmount && (to === "CANCELLED" || to === "RETURNED")) {
      const refunded = await tx.returnItem.aggregate({ where: { orderItem: { orderId } }, _sum: { amount: true } });
      const amount = to === "CANCELLED" || order.status === "RETURNING" ? order.giftCardAmount : Math.max(0, order.total - order.shippingFee - (refunded._sum.amount ?? 0));
      const back = await returnToGiftCards(tx, { orderId, amount, actorId, note: label(to) });
      if (back) await tx.orderEvent.create({ data: { orderId, actor, message: `${formatPrice(back)} returned to the gift card` } });
    }
    // no other money has moved yet: a paid order stays PAID ("refund due") until the refund is recorded (lib/refunds.ts).
    // Only when nothing more is owed (free exchange orders, a till or gift cards took it all back) is it settled here.
    if ((to === "CANCELLED" || to === "RETURNED") && order.paymentStatus === "PAID" && refundOwed({ ...order, status: to }, await alreadyBack(tx, order)).amount === 0) await tx.order.update({ where: { id: orderId }, data: { paymentStatus: "REFUNDED" } });
    const notice = pickup ? PICKUP_NOTICE_FOR_STATUS[to] ?? NOTICE_FOR_STATUS[to] : NOTICE_FOR_STATUS[to];
    if (notice) await queueOrderNotice(tx, orderId, notice);
    return { from: order.status, to };
  };
  return outer ? body(outer) : db.$transaction(body);
}
