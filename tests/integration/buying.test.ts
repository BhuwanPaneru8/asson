import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { draftAllocationAction, saveBuyingBudgetsAction, saveSeasonAction, suggestBuyingBudgetsAction } from "@/actions/admin/buying";
import { receiveGoods, savePurchaseOrder, setPurchaseOrderStatus } from "@/actions/admin/purchasing";
import { allocationPlan, productsToAllocate, salesProfile, type AllocationPlan } from "@/lib/allocation";
import { openToBuy } from "@/lib/open-to-buy";
import { ktmDate } from "@/lib/pos";
import { sendTransfer } from "@/lib/transfers";
import { actAs, makeLocation, makeProduct, makeUser, resetDb, stockAt } from "../support/db";
import { RedirectError } from "../support/next-mocks";

const DAY = 86_400_000;
const dayFromNow = (n: number) => ktmDate(new Date(Date.now() + n * DAY));
const id = (r: { ok: true; id: string } | { ok: false; error: string }) => { if (!r.ok) throw new Error(r.error); return r.id; };

describe("open-to-buy", () => {
  let manager: Awaited<ReturnType<typeof makeUser>>, supplierId: string, seasonId: string, men: string, shirts: string, variantId: string;

  beforeEach(async () => {
    await resetDb();
    manager = await makeUser("MANAGER");
    actAs(manager);
    supplierId = (await db.supplier.create({ data: { name: "Tank Road" } })).id;
    const p = await makeProduct({ cost: 1000, stock: { M: 0 } }); // in category "Test", put under Men
    men = (await db.category.create({ data: { name: "Men", slug: "men" } })).id;
    shirts = p.categoryId;
    await db.category.update({ where: { id: shirts }, data: { parentId: men } });
    variantId = p.variants[0].id;
    seasonId = id(await saveSeasonAction({ name: "This season", startsOn: dayFromNow(-30), endsOn: dayFromNow(30) }));
  });

  const season = () => db.buyingSeason.findUniqueOrThrow({ where: { id: seasonId } });
  const budget = (categoryId: string, rupees: number | null) => saveBuyingBudgetsAction({ seasonId, rows: [{ categoryId, rupees }] });
  /** A draft for `qty` at Rs 1,000 each. */
  async function draft(qty: number, opts: { landed?: number; due?: string } = {}) {
    const po = await db.purchaseOrder.create({ data: { supplierId, createdById: manager.id } });
    expect(await savePurchaseOrder({ poId: po.id, landedCost: opts.landed ?? 0, expectedAt: opts.due ?? "", items: [{ variantId, quantityOrdered: qty, unitCost: 100_000 }] })).toEqual({ ok: true });
    return po.id;
  }

  it("moves money from draft to committed to received, at landed cost", async () => {
    await budget(men, 50_000);
    const po = await draft(10, { landed: 100_000 }); // Rs 1,000 freight on Rs 10,000 → Rs 1,100 each
    let r = await openToBuy(await season());
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ categoryId: men, label: "Men", budget: 5_000_000, draft: 1_100_000, committed: 0, received: 0, remaining: 5_000_000 });

    expect((await setPurchaseOrderStatus(po, "ORDERED")).ok).toBe(true);
    r = await openToBuy(await season());
    expect(r.rows[0]).toMatchObject({ draft: 0, committed: 1_100_000, received: 0, remaining: 3_900_000, usedPercent: 22 });

    const item = await db.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: po } });
    expect((await receiveGoods({ poId: po, lines: [{ poItemId: item.id, quantity: 6, damaged: 1 }] })).ok).toBe(true);
    r = await openToBuy(await season());
    // 6 good received, 1 rejected (no budget used), 3 to come
    expect(r.rows[0]).toMatchObject({ committed: 330_000, received: 660_000, remaining: 5_000_000 - 990_000 });
    expect(r.total).toMatchObject({ budget: 5_000_000, committed: 330_000, received: 660_000 });
  });

  it("takes a sub-category's own budget before its parent's, and lists spending with no budget", async () => {
    const po = await draft(2);
    await setPurchaseOrderStatus(po, "ORDERED");
    expect((await openToBuy(await season())).rows).toMatchObject([{ categoryId: shirts, label: "Men › Test", budget: null, remaining: null, committed: 200_000 }]);
    await budget(men, 9_000);
    await budget(shirts, 5_000);
    const { rows } = await openToBuy(await season());
    expect(rows).toMatchObject([{ categoryId: men, committed: 0, remaining: 900_000 }, { categoryId: shirts, committed: 200_000, remaining: 300_000 }]);
    // clearing the sub-category's budget hands its orders back to the parent
    await budget(shirts, null);
    expect((await openToBuy(await season())).rows).toMatchObject([{ categoryId: men, committed: 200_000 }]);
  });

  it("asks before an order goes over; accepting is recorded, refusing changes nothing", async () => {
    await budget(men, 12_000);
    await setPurchaseOrderStatus(await draft(10), "ORDERED"); // Rs 2,000 left
    const po = await draft(3);
    const r = await setPurchaseOrderStatus(po, "ORDERED");
    expect(r).toMatchObject({ ok: false, overBudget: true });
    if (!r.ok) expect(r.error).toContain("Rs. 1,000 over the This season buying budget (Rs. 2,000 left, this order Rs. 3,000)");
    expect(await db.purchaseOrder.findUniqueOrThrow({ where: { id: po } })).toMatchObject({ status: "DRAFT", orderedAt: null });

    expect((await setPurchaseOrderStatus(po, "ORDERED", { acceptOverBudget: true })).ok).toBe(true);
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "po.order", entityId: po } })).summary).toContain("placed over budget");
    expect((await openToBuy(await season())).rows[0].remaining).toBe(-100_000);
  });

  it("exactly using up the budget is fine", async () => {
    await budget(men, 5_000);
    expect((await setPurchaseOrderStatus(await draft(5), "ORDERED")).ok).toBe(true);
  });

  it("raising a placed order asks too, but editing its notes or trimming it doesn't", async () => {
    await budget(men, 5_000);
    const po = await draft(6);
    await setPurchaseOrderStatus(po, "ORDERED", { acceptOverBudget: true });
    const save = (quantityOrdered: number, more = {}) => savePurchaseOrder({ poId: po, landedCost: 0, items: [{ variantId, quantityOrdered, unitCost: 100_000 }], ...more });
    expect((await save(6, { notes: "call them" })).ok).toBe(true);
    expect(await save(7)).toMatchObject({ ok: false, overBudget: true });
    expect((await db.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: po } })).quantityOrdered).toBe(6); // rolled back
    expect((await save(7, { acceptOverBudget: true })).ok).toBe(true);
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "po.over_budget" } })).summary).toContain("over the This season buying budget");
    expect((await save(4)).ok).toBe(true);
  });

  it("two orders that each fit can't both slip through at once", async () => {
    await budget(men, 10_000);
    const [a, b] = [await draft(6), await draft(6)];
    const results = await Promise.all([setPurchaseOrderStatus(a, "ORDERED"), setPurchaseOrderStatus(b, "ORDERED")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ overBudget: true });
  });

  it("counts an order in the season its delivery is due in, to the edge of the Nepal day", async () => {
    const next = id(await saveSeasonAction({ name: "Next season", startsOn: dayFromNow(31), endsOn: dayFromNow(90) }));
    await setPurchaseOrderStatus(await draft(1, { due: dayFromNow(30) }), "ORDERED");
    await setPurchaseOrderStatus(await draft(2, { due: dayFromNow(31) }), "ORDERED");
    await db.purchaseOrder.create({ data: { supplierId, createdById: manager.id, status: "CANCELLED", items: { create: { variantId, quantityOrdered: 50, unitCost: 100_000 } } } });
    expect((await openToBuy(await season())).total.committed).toBe(100_000);
    expect((await openToBuy(await db.buyingSeason.findUniqueOrThrow({ where: { id: next } }))).total.committed).toBe(200_000);
  });

  it("refuses overlapping seasons, repeated names and impossible dates", async () => {
    expect(await saveSeasonAction({ name: "Clash", startsOn: dayFromNow(30), endsOn: dayFromNow(60) })).toMatchObject({ ok: false, error: expect.stringContaining("overlap This season") });
    expect(await saveSeasonAction({ name: "this SEASON", startsOn: dayFromNow(100), endsOn: dayFromNow(160) })).toMatchObject({ ok: false });
    expect(await saveSeasonAction({ name: "Backwards", startsOn: dayFromNow(160), endsOn: dayFromNow(100) })).toMatchObject({ ok: false });
    expect(await saveSeasonAction({ name: "Not a date", startsOn: "2027-02-30", endsOn: "2027-03-30" })).toMatchObject({ ok: false });
    expect((await saveSeasonAction({ id: seasonId, name: "Renamed", startsOn: dayFromNow(-30), endsOn: dayFromNow(40) })).ok).toBe(true); // its own dates don't clash
  });

  it("holds national-size budgets, audits changes, and skips a save that changes nothing", async () => {
    expect(await budget(men, 900_000_000)).toEqual({ ok: true, changed: 1 }); // Rs 90 crore
    expect((await openToBuy(await season())).total.budget).toBe(90_000_000_000);
    expect(await budget(men, 900_000_000)).toEqual({ ok: true, changed: 0 });
    expect(await db.auditLog.count({ where: { action: "buying.budget" } })).toBe(1);
    expect((await budget(men, -1)).ok).toBe(false);
  });

  it("suggests budgets from what the same dates cost last year", async () => {
    const v = await db.variant.findUniqueOrThrow({ where: { id: variantId }, include: { product: true } });
    const sell = (daysAgo: number, status: "DELIVERED" | "CANCELLED") => db.order.create({ data: { email: "", phone: "9841234567", status, paymentMethod: "COD", subtotal: 0, total: 0, shippingMethod: "standard", shippingAddress: {}, createdAt: new Date(Date.now() - daysAgo * DAY), items: { create: { variantId, productId: v.productId, name: "x", slug: "x", sku: v.sku, color: v.color, size: v.size, image: "", unitPrice: 200_000, unitCost: 100_000, quantity: 10 } } } });
    await sell(365, "DELIVERED");
    await sell(365, "CANCELLED");
    await sell(200, "DELIVERED"); // outside last year's dates
    expect(await suggestBuyingBudgetsAction(seasonId, 25)).toEqual({ ok: true, rows: [{ categoryId: shirts, rupees: 13_000 }] }); // 10,000 + 25%, up to the next thousand
  });

  it("is for people with purchasing only", async () => {
    actAs(await makeUser("STAFF"));
    await expect(saveSeasonAction({ name: "X season", startsOn: "2030-01-01", endsOn: "2030-02-01" })).rejects.toBeInstanceOf(RedirectError);
    await expect(budget(men, 1)).rejects.toBeInstanceOf(RedirectError);
    await expect(suggestBuyingBudgetsAction(seasonId, 0)).rejects.toBeInstanceOf(RedirectError);
    await expect(draftAllocationAction({ productId: "x", warehouseId: "x", stamp: "", lines: [] })).rejects.toBeInstanceOf(RedirectError);
  });
});

describe("first allocation", () => {
  let wh: string, big: string, small: string, manager: Awaited<ReturnType<typeof makeUser>>;
  type P = Awaited<ReturnType<typeof makeProduct>>;
  let fresh: P;

  /** Sales in the ledger spread over the last 100 days (makes a shop "proven"). */
  async function sold(storeId: string, p: P, size: string, units: number) {
    const v = p.variants.find((x) => x.size === size)!;
    await db.inventoryLog.createMany({ data: [100, 50, 5].map((d, i) => ({ variantId: v.id, storeId, reason: "SALE", delta: -(i ? Math.floor(units / 3) : units - 2 * Math.floor(units / 3)), createdAt: new Date(Date.now() - d * DAY) })) });
  }

  beforeEach(async () => {
    await resetDb();
    wh = (await makeLocation({ code: "WH", kind: "WAREHOUSE" })).id;
    big = (await makeLocation({ code: "BIG" })).id;
    small = (await makeLocation({ code: "SMALL" })).id;
    manager = await makeUser("MANAGER");
    actAs(manager);
    const old = await makeProduct({ stock: { S: 0, M: 0, L: 0 }, at: wh });
    await sold(big, old, "S", 60); await sold(big, old, "M", 150); await sold(big, old, "L", 90);
    await sold(small, old, "S", 15); await sold(small, old, "M", 40); await sold(small, old, "L", 20);
    fresh = await makeProduct({ name: "Fresh Shirt", stock: { S: 40, M: 100, L: 60 }, at: wh });
  });

  const linesOf = (p: AllocationPlan) => p.lines.flatMap((l) => l.cells.map((c, i) => ({ storeId: p.shops[i].storeId, variantId: l.id, quantity: c.send })));
  const draftIt = (p: AllocationPlan, lines = linesOf(p)) => draftAllocationAction({ productId: p.product.id, warehouseId: p.warehouse!.id, stamp: p.stamp, lines });
  const plan = async (opts = {}) => (await allocationPlan(fresh.id, opts))!;

  it("grades the shops and reads the size curve from the ledger", async () => {
    const profile = await salesProfile();
    expect(profile.grades().shops).toMatchObject([{ storeId: big, grade: "A", units: 300 }, { storeId: small, grade: "C", units: 75 }]);
    const p = await plan();
    expect(p.curve).toMatchObject({ basis: "category", units: 375 });
    expect(p.curve.sizes.map((s) => s.size)).toEqual(["S", "M", "L"]);
    expect(p.curve.sizes[1].percent).toBeGreaterThan(p.curve.sizes[2].percent);
  });

  it("drafts one transfer per shop, moves no stock, and has nothing more to send afterwards", async () => {
    expect((await productsToAllocate()).map((p) => p.id)).toEqual([fresh.id]);
    const p = await plan();
    const send = (i: number) => p.lines.reduce((s, l) => s + l.cells[i].send, 0);
    expect(p.shops[0].storeId).toBe(big);
    expect(send(0)).toBeGreaterThan(2 * send(1)); // A against C
    for (const l of p.lines) expect(l.cells.reduce((s, c) => s + c.send, 0)).toBeLessThanOrEqual(Math.floor(l.spare * 0.6));

    const r = await draftIt(p);
    expect(r).toMatchObject({ ok: true, units: send(0) + send(1) });
    const transfers = await db.stockTransfer.findMany({ include: { items: true } });
    expect(transfers).toHaveLength(2);
    expect(transfers.every((t) => t.status === "DRAFT" && t.fromId === wh)).toBe(true);
    expect(await stockAt(wh, fresh.variants[1].id)).toBe(100); // drafts don't move stock
    expect(await db.auditLog.count({ where: { action: "allocation.draft", entityId: fresh.id } })).toBe(1);

    const again = await plan();
    expect(linesOf(again).every((l) => l.quantity === 0)).toBe(true);
    // still nothing once one is on the road
    await db.$transaction((tx) => sendTransfer(tx, manager, transfers[0].id));
    expect(linesOf(await plan()).every((l) => l.quantity === 0)).toBe(true);
  });

  it("a second click, or two people at once, can't draft it twice", async () => {
    const p = await plan();
    const results = await Promise.all([draftIt(p), draftIt(p)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: expect.stringContaining("Refresh") });
    expect(await db.stockTransfer.count()).toBe(2);
  });

  it("takes the buyer's own numbers but never more than the warehouse can spare, all or nothing", async () => {
    const p = await plan();
    const [s, m] = fresh.variants;
    expect(await draftIt(p, [{ storeId: small, variantId: s.id, quantity: 3 }, { storeId: big, variantId: m.id, quantity: 101 }])).toMatchObject({ ok: false, error: expect.stringContaining("White M: 101 planned") });
    expect(await db.stockTransfer.count()).toBe(0);
    expect(await draftIt(p, [{ storeId: small, variantId: s.id, quantity: 3 }])).toMatchObject({ ok: true, units: 3 });
    expect(await db.stockTransfer.findFirstOrThrow({ include: { items: true } })).toMatchObject({ toId: small, items: [{ variantId: s.id, quantity: 3 }] });
  });

  it("refuses another product's sizes, a warehouse as the destination, and an empty plan", async () => {
    const p = await plan(), other = await makeProduct({ stock: { M: 5 }, at: wh });
    expect((await draftIt(p, [{ storeId: big, variantId: other.variants[0].id, quantity: 1 }])).ok).toBe(false);
    expect((await draftIt(p, [{ storeId: wh, variantId: fresh.variants[0].id, quantity: 1 }])).ok).toBe(false);
    expect((await draftIt(p, [])).ok).toBe(false);
  });

  it("needs to work at the warehouse and to be allowed transfers", async () => {
    const p = await plan();
    actAs(await makeUser("MANAGER", { locations: [big] }));
    expect(await draftIt(p)).toMatchObject({ ok: false, error: expect.stringContaining("not assigned") });
    const accountant = await makeUser("MANAGER");
    await db.user.update({ where: { id: accountant.id }, data: { job: "accountant" } }); // purchasing, no transfers
    actAs(accountant);
    expect(await draftIt(p)).toMatchObject({ ok: false, error: expect.stringContaining("Transfers permission") });
    expect(await db.stockTransfer.count()).toBe(0);
  });

  it("drops off the waiting list once a shop has had it", async () => {
    await db.storeStock.create({ data: { storeId: big, variantId: fresh.variants[0].id, quantity: 1 } });
    expect(await productsToAllocate()).toEqual([]);
  });
});
