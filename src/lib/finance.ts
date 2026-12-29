import "server-only";
import type { ExpenseCategory } from "@prisma/client";
import { db } from "./db";
import { marginPercent } from "./costing";
import { periodCosts } from "./profit-costs";
import { VatSum, vatStart, withoutVat } from "./vat-basis";

export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  RENT: "Rent", SALARIES: "Salaries & wages", UTILITIES: "Electricity, water & internet", MARKETING: "Marketing & ads",
  PACKAGING: "Packaging", DELIVERY: "Courier & delivery", EQUIPMENT: "Equipment & fit-out", FEES: "Bank, wallet & govt fees", OTHER: "Other",
};

/** UTC bounds for a Nepal calendar month "YYYY-MM". */
export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(`${month}-01T00:00:00+05:45`);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { start, end: new Date(`${next}-01T00:00:00+05:45`), next };
}

/**
 * Wholesale to dealers (lib/wholesale.ts) in a period, by dispatch date (when the invoice is issued). Without VAT once
 * registered, like the retail figures. Kept apart from them everywhere: retail sales, margins and shop P&Ls don't
 * include it.
 */
export async function wholesaleTotals(start: Date, end: Date) {
  const from = vatStart();
  const rows = await db.$queryRaw<{ taxed: boolean; orders: number; sales: bigint; cogs: bigint; noCost: number }[]>`
    SELECT (${from}::timestamptz IS NOT NULL AND o."dispatchedAt" >= (${from}::timestamptz AT TIME ZONE 'UTC')) AS "taxed", COUNT(DISTINCT o."id")::int AS "orders", COALESCE(SUM(i."unitPrice"::bigint * i."quantity"), 0)::bigint AS "sales",
      COALESCE(SUM(COALESCE(i."unitCost", 0)::bigint * i."quantity"), 0)::bigint AS "cogs", COALESCE(SUM(i."quantity") FILTER (WHERE i."unitCost" IS NULL), 0)::int AS "noCost"
    FROM "WholesaleOrder" o JOIN "WholesaleItem" i ON i."orderId" = o."id"
    WHERE o."status" = 'DISPATCHED' AND o."dispatchedAt" >= (${start}::timestamptz AT TIME ZONE 'UTC') AND o."dispatchedAt" < (${end}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY 1`;
  const sum = new VatSum();
  for (const r of rows) sum.add(Number(r.sales), r.taxed);
  const sales = sum.net, cogs = rows.reduce((s, r) => s + Number(r.cogs), 0);
  return { orders: rows.reduce((s, r) => s + r.orders, 0), sales, cogs, grossProfit: sales - cogs, grossMargin: marginPercent(sales, cogs), unitsWithoutCost: rows.reduce((s, r) => s + r.noCost, 0) };
}
export const NO_WHOLESALE: Awaited<ReturnType<typeof wholesaleTotals>> = { orders: 0, sales: 0, cogs: 0, grossProfit: 0, grossMargin: 0, unitsWithoutCost: 0 };

/** Goods still to come back on a whole return: what the till hadn't already taken. */
type Returned = { subtotal: number; discount: number; pointsDiscount: number; items: { unitCost: number | null; quantity: number; returnItems: { quantity: number; amount: number }[] }[] };
function remainderOf(o: Returned) {
  let amount = o.subtotal - o.discount - o.pointsDiscount, units = 0, cost = 0;
  for (const i of o.items) {
    const left = i.quantity - i.returnItems.reduce((s, r) => s + r.quantity, 0);
    amount -= i.returnItems.reduce((s, r) => s + r.amount, 0);
    units += left; cost += left * (i.unitCost ?? 0);
  }
  return units > 0 ? { amount: Math.max(0, amount), cost } : { amount: 0, cost: 0 };
}

/**
 * Profit & loss for a period (the rules are in docs/Architecture.md, "Profit rules").
 *  - A sale counts on the day the goods reached the customer (`Order.soldAt`), a return on the day it came in.
 *  - Sales, discounts, refunds and delivery income are without VAT once the registration date is set.
 *  - Cost of goods uses the cost snapshotted on each order line; units that come back resellable are credited
 *    back, damaged ones stay as a loss.
 *  - Every figure is retail (shops and online) except `wholesale`; `totalProfit` = net profit + wholesale gross profit.
 *  - Lost stock, courier fees and supplier bills for services count without being typed (lib/profit-costs.ts).
 */
export async function profitAndLoss(start: Date, end: Date, expenseFrom: string, expenseTo: string, given?: Awaited<ReturnType<typeof periodCosts>>) {
  const within = { gte: start, lt: end };
  const from = vatStart();
  // before and after registration are added up apart (almost always only one of the two is in the period)
  const cut = from ? new Date(Math.min(Math.max(from.getTime(), start.getTime()), end.getTime())) : end;
  const spans = [{ gte: start, lt: cut, taxed: false }, { gte: cut, lt: end, taxed: true }].filter((x) => x.gte < x.lt);
  const [orders, items, storeReturns, fullReturns, deliveryRefunds, other, damageCredits, wholesale] = await Promise.all([
    Promise.all(spans.map(async ({ taxed, ...soldAt }) => ({ taxed, ...(await db.order.aggregate({ where: { soldAt }, _sum: { subtotal: true, discount: true, pointsDiscount: true, shippingFee: true }, _count: { _all: true } })) }))),
    db.orderItem.findMany({ where: { order: { soldAt: within } }, select: { productId: true, name: true, unitPrice: true, unitCost: true, quantity: true, order: { select: { subtotal: true, discount: true, pointsDiscount: true, soldAt: true } } } }),
    db.returnItem.findMany({ where: { return: { createdAt: within } }, select: { quantity: true, amount: true, condition: true, orderItem: { select: { unitCost: true, order: { select: { soldAt: true } } } } } }),
    // whole orders returned through the admin workflow: everything a till hadn't already taken back
    db.order.findMany({ where: { returnedAt: within }, select: { subtotal: true, discount: true, pointsDiscount: true, soldAt: true, items: { select: { unitCost: true, quantity: true, returnItems: { select: { quantity: true, amount: true } } } } } }),
    // delivery charges given back because we were at fault (never sold: the order was cancelled, so it's no income to undo)
    db.refund.findMany({ where: { createdAt: within, deliveryAmount: { gt: 0 }, order: { soldAt: { not: null } } }, select: { deliveryAmount: true, order: { select: { soldAt: true } } } }),
    given ?? periodCosts(start, end, expenseFrom, expenseTo),
    // supplier credit notes for damaged goods sent back: their cost was already counted, so the credit comes off it
    db.supplierCredit.findMany({ where: { voidedAt: null, date: within, damage: { some: {} } }, select: { amount: true, vatAmount: true } }),
    wholesaleTotals(start, end),
  ]);
  const taxed = (at: Date | null) => !!from && !!at && at >= from;

  const g = new VatSum(), d = new VatSum(), r = new VatSum(), ship = new VatSum();
  for (const o of orders) {
    g.add(o._sum.subtotal ?? 0, o.taxed);
    d.add((o._sum.discount ?? 0) + (o._sum.pointsDiscount ?? 0), o.taxed); // coupons, till discounts and loyalty points
    ship.add(o._sum.shippingFee ?? 0, o.taxed);
  }
  // VAT on a return follows the sale it undoes
  for (const x of storeReturns) r.add(x.amount, taxed(x.orderItem.order.soldAt));
  const whole = fullReturns.map((o) => ({ ...remainderOf(o), taxed: taxed(o.soldAt) }));
  for (const x of whole) r.add(x.amount, x.taxed);
  for (const x of deliveryRefunds) ship.add(-x.deliveryAmount, taxed(x.order.soldAt));
  const gross = g.net, discounts = d.net, refunds = r.net, deliveryIncome = ship.net;
  const netSales = gross - discounts - refunds;

  let cogs = 0;
  let unitsWithoutCost = 0;
  const byProduct = new Map<string, { name: string; units: number; revenue: number; cost: number }>();
  for (const i of items) {
    const share = i.order.subtotal ? (i.order.subtotal - i.order.discount - i.order.pointsDiscount) / i.order.subtotal : 1;
    const paid = Math.round(i.unitPrice * i.quantity * share);
    const revenue = taxed(i.order.soldAt) ? withoutVat(paid) : paid;
    const cost = (i.unitCost ?? 0) * i.quantity;
    if (i.unitCost == null) unitsWithoutCost += i.quantity;
    cogs += cost;
    const p = byProduct.get(i.productId) ?? { name: i.name, units: 0, revenue: 0, cost: 0 };
    p.units += i.quantity; p.revenue += revenue; p.cost += cost;
    byProduct.set(i.productId, p);
  }
  cogs -= storeReturns.filter((x) => x.condition === "RESELLABLE").reduce((s, x) => s + (x.orderItem.unitCost ?? 0) * x.quantity, 0) + whole.reduce((s, x) => s + x.cost, 0);
  const supplierCredits = damageCredits.reduce((s, c) => s + c.amount - c.vatAmount, 0);
  cogs -= supplierCredits;

  const grossProfit = netSales - cogs;
  const byCategory = new Map<ExpenseCategory, number>();
  for (const c of other.costs) byCategory.set(c.category, (byCategory.get(c.category) ?? 0) + c.amount);
  const expenses = [...byCategory].map(([category, amount]) => ({ category, label: EXPENSE_LABEL[category], amount })).sort((a, b) => b.amount - a.amount);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const stockLosses = other.stockLost - other.claimed;

  return {
    orders: orders.reduce((s, o) => s + o._count._all, 0),
    gross, discounts, refunds, netSales, deliveryIncome,
    /** VAT collected on these sales, which isn't ours. Null while the registration date isn't confirmed: the figures still include it. */
    vatCollected: from ? g.gross - d.gross - r.gross + ship.gross - netSales - deliveryIncome : null,
    cogs, supplierCredits, grossProfit, grossMargin: marginPercent(netSales, cogs),
    stockLost: other.stockLost, courierClaims: other.claimed, stockLosses, lostWithoutCost: other.lostWithoutCost,
    expenses, totalExpenses, autoCosts: other.auto,
    netProfit: grossProfit + deliveryIncome - stockLosses - totalExpenses,
    wholesale, totalProfit: grossProfit + deliveryIncome - stockLosses - totalExpenses + wholesale.grossProfit,
    unitsWithoutCost,
    products: [...byProduct.entries()]
      .map(([id, p]) => ({ id, ...p, profit: p.revenue - p.cost, margin: marginPercent(p.revenue, p.cost) }))
      .sort((a, b) => b.profit - a.profit),
  };
}
export type ProfitAndLoss = Awaited<ReturnType<typeof profitAndLoss>>;

/** Online orders placed but not yet with the customer: not sales until they're delivered or collected. */
export async function onTheWay() {
  const r = await db.order.aggregate({ where: { soldAt: null, status: { in: ["PENDING", "CONFIRMED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY"] } }, _sum: { total: true }, _count: { _all: true } });
  return { orders: r._count._all, total: r._sum.total ?? 0 };
}

/** Inventory valued at weighted-average cost. */
export async function stockValuation() {
  const rows = await db.variant.findMany({ where: { stock: { gt: 0 }, product: { status: { not: "ARCHIVED" } } }, select: { stock: true, costPrice: true, product: { select: { price: true } } } });
  return {
    atCost: rows.reduce((s, r) => s + r.stock * (r.costPrice ?? 0), 0),
    atRetail: rows.reduce((s, r) => s + r.stock * r.product.price, 0),
    units: rows.reduce((s, r) => s + r.stock, 0),
    skusWithoutCost: rows.filter((r) => r.costPrice == null).length,
  };
}
