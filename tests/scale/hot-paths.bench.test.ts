import { afterAll, expect, it } from "vitest";
import { computeBoard } from "@/lib/kpis";
import { db } from "@/lib/db";
import { getFacets, getProduct, getProductRail, getRelated, listProducts, searchProductIds } from "@/lib/catalog";
import { allocateOrder } from "@/lib/stock";
import { getPickList, pickCounts } from "@/lib/picking";
import { stockAudit } from "@/lib/job-handlers";
import { cashierReport, networkAlerts, networkReport } from "@/lib/network";
import { scorecard } from "@/lib/scorecard";
import { shopPl } from "@/lib/shop-pl";
import { budgetReport, targetProgress } from "@/lib/budgets";
import { cashPosition } from "@/lib/cash";
import { importStatement, reconciliation } from "@/lib/bank-statements";
import { closeChecklist } from "@/lib/month-close";
import { computeVat } from "@/lib/vat";
import { yearPack } from "@/lib/fiscal-year";
import { binOverview } from "@/lib/bins";
import { cancelWave, createWave, wavePickList } from "@/lib/fulfilment";
import { addParcel, handOver, manifestOverview, openManifest } from "@/lib/manifests";
import { deliveriesDesk } from "@/lib/deliveries";
import { codRiskFor } from "@/lib/cod-risk";
import { damageRegister } from "@/lib/damage";
import { attention } from "@/lib/attention";
import { exchangeFit, exchangeOptions, exchangesDesk } from "@/lib/exchanges";
import { addItems, createEvent, endEvent, preview, scheduleEvent } from "@/lib/markdowns";
import { addDays, rosterOverview, rosterVsActual, rosterWeek, weekStartOf } from "@/lib/rosters";
import { swapsFor, swapsToApprove } from "@/lib/shift-swaps";
import { ktmDate } from "@/lib/pos";
import { deadStock, reorderPlan, sizeColourMix } from "@/lib/insights";
import { customerInsights } from "@/lib/customer-insights";
import { profitAndLoss, stockValuation } from "@/lib/finance";
import { replenishmentPlan } from "@/lib/replenishment";
import { openingAssortment } from "@/lib/rollout";

/**
 * Times every hot path against the national-scale dataset (tests/scale/load.ts) and fails if one goes over
 * its budget. Shoppers' paths must stay fast (they run on every page view); HQ reports can take longer.
 */
const SHOPPER = 300, CHECKOUT = 500, STAFF = 1500, REPORT = 5000; // ms, median of 3 runs
const results: [string, number, number][] = [];

async function time(label: string, budget: number, fn: () => Promise<unknown>) {
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) { const t = performance.now(); await fn(); runs.push(performance.now() - t); }
  const median = runs.sort((a, b) => a - b)[1];
  results.push([label, Math.round(median), budget]);
  return median;
}

class Rollback extends Error {}

it("hot paths stay within budget at national scale", async () => {
  expect(await db.storeStock.count()).toBeGreaterThan(500_000); // the dataset is loaded

  // shoppers
  await time("catalogue: shop all, page 1", SHOPPER, () => listProducts({ sort: "featured" }));
  await time("catalogue: category + size filter", SHOPPER, () => listProducts({ category: "category-3", sizes: ["M"], sort: "new" }));
  await time("catalogue: filters panel", SHOPPER, () => getFacets({ category: "category-3" }));
  await time("search: 'linen shirt'", SHOPPER, () => searchProductIds("linen shirt"));
  await time("home: best sellers rail", SHOPPER, () => getProductRail("best", 8));
  await time("product page", SHOPPER, () => getProduct("product-42"));
  await time("product page: related", SHOPPER, () => getRelated("p42", "cat7", "WOMEN"));

  // checkout: take stock for a 2-line order across 82 locations, then roll back
  await time("checkout: allocate 2 lines", CHECKOUT, async () => {
    await db.$transaction(async (tx) => {
      const o = await tx.order.create({ data: { email: "b@scale.local", phone: "9800000000", paymentMethod: "COD", subtotal: 0, total: 0, shippingMethod: "standard", shippingAddress: {}, items: { create: [{ productId: "p10", variantId: "v10-1-1", name: "x", slug: "x", sku: "x", color: "Black", size: "S", image: "", unitPrice: 1, quantity: 1 }, { productId: "p11", variantId: "v11-2-2", name: "y", slug: "y", sku: "y", color: "White", size: "M", image: "", unitPrice: 1, quantity: 1 }] } }, include: { items: true } });
      await allocateOrder(tx, { orderId: o.id, toDistrict: "Kaski", lines: o.items.map((i) => ({ orderItemId: i.id, variantId: i.variantId!, quantity: 1, label: i.name })) });
      throw new Rollback();
    }).catch((e) => { if (!(e instanceof Rollback)) throw e; });
  });

  // staff
  {
    // the busiest warehouse gets a bin for every size it stocks (scratch DB): ~36k bins and assignments
    const [w] = await db.$queryRaw<{ id: string }[]>`SELECT s."id" FROM "Store" s JOIN "StoreStock" ss ON ss."storeId" = s."id" WHERE s."kind" = 'WAREHOUSE' GROUP BY s."id" ORDER BY COUNT(*) DESC LIMIT 1`;
    if (!(await db.binAssignment.count({ where: { storeId: w.id } }))) {
      await db.$executeRawUnsafe(`INSERT INTO "Bin" ("id", "storeId", "code", "sortKey", "zone") SELECT 'bn_' || ss."variantId", ss."storeId", 'Z-' || row_number() OVER (), 'Z-' || lpad((row_number() OVER ())::text, 6, '0'), 'Z' FROM "StoreStock" ss WHERE ss."storeId" = '${w.id}' ON CONFLICT DO NOTHING`);
      await db.$executeRawUnsafe(`INSERT INTO "BinAssignment" ("storeId", "variantId", "binId", "assignedById", "updatedAt") SELECT ss."storeId", ss."variantId", 'bn_' || ss."variantId", 'scale-bench', NOW() FROM "StoreStock" ss WHERE ss."storeId" = '${w.id}' AND ss."variantId" NOT IN (SELECT "variantId" FROM "StoreStock" WHERE "storeId" = '${w.id}' ORDER BY "variantId" LIMIT 500) ON CONFLICT DO NOTHING`);
    }
    await time("bins: overview of the busiest warehouse", REPORT, () => binOverview(w.id));
    // a 60-order wave at the warehouse with the most orders waiting (then cancelled, so the orders stay free)
    const staff = { id: "bench", name: "Bench", role: "ADMIN" };
    const [busy] = await db.$queryRaw<{ storeId: string }[]>`SELECT a."storeId" FROM "OrderAllocation" a JOIN "Order" o ON o."id" = a."orderId" WHERE o."status" = 'CONFIRMED' AND a."pickedAt" IS NULL GROUP BY a."storeId" ORDER BY COUNT(*) DESC LIMIT 1`;
    if (busy) {
      let waveId = "";
      await time("fulfilment: build a 60-order wave", STAFF, async () => { const wv = await db.$transaction((tx) => createWave(tx, staff, { storeId: busy.storeId, maxOrders: 60 })); waveId = wv.id; await db.$transaction((tx) => cancelWave(tx, staff, wv.id)); });
      const wv = await db.$transaction((tx) => createWave(tx, staff, { storeId: busy.storeId, maxOrders: 60 }));
      await time("fulfilment: 60-order wave pick list", STAFF, () => wavePickList(wv.id));
      await db.$transaction((tx) => cancelWave(tx, staff, wv.id));
      void waveId;
      await time("manifests: courier hand-over desk", STAFF, () => manifestOverview(busy.storeId));
      await time("deliveries: desk with return rates (whole network)", STAFF, () => deliveriesDesk({ all: true }));
      await time("deliveries: desk for one warehouse", STAFF, () => deliveriesDesk({ all: false, storeIds: [busy.storeId] }));
      // the call queue: COD risk for a page of 30 orders (history by phone, district return rates)
      const page = await db.order.findMany({ where: { channel: "ONLINE" }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, phone: true, total: true, giftCardAmount: true, shippingAddress: true } });
      await time("orders: COD risk for a page of the call queue", STAFF, () => codRiskFor(page));
      // 100 parcels packed, scanned onto a manifest and handed over (each shipping through transitionOrder), rolled back
      await time("manifests: scan 100 parcels and hand them over", REPORT, () => db.$transaction(async (tx) => {
        const ids = (await tx.$queryRaw<{ id: string; number: number }[]>`SELECT DISTINCT o."id", o."number" FROM "Order" o JOIN "OrderAllocation" a ON a."orderId" = o."id" WHERE o."status" = 'CONFIRMED' AND o."pickupStoreId" IS NULL AND a."storeId" = ${busy.storeId} LIMIT 100`);
        await tx.order.updateMany({ where: { id: { in: ids.map((o) => o.id) } }, data: { status: "PACKED" } });
        const { manifest } = await openManifest(tx, staff, { storeId: busy.storeId, carrier: `Bench ${Date.now()}` });
        for (const o of ids) await addParcel(tx, staff, manifest.id, { order: String(o.number), trackingNumber: `BN-${o.number}` });
        await handOver(tx, staff, manifest.id, { riderName: "Bench rider", parcels: ids.length });
        throw new Rollback();
      }, { timeout: 120_000 }).catch((e) => { if (!(e instanceof Rollback)) throw e; }));
    }
  }
  {
    // rosters (8 staff per location, 8 weeks of shifts and 4 of clock-ins)
    const wk = weekStartOf(ktmDate());
    const [shop] = await db.$queryRaw<{ storeId: string }[]>`SELECT "storeId" FROM "RosterShift" GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`;
    if (shop) {
      await time("rosters: one location's week planner", STAFF, () => rosterWeek(shop.storeId, wk));
      await time("rosters: every location's week (HQ)", STAFF, () => rosterOverview({ all: true }, wk));
      await time("rosters: roster vs clock-ins, 14 days, one location", STAFF, () => rosterVsActual([shop.storeId], addDays(ktmDate(), -13), ktmDate()));
      await time("rosters: roster vs clock-ins, 14 days, whole network", REPORT, () => rosterVsActual(null, addDays(ktmDate(), -13), ktmDate()));
      const someone = await db.rosterShift.findFirst({ where: { storeId: shop.storeId }, select: { userId: true } });
      if (someone) await time("rosters: a person's swaps and colleagues (Today)", STAFF, () => swapsFor(someone.userId));
      await time("rosters: swaps to approve (HQ)", STAFF, () => swapsToApprove({ all: true }));
    }
  }
  {
    const recent = await db.order.findFirst({ where: { status: "DELIVERED", channel: "ONLINE" }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (recent) await time("exchanges: options on a customer's order page", SHOPPER, () => exchangeOptions(recent.id));
    await time("exchanges: desk", STAFF, () => exchangesDesk());
    const top = await db.product.findFirst({ orderBy: { soldCount: "desc" }, select: { id: true } });
    if (top) await time("exchanges: fit advice on a product page", SHOPPER, () => exchangeFit(top.id));
  }
  {
    // a 500-product sale: preview, then start and end it inside a transaction that's rolled back
    const owner = { id: "bench-owner", name: "Bench", role: "ADMIN" };
    const ids = (await db.product.findMany({ where: { status: "ACTIVE" }, orderBy: { soldCount: "desc" }, take: 500, select: { id: true } })).map((p) => p.id);
    let eventId = "";
    await db.$transaction(async (tx) => { const e = await createEvent(tx, owner, { name: "Bench sale", startsAt: new Date(Date.now() + 86_400_000), endsAt: null }); eventId = e.id; await addItems(tx, owner, e.id, { productIds: ids, percentOff: 5 }); }, { timeout: 120_000 });
    await time("markdowns: preview a 500-product sale", STAFF, () => preview(eventId));
    await time("markdowns: start and end a 500-product sale", REPORT, () => db.$transaction(async (tx) => {
      await tx.priceEvent.update({ where: { id: eventId }, data: { startsAt: new Date(Date.now() - 60_000) } });
      await scheduleEvent(tx, owner, eventId, { allowBelowMargin: true });
      await endEvent(tx, eventId, owner);
      throw new Rollback();
    }, { timeout: 120_000 }).catch((e) => { if (!(e instanceof Rollback)) throw e; }));
    await db.priceEvent.delete({ where: { id: eventId } });
  }
  {
    const [one] = await db.$queryRaw<{ storeId: string }[]>`SELECT "storeId" FROM "DamageEntry" GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`;
    await time("damaged register: whole network", STAFF, () => damageRegister({ all: true }));
    if (one) await time("damaged register: one shop", STAFF, () => damageRegister({ all: false, storeIds: [one.storeId] }));
  }
  {
    const owner = { id: "bench-owner", role: "ADMIN" };
    await time("dashboard: needs attention (owner, whole network)", STAFF, () => attention(owner, { all: true }));
    const [shop] = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Store" WHERE "kind" = 'SHOP' LIMIT 1`;
    await time("dashboard: needs attention (a shop manager)", STAFF, () => attention({ id: "bench-mgr", role: "MANAGER" }, { all: false, storeIds: [shop.id] }));
  }
  await time("warehouse pick list", STAFF, () => getPickList("wh0"));
  await time("pick counts (sidebar badge)", STAFF, () => pickCounts());

  // HQ and nightly
  await time("network: by location, 30 days", REPORT, () => networkReport({ days: 30, scope: { all: true }, group: "location" }));
  await time("finance: profit by shop, last full month", REPORT, () => shopPl(new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 7)));
  await time("finance: budgets vs actual, this month", REPORT, () => budgetReport(new Date().toISOString().slice(0, 7)));
  {
    // the busiest shop gets a plan for this month (scratch DB), so the real query is timed
    const [busy] = await db.$queryRaw<{ storeId: string }[]>`SELECT a."storeId" FROM "OrderAllocation" a JOIN "Store" s ON s."id" = a."storeId" WHERE s."kind" = 'SHOP' GROUP BY a."storeId" ORDER BY COUNT(*) DESC LIMIT 1`;
    const month = new Date().toISOString().slice(0, 7);
    await db.shopBudget.upsert({ where: { storeId_month: { storeId: busy.storeId, month } }, create: { storeId: busy.storeId, month, sales: 500_000_00, costs: 0, updatedById: "scale-bench" }, update: {} });
    await time("today: busiest shop's target progress", 300, async () => { if (!(await targetProgress(busy.storeId))) throw new Error("no plan"); });
  }
  {
    // two years of cash book per location (scratch DB): ~2,000 entries and ~240 deposits each, one open shift
    if (!(await db.cashEntry.count())) {
      await db.$executeRawUnsafe(`INSERT INTO "CashEntry" ("id", "storeId", "kind", "amount", "note", "byId", "byName", "createdAt")
        SELECT 'ce_' || s."id" || '_' || g, s."id", (CASE WHEN g % 3 = 0 THEN 'DEPOSIT' WHEN g % 3 = 1 THEN 'SHIFT_IN' ELSE 'FLOAT_OUT' END)::"CashKind",
          CASE WHEN g % 3 = 0 THEN -2500000 WHEN g % 3 = 1 THEN 3000000 ELSE -500000 END, '', 'bench', 'Bench', NOW() - (g || ' hours')::interval * 8
        FROM "Store" s CROSS JOIN generate_series(1, 2000) g`);
      await db.$executeRawUnsafe(`INSERT INTO "BankDeposit" ("id", "storeId", "amount", "bank", "slipNo", "depositedOn", "status", "byId", "byName", "checkedAt")
        SELECT 'bd_' || s."id" || '_' || g, s."id", 2500000, 'Bench Bank', s."id" || '-' || g, to_char(NOW() - (g * 3 || ' days')::interval, 'YYYY-MM-DD'),
          (CASE WHEN g > 2 THEN 'VERIFIED' ELSE 'RECORDED' END)::"DepositStatus", 'bench', 'Bench', CASE WHEN g > 2 THEN NOW() END
        FROM "Store" s CROSS JOIN generate_series(1, 240) g`);
    }
    if (!(await db.shift.count({ where: { status: "OPEN" } }))) await db.$executeRawUnsafe(`INSERT INTO "Shift" ("id", "storeId", "cashierId", "status", "openingFloat") SELECT 'sh_' || s."id", s."id", 'bench', 'OPEN', 500000 FROM "Store" s`);
    await time("cash: position of every location", REPORT, () => cashPosition({ all: true }));
    // a month's statement of 3,000 credits against ~20k recorded/verified deposits (a fresh account name each run)
    const acct = `Bench Bank ${Date.now()}`;
    const lines = Array.from({ length: 3000 }, (_, i) => ({ date: new Date(Date.now() - (i % 30) * 86_400_000).toISOString().slice(0, 10), amount: 2_500_000 + (i % 7), description: `CASH DEP ${i}`, reference: "", row: i + 2 }));
    const finance = { id: "bench-finance", name: "Bench", role: "ADMIN" };
    await time("bank: import and match a 3,000-line statement", REPORT, () => db.$transaction((tx) => importStatement(tx, finance, acct, lines), { timeout: 60_000 }));
    await time("bank: reconciliation view", REPORT, () => reconciliation());
    await time("finance: VAT return for a month (sales, returns, purchases)", REPORT, () => { const to = new Date(Date.now() - 86_400_000); const from = new Date(to.getTime() - 29 * 86_400_000); return computeVat(from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)); });
    {
      // the year to date as a fiscal year (scratch DB): P&L by month for 12+ months, VAT, TDS, balances
      const ad = new Date().getUTCFullYear() - 1;
      const label = `${ad + 57}/${String((ad + 58) % 100).padStart(2, "0")}`;
      await db.fiscalYearClose.upsert({ where: { label }, create: { label, from: `${ad}-07-17`, to: `${ad + 1}-07-16`, createdById: "scale-bench" }, update: {} });
      await time("finance: fiscal-year pack (13 months of P&L)", REPORT, () => yearPack(label));
    }
    await time("finance: month-end close checklist (last full month)", REPORT, () => closeChecklist(new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 7)));
  }
  await time("shop scorecard: every shop, 30 days", REPORT, () => scorecard({ scope: { all: true }, days: 30 }));
  await time("KPIs: every measure, 12 months (with 12 P&Ls; kept 15 min)", 8000, () => computeBoard("month"));
  await time("KPIs: every measure, 12 weeks", REPORT, () => computeBoard("week"));
  await time("network: by province, 90 days", REPORT, () => networkReport({ days: 90, scope: { all: true }, group: "province" }));
  await time("network: till league", REPORT, () => cashierReport({ days: 30, scope: { all: true } }));
  await time("network: alerts", REPORT, () => networkAlerts({ all: true }));
  await time("insights: reorder plan", REPORT, () => reorderPlan());
  await time("insights: dead stock", REPORT, () => deadStock());
  await time("insights: size/colour mix", REPORT, () => sizeColourMix({ days: 90 }));
  await time("insights: customers", REPORT, () => customerInsights());
  await time("finance: month P&L", REPORT, () => { const end = new Date(); const start = new Date(end.getTime() - 30 * 86_400_000); return profitAndLoss(start, end, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)); });
  await time("finance: stock valuation", REPORT, () => stockValuation());
  await time("replenishment plan (all shops)", REPORT, () => replenishmentPlan());
  await time("rollout: best-seller starter", REPORT, () => openingAssortment(db, "wh0", { mode: "bestsellers", products: 200, perSize: 2 }));
  await time("nightly: stock audit", REPORT, () => stockAudit());

  const over = results.filter(([, ms, budget]) => ms > budget);
  expect(over.map(([l, ms, b]) => `${l}: ${ms}ms > ${b}ms`)).toEqual([]);
});

afterAll(async () => {
  console.log("\n" + results.map(([l, ms, b]) => `${ms > b ? "✗" : "✓"} ${String(ms).padStart(6)} ms  (budget ${b})  ${l}`).join("\n"));
  await db.$disconnect();
});
