import { beforeEach, describe, expect, it } from "vitest";
import { setKpiTargetAction } from "@/actions/admin/kpis";
import { db } from "@/lib/db";
import { computeBoard, kpiRows, kpiTargets, snapshotKpis, type Board } from "@/lib/kpis";
import { actAs, makeLocation, makeProduct, makeUser, resetDb } from "../support/db";

type P = Awaited<ReturnType<typeof makeProduct>>;
const NOW = new Date("2026-08-20T11:45:00+05:45"); // a Thursday
const at = (s: string) => new Date(`${s}:00+05:45`);
let p: P, seq = 0;

function order(d: { created: string; sold?: string; phone?: string; online?: boolean; shiftId?: string; status?: "DELIVERED" | "SHIPPED" | "RETURNED" | "RETURNING"; qty?: number; cost?: number | null; district?: string; returnedAt?: string }) {
  const v = p.variants[0], qty = d.qty ?? 1;
  return db.order.create({
    data: {
      email: "x@test.local", phone: d.phone ?? `98${String(++seq).padStart(8, "0")}`, status: d.status ?? "DELIVERED", paymentMethod: "COD", channel: d.online ? "ONLINE" : "STORE", shiftId: d.shiftId,
      subtotal: p.price * qty, total: p.price * qty, shippingMethod: "standard", shippingAddress: { district: d.district ?? "Kathmandu" }, createdAt: at(d.created), soldAt: d.sold ? at(d.sold) : null, returnedAt: d.returnedAt ? at(d.returnedAt) : null,
      items: { create: [{ variantId: v.id, productId: p.id, name: p.name, slug: p.slug, sku: v.sku, color: v.color, size: v.size, image: "", unitPrice: p.price, quantity: qty, unitCost: d.cost === undefined ? p.price / 2 : d.cost }] },
    }, include: { items: true },
  });
}
const now = (b: Board, key: string) => b.series[key].points.at(-1);
const before = (b: Board, key: string) => b.series[key].points.at(-2);

describe("company KPIs", () => {
  let owner: Awaited<ReturnType<typeof makeUser>>, ktm: { id: string }, pkr: { id: string };
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN", { name: "Owner" });
    ktm = await makeLocation({ code: "KTM" }); pkr = await makeLocation({ code: "PKR" });
    p = await makeProduct({ price: 1000, cost: 500 });
  });
  const shift = (storeId: string, difference: number, day: string) => db.shift.create({ data: { storeId, cashierId: owner.id, openingFloat: 0, status: "CLOSED", openedAt: at(`${day}T10:00`), closedAt: at(`${day}T19:00`), difference } });

  it("an empty company has nothing to judge, not a row of zeros", async () => {
    const b = await computeBoard("month", NOW);
    const rows = kpiRows(b, await kpiTargets(), 11, { see: () => true });
    expect(b.periods.map((x) => x.key)).toEqual(expect.arrayContaining(["2025-09", "2026-08"]));
    expect(rows).toHaveLength(20);
    expect(rows.filter((r) => r.status !== "none").map((r) => r.def.key)).toEqual(["dead_stock"]); // the one product is in stock, so that much is known
  });

  it("delivery: promised days skip Saturday, a parcel past its day is late, one with time left isn't counted", async () => {
    await db.deliveryRate.upsert({ where: { district: "Kathmandu" }, update: { etaMinDays: 1, etaMaxDays: 2 }, create: { district: "Kathmandu", province: "Bagmati", zone: "valley", fee: 0, etaMinDays: 1, etaMaxDays: 2 } });
    await order({ online: true, created: "2026-08-06T12:00", sold: "2026-08-09T23:30" }); // Thursday + 2 days = Sunday: on time
    await order({ online: true, created: "2026-08-06T12:00", sold: "2026-08-10T00:15" }); // Monday: late
    await order({ online: true, created: "2026-08-06T12:00", status: "SHIPPED" }); // still out: late
    await order({ online: true, created: "2026-08-20T09:00", status: "SHIPPED" }); // has until Sunday
    const back = await order({ online: true, created: "2026-08-06T12:00", status: "RETURNING" }); // refused: its own KPI
    await db.returnToOrigin.create({ data: { orderId: back.id, reason: "CUSTOMER_REFUSED", carrier: "Test", startedById: owner.id, startedAt: at("2026-08-08T12:00") } });
    const b = await computeBoard("month", NOW);
    expect(now(b, "on_time")).toEqual({ num: 1, den: 3 });
    expect(now(b, "refused")).toEqual({ num: 1, den: 3 });
    expect(now(b, "districts")).toEqual({ num: 1, den: 1 });
  });

  it("months turn at midnight in Nepal, and returns count once whether at a till or whole", async () => {
    await order({ created: "2026-07-31T23:50", sold: "2026-07-31T23:50", qty: 3 });
    const a = await order({ created: "2026-08-01T00:10", sold: "2026-08-01T00:10", qty: 4 });
    await db.return.create({ data: { orderId: a.id, processedById: owner.id, reason: "Size", refundMethod: "CASH", refundAmount: 0, createdAt: at("2026-08-02T12:00"), items: { create: [{ orderItemId: a.items[0].id, quantity: 1, condition: "RESELLABLE", amount: 0 }] } } });
    await db.order.update({ where: { id: a.id }, data: { status: "RETURNED", returnedAt: at("2026-08-03T12:00") } }); // the other 3
    const b = await computeBoard("month", NOW);
    expect(before(b, "returns")).toEqual({ num: 0, den: 3 });
    expect(now(b, "returns")).toEqual({ num: 4, den: 4 });
  });

  it("customers who come back: six months to do it, followed by mobile number", async () => {
    await order({ created: "2026-02-10T12:00", phone: "9841111111" }); await order({ created: "2026-05-01T12:00", phone: "+977 9841111111" }); // came back
    await order({ created: "2026-02-10T12:00", phone: "9842222222" }); await order({ created: "2026-08-19T12:00", phone: "9842222222" }); // too late
    await order({ created: "2026-07-10T12:00", phone: "9843333333" }); // too new to judge
    expect(now(await computeBoard("month", NOW), "repeat")).toEqual({ num: 1, den: 2 });
  });

  it("shop control: cash, day locks and mobiles, split by shop and adding up to the company", async () => {
    const s1 = await shift(ktm.id, 0, "2026-08-10"), s2 = await shift(pkr.id, -500, "2026-08-10");
    await order({ created: "2026-08-10T12:00", shiftId: s1.id }); await order({ created: "2026-08-10T12:00", shiftId: s2.id, phone: "" });
    await db.dayClose.create({ data: { storeId: ktm.id, date: "2026-08-10", summary: {}, lockedById: owner.id, lockedAt: at("2026-08-11T09:00") } });
    await db.dayClose.create({ data: { storeId: pkr.id, date: "2026-08-10", summary: {}, lockedById: owner.id, lockedAt: at("2026-08-12T09:00") } }); // a day late
    const s3 = await shift(ktm.id, 0, "2026-08-19"); await order({ created: "2026-08-19T12:00", shiftId: s3.id }); // has until tonight
    const b = await computeBoard("month", NOW);
    expect(now(b, "cash")).toEqual({ num: 1, den: 3 });
    expect(b.series.cash.shops![pkr.id].at(-1)).toEqual({ num: 1, den: 1 });
    expect(now(b, "locked")).toEqual({ num: 1, den: 2 });
    expect(now(b, "mobile")).toEqual({ num: 2, den: 3 });
    const shop = kpiRows(b, await kpiTargets(), 11, { shopId: pkr.id, see: () => true });
    expect(shop.every((r) => r.def.byShop)).toBe(true);
  });

  it("sales target: only the days gone count, week or month", async () => {
    await db.shopBudget.create({ data: { storeId: ktm.id, month: "2026-08", sales: 3100_000, updatedById: owner.id } as never });
    const week = await computeBoard("week", NOW), month = await computeBoard("month", NOW);
    expect(now(week, "sales_target")!.den / 100_000).toBeCloseTo(4 + 11.75 / 24, 2); // Sunday to Thursday 11:45
    expect(now(month, "sales_target")!.den / 100_000).toBeCloseTo(19 + 11.75 / 24, 2);
  });

  it("stock count: over and short both count; care: answered late or not at all is late", async () => {
    const [m, l] = (await makeProduct({ stock: { M: 1, L: 1 } })).variants;
    await db.stockCount.create({ data: { storeId: ktm.id, scopeLabel: "All", createdById: owner.id, status: "APPROVED", approvedAt: at("2026-08-10T12:00"), lines: { create: [{ variantId: m.id, systemAt: 50, counted: 48 }, { variantId: l.id, systemAt: 50, counted: 51 }] } } });
    const c = { channel: "SHOP" as const, category: "SERVICE" as const, subject: "x", name: "Maya", phone: "9841234567", createdAt: at("2026-08-10T10:00"), lastCustomerAt: at("2026-08-10T10:00") };
    await db.careCase.create({ data: { ...c, token: "a", firstReplyAt: at("2026-08-10T11:00"), rating: 5, ratedAt: at("2026-08-11T11:00"), status: "RESOLVED", resolvedAt: at("2026-08-10T11:00") } as never });
    await db.careCase.create({ data: { ...c, token: "b" } as never });
    await db.careCase.create({ data: { ...c, token: "c", createdAt: at("2026-08-20T11:00") } as never }); // still has time
    const b = await computeBoard("month", NOW);
    expect(now(b, "accuracy")).toEqual({ num: 97, den: 100 });
    expect(now(b, "care_time")).toEqual({ num: 1, den: 2 });
    expect(now(b, "csat")).toEqual({ num: 5, den: 1 });
  });

  it("margin matches the P&L, and goods without a cost stop it being called good", async () => {
    await order({ created: "2026-07-10T12:00", sold: "2026-07-10T12:00" });
    await order({ created: "2026-08-10T12:00", sold: "2026-08-10T12:00", cost: null });
    const b = await computeBoard("month", NOW), rows = (i: number) => kpiRows(b, new Map(), i, { see: () => true }).find((r) => r.def.key === "margin")!;
    expect(rows(10)).toMatchObject({ status: "good", point: { num: p.price / 2, den: p.price } });
    expect(rows(11).status).toBe("none");
    expect(rows(11).point!.warn).toMatch(/^1 unit sold has no purchase cost/);
    // profit: the running month isn't judged, the last finished one is shown
    expect(kpiRows(b, new Map(), 11, { see: () => true }).find((r) => r.def.key === "net_profit")!.period.key).toBe("2026-07");
  });

  it("the daily photo gives stock figures a history, and running it twice keeps one", async () => {
    await order({ created: "2026-07-20T12:00", sold: "2026-07-20T12:00" });
    await snapshotKpis(at("2026-07-30T06:00")); await snapshotKpis(at("2026-07-30T07:00"));
    expect(await db.kpiSnapshot.count()).toBe(3);
    const b = await computeBoard("month", NOW);
    expect(before(b, "in_stock")).toEqual({ num: 1, den: 1 });
    expect(b.series.in_stock.points.at(-3)).toBeNull();
  });

  it("only the owner sets a target; it's checked, used at once, on record and can be undone", async () => {
    actAs(await makeUser("MANAGER"));
    expect(await setKpiTargetAction("cash", 5)).toMatchObject({ ok: false, error: "Only the owner can change a target." });
    actAs(owner);
    expect((await setKpiTargetAction("csat", 9)).ok).toBe(false);
    expect((await setKpiTargetAction("cash", NaN)).ok).toBe(false);
    expect((await setKpiTargetAction("nope", 5)).ok).toBe(false);
    expect(await setKpiTargetAction("cash", 5)).toEqual({ ok: true });
    expect((await kpiTargets()).get("cash")).toMatchObject({ target: 0.05, byName: "Owner" });
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "kpi.target" } })).summary).toBe("KPI target, Shifts with a cash difference: 2% or less → 5% or less");
    expect(await setKpiTargetAction("cash", null)).toEqual({ ok: true });
    expect((await kpiTargets()).size).toBe(0);
  });
});
