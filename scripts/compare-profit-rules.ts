/**
 * One month's profit under the old rules and today's, side by side, for the accountant. Only reads.
 *
 *   DATABASE_URL=... npx tsx --conditions=react-server scripts/compare-profit-rules.ts 2026-12 [VAT registration date]
 *
 * With a date (2026-12-01), a third column shows today's rules with the VAT taken out from that day, before
 * anything is changed in the settings. Against a server database, open an SSH tunnel first (deploy/README.md).
 */
import { store } from "@/lib/config";
import { db } from "@/lib/db";
import { monthBounds, profitAndLoss, type ProfitAndLoss } from "@/lib/finance";

/** The calculation as it was until January 2027: by order date, VAT in, whole returns by last edit, no losses. */
async function oldRules(start: Date, end: Date, from: string, to: string) {
  const live = { createdAt: { gte: start, lt: end }, status: { not: "CANCELLED" as const } };
  const [orders, items, parts, whole, expenses, credits] = await Promise.all([
    db.order.aggregate({ where: live, _sum: { subtotal: true, discount: true, pointsDiscount: true, shippingFee: true }, _count: { _all: true } }),
    db.orderItem.findMany({ where: { order: live }, select: { unitCost: true, quantity: true } }),
    db.returnItem.findMany({ where: { return: { createdAt: { gte: start, lt: end } } }, select: { quantity: true, amount: true, condition: true, orderItem: { select: { unitCost: true } } } }),
    db.order.findMany({ where: { status: "RETURNED", updatedAt: { gte: start, lt: end }, returns: { none: {} } }, select: { subtotal: true, discount: true, pointsDiscount: true, items: { select: { unitCost: true, quantity: true } } } }),
    db.expense.aggregate({ where: { date: { gte: from, lt: to } }, _sum: { amount: true } }),
    db.supplierCredit.findMany({ where: { voidedAt: null, date: { gte: start, lt: end }, damage: { some: {} } }, select: { amount: true, vatAmount: true } }),
  ]);
  const cost = (rows: { unitCost: number | null; quantity: number }[]) => rows.reduce((s, i) => s + (i.unitCost ?? 0) * i.quantity, 0);
  const gross = orders._sum.subtotal ?? 0, discounts = (orders._sum.discount ?? 0) + (orders._sum.pointsDiscount ?? 0);
  const refunds = parts.reduce((s, r) => s + r.amount, 0) + whole.reduce((s, o) => s + o.subtotal - o.discount - o.pointsDiscount, 0);
  const cogs = cost(items) - cost(parts.filter((r) => r.condition === "RESELLABLE").map((r) => ({ unitCost: r.orderItem.unitCost, quantity: r.quantity }))) - cost(whole.flatMap((o) => o.items)) - credits.reduce((s, c) => s + c.amount - c.vatAmount, 0);
  const netSales = gross - discounts - refunds, deliveryIncome = orders._sum.shippingFee ?? 0, totalExpenses = expenses._sum.amount ?? 0;
  return { orders: orders._count._all, gross, discounts, refunds, netSales, vatCollected: null, cogs, grossProfit: netSales - cogs, deliveryIncome, stockLosses: 0, totalExpenses, netProfit: netSales - cogs + deliveryIncome - totalExpenses };
}

async function main() {
  const [month, vatFrom] = process.argv.slice(2);
  if (!/^\d{4}-\d{2}$/.test(month ?? "") || (vatFrom && !/^\d{4}-\d{2}-\d{2}$/.test(vatFrom))) throw new Error("Give a month (2026-12) and, if you want VAT out, a date (2026-12-01).");
  const { start, end, next } = monthBounds(month);
  const args = [start, end, `${month}-01`, `${next}-01`] as const;
  const settings = store as { vatRegisteredFrom: string | null }, now = settings.vatRegisteredFrom;
  const cols: [string, Awaited<ReturnType<typeof oldRules>> | ProfitAndLoss][] = [["Old rules", await oldRules(...args)]];
  settings.vatRegisteredFrom = null; cols.push(["New rules, VAT in", await profitAndLoss(...args)]);
  if (vatFrom ?? now) { settings.vatRegisteredFrom = vatFrom ?? now; cols.push([`New rules, VAT out from ${vatFrom ?? now}`, await profitAndLoss(...args)]); }
  settings.vatRegisteredFrom = now;
  const rows = [["Gross sales", "gross"], ["Discounts", "discounts"], ["Returns", "refunds"], ["**Net sales**", "netSales"], ["VAT collected", "vatCollected"], ["Cost of goods", "cogs"], ["**Gross profit**", "grossProfit"], ["Delivery income", "deliveryIncome"], ["Lost stock, less courier claims", "stockLosses"], ["Expenses", "totalExpenses"], ["**Net profit**", "netProfit"]] as const;
  const rs = (n: number | null) => (n === null ? "included" : (n / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  console.log(`| ${month}, rupees | ${cols.map((c) => c[0]).join(" | ")} |\n|---|${cols.map(() => "---:|").join("")}`);
  console.log(`| Orders counted | ${cols.map((c) => c[1].orders).join(" | ")} |`);
  for (const [label, key] of rows) console.log(`| ${label} | ${cols.map((c) => rs(c[1][key])).join(" | ")} |`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
