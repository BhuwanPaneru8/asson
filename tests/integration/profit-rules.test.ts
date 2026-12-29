import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { store } from "@/lib/config";
import { adjustStock } from "@/actions/admin/catalog";
import { recordCodRemittance } from "@/actions/admin/orders";
import { recordClaimAction } from "@/actions/admin/deliveries";
import { recordSupplierBill } from "@/actions/admin/payables";
import { purchaseRegister } from "@/lib/accounting";
import { approveCount } from "@/lib/counts";
import { takeOut } from "@/lib/damage";
import { deliveriesDesk, receiveReturn, reportLost } from "@/lib/deliveries";
import { monthBounds, NO_WHOLESALE, onTheWay, profitAndLoss } from "@/lib/finance";
import { yearPack } from "@/lib/fiscal-year";
import { closeMonth, closedBooks, monthPl, reopenMonth } from "@/lib/month-close";
import { transitionOrder } from "@/lib/orders";
import { voidBill } from "@/lib/payables";
import { ktmDate } from "@/lib/pos";
import { netSalesAt, shopPl } from "@/lib/shop-pl";
import { zeroVariant } from "@/lib/stock";
import { marginPct } from "@/lib/markdowns";
import { actAs, makeLocation, makeProduct, makeUser, resetDb } from "../support/db";

// The ten profit rules the owner approved (docs/Architecture.md, "Profit rules"). Each case is one the finance
// review reproduced as wrong. Every check also proves the shops add up to the company.

type U = Awaited<ReturnType<typeof makeUser>>;
type L = Awaited<ReturnType<typeof makeLocation>>;
type Status = "PENDING" | "CONFIRMED" | "SHIPPED" | "RETURNING" | "DELIVERED" | "RETURN_REQUESTED" | "RETURNED" | "CANCELLED";
/** the config is read-only for the app; the tests switch the VAT date on and off */
const cfg = store as { vatRegisteredFrom: string | null };
const rs = (n: number) => Math.round(n * 100);
const at = (d: string) => new Date(`${d}T12:00:00+05:45`);
const now = ktmDate().slice(0, 7);
const tx = <T,>(f: (t: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<T>) => db.$transaction(f);

describe("profit rules", () => {
  let owner: U, wh: L, shop: L, p: Awaited<ReturnType<typeof makeProduct>>;
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN", { name: "Owner" });
    wh = await makeLocation({ code: "WH", name: "Warehouse", kind: "WAREHOUSE" });
    shop = await makeLocation({ code: "KTM", name: "Kathmandu shop" });
    p = await makeProduct({ price: 1130, cost: 600, stock: { M: 50 }, at: wh.id });
    actAs(owner);
  });
  afterEach(() => { cfg.vatRegisteredFrom = null; });
  const v = () => p.variants[0];

  const order = async (o: { status?: Status; qty?: number; placed?: string; sold?: string; returned?: string; discount?: number; shipping?: number; from?: [L, number][]; channel?: "STORE" | "ONLINE"; method?: "COD" | "ONLINE"; carrier?: string; paid?: boolean } = {}) => {
    const qty = o.qty ?? 1, subtotal = p.price * qty, discount = o.discount ?? 0, ship = o.shipping ?? 0;
    const x = await db.order.create({ data: {
      email: "m@test.local", phone: "9800000000", status: o.status ?? "DELIVERED", paymentMethod: o.method ?? "COD", paymentStatus: o.paid ? "PAID" : "PENDING", channel: o.channel ?? "ONLINE", carrier: o.carrier ?? null,
      subtotal, discount, shippingFee: ship, total: subtotal - discount + ship, shippingMethod: "standard", shippingAddress: { fullName: "Maya" },
      ...(o.placed ? { createdAt: at(o.placed), updatedAt: at(o.placed) } : {}), ...(o.sold ? { soldAt: at(o.sold) } : {}), ...(o.returned ? { returnedAt: at(o.returned) } : {}),
      items: { create: { variantId: v().id, productId: p.id, name: p.name, slug: p.slug, sku: v().sku, color: "White", size: "M", image: "", unitPrice: p.price, quantity: qty, unitCost: rs(600) } },
    }, include: { items: true } });
    for (const [s, quantity] of o.from ?? [[wh, qty] as [L, number]]) await db.orderAllocation.create({ data: { orderId: x.id, orderItemId: x.items[0].id, variantId: v().id, storeId: s.id, quantity } });
    return x;
  };
  /** the month's P&L, after checking that the shops, HQ and anything unlinked add up to it to the paisa */
  const month = async (m = now) => {
    const { start, end, next } = monthBounds(m);
    const pl = await profitAndLoss(start, end, `${m}-01`, `${next}-01`);
    const s = await shopPl(m);
    const all = [...s.rows, s.hq!, ...(s.unlinked ? [s.unlinked] : [])];
    const sum = (k: "netSales" | "cogs" | "losses" | "profit") => all.reduce((a, r) => a + r[k], 0);
    expect({ netSales: sum("netSales"), cogs: sum("cogs"), losses: sum("losses"), profit: sum("profit") }).toEqual({ netSales: pl.netSales, cogs: pl.cogs, losses: pl.stockLosses, profit: pl.netProfit });
    return { ...pl, shops: s };
  };

  describe("1 and 2: VAT", () => {
    it("without a confirmed date nothing changes; with it, sales, discounts, refunds and delivery lose their VAT", async () => {
      const o = await order({ qty: 2, discount: rs(226), shipping: rs(113), sold: "2026-10-05" });
      await db.return.create({ data: { orderId: o.id, processedById: owner.id, reason: "size", refundMethod: "CASH", refundAmount: rs(1017), createdAt: at("2026-10-07"), items: { create: { orderItemId: o.items[0].id, quantity: 1, condition: "RESELLABLE", amount: rs(1017) } } } });
      expect(await month("2026-10")).toMatchObject({ gross: rs(2260), discounts: rs(226), refunds: rs(1017), netSales: rs(1017), deliveryIncome: rs(113), vatCollected: null, grossProfit: rs(417) });
      cfg.vatRegisteredFrom = "2026-10-01";
      // the approved table: Rs 1,130 with goods costing Rs 600 makes 400, not 530 (here after a 10% discount: 300)
      const pl = await month("2026-10");
      expect(pl).toMatchObject({ gross: rs(2000), discounts: rs(200), refunds: rs(900), netSales: rs(900), deliveryIncome: rs(100), vatCollected: rs(130), grossProfit: rs(300) });
      expect(pl.products[0]).toMatchObject({ revenue: rs(1800), cost: rs(1200) });
      expect(pl.shops.unlinked).toBeNull();
      expect(marginPct(rs(1130), rs(600))).toBe(40);
    });

    it("the sale's own day decides, also for its return later", async () => {
      cfg.vatRegisteredFrom = "2026-10-10";
      const before = await order({ sold: "2026-10-09" });
      await order({ sold: "2026-10-10" });
      expect(await month("2026-10")).toMatchObject({ gross: rs(2130), vatCollected: rs(130) });
      await db.return.create({ data: { orderId: before.id, processedById: owner.id, reason: "size", refundMethod: "CASH", refundAmount: rs(1130), createdAt: at("2026-11-02"), items: { create: { orderItemId: before.items[0].id, quantity: 1, condition: "RESELLABLE", amount: rs(1130) } } } });
      expect(await month("2026-11")).toMatchObject({ refunds: rs(1130), netSales: -rs(1130), vatCollected: 0 });
    });

    it("odd amounts split over many shops leave no row made of rounding", async () => {
      cfg.vatRegisteredFrom = "2026-10-01";
      p.price = 99_999;
      const shops = await Promise.all(["A", "B", "C", "D"].map((code) => makeLocation({ code })));
      for (const s of shops) for (const qty of [1, 3]) await order({ qty: qty + 1, discount: 3_333, sold: "2026-10-05", from: [[s, qty], [wh, 1]] });
      expect((await month("2026-10")).shops.unlinked).toBeNull();
    });
  });

  describe("3 and 4: the right day", () => {
    it("an order counts when it's delivered, not when it's placed, and is on the way until then", async () => {
      const o = await order({ status: "SHIPPED", placed: "2026-10-28", shipping: rs(100) });
      expect((await month("2026-10")).orders).toBe(0);
      expect(await onTheWay()).toEqual({ orders: 1, total: rs(1230) });
      await transitionOrder({ orderId: o.id, to: "DELIVERED", actor: "courier" });
      expect((await month("2026-10")).netSales).toBe(0);
      expect(await month()).toMatchObject({ orders: 1, netSales: rs(1130), deliveryIncome: rs(100), cogs: rs(600) });
      expect((await onTheWay()).orders).toBe(0);
      expect((await netSalesAt(monthBounds(now).start, new Date(Date.now() + 1000), [wh.id])).get(wh.id)).toBe(rs(1130));
    });

    it("a cancelled order never counts; an undelivered one coming back isn't on the way", async () => {
      await order({ status: "CANCELLED" }); await order({ status: "RETURNING" });
      expect((await month()).orders).toBe(0);
      expect((await onTheWay()).orders).toBe(0);
    });

    it("editing an order later doesn't move its sale or its return", async () => {
      const o = await order({ status: "RETURNED", placed: "2026-10-01", sold: "2026-10-05", returned: "2026-10-12" });
      const was = await month("2026-10");
      expect(was).toMatchObject({ gross: rs(1130), refunds: rs(1130), netSales: 0, cogs: 0 });
      await db.order.update({ where: { id: o.id }, data: { customerNote: "edited", updatedAt: at("2026-11-20") } });
      await db.order.update({ where: { id: o.id }, data: { soldAt: at("2026-11-20"), returnedAt: null } }); // even on purpose
      expect(await month("2026-10")).toEqual(was);
      expect((await month("2026-11")).refunds).toBe(0);
    });

    it("a refused return keeps the original sale day", async () => {
      const o = await order({ status: "RETURN_REQUESTED", placed: "2026-10-01", sold: "2026-10-05" });
      await transitionOrder({ orderId: o.id, to: "DELIVERED", actor: "desk" });
      expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).soldAt).toEqual(at("2026-10-05"));
    });
  });

  it("5: a part return, then the rest, counts both, in the shops too", async () => {
    const o = await order({ qty: 3, discount: rs(339), from: [[wh, 2], [shop, 1]] }); // Rs 3,051 paid for the goods
    await db.return.create({ data: { orderId: o.id, processedById: owner.id, reason: "size", refundMethod: "CASH", refundAmount: rs(1017), items: { create: { orderItemId: o.items[0].id, quantity: 1, condition: "DAMAGED", amount: rs(1017) } } } });
    expect(await month()).toMatchObject({ refunds: rs(1017), netSales: rs(2034), cogs: rs(1800) });
    await transitionOrder({ orderId: o.id, to: "RETURN_REQUESTED", actor: "customer" });
    await transitionOrder({ orderId: o.id, to: "RETURNED", actor: "desk" });
    // everything given back; two units on the shelf again, the damaged one stays a cost
    const pl = await month();
    expect(pl).toMatchObject({ refunds: rs(3051), netSales: 0, cogs: rs(600) });
    expect(pl.shops.rows.find((r) => r.storeId === shop.id)).toMatchObject({ netSales: 0, cogs: rs(200) });
  });

  it("a delivery charge given back because we were at fault reduces delivery income", async () => {
    const o = await order({ status: "RETURNED", shipping: rs(150), method: "ONLINE", paid: true });
    await db.refund.create({ data: { orderId: o.id, amount: rs(1280), deliveryAmount: rs(150), method: "BANK", reference: "NIC 1", recordedById: owner.id, approvedById: owner.id } });
    expect(await month()).toMatchObject({ netSales: 0, deliveryIncome: 0, netProfit: 0 });
  });

  describe("7: lost stock", () => {
    it("missing at a count, found damaged, retired: a cost at once; repaired or found: given back", async () => {
      const line = async (counted: number, systemAt: number) => {
        const c = await db.stockCount.create({ data: { storeId: wh.id, status: "SUBMITTED", scopeLabel: "All", createdById: owner.id, lines: { create: { variantId: v().id, counted, systemAt } } } });
        await tx((t) => approveCount(t, owner, c.id));
      };
      await line(47, 50); // 3 missing
      expect(await month()).toMatchObject({ stockLost: rs(1800), grossProfit: 0, netProfit: -rs(1800) });
      await line(48, 47); // one turns up
      expect((await adjustStock(v().id, -2, "DAMAGED", undefined, wh.id)).ok).toBe(true);
      expect((await month()).stockLost).toBe(rs(600 * 4));
      // writing damaged goods off costs nothing more: they were already lost. Repairing one gives it back.
      await tx((t) => takeOut(t, owner, { storeId: wh.id, variantId: v().id, quantity: 1, kind: "WRITTEN_OFF", note: "thrown away" }));
      expect((await month()).stockLost).toBe(rs(600 * 4));
      await tx((t) => takeOut(t, owner, { storeId: wh.id, variantId: v().id, quantity: 1, kind: "REPAIRED" }));
      expect((await month()).stockLost).toBe(rs(600 * 3));
      // a wrong receipt undone isn't a loss; a "count correction" is
      await adjustStock(v().id, 5, "RECEIVED", undefined, wh.id);
      expect((await month()).stockLost).toBe(rs(600 * 3)); // stock received isn't a gain either
      await adjustStock(v().id, -5, "RECEIVED", "Entered by mistake", wh.id);
      expect((await month()).stockLost).toBe(rs(600 * 3));
      await tx((t) => zeroVariant(t, v().id, owner.id, "Size removed")); // 47 left
      expect((await month()).stockLost).toBe(rs(600 * 50));
    });

    it("a unit sold and returned damaged is counted once", async () => {
      const o = await order();
      await db.return.create({ data: { orderId: o.id, processedById: owner.id, reason: "torn", refundMethod: "CASH", refundAmount: rs(1130), items: { create: { orderItemId: o.items[0].id, quantity: 1, condition: "DAMAGED", amount: rs(1130) } } } });
      expect(await month()).toMatchObject({ netSales: 0, cogs: rs(600), stockLost: 0, netProfit: -rs(600) });
    });

    it("the loss keeps the cost of its day", async () => {
      await adjustStock(v().id, -1, "MANUAL_ADJUST", undefined, wh.id);
      await db.variant.update({ where: { id: v().id }, data: { costPrice: rs(900) } });
      expect((await month()).stockLost).toBe(rs(600));
    });

    it("a parcel lost by the courier costs its goods until they pay; the claim is settled once", async () => {
      const o = await order({ status: "SHIPPED", carrier: "Pathao", qty: 3, from: [[wh, 2], [shop, 1]] });
      await tx((t) => reportLost(t, owner, { orderId: o.id, note: "ref 881" }));
      const pl = await month();
      expect(pl).toMatchObject({ netSales: 0, cogs: 0, stockLost: rs(1800), netProfit: -rs(1800) });
      expect(pl.shops.rows.map((r) => [r.name, r.losses])).toEqual(expect.arrayContaining([["Warehouse", rs(1200)], ["Kathmandu shop", rs(600)]]));
      expect((await deliveriesDesk({ all: true })).owed).toMatchObject([{ claim: rs(3390) }]);
      expect((await recordClaimAction({ orderId: o.id, amount: rs(9999), reference: "NIC 1" })).ok).toBe(false); // more than its worth
      expect((await recordClaimAction({ orderId: o.id, amount: rs(1500), reference: "" })).ok).toBe(false);
      const both = await Promise.all(["NIC 1", "NIC 2"].map((reference) => recordClaimAction({ orderId: o.id, amount: rs(1500), reference })));
      expect(both.filter((r) => r.ok)).toHaveLength(1);
      expect(await month()).toMatchObject({ stockLost: rs(1800), courierClaims: rs(1500), stockLosses: rs(300), netProfit: -rs(300) });
      expect((await deliveriesDesk({ all: true })).owed).toEqual([]);
      actAs(await makeUser("STAFF"));
      await expect(recordClaimAction({ orderId: o.id, amount: 0, reference: "refused" })).rejects.toThrow();
    });
  });

  it("8: return fees, a parcel back damaged, and what a courier pays short are costs, none of them twice", async () => {
    const back = await order({ status: "SHIPPED", carrier: "Pathao" });
    await tx((t) => receiveReturn(t, owner, { order: String(back.number), storeId: wh.id, damaged: true, courierCharge: rs(80) }));
    expect(await month()).toMatchObject({ stockLost: rs(600), totalExpenses: rs(80) });
    const a = await order({ method: "COD", carrier: "Pathao" }), b = await order({ method: "COD", carrier: "Pathao" });
    const pay = (received: number, alreadyCounted: number, orderIds: string[]) => recordCodRemittance({ carrier: "Pathao", reference: "ST-1", received: rs(received), alreadyCounted: rs(alreadyCounted), orderIds });
    // Rs 200 short, Rs 80 of it the return fee already recorded with the parcel
    expect((await pay(930, 250, [a.id])).ok).toBe(false);
    expect((await pay(1130, 10, [a.id])).ok).toBe(false);
    expect((await pay(930, 80, [a.id])).ok).toBe(true);
    expect((await pay(1130, 0, [b.id])).ok).toBe(true);
    const pl = await month();
    expect(pl.expenses).toEqual([{ category: "DELIVERY", label: expect.any(String), amount: rs(200) }]);
    expect(pl.autoCosts.map((c) => [c.key, c.amount])).toEqual([["returnFees", rs(80)], ["shortPayments", rs(120)]]);
  });

  it("9: a service bill is a cost once, in its month, for its location; goods bills aren't", async () => {
    const today = ktmDate();
    const s = await db.supplier.create({ data: { name: "Landlord", pan: "301234567" } });
    const bill = (x: object) => recordSupplierBill({ supplierId: s.id, reference: `INV-${Math.random()}`, billDate: today, amount: 11300, vatAmount: 1300, ...x });
    expect((await bill({})).ok).toBe(true); // goods
    expect((await month()).totalExpenses).toBe(0);
    expect((await bill({ expenseCategory: "RENT", storeId: shop.id })).ok).toBe(true);
    expect((await bill({ expenseCategory: "SALARIES" })).ok).toBe(false);
    let pl = await month();
    expect(pl.expenses).toMatchObject([{ category: "RENT", amount: rs(11300) }]); // VAT not claimable while unregistered
    expect(pl.shops.rows.find((r) => r.storeId === shop.id)!.rent).toBe(rs(11300));
    expect(await db.expense.count()).toBe(0); // nothing typed or posted twice
    expect((await purchaseRegister({ from: today, to: today })).map((r) => r.kind).sort()).toEqual(["Goods", "Rent"]);
    cfg.vatRegisteredFrom = "2020-01-01";
    expect((await month()).totalExpenses).toBe(rs(10000));
    await db.supplier.update({ where: { id: s.id }, data: { pan: null } }); // no PAN, no claim
    expect((await month()).totalExpenses).toBe(rs(11300));
    // a purchase order means goods: the database refuses both
    const po = await db.purchaseOrder.create({ data: { supplierId: s.id, createdById: owner.id } });
    expect(await bill({ expenseCategory: "RENT", purchaseOrderId: po.id })).toMatchObject({ ok: false, error: expect.stringMatching(/for goods/) });
    const rent = await db.supplierBill.findFirstOrThrow({ where: { expenseCategory: "RENT" } });
    await expect(db.supplierBill.update({ where: { id: rent.id }, data: { purchaseOrderId: po.id } })).rejects.toThrow(/goods_or_service/);
    await tx((t) => voidBill(t, owner, rent.id, "wrong"));
    pl = await month();
    expect(pl.totalExpenses).toBe(0);
  });

  describe("10: a closed month is frozen", () => {
    const close = (m: string) => tx((t) => closeMonth(t, owner, m, { acceptWarnings: true }));
    it("reports read what was saved, whatever changes afterwards; reopening works it out again", async () => {
      const o = await order({ sold: "2026-10-05", shipping: rs(100) });
      await db.expense.create({ data: { date: "2026-10-03", category: "RENT", amount: rs(50), storeId: shop.id, description: "Rent", createdById: owner.id } });
      const pl = (await monthPl("2026-10")).pl, shops = await shopPl("2026-10");
      await close("2026-10");
      // the kinds of change that used to move it: the cost on a line, the VAT date, a rule in the code
      await db.orderItem.updateMany({ where: { orderId: o.id }, data: { unitCost: rs(1) } });
      cfg.vatRegisteredFrom = "2026-01-01";
      expect(await monthPl("2026-10")).toEqual({ pl, frozen: true, old: null });
      expect(await shopPl("2026-10")).toEqual({ ...shops, frozen: true });
      expect((await shopPl("2026-10", { storeIds: [shop.id] })).rows.map((r) => r.storeId)).toEqual([shop.id]);
      await db.fiscalYearClose.create({ data: { label: "2083/84", from: "2026-07-17", to: "2027-07-16", createdById: owner.id } });
      expect((await yearPack("2083/84")).monthly.find((m) => m.label === "2026-10")!.pl).toMatchObject({ netProfit: pl.netProfit, oldRules: false });
      // a return that comes in now is this month's
      await transitionOrder({ orderId: o.id, to: "RETURN_REQUESTED", actor: "customer" });
      await transitionOrder({ orderId: o.id, to: "RETURNED", actor: "desk" });
      expect((await monthPl("2026-10")).pl.refunds).toBe(0);
      expect((await monthPl(now)).pl.refunds).toBeGreaterThan(0);
      await tx((t) => reopenMonth(t, owner, "2026-10", "cost was wrong"));
      expect((await monthPl("2026-10"))).toMatchObject({ frozen: false, pl: { cogs: rs(1) } });
    });

    it("a till sale that arrives from an offline till after the close counts now", async () => {
      await close("2026-10");
      const late = await order({ channel: "STORE", placed: "2026-10-31" });
      const { soldAt } = await db.order.findUniqueOrThrow({ where: { id: late.id } });
      expect(ktmDate(soldAt!)).toBe(ktmDate());
      expect((await month()).netSales).toBe(rs(1130));
    });

    it("a month closed before the rules keeps its saved figures, marked old", async () => {
      await order({ sold: "2026-10-05" });
      await db.monthClose.create({ data: { month: "2026-10", closedAt: new Date(), closedById: owner.id, closedByName: "Owner", snapshot: { checklist: [{ key: "costless", label: "x", count: 4 }], pl: { netSales: 5000, cogs: 2000, grossProfit: 3000, expenses: 700, netProfit: 2450, orders: 3 } } } });
      const old = { netSales: 5000, cogs: 2000, grossProfit: 3000, deliveryIncome: 150, totalExpenses: 700, netProfit: 2450, orders: 3, unitsWithoutCost: 4, wholesale: NO_WHOLESALE, totalProfit: 2450 };
      expect(await closedBooks("2026-10")).toEqual({ pl: null, shops: null, old });
      expect((await monthPl("2026-10")).old).toEqual(old);
      await db.fiscalYearClose.create({ data: { label: "2083/84", from: "2026-07-17", to: "2027-07-16", createdById: owner.id } });
      await order({ placed: "2026-10-30", sold: "2026-11-02", shipping: rs(100) }); // in both: October's old figures counted it when placed
      const pack = await yearPack("2083/84");
      expect(pack.countedTwice).toEqual({ orders: 1, sales: rs(1130) });
      expect(pack.monthly.find((m) => m.label === "2026-10")!.pl).toMatchObject({ ...old, oldRules: true });
      expect(pack.total.netProfit).toBe(2450 + rs(630));
    });
  });
});
