import "server-only";
import { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { audit, type AuditActor } from "./audit";
import { store as storeCfg } from "./config";
import { db } from "./db";
import { getDeliveryRates } from "./delivery";
import { etaDate, rateFor } from "./delivery-shared";
import { monthBounds } from "./finance";
import { teamProgress } from "./handbook";
import { formatTarget, judge, kpiByKey, KPIS, trend, valueOf, type KpiDef, type KpiStatus, type Point } from "./kpis-shared";
import { monthPl } from "./month-close";
import { ktmDate } from "./pos";
import { netSalesAt } from "./shop-pl";
import type { ShippingMethodId } from "./config";

// Works out every KPI in lib/kpis-shared.ts from the records themselves, for the last 12 months or weeks at once.
//  - A point is always two numbers, a part and a whole, so the page can say "38 of 40 orders" and never judges a
//    share of nothing.
//  - One query per KPI covers all periods; shops come from the same query, so a shop's figure and the company's agree.
//  - Three KPIs describe today (best sellers in stock, stock that isn't selling, training) and can't be worked out for
//    the past: the daily job `kpis.snapshot` keeps one row a day in "KpiSnapshot".
// Times are stored as UTC without a zone; periods are Nepal days, weeks (Sunday to Saturday) and months.

type Tx = Prisma.TransactionClient;
export class KpiError extends Error {}
export type PeriodKind = "month" | "week";
export type Period = { key: string; from: string; to: string }; // Nepal days: from the first, up to (not including) `to`
export type Series = { points: (Point | null)[]; /** the same, by shop */ shops?: Record<string, (Point | null)[]> };
export type Board = { kind: PeriodKind; at: string; periods: Period[]; series: Record<string, Series> };

export const PERIODS = 12;
const DAY = 86_400_000;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const nepal = (d: string) => new Date(`${d}T00:00:00+05:45`);

/** The last 12 periods, oldest first; the last one is still running. */
export function periodsFor(kind: PeriodKind, today: string): Period[] {
  if (kind === "week") {
    const start = addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
    return Array.from({ length: PERIODS }, (_, i) => { const from = addDays(start, (i - PERIODS + 1) * 7); return { key: from, from, to: addDays(from, 7) }; });
  }
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: PERIODS }, (_, i) => {
    const month = new Date(Date.UTC(y, m - PERIODS + i, 1)).toISOString().slice(0, 7);
    return { key: month, from: `${month}-01`, to: `${monthBounds(month).next}-01` };
  });
}

type Row = { i: number; storeId: string | null; num: number; den: number };

/** Adds the rows up per period, for the company and for each shop. */
function collect(rows: Row[], n: number, byShop: boolean): Series {
  const points: (Point | null)[] = Array(n).fill(null);
  const shops: NonNullable<Series["shops"]> = {};
  const add = (p: Point | null, r: Row): Point => ({ num: (p?.num ?? 0) + Number(r.num), den: (p?.den ?? 0) + Number(r.den) });
  for (const r of rows) {
    points[r.i] = add(points[r.i], r);
    if (byShop && r.storeId) { const s = (shops[r.storeId] ??= Array(n).fill(null)); s[r.i] = add(s[r.i], r); }
  }
  return byShop ? { points, shops } : { points };
}

export async function computeBoard(kind: PeriodKind, now = new Date()): Promise<Board> {
  const today = ktmDate(now);
  const periods = periodsFor(kind, today), n = periods.length;
  // the running period ends now
  const p = Prisma.sql`(SELECT (x."i" - 1)::int AS "i", x."from" AS "from", x."to" AS "to",
      ((x."from" || 'T00:00:00+05:45')::timestamptz AT TIME ZONE 'UTC') AS "s",
      LEAST((x."to" || 'T00:00:00+05:45')::timestamptz, ${now}::timestamptz) AT TIME ZONE 'UTC' AS "e"
    FROM unnest(${periods.map((x) => x.from)}::text[], ${periods.map((x) => x.to)}::text[]) WITH ORDINALITY AS x("from", "to", "i"))`;
  const local = (c: Prisma.Sql) => Prisma.sql`to_char((${c} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD')`;
  const first = periods[0].from;
  const inRange = (c: Prisma.Sql) => Prisma.sql`${c} >= (${nepal(first)}::timestamptz AT TIME ZONE 'UTC') AND ${c} < (${now}::timestamptz AT TIME ZONE 'UTC')`;
  const q = (sql: Prisma.Sql) => db.$queryRaw<Row[]>(sql);
  const monthly = (sql: Prisma.Sql) => (kind === "month" ? q(sql) : []); // the weekly view doesn't show these
  const NONE = Prisma.sql`NULL::text AS "storeId"`;

  const [target, repeat, districts, mobile, conversion, checkout, search, accuracy, onTime, refused, returns, care, csat, cash, locked, daily, profit] = await Promise.all([
    salesTarget(periods, now),
    // new customers of six months ago, and who bought again within 182 days (so everyone had the same time to)
    monthly(Prisma.sql`
      WITH o AS (
        SELECT COALESCE("userId", 'p:' || right(regexp_replace("phone", '[^0-9]', '', 'g'), 10)) AS "k", "createdAt" AS "at" FROM "Order"
        WHERE "status" NOT IN ('CANCELLED', 'RETURNED') AND ("userId" IS NOT NULL OR length(regexp_replace("phone", '[^0-9]', '', 'g')) >= 10)
      ), f AS (
        -- each customer's first and second order, in one pass over the orders
        SELECT "k", MIN("first") AS "first", MIN("at") FILTER (WHERE "at" > "first") AS "second"
        FROM (SELECT "k", "at", MIN("at") OVER (PARTITION BY "k") AS "first" FROM o) x GROUP BY "k"
      )
      SELECT p."i", ${NONE}, COUNT(*) FILTER (WHERE f."second" <= f."first" + interval '182 days')::int AS "num", COUNT(*)::int AS "den"
      FROM ${p} p JOIN f ON f."first" >= p."s" - interval '182 days' AND f."first" < p."e" - interval '182 days' GROUP BY p."i"`),
    monthly(Prisma.sql`
      SELECT p."i", ${NONE}, COUNT(DISTINCT o."shippingAddress"->>'district')::int AS "num", 1 AS "den"
      FROM ${p} p JOIN "Order" o ON o."channel" = 'ONLINE' AND o."pickupStoreId" IS NULL AND o."soldAt" >= p."e" - interval '365 days' AND o."soldAt" < p."e" GROUP BY p."i"`),
    q(Prisma.sql`
      SELECT p."i", s."storeId", COUNT(*) FILTER (WHERE length(regexp_replace(o."phone", '[^0-9]', '', 'g')) >= 10)::int AS "num", COUNT(*)::int AS "den"
      FROM ${p} p JOIN "Order" o ON o."createdAt" >= p."s" AND o."createdAt" < p."e" JOIN "Shift" s ON s."id" = o."shiftId"
      WHERE o."channel" = 'STORE' AND o."status" <> 'CANCELLED' GROUP BY 1, 2`),
    q(funnel("view")), q(funnel("checkout")),
    q(Prisma.sql`SELECT p."i", ${NONE}, SUM(t."searches" - t."zeroResults")::int AS "num", SUM(t."searches")::int AS "den" FROM ${p} p JOIN "SearchStat" t ON t."day" >= p."from" AND t."day" < p."to" GROUP BY p."i"`),
    // units over or short both count against accuracy
    q(Prisma.sql`
      SELECT p."i", c."storeId", GREATEST(SUM(l."systemAt") - SUM(ABS(l."counted" - l."systemAt")), 0)::int AS "num", SUM(l."systemAt")::int AS "den"
      FROM ${p} p JOIN "StockCount" c ON c."status" = 'APPROVED' AND c."approvedAt" >= p."s" AND c."approvedAt" < p."e"
        JOIN "StockCountLine" l ON l."countId" = c."id" AND l."counted" IS NOT NULL AND l."systemAt" IS NOT NULL GROUP BY 1, 2`),
    deliveredOnTime(periods, today),
    q(Prisma.sql`
      SELECT p."i", ${NONE}, COUNT(*) FILTER (WHERE x."back")::int AS "num", COUNT(*)::int AS "den"
      FROM ${p} p JOIN (
        SELECT COALESCE(r."startedAt", o."soldAt") AS "at", r."orderId" IS NOT NULL AS "back"
        FROM "Order" o LEFT JOIN "ReturnToOrigin" r ON r."orderId" = o."id"
        WHERE o."channel" = 'ONLINE' AND o."paymentMethod" = 'COD' AND o."pickupStoreId" IS NULL AND (r."orderId" IS NOT NULL OR o."soldAt" IS NOT NULL)
      ) x ON x."at" >= p."s" AND x."at" < p."e" GROUP BY p."i"`),
    // back at a till line by line, or a whole order through the admin (less what a till already took)
    // added up by day first, so a year of sales is read once and not once per period
    q(Prisma.sql`
      SELECT p."i", ${NONE}, SUM(x."back")::int AS "num", SUM(x."sold")::int AS "den" FROM ${p} p JOIN (
        SELECT ${local(Prisma.sql`o."soldAt"`)} AS "day", 0 AS "back", SUM(oi."quantity") AS "sold" FROM "Order" o JOIN "OrderItem" oi ON oi."orderId" = o."id" WHERE ${inRange(Prisma.sql`o."soldAt"`)} GROUP BY 1
        UNION ALL SELECT ${local(Prisma.sql`r."createdAt"`)}, SUM(ri."quantity"), 0 FROM "Return" r JOIN "ReturnItem" ri ON ri."returnId" = r."id" WHERE ${inRange(Prisma.sql`r."createdAt"`)} GROUP BY 1
        UNION ALL SELECT ${local(Prisma.sql`o."returnedAt"`)}, SUM(oi."quantity" - COALESCE((SELECT SUM(ri."quantity") FROM "ReturnItem" ri WHERE ri."orderItemId" = oi."id"), 0)), 0
          FROM "Order" o JOIN "OrderItem" oi ON oi."orderId" = o."id" WHERE ${inRange(Prisma.sql`o."returnedAt"`)} GROUP BY 1
      ) x ON x."day" >= p."from" AND x."day" < p."to" GROUP BY p."i"`),
    careOnTime(periods, now),
    q(Prisma.sql`SELECT p."i", c."storeId", SUM(c."rating")::int AS "num", COUNT(*)::int AS "den" FROM ${p} p JOIN "CareCase" c ON c."rating" IS NOT NULL AND c."ratedAt" >= p."s" AND c."ratedAt" < p."e" GROUP BY 1, 2`),
    q(Prisma.sql`SELECT p."i", s."storeId", COUNT(*) FILTER (WHERE COALESCE(s."difference", 0) <> 0)::int AS "num", COUNT(*)::int AS "den" FROM ${p} p JOIN "Shift" s ON s."status" = 'CLOSED' AND s."closedAt" >= p."s" AND s."closedAt" < p."e" GROUP BY 1, 2`),
    // a day counts once it's locked, or once its time to be locked (the end of the next day) has passed
    q(Prisma.sql`
      WITH d AS (SELECT DISTINCT s."storeId", ${local(Prisma.sql`o."createdAt"`)} AS "day" FROM "Order" o JOIN "Shift" s ON s."id" = o."shiftId" WHERE o."createdAt" >= (${nepal(first)}::timestamptz AT TIME ZONE 'UTC') AND o."createdAt" <= (${now}::timestamptz AT TIME ZONE 'UTC'))
      SELECT p."i", d."storeId", COUNT(*) FILTER (WHERE ${local(Prisma.sql`c."lockedAt"`)} <= to_char(d."day"::date + 1, 'YYYY-MM-DD'))::int AS "num", COUNT(*)::int AS "den"
      FROM ${p} p JOIN d ON d."day" >= p."from" AND d."day" < p."to" LEFT JOIN "DayClose" c ON c."storeId" = d."storeId" AND c."date" = d."day"
      WHERE c."id" IS NOT NULL OR d."day"::date + 1 < ${today}::date GROUP BY 1, 2`),
    dailyFigures(periods, now),
    kind === "month" ? monthlyProfit(periods) : null,
  ]);

  function funnel(step: "view" | "checkout") {
    // orders only from the day counting began, so both sides cover the same days
    return Prisma.sql`
      WITH f AS (SELECT "day", "count" FROM "FunnelStat" WHERE "step" = ${step}),
        o AS (SELECT ${local(Prisma.sql`"createdAt"`)} AS "day" FROM "Order" WHERE "channel" = 'ONLINE' AND "createdAt" >= (${nepal(first)}::timestamptz AT TIME ZONE 'UTC'))
      SELECT p."i", ${NONE}, (SELECT COUNT(*) FROM o WHERE o."day" >= GREATEST(p."from", (SELECT MIN("day") FROM f)) AND o."day" < p."to")::int AS "num", SUM(f."count")::int AS "den"
      FROM ${p} p JOIN f ON f."day" >= p."from" AND f."day" < p."to" GROUP BY p."i", p."from", p."to"`;
  }

  const rows: Record<string, Row[]> = { repeat, districts, mobile, conversion, checkout, search, accuracy, on_time: onTime, refused, returns, care_time: care, csat, cash, locked, sales_target: target };
  const series: Record<string, Series> = { ...daily, ...profit };
  for (const [key, r] of Object.entries(rows)) series[key] = collect(r, n, !!kpiByKey(key)?.byShop);
  return { kind, at: now.toISOString(), periods, series };
}

/** Net sales of shops with a target, against the part of the target that belongs to the days gone. */
async function salesTarget(periods: Period[], now: Date): Promise<Row[]> {
  const from = periods[0].from.slice(0, 7), to = periods.at(-1)!.to.slice(0, 7);
  const budgets = await db.shopBudget.findMany({ where: { month: { gte: from, lte: to }, sales: { gt: 0 }, store: { kind: "SHOP" } }, select: { storeId: true, month: true, sales: true } });
  const out: Row[] = [];
  for (const [i, p] of periods.entries()) {
    const start = nepal(p.from), end = new Date(Math.min(nepal(p.to).getTime(), now.getTime()));
    const due = new Map<string, number>();
    for (const b of budgets) {
      const m = monthBounds(b.month);
      const overlap = Math.min(end.getTime(), m.end.getTime()) - Math.max(start.getTime(), m.start.getTime());
      if (overlap > 0) due.set(b.storeId, (due.get(b.storeId) ?? 0) + (b.sales * overlap) / (m.end.getTime() - m.start.getTime()));
    }
    if (!due.size) continue;
    const sold = await netSalesAt(start, end, [...due.keys()]);
    for (const [storeId, den] of due) out.push({ i, storeId, num: sold.get(storeId) ?? 0, den: Math.round(den) });
  }
  return out;
}

/** Parcels by the day they were promised for. Late = arrived after it, or its day has passed and it hasn't. */
async function deliveredOnTime(periods: Period[], today: string): Promise<Row[]> {
  const rates = await getDeliveryRates();
  // promises run up to a few weeks after the order, so look back further than the first period
  const since = nepal(addDays(periods[0].from, -45));
  const groups = await db.$queryRaw<{ day: string; sold: string | null; district: string | null; method: string; n: number }[]>`
    SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS "day",
      to_char(("soldAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS "sold",
      "shippingAddress"->>'district' AS "district", "shippingMethod" AS "method", COUNT(*)::int AS "n"
    FROM "Order" WHERE "channel" = 'ONLINE' AND "pickupStoreId" IS NULL AND "createdAt" >= (${since}::timestamptz AT TIME ZONE 'UTC')
      AND ("soldAt" IS NOT NULL OR "status" NOT IN ('CANCELLED', 'RETURNED', 'RETURNING')) -- refused parcels have their own KPI
    GROUP BY 1, 2, 3, 4`;
  const out: Row[] = [];
  for (const g of groups) {
    const rate = rateFor(rates, g.district);
    if (!rate) continue;
    const promised = ktmDate(etaDate(rate, new Date(`${g.day}T12:00:00+05:45`), g.method as ShippingMethodId));
    if (!g.sold && promised >= today) continue; // still has time
    const i = periods.findIndex((p) => promised >= p.from && promised < p.to);
    if (i >= 0) out.push({ i, storeId: null, num: g.sold && g.sold <= promised ? g.n : 0, den: g.n });
  }
  return out;
}

async function careOnTime(periods: Period[], now: Date): Promise<Row[]> {
  const cases = await db.careCase.findMany({ where: { createdAt: { gte: nepal(periods[0].from), lte: now } }, select: { createdAt: true, firstReplyAt: true, priority: true, status: true, storeId: true } });
  const out: Row[] = [];
  for (const c of cases) {
    const due = c.createdAt.getTime() + storeCfg.care.replyHours[c.priority] * 3_600_000;
    if (!c.firstReplyAt && (due > now.getTime() || c.status === "RESOLVED")) continue; // still has time, or closed without needing an answer
    const day = ktmDate(c.createdAt);
    out.push({ i: periods.findIndex((p) => day >= p.from && day < p.to), storeId: c.storeId, num: c.firstReplyAt && c.firstReplyAt.getTime() <= due ? 1 : 0, den: 1 });
  }
  return out;
}

/** Straight from the P&L (closed months as they were closed), so these always match Finance. */
async function monthlyProfit(periods: Period[]): Promise<Record<string, Series>> {
  const margin: (Point | null)[] = [], net: (Point | null)[] = [];
  for (const p of periods) {
    const { pl } = await monthPl(p.key); // one at a time: a year of profit reports at once would starve the shop of connections
    // goods sold without a purchase cost look like pure profit: show the figure, but don't call it good or bad
    const missing = pl.unitsWithoutCost + pl.wholesale.unitsWithoutCost;
    const warn = missing > 0 ? { warn: `${missing.toLocaleString("en-IN")} ${missing === 1 ? "unit sold has" : "units sold have"} no purchase cost, so this is too high. Add the missing cost, then judge it.` } : {};
    margin.push(pl.netSales > 0 ? { num: pl.grossProfit, den: pl.netSales, ...(pl.unitsWithoutCost > 0 ? warn : {}) } : null);
    const sales = pl.netSales + pl.wholesale.sales;
    net.push(sales > 0 ? { num: pl.totalProfit, den: sales, ...warn } : null);
  }
  return { margin: { points: margin }, net_profit: { points: net } };
}

/** The three figures that describe today. */
export async function todayFigures(now = new Date()): Promise<Record<"in_stock" | "dead_stock" | "trained", Point>> {
  const since = new Date(now.getTime() - 90 * DAY);
  const [[top], [dead], team] = await Promise.all([
    db.$queryRaw<{ num: number; den: number }[]>`
      SELECT COUNT(*) FILTER (WHERE t."stock" > 0)::int AS "num", COUNT(*)::int AS "den" FROM (
        SELECT v."id", v."stock" FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId" JOIN "Variant" v ON v."id" = oi."variantId" JOIN "Product" p ON p."id" = v."productId"
        WHERE o."createdAt" >= (${since}::timestamptz AT TIME ZONE 'UTC') AND o."status" NOT IN ('CANCELLED', 'RETURNED') AND p."status" = 'ACTIVE'
        GROUP BY v."id", v."stock" ORDER BY SUM(oi."quantity") DESC, v."id" LIMIT 100) t`,
    db.$queryRaw<{ num: number; den: number }[]>`
      SELECT COALESCE(SUM(v."stock"::bigint * COALESCE(v."costPrice", 0)) FILTER (WHERE v."createdAt" < (${since}::timestamptz AT TIME ZONE 'UTC') AND NOT EXISTS (
          SELECT 1 FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId" WHERE oi."variantId" = v."id" AND o."createdAt" >= (${since}::timestamptz AT TIME ZONE 'UTC') AND o."status" NOT IN ('CANCELLED', 'RETURNED'))), 0)::float AS "num",
        COALESCE(SUM(v."stock"::bigint * COALESCE(v."costPrice", 0)), 0)::float AS "den"
      FROM "Variant" v JOIN "Product" p ON p."id" = v."productId" WHERE v."stock" > 0 AND p."status" = 'ACTIVE'`,
    teamProgress({ all: true }),
  ]);
  const settled = team.filter((t) => t.role !== "ADMIN" && now.getTime() - t.joined.getTime() > 30 * DAY);
  return { in_stock: top, dead_stock: dead, trained: { num: settled.filter((t) => t.complete).length, den: settled.length } };
}

async function dailyFigures(periods: Period[], now: Date): Promise<Record<string, Series>> {
  const [live, kept] = await Promise.all([todayFigures(now), db.kpiSnapshot.findMany({ where: { day: { gte: periods[0].from, lt: periods.at(-1)!.from } }, orderBy: { day: "asc" } })]);
  return Object.fromEntries(Object.entries(live).map(([key, point]) => [key, {
    // the last photo in each finished period; today's live figure for the running one
    points: periods.map((p, i) => { if (i === periods.length - 1) return point; const s = kept.filter((k) => k.key === key && k.day >= p.from && k.day < p.to).at(-1); return s ? { num: Number(s.num), den: Number(s.den) } : null; }),
  }]));
}

/** Daily job: keep today's photo. Running it again the same day replaces it. */
export async function snapshotKpis(now = new Date()) {
  const day = ktmDate(now), figures = await todayFigures(now);
  for (const [key, p] of Object.entries(figures)) {
    const num = BigInt(Math.round(p.num)), den = BigInt(Math.round(p.den));
    await db.kpiSnapshot.upsert({ where: { day_key: { day, key } }, create: { day, key, num, den }, update: { num, den } });
  }
  return { day, kept: Object.keys(figures).length };
}

/** The board, worked out at most every 15 minutes (the key holds the day, so a new day starts fresh). */
const cached = unstable_cache(async (kind: PeriodKind, day: string) => { void day; return computeBoard(kind); }, ["kpi-board"], { revalidate: 900, tags: ["pulse"] });
export const kpiBoard = (kind: PeriodKind) => cached(kind, ktmDate());

export type TargetRow = { target: number; byName: string; at: Date } | undefined;
export async function kpiTargets(): Promise<Map<string, NonNullable<TargetRow>>> {
  return new Map((await db.kpiTarget.findMany()).map((t) => [t.key, { target: t.target, byName: t.updatedByName, at: t.updatedAt }]));
}

/** The owner sets a target, or (null) goes back to the standard one. */
export async function setKpiTarget(tx: Tx, owner: NonNullable<AuditActor>, key: string, target: number | null) {
  const k = kpiByKey(key);
  if (!k) throw new KpiError("That KPI doesn't exist.");
  const before = await tx.kpiTarget.findUnique({ where: { key } });
  if (target === null) await tx.kpiTarget.deleteMany({ where: { key } });
  else {
    const data = { target, updatedById: owner.id, updatedByName: owner.name };
    await tx.kpiTarget.upsert({ where: { key }, create: { key, ...data }, update: data });
  }
  const [was, is] = [before?.target ?? k.target, target ?? k.target];
  await audit(tx, owner, { action: "kpi.target", entity: ["KpiTarget", key], summary: `KPI target, ${k.label}: ${formatTarget(k, was)} → ${formatTarget(k, is)}` });
}


export type KpiRow = { def: KpiDef; /** which period the figure is for (a settled KPI shows the last finished one) */ period: Period; point: Point | null; target: number; status: KpiStatus; trend: ReturnType<typeof trend>; history: (Point | null)[] };

/** The KPIs to show for one period: for the company, or for one shop (only those that can be split by shop). */
export function kpiRows(board: Board, targets: Awaited<ReturnType<typeof kpiTargets>>, at: number, opts: { shopId?: string | null; see: (d: KpiDef) => boolean }): KpiRow[] {
  return KPIS.filter((d) => opts.see(d) && (board.kind === "month" || !d.monthly) && (!opts.shopId || d.byShop)).map((def) => {
    const s = board.series[def.key];
    const history = (opts.shopId ? s?.shops?.[opts.shopId] : s?.points) ?? Array<Point | null>(board.periods.length).fill(null);
    const i = def.settled && at === board.periods.length - 1 ? at - 1 : at;
    const target = targets.get(def.key)?.target ?? def.target;
    return { def, period: board.periods[i], point: history[i], target, status: judge(def, target, history[i]), trend: history[i]?.warn || history[i - 1]?.warn ? null : trend(def, valueOf(history[i]), valueOf(history[i - 1])), history };
  });
}

/** The period asked for; without one, the running period, or the last finished one while the new one is too young to judge. */
export function periodIndex(board: Pick<Board, "periods" | "kind">, asked: string | undefined, today: string) {
  const i = board.periods.findIndex((p) => p.key === asked), last = board.periods.length - 1;
  if (i >= 0) return i;
  const gone = (Date.parse(today) - Date.parse(board.periods[last].from)) / DAY;
  return gone < (board.kind === "month" ? 7 : 2) ? last - 1 : last;
}
