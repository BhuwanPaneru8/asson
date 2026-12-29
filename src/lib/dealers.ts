import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit, diff, type AuditActor } from "./audit";
import { ktmDate } from "./pos";
import { PAY_METHOD_LABEL } from "./payables";
import { ageInvoices, creditPositionOf, dealerNo, dealerPrice, daysLate, receiptNo, wholesaleNo, type CreditPosition } from "./dealer-shared";
import { formatPrice } from "./utils";

// Dealers: shops that buy from us on account. This file has the accounts, dealer prices, the credit position and
// the reports (who owes what, how late, a statement per dealer). Orders, dispatch and payments: lib/wholesale.ts.
//  - managers keep the contact details; the credit limit, terms, price list and hold are the owner's
//  - a new dealer starts with no credit, so every order waits for the owner until a limit is set
//  - whatever changes what a dealer owes takes the dealer's row lock first (lockDealer), so two orders can't
//    both use the last of the limit

type Tx = Prisma.TransactionClient;
type Reader = Tx | typeof db;
export type Actor = NonNullable<AuditActor>;
export class DealerError extends Error {}

/** Lock the dealer for this transaction: orders, approvals, dispatches and payments of one dealer run one at a time. */
export async function lockDealer(tx: Tx, id: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Dealer" WHERE "id" = ${id} FOR UPDATE`;
  if (!row) throw new DealerError("Dealer not found.");
  return tx.dealer.findUniqueOrThrow({ where: { id } });
}

/** What the dealer owes, has on order and has in credit. Read it under lockDealer when deciding anything. */
export async function creditPosition(reader: Reader, dealerId: string): Promise<CreditPosition> {
  const [sent, confirmed, credit] = await Promise.all([
    reader.wholesaleOrder.aggregate({ where: { dealerId, status: "DISPATCHED" }, _sum: { total: true, paid: true } }),
    reader.wholesaleOrder.aggregate({ where: { dealerId, status: "CONFIRMED" }, _sum: { total: true } }),
    reader.dealerPayment.aggregate({ where: { dealerId, voidedAt: null }, _sum: { unallocated: true } }),
  ]);
  return creditPositionOf({ owed: (sent._sum.total ?? 0) - (sent._sum.paid ?? 0), committed: confirmed._sum.total ?? 0, credit: credit._sum.unallocated ?? 0 });
}

// ---------- Accounts ----------

export type DealerInput = { businessName: string; pan: string; district: string; address: string; contactName: string; phone: string; email?: string | null; note?: string | null };

const duplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Create a dealer (no id) or change its contact details. */
export async function saveDealer(tx: Tx, actor: Actor, id: string | null, d: DealerInput) {
  const data = { ...d, email: d.email || null, note: d.note || null };
  const clash = await tx.dealer.findFirst({ where: { pan: d.pan, ...(id ? { NOT: { id } } : {}) }, select: { businessName: true, number: true } });
  if (clash) throw new DealerError(`PAN ${d.pan} already belongs to ${clash.businessName} (${dealerNo(clash.number)}).`);
  if (!id) {
    try {
      const dealer = await tx.dealer.create({ data: { ...data, createdById: actor.id } });
      await audit(tx, actor, { action: "dealer.create", entity: ["Dealer", dealer.id], summary: `Dealer ${dealerNo(dealer.number)} ${dealer.businessName} (PAN ${dealer.pan}, ${dealer.district}) added, no credit yet` });
      return dealer;
    } catch (e) {
      if (duplicate(e)) throw new DealerError(`PAN ${d.pan} was just added for another dealer.`);
      throw e;
    }
  }
  const before = await lockDealer(tx, id);
  const dealer = await tx.dealer.update({ where: { id }, data });
  const { changes, text } = diff(before, data, ["businessName", "pan", "district", "address", "contactName", "phone", "email", "note"]);
  if (text) await audit(tx, actor, { action: "dealer.update", entity: ["Dealer", id], summary: `${dealer.businessName}: ${text}`, changes });
  return dealer;
}

export type TermsInput = { creditLimit: number; paymentTermsDays: number; priceListId: string | null; active: boolean };

/** Owner only: how much they may owe, for how long, at which prices, and whether they're on hold. */
export async function setDealerTerms(tx: Tx, owner: Actor, id: string, d: TermsInput) {
  const before = await lockDealer(tx, id);
  if (d.priceListId && !(await tx.dealerPriceList.findUnique({ where: { id: d.priceListId }, select: { id: true } }))) throw new DealerError("That price list doesn't exist any more.");
  await tx.dealer.update({ where: { id }, data: d });
  const what = [
    before.creditLimit !== d.creditLimit && `credit limit ${formatPrice(before.creditLimit)} → ${formatPrice(d.creditLimit)}`,
    before.paymentTermsDays !== d.paymentTermsDays && `terms ${before.paymentTermsDays} → ${d.paymentTermsDays} days`,
    before.priceListId !== d.priceListId && "price list changed",
    before.active !== d.active && (d.active ? "taken off hold" : "put on hold"),
  ].filter(Boolean);
  const { changes } = diff(before, d, ["creditLimit", "paymentTermsDays", "priceListId", "active"]);
  if (what.length) await audit(tx, owner, { action: "dealer.terms", entity: ["Dealer", id], summary: `${before.businessName}: ${what.join("; ")}`, changes });
}

// ---------- Dealer prices ----------

export async function savePriceList(tx: Tx, owner: Actor, id: string | null, d: { name: string; discountPercent: number }) {
  const clash = await tx.dealerPriceList.findFirst({ where: { name: { equals: d.name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new DealerError(`There's already a price list called ${d.name}.`);
  const before = id ? await tx.dealerPriceList.findUnique({ where: { id } }) : null;
  if (id && !before) throw new DealerError("Price list not found.");
  const list = id ? await tx.dealerPriceList.update({ where: { id }, data: d }) : await tx.dealerPriceList.create({ data: d });
  await audit(tx, owner, { action: before ? "dealer.pricelist.update" : "dealer.pricelist.create", entity: ["DealerPriceList", list.id], summary: before ? `Dealer prices ${before.name}: ${before.discountPercent}% → ${d.discountPercent}% off${before.name !== d.name ? `, renamed ${d.name}` : ""}` : `Dealer prices ${d.name}: ${d.discountPercent}% off the shop price` });
  return list;
}

/** A fixed dealer price for one product; null goes back to the list's percentage. */
export async function setDealerPrice(tx: Tx, owner: Actor, priceListId: string, productId: string, price: number | null) {
  const [list, product, old] = await Promise.all([
    tx.dealerPriceList.findUnique({ where: { id: priceListId } }),
    tx.product.findUnique({ where: { id: productId }, select: { name: true, price: true } }),
    tx.dealerPrice.findUnique({ where: { priceListId_productId: { priceListId, productId } } }),
  ]);
  if (!list || !product) throw new DealerError("That price list or product doesn't exist any more.");
  if (price != null && price > product.price) throw new DealerError(`${product.name} sells for ${formatPrice(product.price)} in the shop: a dealer price can't be higher.`);
  if (price == null) await tx.dealerPrice.deleteMany({ where: { priceListId, productId } });
  else await tx.dealerPrice.upsert({ where: { priceListId_productId: { priceListId, productId } }, create: { priceListId, productId, price }, update: { price } });
  await audit(tx, owner, { action: "dealer.price", entity: ["DealerPriceList", priceListId], summary: `${list.name}: ${product.name} ${old ? formatPrice(old.price) : `${list.discountPercent}% off`} → ${price == null ? `${list.discountPercent}% off` : formatPrice(price)}`, changes: { price: [old?.price ?? null, price] } });
}

/** This dealer's price for some products: Map<productId, paisa>. No list = the shop price. */
export async function pricesFor(reader: Reader, dealer: { priceListId: string | null }, products: { id: string; price: number }[]) {
  const list = dealer.priceListId ? await reader.dealerPriceList.findUnique({ where: { id: dealer.priceListId }, include: { prices: { where: { productId: { in: products.map((p) => p.id) } } } } }) : null;
  const fixed = new Map(list?.prices.map((p) => [p.productId, p.price]));
  return new Map(products.map((p) => [p.id, dealerPrice(p.price, list?.discountPercent ?? 0, fixed.get(p.id))]));
}

/** Sizes to put on an order: by product name or SKU, at this dealer's price, with the stock we hold. */
export async function findItems(dealerId: string, q: string) {
  const dealer = await db.dealer.findUnique({ where: { id: dealerId }, select: { priceListId: true } });
  if (!dealer) return [];
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  // "M" means the size, not every Maroon
  const sizes = new Set((await db.variant.findMany({ where: { size: { in: words, mode: "insensitive" } }, distinct: ["size"], select: { size: true } })).map((v) => v.size.toLowerCase()));
  const has = (w: string): Prisma.VariantWhereInput => sizes.has(w.toLowerCase()) ? { size: { equals: w, mode: "insensitive" } } : ({ OR: [{ sku: { contains: w, mode: "insensitive" } }, { color: { contains: w, mode: "insensitive" } }, { product: { name: { contains: w, mode: "insensitive" } } }] });
  const variants = await db.variant.findMany({
    where: { product: { status: "ACTIVE" }, AND: words.map(has) },
    orderBy: [{ product: { name: "asc" } }, { color: "asc" }, { position: "asc" }], take: 40,
    select: { id: true, sku: true, color: true, size: true, stock: true, product: { select: { id: true, name: true, price: true } } },
  });
  const prices = await pricesFor(db, dealer, [...new Map(variants.map((v) => [v.product.id, v.product])).values()]);
  return variants.map((v) => ({ variantId: v.id, sku: v.sku, name: v.product.name, color: v.color, size: v.size, stock: v.stock, shopPrice: v.product.price, price: prices.get(v.product.id)! }));
}

// ---------- Reports ----------

const openInvoice = { status: "DISPATCHED" as const, paid: { lt: db.wholesaleOrder.fields.total } };

/** Every dealer with what they owe by age, orders waiting to go, credit in hand and what's left of the limit. */
export async function receivables(now = new Date()) {
  const today = ktmDate(now);
  const [dealers, open, confirmed, credits] = await Promise.all([
    db.dealer.findMany({ orderBy: [{ active: "desc" }, { businessName: "asc" }], select: { id: true, number: true, businessName: true, district: true, creditLimit: true, active: true } }),
    db.wholesaleOrder.findMany({ where: openInvoice, select: { dealerId: true, total: true, paid: true, dueDate: true } }),
    db.wholesaleOrder.groupBy({ by: ["dealerId"], where: { status: "CONFIRMED" }, _sum: { total: true } }),
    db.dealerPayment.groupBy({ by: ["dealerId"], where: { voidedAt: null, unallocated: { gt: 0 } }, _sum: { unallocated: true } }),
  ]);
  const byDealer = new Map<string, { due: string; outstanding: number }[]>();
  for (const o of open) byDealer.set(o.dealerId, [...(byDealer.get(o.dealerId) ?? []), { due: ktmDate(o.dueDate!), outstanding: o.total - o.paid }]);
  const committed = new Map(confirmed.map((c) => [c.dealerId, c._sum.total ?? 0])), credit = new Map(credits.map((c) => [c.dealerId, c._sum.unallocated ?? 0]));
  const rows = dealers.map((d) => {
    const age = ageInvoices(byDealer.get(d.id) ?? [], today);
    const position = creditPositionOf({ owed: age.total, committed: committed.get(d.id) ?? 0, credit: credit.get(d.id) ?? 0 });
    return { ...d, ...age, position, left: d.creditLimit - position.exposure };
  });
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  return { rows, owed: sum((r) => r.total), overdue: sum((r) => r.overdue), late: rows.filter((r) => r.overdue > 0).length, committed: sum((r) => r.position.committed), credit: sum((r) => r.position.credit) };
}

/** What dealers owe in all and how much of it is late (for the year pack and Needs attention). */
export async function receivablesTotals(now = new Date()) {
  const startOfToday = new Date(`${ktmDate(now)}T00:00:00+05:45`);
  const [all, late] = await Promise.all([
    db.wholesaleOrder.aggregate({ where: openInvoice, _sum: { total: true, paid: true } }),
    db.wholesaleOrder.aggregate({ where: { ...openInvoice, dueDate: { lt: startOfToday } }, _sum: { total: true, paid: true }, _count: { _all: true } }),
  ]);
  return { owed: (all._sum.total ?? 0) - (all._sum.paid ?? 0), overdue: (late._sum.total ?? 0) - (late._sum.paid ?? 0), overdueCount: late._count._all };
}

export type StatementRow = { kind: "invoice" | "payment"; id: string; date: Date; label: string; detail: string; debit: number; credit: number; void: string | null; balance: number; outstanding?: number; late?: number; invoiceId?: string };

/** Every invoice and payment of one dealer, oldest first, with a running balance, and what's open by age. */
export async function dealerStatement(dealerId: string, now = new Date()) {
  const today = ktmDate(now);
  const [orders, payments] = await Promise.all([
    db.wholesaleOrder.findMany({ where: { dealerId, status: "DISPATCHED" }, include: { invoice: { select: { id: true, number: true } } } }),
    db.dealerPayment.findMany({ where: { dealerId }, include: { allocations: { select: { amount: true, order: { select: { number: true } } } } } }),
  ]);
  const rows: StatementRow[] = [
    ...orders.map((o) => {
      const due = ktmDate(o.dueDate!), outstanding = o.total - o.paid;
      return { kind: "invoice" as const, id: o.id, date: o.dispatchedAt!, label: o.invoice?.number ?? wholesaleNo(o.number), detail: `${wholesaleNo(o.number)} · due ${due}`, debit: o.total, credit: 0, void: null, balance: 0, outstanding, late: outstanding ? Math.max(0, daysLate(due, today)) : 0, invoiceId: o.invoice?.id };
    }),
    ...payments.map((p) => ({
      kind: "payment" as const, id: p.id, date: p.receivedAt, label: receiptNo(p.number), debit: 0, credit: p.amount, void: p.voidedAt ? p.voidReason : null, balance: 0,
      detail: `${PAY_METHOD_LABEL[p.method]}${p.reference ? ` ${p.reference}` : ""}${!p.voidedAt && p.allocations.length ? ` · for ${p.allocations.map((a) => wholesaleNo(a.order.number)).join(", ")}` : ""}${!p.voidedAt && p.unallocated ? ` · ${formatPrice(p.unallocated)} credit` : ""}`,
    })),
    // by day, a day's invoices before its payments: a payment has a date but no time of day
  ].sort((a, b) => ktmDate(a.date).localeCompare(ktmDate(b.date)) || (a.kind === b.kind ? a.date.getTime() - b.date.getTime() : a.kind === "invoice" ? -1 : 1));
  let balance = 0;
  for (const r of rows) { if (!r.void) balance += r.debit - r.credit; r.balance = balance; }
  const age = ageInvoices(orders.filter((o) => o.paid < o.total).map((o) => ({ due: ktmDate(o.dueDate!), outstanding: o.total - o.paid })), today);
  return { rows, balance, age, today };
}
