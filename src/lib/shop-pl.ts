import "server-only";
import { Prisma, type ExpenseCategory } from "@prisma/client";
import { db } from "./db";
import { audit, type AuditActor } from "./audit";
import { monthBounds, profitAndLoss } from "./finance";
import { ktmDate } from "./pos";
import { formatPrice } from "./utils";
import { closedBooks, isMonthClosed } from "./month-close";
import { periodCosts } from "./profit-costs";
import { store as storeCfg } from "./config";
import { vatStart } from "./vat-basis";

// Profit and loss per location for a month, on exactly the rules of the company P&L (lib/finance.ts): sales when
// the goods reached the customer, after discounts and the refunds that came in, without VAT once registered; cost
// of goods from the cost snapshotted on each line. Sales, refunds and cost are credited to the location the goods
// came from (OrderAllocation). Whatever can't be tied to a location (orders from before allocations existed) is
// its own row, so the rows always add up to the company P&L to the paisa.
// Costs carry their location (lib/profit-costs.ts); those without one are HQ's, stock losses belong to where they
// happened. "After HQ" spreads HQ's net cost over locations by their share of sales.

type Tx = Prisma.TransactionClient;
type Actor = NonNullable<AuditActor>;
export class CostError extends Error {}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// ---------- recurring costs ----------

export async function saveRecurringCost(tx: Tx, owner: Actor, d: { id?: string; storeId: string | null; category: ExpenseCategory; amount: number; description: string; startMonth: string; endMonth?: string | null; active: boolean }) {
  if (!MONTH.test(d.startMonth) || (d.endMonth && !MONTH.test(d.endMonth))) throw new CostError("Months are YYYY-MM.");
  if (d.endMonth && d.endMonth < d.startMonth) throw new CostError("The last month can't be before the first.");
  if (!Number.isInteger(d.amount) || d.amount <= 0) throw new CostError("Enter the monthly amount.");
  if (d.storeId && !(await tx.store.findUnique({ where: { id: d.storeId }, select: { id: true } }))) throw new CostError("Location not found.");
  const data = { storeId: d.storeId, category: d.category, amount: d.amount, description: d.description.trim(), startMonth: d.startMonth, endMonth: d.endMonth || null, active: d.active };
  const c = d.id ? await tx.recurringCost.update({ where: { id: d.id }, data }) : await tx.recurringCost.create({ data: { ...data, createdById: owner.id } });
  await audit(tx, owner, { action: "cost.recurring", entity: ["RecurringCost", c.id], summary: `Monthly ${c.category.toLowerCase()} ${formatPrice(c.amount)} · ${c.description} from ${c.startMonth}${c.endMonth ? ` to ${c.endMonth}` : ""}${c.active ? "" : " (off)"}` });
  return c;
}

/** Post every recurring cost that applies to `month` (once each: the source key is unique). Safe to run any number of times. */
export async function postRecurring(month = ktmDate().slice(0, 7)) {
  if (await isMonthClosed(month)) return { posted: 0 }; // a closed month's books don't change
  const costs = await db.recurringCost.findMany({ where: { active: true, startMonth: { lte: month }, OR: [{ endMonth: null }, { endMonth: { gte: month } }] } });
  if (!costs.length) return { posted: 0 };
  const owner = await db.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const r = await db.expense.createMany({
    data: costs.map((c) => ({ date: `${month}-01`, category: c.category, amount: c.amount, storeId: c.storeId, description: `${c.description} (monthly)`, source: `recurring:${c.id}:${month}`, createdById: c.createdById ?? owner?.id ?? "system" })),
    skipDuplicates: true,
  });
  return { posted: r.count };
}

// ---------- the report ----------

export type PlRow = {
  storeId: string | null; name: string; kind: "SHOP" | "WAREHOUSE" | "HQ" | "UNLINKED";
  netSales: number; cogs: number; grossProfit: number; grossMargin: number | null;
  losses: number; staff: number; rent: number; other: number; deliveryIncome: number;
  profit: number; margin: number | null; hqShare: number; afterHq: number;
};

type Money = { revenue: number; cogs: number; refunds: number; costBack: number };

/** Sales, cost of goods, refunds and cost back per location for a period (the P&L's rules, split by allocation). */
export async function locationMoney(start: Date, end: Date, storeIds: string[] | null = null) {
  const ids = storeIds;
  // what a sale brought in: without its VAT once registered (the sale's own date decides, for returns too)
  const from = vatStart(), pct = storeCfg.vatPercent;
  const net = Prisma.sql`CASE WHEN ${from}::timestamptz IS NOT NULL AND o."soldAt" >= (${from}::timestamptz AT TIME ZONE 'UTC') THEN 100.0 / (100 + ${pct}::int) ELSE 1 END`;
  const during = (column: Prisma.Sql) => Prisma.sql`${column} >= (${start}::timestamptz AT TIME ZONE 'UTC') AND ${column} < (${end}::timestamptz AT TIME ZONE 'UTC')`;
  const [sold, back, full] = await Promise.all([
    db.$queryRaw<{ storeId: string; revenue: number; cogs: number }[]>`
      SELECT a."storeId",
        SUM(a."quantity" * oi."unitPrice" * CASE WHEN o."subtotal" > 0 THEN (o."subtotal" - o."discount" - o."pointsDiscount")::numeric / o."subtotal" ELSE 1 END * ${net})::float AS "revenue",
        SUM(a."quantity" * COALESCE(oi."unitCost", 0))::float AS "cogs"
      FROM "OrderAllocation" a JOIN "OrderItem" oi ON oi."id" = a."orderItemId" JOIN "Order" o ON o."id" = a."orderId"
      WHERE ${during(Prisma.sql`o."soldAt"`)}
        AND (${ids}::text[] IS NULL OR a."storeId" = ANY(${ids}::text[]))
      GROUP BY a."storeId"`,
    // till/online partial returns in the period, shared over the locations that sold the line
    db.$queryRaw<{ storeId: string; refunds: number; costBack: number }[]>`
      SELECT a."storeId",
        SUM(ri."amount" * a."quantity"::numeric / NULLIF(oi."quantity", 0) * ${net})::float AS "refunds",
        SUM(CASE WHEN ri."condition" = 'RESELLABLE' THEN COALESCE(oi."unitCost", 0) * ri."quantity" * a."quantity"::numeric / NULLIF(oi."quantity", 0) ELSE 0 END)::float AS "costBack"
      FROM "ReturnItem" ri JOIN "Return" r ON r."id" = ri."returnId" JOIN "OrderItem" oi ON oi."id" = ri."orderItemId" JOIN "Order" o ON o."id" = oi."orderId" JOIN "OrderAllocation" a ON a."orderItemId" = oi."id"
      WHERE ${during(Prisma.sql`r."createdAt"`)}
        AND (${ids}::text[] IS NULL OR a."storeId" = ANY(${ids}::text[]))
      GROUP BY a."storeId"`,
    // whole orders returned through the admin workflow: what a till hadn't already taken back, shared by value
    db.$queryRaw<{ storeId: string; refunds: number; costBack: number }[]>`
      WITH line AS (
        SELECT o."id" AS "orderId", oi."id", oi."unitPrice", COALESCE(oi."unitCost", 0) AS "cost", oi."quantity", oi."quantity" - COALESCE(b."units", 0) AS "left", COALESCE(b."amount", 0) AS "given",
          (o."subtotal" - o."discount" - o."pointsDiscount") AS "goods", ${net} AS "net"
        FROM "Order" o JOIN "OrderItem" oi ON oi."orderId" = o."id"
          LEFT JOIN LATERAL (SELECT SUM(ri."quantity") AS "units", SUM(ri."amount") AS "amount" FROM "ReturnItem" ri WHERE ri."orderItemId" = oi."id") b ON true
        WHERE ${during(Prisma.sql`o."returnedAt"`)}
      ), whole AS (
        SELECT "orderId", GREATEST(MAX("goods") - SUM("given"), 0) AS "amount", SUM("left" * "unitPrice") AS "value" FROM line GROUP BY "orderId" HAVING SUM("left") > 0
      )
      SELECT a."storeId",
        SUM(w."amount" * l."net" * (l."left" * l."unitPrice")::numeric / NULLIF(w."value", 0) * a."quantity" / NULLIF(l."quantity", 0))::float AS "refunds",
        SUM(l."left" * l."cost" * a."quantity"::numeric / NULLIF(l."quantity", 0))::float AS "costBack"
      FROM line l JOIN whole w ON w."orderId" = l."orderId" JOIN "OrderAllocation" a ON a."orderItemId" = l."id"
      WHERE (${ids}::text[] IS NULL OR a."storeId" = ANY(${ids}::text[]))
      GROUP BY a."storeId"`,
  ]);
  const money = new Map<string, Money>();
  const get = (id: string) => money.get(id) ?? (money.set(id, { revenue: 0, cogs: 0, refunds: 0, costBack: 0 }), money.get(id)!);
  for (const r of sold) { const m = get(r.storeId); m.revenue += r.revenue; m.cogs += r.cogs; }
  for (const r of [...back, ...full]) { const m = get(r.storeId); m.refunds += r.refunds ?? 0; m.costBack += r.costBack ?? 0; }
  return money;
}

/** Net sales for some locations so far in a period (fast: no company P&L), e.g. for target progress. */
export async function netSalesAt(start: Date, end: Date, storeIds: string[]) {
  const m = await locationMoney(start, end, storeIds);
  return new Map(storeIds.map((id) => { const x = m.get(id); return [id, x ? Math.round(x.revenue - x.refunds) : 0]; }));
}

export type ShopPl = {
  month: string; rows: PlRow[]; hq: PlRow | null; unlinked: PlRow | null; unitsWithoutCost: number;
  total: { netSales: number; cogs: number; grossProfit: number; deliveryIncome: number; stockLosses: number; expenses: number; profit: number };
  /** read from the month's close, not worked out now */
  frozen: boolean;
};

/** Profit by shop for a month. A closed month reads what was saved when it was closed. */
export async function shopPl(month: string, opts: { storeIds?: string[] | null } = {}): Promise<ShopPl> {
  if (!MONTH.test(month)) throw new CostError("Months are YYYY-MM.");
  const books = await closedBooks(month);
  const r = books?.shops ? { ...books.shops, frozen: true } : await liveShopPl(month);
  if (!opts.storeIds) return r;
  const mine = opts.storeIds;
  return { ...r, rows: r.rows.filter((x) => x.storeId !== null && mine.includes(x.storeId)), hq: null, unlinked: null };
}

/** The same, always worked out from today's records (what closing a month saves). */
export async function liveShopPl(month: string): Promise<ShopPl> {
  const { start, end, next } = monthBounds(month);
  const from = `${month}-01`, to = `${next}-01`;
  const other = await periodCosts(start, end, from, to);
  const [company, money, stores] = await Promise.all([
    profitAndLoss(start, end, from, to, other),
    locationMoney(start, end),
    db.store.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true, kind: true } }),
  ]);

  const cost = new Map<string | null, { staff: number; rent: number; other: number }>();
  for (const e of other.costs) {
    const c = cost.get(e.storeId) ?? { staff: 0, rent: 0, other: 0 };
    if (e.category === "SALARIES") c.staff += e.amount; else if (e.category === "RENT") c.rent += e.amount; else c.other += e.amount;
    cost.set(e.storeId, c);
  }

  const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
  const row = (storeId: string | null, name: string, kind: PlRow["kind"], netSales: number, cogs: number, deliveryIncome = 0): PlRow => {
    const c = cost.get(storeId) ?? { staff: 0, rent: 0, other: 0 };
    const losses = other.losses.get(storeId) ?? 0;
    const grossProfit = netSales - cogs;
    const profit = grossProfit + deliveryIncome - losses - c.staff - c.rent - c.other;
    return { storeId, name, kind, netSales, cogs, grossProfit, grossMargin: pct(grossProfit, netSales), losses, staff: c.staff, rent: c.rent, other: c.other, deliveryIncome, profit, margin: pct(profit, netSales), hqShare: 0, afterHq: profit };
  };
  // locations that sold, cost or lost something, or are active
  const known = new Map(stores.map((s) => [s.id, s]));
  const ids = new Set<string>([...stores.map((s) => s.id), ...money.keys(), ...[...cost.keys(), ...other.losses.keys()].filter((k): k is string => !!k)]);
  const extra = await db.store.findMany({ where: { id: { in: [...ids].filter((i) => !known.has(i)) } }, select: { id: true, name: true, kind: true } });
  for (const s of extra) known.set(s.id, s);
  const figures = [...ids].map((id) => {
    const m = money.get(id) ?? { revenue: 0, cogs: 0, refunds: 0, costBack: 0 };
    return { id, netSales: Math.round(m.revenue - m.refunds), cogs: Math.round(m.cogs - m.costBack) };
  });

  // what isn't tied to a location, so the total is the company P&L exactly. A paisa or two per location is only
  // rounding: it goes to the biggest one rather than into a row of its own.
  const spare = { netSales: company.netSales - figures.reduce((a, f) => a + f.netSales, 0), cogs: company.cogs - figures.reduce((a, f) => a + f.cogs, 0) };
  const biggest = figures.reduce<(typeof figures)[number] | null>((a, f) => (!a || f.netSales > a.netSales ? f : a), null);
  if (biggest) for (const k of ["netSales", "cogs"] as const) if (Math.abs(spare[k]) <= figures.length + 3) { biggest[k] += spare[k]; spare[k] = 0; }
  const locRows = figures.map((f) => { const s = known.get(f.id)!; return row(f.id, s.name, s.kind, f.netSales, f.cogs); });
  const unlinked = row("unlinked", "Not linked to a location", "UNLINKED", spare.netSales, spare.cogs);
  const hq = row(null, "HQ and online (central costs, delivery income)", "HQ", 0, 0, company.deliveryIncome);

  // spread HQ's net cost over locations by share of sales
  const hqNet = -hq.profit; // positive when HQ costs more than delivery brings in
  const base = locRows.filter((r) => r.netSales > 0);
  const totalSales = base.reduce((a, r) => a + r.netSales, 0);
  let left = hqNet;
  base.sort((a, b) => b.netSales - a.netSales).forEach((r, i) => {
    const share = i === base.length - 1 ? left : Math.round((hqNet * r.netSales) / (totalSales || 1));
    r.hqShare = share; r.afterHq = r.profit - share; left -= share;
  });

  const rows = locRows.filter((r) => r.netSales || r.cogs || r.losses || r.staff || r.rent || r.other || known.get(r.storeId!)?.kind === "SHOP").sort((a, b) => b.profit - a.profit);
  const total = { netSales: company.netSales, cogs: company.cogs, grossProfit: company.grossProfit, deliveryIncome: company.deliveryIncome, stockLosses: company.stockLosses, expenses: company.totalExpenses, profit: company.netProfit };
  return { month, rows, hq, unlinked: !unlinked.netSales && !unlinked.cogs ? null : unlinked, total, unitsWithoutCost: company.unitsWithoutCost, frozen: false };
}
