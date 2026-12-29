import "server-only";
import type { ExpenseCategory } from "@prisma/client";
import { db } from "./db";
import { vatApplies } from "./vat-basis";

// Every cost in the P&L besides the cost of goods sold, each with its location (null = HQ), used by both the
// company P&L and the profit by shop so they can't disagree:
//  - expenses typed in, posted monthly or posted by payroll;
//  - supplier bills for a service (rent, marketing…), on the bill's date, without being typed again;
//  - couriers' return fees, on the day the parcel came back, and what they paid short of the COD they collected;
//  - stock lost: missing at a count or on a transfer, damaged, retired, or lost by a courier, at cost, less what
//    couriers paid for lost parcels. Units that a customer bought and returned damaged aren't here: their cost
//    stayed in the cost of goods sold.

export type CostRow = { category: ExpenseCategory; storeId: string | null; amount: number };
export type AutoCost = { key: "bills" | "returnFees" | "shortPayments"; label: string; amount: number; href: string };

export async function periodCosts(start: Date, end: Date, expenseFrom: string, expenseTo: string) {
  const within = { gte: start, lt: end };
  const [typed, bills, fees, remits, lost, claims] = await Promise.all([
    db.expense.groupBy({ by: ["storeId", "category"], where: { date: { gte: expenseFrom, lt: expenseTo } }, _sum: { amount: true } }),
    db.supplierBill.findMany({ where: { status: { not: "VOID" }, billDate: within, expenseCategory: { not: null } }, select: { amount: true, vatAmount: true, billDate: true, expenseCategory: true, storeId: true, supplier: { select: { pan: true } } } }),
    db.returnToOrigin.aggregate({ where: { closedAt: within }, _sum: { courierCharge: true } }),
    db.codRemittance.aggregate({ where: { createdAt: within }, _sum: { expected: true, received: true, alreadyCounted: true } }),
    db.$queryRaw<{ storeId: string | null; amount: number; uncosted: number }[]>`
      SELECT "storeId", COALESCE(SUM("lost"::bigint * COALESCE("unitCost", 0)), 0)::float AS "amount", COALESCE(SUM("lost") FILTER (WHERE "unitCost" IS NULL AND "lost" > 0), 0)::int AS "uncosted"
      FROM "InventoryLog" WHERE "lost" IS NOT NULL AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC') AND "createdAt" < (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY "storeId"`,
    db.returnToOrigin.findMany({ where: { claimReceivedAt: within, claimReceived: { gt: 0 } }, select: { claimReceived: true, order: { select: { allocations: { select: { storeId: true, quantity: true }, orderBy: { id: "asc" } } } } } }),
  ]);

  const costs: CostRow[] = typed.map((e) => ({ category: e.category, storeId: e.storeId, amount: e._sum.amount ?? 0 }));
  let billed = 0;
  for (const b of bills) {
    // VAT on a bill isn't a cost when we can claim it back: we're registered, and the supplier has a PAN
    const amount = b.amount - (vatApplies(b.billDate) && b.supplier.pan ? b.vatAmount : 0);
    billed += amount;
    costs.push({ category: b.expenseCategory!, storeId: b.storeId, amount });
  }
  const returnFees = fees._sum.courierCharge ?? 0;
  const shortPayments = (remits._sum.expected ?? 0) - (remits._sum.received ?? 0) - (remits._sum.alreadyCounted ?? 0);
  for (const amount of [returnFees, shortPayments]) if (amount) costs.push({ category: "DELIVERY", storeId: null, amount });

  const losses = new Map<string | null, number>();
  const lose = (id: string | null, n: number) => losses.set(id, (losses.get(id) ?? 0) + n);
  for (const l of lost) lose(l.storeId, l.amount);
  let claimed = 0;
  // the courier's payment goes to the locations whose goods were lost, by units; the last takes the odd paisa
  for (const c of claims) {
    const from = c.order.allocations, units = from.reduce((s, a) => s + a.quantity, 0);
    let left = c.claimReceived!;
    claimed += left;
    from.forEach((a, i) => { const n = i === from.length - 1 ? left : Math.round((c.claimReceived! * a.quantity) / (units || 1)); lose(a.storeId, -n); left -= n; });
    if (!from.length) lose(null, -left);
  }

  const auto: AutoCost[] = [
    { key: "bills" as const, label: "Supplier bills for services", amount: billed, href: "/admin/payables" },
    { key: "returnFees" as const, label: "Couriers' fees for returned parcels", amount: returnFees, href: "/admin/fulfilment/deliveries" },
    { key: "shortPayments" as const, label: "Cash on delivery couriers paid short", amount: shortPayments, href: "/admin/cod" },
  ].filter((a) => a.amount !== 0);
  return { costs, auto, losses, stockLost: lost.reduce((s, l) => s + l.amount, 0), claimed, lostWithoutCost: lost.reduce((s, l) => s + l.uncosted, 0) };
}
