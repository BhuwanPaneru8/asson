import "server-only";
import { randomBytes } from "node:crypto";
import type { Order, Prisma, RefundMethod } from "@prisma/client";
import { audit, type AuditActor } from "./audit";
import { queueOrderNotice } from "./notifications";
import { REFUND_WAYS } from "./refunds-shared";
import { formatOrderNumber, formatPrice } from "./utils";

// Money going back for online orders. Cancelling a paid order, or taking a whole return in, doesn't move any money:
// the order stays PAID ("refund due") until someone with `approve.return` records how it was sent back. That record
// is one append-only `Refund` row. What gift cards paid goes back on them as the order is cancelled or returned
// (lib/orders.ts), so only the rest is owed here. Returns taken at a till keep their refund on the `Return`, as before.

export class RefundError extends Error {}

type Tx = Prisma.TransactionClient;
type Owed = Pick<Order, "status" | "paymentStatus" | "total" | "shippingFee">;

/** Orders waiting for their refund: paid, and cancelled or returned. */
export const REFUND_DUE = { paymentStatus: "PAID", status: { in: ["CANCELLED", "RETURNED"] } } satisfies Prisma.OrderWhereInput;

/**
 * What the customer is owed in money. Cancelled: everything they paid. Returned: the goods. Both less what already
 * went back (`alreadyBack`: at a till, or on their gift cards); the delivery charge isn't refunded unless we were at fault (`delivery` is how much could be added).
 */
export function refundOwed(o: Owed, back: number): { amount: number; delivery: number } {
  if (o.paymentStatus !== "PAID") return { amount: 0, delivery: 0 };
  if (o.status === "CANCELLED") return { amount: Math.max(0, o.total - back), delivery: 0 };
  if (o.status === "RETURNED") {
    const amount = Math.max(0, o.total - o.shippingFee - back);
    return { amount, delivery: Math.max(0, o.total - back - amount) };
  }
  return { amount: 0, delivery: 0 };
}

/** What the customer already has back: goods a till took in, and what went back on gift cards without a till. */
export async function alreadyBack(tx: Tx, o: { id: string; giftCardAmount: number }) {
  const till = (await tx.returnItem.aggregate({ where: { orderItem: { orderId: o.id } }, _sum: { amount: true } }))._sum.amount ?? 0;
  if (!o.giftCardAmount) return till;
  const [cards, byTill] = await Promise.all([
    tx.giftCardEntry.aggregate({ where: { orderId: o.id }, _sum: { delta: true } }), // −(what the cards still pay for)
    tx.giftCardEntry.aggregate({ where: { orderId: o.id, returnId: { not: null } }, _sum: { delta: true } }), // already in the till's amount
  ]);
  return till + o.giftCardAmount + (cards._sum.delta ?? 0) - (byTill._sum.delta ?? 0);
}

/** Record that the money went back, in full. One per order. */
export async function recordRefund(tx: Tx, actor: NonNullable<AuditActor>, d: { orderId: string; method: RefundMethod; reference?: string; note?: string; withDelivery?: boolean; approvedById: string }) {
  if (!REFUND_WAYS.some((w) => w.id === d.method)) throw new RefundError("Choose how the money was sent back.");
  const credit = d.method === "STORE_CREDIT";
  const reference = d.reference?.trim() || null;
  if (!credit && (reference?.length ?? 0) < 4) throw new RefundError("Enter the transaction or transfer number.");

  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${d.orderId} FOR UPDATE`;
  const o = await tx.order.findUnique({ where: { id: d.orderId }, include: { refund: { select: { id: true } } } });
  if (!o) throw new RefundError("Order not found.");
  if (o.refund || o.paymentStatus === "REFUNDED") throw new RefundError("This order's refund is already recorded.");
  const owed = refundOwed(o, await alreadyBack(tx, o));
  if (owed.amount <= 0) throw new RefundError("Nothing is owed on this order.");
  if (reference && (await tx.refund.count({ where: { method: d.method, reference: { equals: reference, mode: "insensitive" } } }))) throw new RefundError("That transaction number is already on another refund.");

  const deliveryAmount = d.withDelivery ? owed.delivery : 0;
  const amount = owed.amount + deliveryAmount;
  const ref = formatOrderNumber(o.number);
  const voucherCode = credit ? `CR-${randomBytes(4).toString("hex").toUpperCase()}` : null;
  if (voucherCode) {
    const ends = new Date(); ends.setFullYear(ends.getFullYear() + 1);
    await tx.coupon.create({ data: { code: voucherCode, description: `Store credit for ${ref}`, type: "FIXED", value: amount, isCredit: true, endsAt: ends } });
  }
  await tx.refund.create({ data: { orderId: o.id, amount, deliveryAmount, method: d.method, reference, voucherCode, note: d.note?.trim() || null, recordedById: actor.id, approvedById: d.approvedById } });
  await tx.order.update({ where: { id: o.id }, data: { paymentStatus: "REFUNDED" } });

  const way = REFUND_WAYS.find((w) => w.id === d.method)!.label;
  const how = `${formatPrice(amount)} by ${credit ? `store credit ${voucherCode}` : `${way} (${reference})`}${deliveryAmount ? `, including ${formatPrice(deliveryAmount)} delivery` : ""}`;
  await tx.orderEvent.create({ data: { orderId: o.id, actor: actor.name, message: `Refunded ${how}` } });
  const approver = d.approvedById === actor.id ? null : await tx.user.findUnique({ where: { id: d.approvedById }, select: { name: true } });
  await audit(tx, actor, {
    action: "order.refund", entity: ["Order", o.id], summary: `${ref}: refunded ${how}${approver ? `, approved by ${approver.name}` : ""}`,
    changes: { paymentStatus: ["PAID", "REFUNDED"], amount, method: d.method, approvedById: d.approvedById },
  });
  await queueOrderNotice(tx, o.id, "refund", { amount });
  return { amount, voucherCode };
}
