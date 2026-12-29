import "server-only";
import type { Prisma, PurchaseOrderStatus } from "@prisma/client";
import { db } from "./db";
import { audit, type AuditActor } from "./audit";
import { dayBounds, ktmDate } from "./pos";
import { budgetCategory, isDate, noUsage, orderValue, remaining, yearBefore, type OrderLine, type Usage } from "./otb-core";
import { formatPrice } from "./utils";

// Open-to-buy: how much the buyer may still spend, by season and category (the arithmetic is in otb-core.ts).
// A purchase order belongs to the season its goods are due in: the expected delivery date, or the day it was
// placed when none is given (today for a draft). Seasons don't overlap, so that's one season at most.
// Going over a budget is a warning the buyer must accept, not a block; accepting it is written in the audit trail.

type Tx = Prisma.TransactionClient;
type Reader = Tx | typeof db;
type Actor = NonNullable<AuditActor>;
export class BuyingError extends Error {}

export type Season = { id: string; name: string; startsOn: string; endsOn: string };
const seasonSelect = { id: true, name: true, startsOn: true, endsOn: true } as const;

export const listSeasons = () => db.buyingSeason.findMany({ orderBy: { startsOn: "desc" }, take: 100, select: seasonSelect });
export const seasonOn = (reader: Reader, date: string) => reader.buyingSeason.findFirst({ where: { startsOn: { lte: date }, endsOn: { gte: date } }, select: seasonSelect });

export type CategoryInfo = { id: string; name: string; parentId: string | null };
/** Categories in menu order, each parent followed by its children, with "Men › Shirts" labels. */
export async function categoryTree(reader: Reader = db) {
  const cats = await reader.category.findMany({ select: { id: true, name: true, parentId: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const byId = new Map(cats.map((c) => [c.id, c]));
  const label = (id: string): string => { const c = byId.get(id); return !c ? "?" : c.parentId && byId.has(c.parentId) ? `${label(c.parentId)} › ${c.name}` : c.name; };
  const list: (CategoryInfo & { label: string; depth: number })[] = [];
  const walk = (parentId: string | null, depth: number) => { for (const c of cats) if ((c.parentId && byId.has(c.parentId) ? c.parentId : null) === parentId) { list.push({ ...c, label: label(c.id), depth }); walk(c.id, depth + 1); } };
  walk(null, 0);
  return { list, parents: new Map(cats.map((c) => [c.id, c.parentId])), label };
}

// ---------- seasons and budgets ----------

export async function saveSeason(tx: Tx, actor: Actor, d: { id?: string; name: string; startsOn: string; endsOn: string }) {
  if (!isDate(d.startsOn) || !isDate(d.endsOn)) throw new BuyingError("Enter both dates.");
  if (d.endsOn < d.startsOn) throw new BuyingError("The season ends before it starts.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('buying-seasons'))`; // two people adding overlapping seasons at once
  const others = await tx.buyingSeason.findMany({ where: { ...(d.id ? { id: { not: d.id } } : {}), OR: [{ name: { equals: d.name, mode: "insensitive" } }, { startsOn: { lte: d.endsOn }, endsOn: { gte: d.startsOn } }] }, select: seasonSelect });
  const same = others.find((o) => o.name.toLowerCase() === d.name.toLowerCase());
  if (same) throw new BuyingError(`There's already a season called ${same.name}.`);
  if (others.length) throw new BuyingError(`Those dates overlap ${others[0].name} (${others[0].startsOn} to ${others[0].endsOn}). An order can only count against one season.`);
  const data = { name: d.name, startsOn: d.startsOn, endsOn: d.endsOn };
  if (!d.id) {
    const s = await tx.buyingSeason.create({ data: { ...data, createdById: actor.id }, select: seasonSelect });
    await audit(tx, actor, { action: "buying.season_create", entity: ["BuyingSeason", s.id], summary: `Buying season ${s.name}: goods due ${s.startsOn} to ${s.endsOn}` });
    return s;
  }
  const before = await tx.buyingSeason.findUnique({ where: { id: d.id }, select: seasonSelect });
  if (!before) throw new BuyingError("Season not found.");
  const s = await tx.buyingSeason.update({ where: { id: d.id }, data, select: seasonSelect });
  await audit(tx, actor, { action: "buying.season_update", entity: ["BuyingSeason", s.id], summary: `Buying season ${before.name} (${before.startsOn} to ${before.endsOn}) → ${s.name} (${s.startsOn} to ${s.endsOn})`, changes: { name: [before.name, s.name], startsOn: [before.startsOn, s.startsOn], endsOn: [before.endsOn, s.endsOn] } });
  return s;
}

/** Wait for anyone else placing orders in, or changing the budgets of, this season. */
async function lockSeason(tx: Tx, seasonId: string) {
  await tx.$queryRaw`SELECT "id" FROM "BuyingSeason" WHERE "id" = ${seasonId} FOR NO KEY UPDATE`;
}

/** Set budgets for some categories (amount null = no budget). Categories not listed keep theirs. */
export async function saveBuyingBudgets(tx: Tx, actor: Actor, seasonId: string, rows: { categoryId: string; amount: number | null }[]) {
  if (new Set(rows.map((r) => r.categoryId)).size !== rows.length) throw new BuyingError("Each category once.");
  if (rows.some((r) => r.amount !== null && (!Number.isSafeInteger(r.amount) || r.amount < 0))) throw new BuyingError("Budgets can't be negative.");
  const season = await tx.buyingSeason.findUnique({ where: { id: seasonId }, select: seasonSelect });
  if (!season) throw new BuyingError("Season not found.");
  await lockSeason(tx, seasonId);
  const tree = await categoryTree(tx);
  if (rows.some((r) => !tree.parents.has(r.categoryId))) throw new BuyingError("Category not found.");
  const before = new Map((await tx.buyingBudget.findMany({ where: { seasonId } })).map((b) => [b.categoryId, Number(b.amount)]));
  const changed = rows.filter((r) => (before.get(r.categoryId) ?? null) !== r.amount);
  if (!changed.length) return 0;
  for (const r of changed) {
    if (r.amount === null) await tx.buyingBudget.delete({ where: { seasonId_categoryId: { seasonId, categoryId: r.categoryId } } });
    else await tx.buyingBudget.upsert({ where: { seasonId_categoryId: { seasonId, categoryId: r.categoryId } }, update: { amount: r.amount, updatedById: actor.id }, create: { seasonId, categoryId: r.categoryId, amount: r.amount, updatedById: actor.id } });
  }
  const after = new Map(before);
  for (const r of changed) if (r.amount === null) after.delete(r.categoryId); else after.set(r.categoryId, r.amount);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  await audit(tx, actor, {
    action: "buying.budget", entity: ["BuyingSeason", seasonId],
    summary: `Buying budgets for ${season.name}: ${changed.length} changed, total ${formatPrice(sum(before))} → ${formatPrice(sum(after))}`,
    changes: Object.fromEntries(changed.map((r) => [tree.label(r.categoryId), [before.get(r.categoryId) ?? null, r.amount]])),
  });
  return changed.length;
}

// ---------- what's spent ----------

const PLACED: PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"];

async function seasonOrders(reader: Reader, s: Season, opts: { drafts: boolean; except?: string }) {
  const due = { gte: dayBounds(s.startsOn).start, lt: dayBounds(s.endsOn).end };
  const today = ktmDate();
  return reader.purchaseOrder.findMany({
    where: {
      ...(opts.except ? { id: { not: opts.except } } : {}),
      OR: [
        { status: { in: PLACED }, OR: [{ expectedAt: due }, { expectedAt: null, orderedAt: due }, { expectedAt: null, orderedAt: null, createdAt: due }] },
        ...(opts.drafts ? [{ status: "DRAFT" as const, OR: [{ expectedAt: due }, ...(today >= s.startsOn && today <= s.endsOn ? [{ expectedAt: null }] : [])] }] : []),
      ],
    },
    select: {
      id: true, number: true, status: true, landedCost: true, expectedAt: true, supplier: { select: { name: true } },
      items: { select: { id: true, quantityOrdered: true, quantityReceived: true, quantityDamaged: true, unitCost: true, variant: { select: { product: { select: { categoryId: true } } } } } },
      receipts: { select: { items: { select: { poItemId: true, quantity: true, landedUnitCost: true } } } },
    },
    orderBy: { number: "desc" },
  });
}
type SeasonOrder = Awaited<ReturnType<typeof seasonOrders>>[number];
const linesOf = (o: Pick<SeasonOrder, "items">): OrderLine[] => o.items.map((i) => ({ categoryId: i.variant.product.categoryId, ordered: i.quantityOrdered, received: i.quantityReceived, damaged: i.quantityDamaged, unitCost: i.unitCost }));

/** Usage per product category (before rolling up to budgets). */
function usageOf(orders: SeasonOrder[]) {
  const by = new Map<string, Usage>();
  const at = (id: string) => { let u = by.get(id); if (!u) by.set(id, (u = noUsage())); return u; };
  for (const o of orders) {
    for (const [cat, v] of orderValue(linesOf(o), o.landedCost)) at(cat)[o.status === "DRAFT" ? "draft" : "committed"] += v.open;
    // what arrived is taken at the cost recorded when it was counted in, not recalculated
    const cat = new Map(o.items.map((i) => [i.id, i.variant.product.categoryId]));
    for (const r of o.receipts) for (const i of r.items) { const c = cat.get(i.poItemId); if (c) at(c).received += i.quantity * i.landedUnitCost; }
  }
  return by;
}

const budgetsOf = async (reader: Reader, seasonId: string) => new Map((await reader.buyingBudget.findMany({ where: { seasonId }, select: { categoryId: true, amount: true } })).map((b) => [b.categoryId, Number(b.amount)]));

export type OtbRow = Usage & { categoryId: string; label: string; budget: number | null; remaining: number | null; usedPercent: number | null };

/** A season's budgets against its purchase orders. Spending in categories with no budget is listed without one. */
export async function openToBuy(season: Season, reader: Reader = db) {
  const [tree, budgets, orders] = await Promise.all([categoryTree(reader), budgetsOf(reader, season.id), seasonOrders(reader, season, { drafts: true })]);
  const by = new Map<string, Usage>();
  for (const [cat, u] of usageOf(orders)) {
    const key = budgetCategory(cat, tree.parents, budgets) ?? cat;
    const t = by.get(key) ?? noUsage();
    by.set(key, { draft: t.draft + u.draft, committed: t.committed + u.committed, received: t.received + u.received });
  }
  const rows: OtbRow[] = tree.list.filter((c) => budgets.has(c.id) || by.has(c.id)).map((c) => {
    const u = by.get(c.id) ?? noUsage(), budget = budgets.get(c.id) ?? null;
    return { categoryId: c.id, label: c.label, ...u, budget, remaining: budget === null ? null : remaining(budget, u), usedPercent: budget ? Math.round(((u.committed + u.received) / budget) * 100) : null };
  });
  const sum = (f: (r: OtbRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  return {
    season, rows, budgets,
    total: { budget: sum((r) => r.budget ?? 0), draft: sum((r) => r.draft), committed: sum((r) => r.committed), received: sum((r) => r.received), remaining: sum((r) => r.remaining ?? 0), unbudgeted: sum((r) => (r.budget === null ? r.committed + r.received : 0)) },
    orders: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, supplier: o.supplier.name, due: o.expectedAt ? ktmDate(o.expectedAt) : null, value: [...orderValue(linesOf(o), o.landedCost).values()].reduce((s, v) => s + v.total, 0) })),
  };
}

// ---------- a purchase order against the budgets ----------

export type OrderForCheck = { id: string; expectedAt: Date | null; orderedAt: Date | null; landedCost: number; lines: OrderLine[] };
export type CheckRow = { categoryId: string; label: string; budget: number | null; before: number | null; order: number; after: number | null };
export type BudgetCheck = { season: Season | null; rows: CheckRow[]; over: CheckRow[] };

/** What this order does to its season's budgets: open-to-buy before it, its value, and what's left after. */
export async function checkOrder(reader: Reader, o: OrderForCheck): Promise<BudgetCheck> {
  const season = await seasonOn(reader, ktmDate(o.expectedAt ?? o.orderedAt ?? new Date()));
  if (!season) return { season: null, rows: [], over: [] };
  const [tree, budgets, others] = await Promise.all([categoryTree(reader), budgetsOf(reader, season.id), seasonOrders(reader, season, { drafts: false, except: o.id })]);
  const used = new Map<string, number>();
  for (const [cat, u] of usageOf(others)) { const k = budgetCategory(cat, tree.parents, budgets); if (k) used.set(k, (used.get(k) ?? 0) + u.committed + u.received); }
  const mine = new Map<string, number>();
  for (const [cat, v] of orderValue(o.lines, o.landedCost)) { const k = budgetCategory(cat, tree.parents, budgets) ?? cat; mine.set(k, (mine.get(k) ?? 0) + v.total); }
  const rows = tree.list.filter((c) => mine.has(c.id)).map((c): CheckRow => {
    const budget = budgets.get(c.id) ?? null, order = mine.get(c.id)!;
    const before = budget === null ? null : budget - (used.get(c.id) ?? 0);
    return { categoryId: c.id, label: c.label, budget, before, order, after: before === null ? null : before - order };
  });
  return { season, rows, over: rows.filter((r) => r.after !== null && r.after < 0 && r.order > 0) };
}

/** Thrown inside the transaction so nothing is saved until the buyer accepts going over. */
export class OverBudgetError extends Error {
  constructor(public check: BudgetCheck) { super(overBudgetText(check)); }
}
export const overBudgetText = (c: BudgetCheck) =>
  c.over.map((r) => `${r.label}: ${formatPrice(-r.after!)} over the ${c.season!.name} buying budget (${formatPrice(Math.abs(r.before!))} ${r.before! < 0 ? "already over" : "left"}, this order ${formatPrice(r.order)}).`).join(" ");

/**
 * Call inside the transaction that places or changes an order. Orders in one season queue up behind the season's
 * row lock, so two that each fit can't both slip through. `was` = the order as already placed: only growing it asks again.
 */
export async function guardBudget(tx: Tx, o: OrderForCheck, opts: { accept: boolean; was?: OrderForCheck }): Promise<BudgetCheck> {
  const season = await seasonOn(tx, ktmDate(o.expectedAt ?? o.orderedAt ?? new Date()));
  if (!season) return { season: null, rows: [], over: [] };
  await lockSeason(tx, season.id);
  const check = await checkOrder(tx, o);
  if (!check.over.length) return check;
  const was = opts.was ? await checkOrder(tx, opts.was) : null;
  const had = new Map(was?.season?.id === season.id ? was.rows.map((r) => [r.categoryId, r.order]) : []);
  const over = check.over.filter((r) => r.order > (had.get(r.categoryId) ?? 0));
  const result = { ...check, over };
  if (over.length && !opts.accept) throw new OverBudgetError(result);
  return result;
}

// ---------- a starting point for the budgets ----------

/** Cost of what each category sold in the same dates last year, plus `upliftPercent`, rounded up to Rs 1,000. Not saved. */
export async function suggestBuyingBudgets(season: Season, upliftPercent: number) {
  const from = dayBounds(yearBefore(season.startsOn)).start, to = dayBounds(yearBefore(season.endsOn)).end;
  const rows = await db.$queryRaw<{ categoryId: string; cost: bigint }[]>`
    SELECT p."categoryId", SUM(i."quantity"::bigint * COALESCE(i."unitCost", 0))::bigint AS "cost"
    FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" JOIN "Product" p ON p."id" = i."productId"
    WHERE o."status" NOT IN ('CANCELLED', 'RETURNED')
      AND o."createdAt" >= (${from}::timestamptz AT TIME ZONE 'UTC') AND o."createdAt" < (${to}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY 1`;
  const step = 1_000_00;
  return rows.map((r) => ({ categoryId: r.categoryId, amount: Math.ceil((Number(r.cost) * (100 + upliftPercent)) / 100 / step) * step })).filter((r) => r.amount > 0);
}
