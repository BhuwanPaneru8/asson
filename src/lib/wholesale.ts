import "server-only";
import type { Prisma, SupplierPayMethod } from "@prisma/client";
import { audit } from "./audit";
import { creditPosition, DealerError, lockDealer, pricesFor, type Actor } from "./dealers";
import { MAX_AMOUNT, receiptNo, wholesaleNo, withinLimit } from "./dealer-shared";
import { issueWholesaleInvoice } from "./invoices";
import { assertMonthOpen, CloseError } from "./month-close";
import { addDays, nepalDay, PAY_METHOD_LABEL } from "./payables";
import { ktmDate } from "./pos";
import { requireStoreAccess } from "./scope";
import { activeLocation, moveStockOrThrow } from "./stock";
import { formatPrice } from "./utils";

// Wholesale orders, from entry to payment. They are not retail Orders: they have their own tables, stock reason
// (WHOLESALE, so shop replenishment and demand don't count them as shop sales) and invoice series.
//  1. placeOrder     prices come from the server; within the credit limit → CONFIRMED, over it → waits for the owner
//  2. approveOrder   the owner lets one order go over the limit
//  3. dispatchOrder  takes the stock, issues the tax invoice and starts the payment terms, all or nothing
//  4. recordPayment  settles the oldest due invoices first; the rest is credit for the next one
// Each takes the dealer's row lock first. Confirmed orders don't reserve stock: it's checked when they're sent.

type Tx = Prisma.TransactionClient;

export type OrderInput = { clientRef: string; dealerId: string; lines: { variantId: string; quantity: number }[]; expectedTotal: number; note?: string | null };

export async function placeOrder(tx: Tx, actor: Actor, d: OrderInput) {
  const dealer = await lockDealer(tx, d.dealerId);
  const again = await tx.wholesaleOrder.findUnique({ where: { clientRef: d.clientRef } });
  if (again) return again; // the same form sent twice
  if (!dealer.active) throw new DealerError(`${dealer.businessName} is on hold: no new orders until the owner lifts it.`);
  const wanted = new Map<string, number>();
  for (const l of d.lines) {
    if (!Number.isInteger(l.quantity) || l.quantity <= 0) throw new DealerError("Quantities are whole pieces, at least 1.");
    wanted.set(l.variantId, (wanted.get(l.variantId) ?? 0) + l.quantity);
  }
  if (!wanted.size) throw new DealerError("Add at least one item.");
  const variants = await tx.variant.findMany({ where: { id: { in: [...wanted.keys()] }, product: { status: "ACTIVE" } }, include: { product: { select: { id: true, name: true, price: true } } } });
  if (variants.length !== wanted.size) throw new DealerError("One of the items isn't on sale any more. Remove it and try again.");
  const prices = await pricesFor(tx, dealer, variants.map((v) => v.product));
  const items = variants.map((v) => ({ variantId: v.id, productId: v.product.id, name: v.product.name, sku: v.sku, color: v.color, size: v.size, unitPrice: prices.get(v.product.id)!, quantity: wanted.get(v.id)! }));
  const total = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  if (total > MAX_AMOUNT) throw new DealerError(`One order can be at most ${formatPrice(MAX_AMOUNT)}. Split it.`);
  if (total !== d.expectedTotal) throw new DealerError(`Prices changed while you were typing: the total is now ${formatPrice(total)}. Check the items and save again.`);

  const { exposure } = await creditPosition(tx, dealer.id);
  const after = exposure + total;
  const ok = withinLimit(after, dealer.creditLimit);
  const order = await tx.wholesaleOrder.create({ data: { clientRef: d.clientRef, dealerId: dealer.id, status: ok ? "CONFIRMED" : "PENDING_APPROVAL", total, note: d.note || null, createdById: actor.id, items: { create: items } } });
  await audit(tx, actor, { action: "wholesale.create", entity: ["WholesaleOrder", order.id], summary: `${wholesaleNo(order.number)} for ${dealer.businessName}: ${formatPrice(total)}${ok ? "" : `, waiting for the owner (they would owe ${formatPrice(after)}, limit ${formatPrice(dealer.creditLimit)})`}` });
  return order;
}

/** The dealer (locked) and the order as it stands under that lock. */
async function lockOrder(tx: Tx, orderId: string) {
  const found = await tx.wholesaleOrder.findUnique({ where: { id: orderId }, select: { dealerId: true } });
  if (!found) throw new DealerError("Order not found.");
  const dealer = await lockDealer(tx, found.dealerId);
  const order = await tx.wholesaleOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  return { dealer, order, no: wholesaleNo(order.number) };
}

/** Owner only. Also covers a confirmed order that no longer fits (a payment was voided or the limit was cut). */
export async function approveOrder(tx: Tx, owner: Actor, orderId: string) {
  const { dealer, order, no } = await lockOrder(tx, orderId);
  if (!["PENDING_APPROVAL", "CONFIRMED"].includes(order.status) || order.approvedAt) throw new DealerError(`${no} isn't waiting for approval.`);
  if (!dealer.active) throw new DealerError(`${dealer.businessName} is on hold. Lift the hold first.`);
  const { exposure } = await creditPosition(tx, dealer.id);
  const after = order.status === "CONFIRMED" ? exposure : exposure + order.total;
  await tx.wholesaleOrder.update({ where: { id: order.id }, data: { status: "CONFIRMED", approvedById: owner.id, approvedAt: new Date(), approvedExposure: after } });
  await audit(tx, owner, { action: "wholesale.approve", entity: ["WholesaleOrder", order.id], summary: `${no} for ${dealer.businessName} (${formatPrice(order.total)}) approved: they will owe ${formatPrice(after)}, limit ${formatPrice(dealer.creditLimit)}` });
}

/** Before it's sent. After that the invoice stands. */
export async function cancelOrder(tx: Tx, actor: Actor, orderId: string, reason: string) {
  const { dealer, order, no } = await lockOrder(tx, orderId);
  if (order.status === "DISPATCHED") throw new DealerError(`${no} has been sent and invoiced: it can't be cancelled.`);
  if (order.status === "CANCELLED") throw new DealerError(`${no} is already cancelled.`);
  await tx.wholesaleOrder.update({ where: { id: order.id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } });
  await audit(tx, actor, { action: "wholesale.cancel", entity: ["WholesaleOrder", order.id], summary: `${no} for ${dealer.businessName} (${formatPrice(order.total)}) cancelled: ${reason}` });
}

/**
 * Send the whole order from one location: stock out through the ledger, cost fixed, tax invoice issued, due date
 * set, and any credit the dealer has used against it. Everything commits together or not at all.
 */
export async function dispatchOrder(tx: Tx, actor: Actor, d: { orderId: string; storeId: string }, now = new Date()) {
  await requireStoreAccess(actor, d.storeId, tx);
  const { dealer, order, no } = await lockOrder(tx, d.orderId);
  if (order.status === "PENDING_APPROVAL") throw new DealerError(`${no} is over the credit limit: the owner has to approve it first.`);
  if (order.status !== "CONFIRMED") throw new DealerError(`${no} is already ${order.status === "DISPATCHED" ? "sent" : "cancelled"}.`);
  if (!dealer.active) throw new DealerError(`${dealer.businessName} is on hold: nothing can be sent.`);
  if (!order.approvedAt) {
    // it fitted when it was entered; check again, since a bounced cheque or a lower limit may have changed that
    const { exposure } = await creditPosition(tx, dealer.id);
    if (!withinLimit(exposure, dealer.creditLimit)) throw new DealerError(`${dealer.businessName} is now over the credit limit (${formatPrice(exposure)} of ${formatPrice(dealer.creditLimit)}). The owner has to approve this order.`);
  }
  const from = await activeLocation(tx, d.storeId);
  const ids = order.items.flatMap((i) => i.variantId ?? []);
  const costs = new Map((await tx.variant.findMany({ where: { id: { in: ids } }, select: { id: true, costPrice: true } })).map((v) => [v.id, v.costPrice]));
  // in a fixed order, so two dispatches never wait for each other's stock rows
  for (const i of [...order.items].sort((a, b) => (a.variantId ?? "").localeCompare(b.variantId ?? ""))) {
    if (!i.variantId) throw new DealerError(`${i.name} (${i.color}/${i.size}) was removed from the catalogue. Cancel this order and enter it again.`);
    await moveStockOrThrow(tx, { variantId: i.variantId, storeId: from.id, delta: -i.quantity, reason: "WHOLESALE", note: `${no} ${dealer.businessName}`, actorId: actor.id }, `${from.name} doesn't have ${i.quantity} × ${i.name} (${i.color}/${i.size}). Nothing was sent.`);
    await tx.wholesaleItem.update({ where: { id: i.id }, data: { unitCost: costs.get(i.variantId) ?? null } });
  }
  // due at the end of the last day of the terms
  const due = new Date(`${ktmDate(addDays(now, dealer.paymentTermsDays))}T23:59:59+05:45`);
  await tx.wholesaleOrder.update({ where: { id: order.id }, data: { status: "DISPATCHED", storeId: from.id, dispatchedById: actor.id, dispatchedAt: now, dueDate: due } });
  const invoice = await issueWholesaleInvoice(tx, order.id, { actorId: actor.id, now });
  const used = await applyCredit(tx, dealer.id);
  await audit(tx, actor, { action: "wholesale.dispatch", entity: ["WholesaleOrder", order.id], summary: `${no} sent to ${dealer.businessName} from ${from.name}: invoice ${invoice.number}, ${formatPrice(order.total)}, due ${ktmDate(due)}${used ? `; ${formatPrice(used)} paid from credit` : ""}` });
  return invoice;
}

// ---------- Payments ----------

async function allocate(tx: Tx, paymentId: string, orderId: string, amount: number) {
  const o = await tx.wholesaleOrder.updateMany({ where: { id: orderId, status: "DISPATCHED" }, data: { paid: { increment: amount } } }); // CHECK paid <= total
  const p = await tx.dealerPayment.updateMany({ where: { id: paymentId, voidedAt: null, unallocated: { gte: amount } }, data: { unallocated: { decrement: amount } } });
  if (!o.count || !p.count) throw new DealerError("That invoice or payment just changed. Refresh and try again.");
  await tx.dealerPaymentAllocation.upsert({ where: { paymentId_orderId: { paymentId, orderId } }, create: { paymentId, orderId, amount }, update: { amount: { increment: amount } } });
}

/** Use the dealer's unused money against open invoices: oldest payment first, oldest due invoice first. Needs lockDealer. */
async function applyCredit(tx: Tx, dealerId: string) {
  const credits = await tx.dealerPayment.findMany({ where: { dealerId, voidedAt: null, unallocated: { gt: 0 } }, orderBy: [{ receivedAt: "asc" }, { number: "asc" }], select: { id: true, unallocated: true } });
  if (!credits.length) return 0;
  const open = (await tx.wholesaleOrder.findMany({ where: { dealerId, status: "DISPATCHED", paid: { lt: tx.wholesaleOrder.fields.total } }, orderBy: [{ dueDate: "asc" }, { number: "asc" }], select: { id: true, total: true, paid: true } })).map((o) => ({ id: o.id, left: o.total - o.paid }));
  let used = 0;
  for (const c of credits) {
    let left = c.unallocated;
    for (const o of open) {
      const n = Math.min(left, o.left);
      if (n <= 0) continue;
      await allocate(tx, c.id, o.id, n);
      left -= n; o.left -= n; used += n;
    }
  }
  return used;
}

async function monthOpen(tx: Tx, when: string | Date) {
  try { await assertMonthOpen(tx, when, "a dealer payment"); } catch (e) { if (e instanceof CloseError) throw new DealerError(e.message); throw e; }
}

export type PaymentInput = { clientRef: string; dealerId: string; amount: number; method: SupplierPayMethod; reference?: string | null; receivedAt: string; note?: string | null };

export async function recordPayment(tx: Tx, actor: Actor, d: PaymentInput) {
  const dealer = await lockDealer(tx, d.dealerId); // on hold or not: money is always welcome
  const again = await tx.dealerPayment.findUnique({ where: { clientRef: d.clientRef } });
  if (again) return again;
  if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > MAX_AMOUNT) throw new DealerError("Enter the amount received.");
  if (d.method !== "CASH" && !d.reference) throw new DealerError("Enter the cheque, bank or wallet reference.");
  if (d.receivedAt > ktmDate()) throw new DealerError("The date received can't be in the future.");
  await monthOpen(tx, d.receivedAt);
  const { id } = await tx.dealerPayment.create({ data: { clientRef: d.clientRef, dealerId: dealer.id, amount: d.amount, unallocated: d.amount, method: d.method, reference: d.reference || null, receivedAt: nepalDay(d.receivedAt), note: d.note || null, createdById: actor.id } });
  await applyCredit(tx, dealer.id);
  const payment = await tx.dealerPayment.findUniqueOrThrow({ where: { id } });
  await audit(tx, actor, { action: "dealer.payment", entity: ["DealerPayment", id], summary: `${receiptNo(payment.number)} from ${dealer.businessName}: ${formatPrice(d.amount)} by ${PAY_METHOD_LABEL[d.method]}${d.reference ? ` (${d.reference})` : ""}${payment.unallocated ? `; ${formatPrice(payment.unallocated)} kept as credit` : ""}` });
  return payment;
}

/** A bounced cheque or a mistake: the invoices it paid are owed again. */
export async function voidPayment(tx: Tx, actor: Actor, id: string, reason: string) {
  const found = await tx.dealerPayment.findUnique({ where: { id }, select: { dealerId: true } });
  if (!found) throw new DealerError("Payment not found.");
  const dealer = await lockDealer(tx, found.dealerId);
  const p = await tx.dealerPayment.findUniqueOrThrow({ where: { id }, include: { allocations: true } });
  if (p.voidedAt) throw new DealerError("This payment is already void.");
  await monthOpen(tx, p.receivedAt);
  await tx.dealerPayment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason, unallocated: 0 } });
  for (const a of p.allocations) await tx.wholesaleOrder.update({ where: { id: a.orderId }, data: { paid: { decrement: a.amount } } });
  await applyCredit(tx, dealer.id); // other money they have in credit covers what it can
  await audit(tx, actor, { action: "dealer.payment.void", entity: ["DealerPayment", id], summary: `${receiptNo(p.number)} from ${dealer.businessName} (${formatPrice(p.amount)}) voided: ${reason}` });
}
