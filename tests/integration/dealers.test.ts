import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { store } from "@/lib/config";
import { createPosSale, openShift } from "@/actions/pos";
import { approveWholesaleOrder, dispatchWholesaleOrder, placeWholesaleOrder, recordDealerPayment, saveDealerDetails, saveDealerPrice, saveDealerPriceList, saveDealerTerms, searchDealerItems, voidDealerPayment } from "@/actions/admin/dealers";
import { accountingSummary, salesRegister, splitVat } from "@/lib/accounting";
import { attention } from "@/lib/attention";
import { creditPosition, dealerStatement, receivables, receivablesTotals } from "@/lib/dealers";
import { monthBounds, profitAndLoss } from "@/lib/finance";
import { invoiceView, invoicingStart } from "@/lib/invoices";
import { yearPack } from "@/lib/fiscal-year";
import { closeMonth, monthPl } from "@/lib/month-close";
import { ktmDate } from "@/lib/pos";
import { shopPl } from "@/lib/shop-pl";
import { computeVat } from "@/lib/vat";
import { cancelOrder, dispatchOrder, placeOrder, recordPayment, voidPayment } from "@/lib/wholesale";
import { actAs, makeLocation, makeProduct, makeUser, resetDb, stockAt } from "../support/db";

const today = ktmDate();
const uuid = () => crypto.randomUUID();
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
type User = Awaited<ReturnType<typeof makeUser>>;
type P = Awaited<ReturnType<typeof makeProduct>>;
let owner: User, manager: User, shop: Awaited<ReturnType<typeof makeLocation>>, pan = 300_000_000;

/** A dealer with a limit in rupees */
const makeDealer = (limit: number, o: { terms?: number; priceListId?: string; active?: boolean } = {}) =>
  db.dealer.create({ data: { businessName: `Dealer ${++pan}`, pan: String(pan), district: "Kaski", address: "Lakeside", contactName: "Maya", phone: "9800000001", creditLimit: limit * 100, paymentTermsDays: o.terms ?? 30, priceListId: o.priceListId, active: o.active ?? true, createdById: owner.id } });
const place = (dealerId: string, p: P, quantity: number, by = manager) =>
  db.$transaction((tx) => placeOrder(tx, by, { clientRef: uuid(), dealerId, lines: [{ variantId: p.variants[0].id, quantity }], expectedTotal: p.price * quantity }));
const send = (orderId: string, now = new Date(), storeId = shop.id, by = manager) => db.$transaction((tx) => dispatchOrder(tx, by, { orderId, storeId }, now));
const pay = (dealerId: string, rupees: number, receivedAt = today) =>
  db.$transaction((tx) => recordPayment(tx, owner, { clientRef: uuid(), dealerId, amount: rupees * 100, method: "BANK", reference: "T1", receivedAt }));
/** What must always hold: paid = live allocations, and each payment = allocated + unused */
async function balanced(dealerId: string) {
  const orders = await db.wholesaleOrder.findMany({ where: { dealerId }, include: { allocations: { where: { payment: { voidedAt: null } } } } });
  for (const o of orders) expect(o.paid).toBe(o.allocations.reduce((s, a) => s + a.amount, 0));
  const pays = await db.dealerPayment.findMany({ where: { dealerId, voidedAt: null }, include: { allocations: true } });
  for (const p of pays) expect(p.amount).toBe(p.unallocated + p.allocations.reduce((s, a) => s + a.amount, 0));
  const [s, c] = [await dealerStatement(dealerId), await creditPosition(db, dealerId)];
  expect(s.balance).toBe(c.owed - c.credit);
  expect(s.age.total).toBe(c.owed);
}

beforeEach(async () => {
  await resetDb();
  owner = await makeUser("ADMIN"); manager = await makeUser("MANAGER");
  shop = await makeLocation({ code: "FLAGSHIP" });
});

describe("credit limit", () => {
  it("concurrent orders can't both use the last of the limit", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 100 } });
    const d = await makeDealer(5000);
    const orders = await Promise.all(Array.from({ length: 8 }, () => place(d.id, p, 2))); // Rs. 2,000 each: two fit
    expect(orders.filter((o) => o.status === "CONFIRMED")).toHaveLength(2);
    expect(orders.filter((o) => o.status === "PENDING_APPROVAL")).toHaveLength(6);
    expect((await creditPosition(db, d.id)).exposure).toBe(400_000);
  });

  it("exactly the limit is allowed, one more piece waits; other dealers aren't affected", async () => {
    const p = await makeProduct({ price: 1000 });
    const [a, b] = [await makeDealer(3000), await makeDealer(3000)];
    expect((await place(a.id, p, 3)).status).toBe("CONFIRMED");
    expect((await place(a.id, p, 1)).status).toBe("PENDING_APPROVAL");
    expect((await place(b.id, p, 3)).status).toBe("CONFIRMED");
  });

  it("a new dealer has no credit; a waiting order can't be sent until the owner approves it", async () => {
    const p = await makeProduct({ price: 1000 });
    actAs(manager);
    const saved = await saveDealerDetails(null, { businessName: "Pokhara Style", pan: "301234567", district: "Kaski", address: "Lakeside", contactName: "Maya", phone: "9800000001" });
    if (!saved.ok) throw new Error(saved.error);
    const o = await place(saved.id, p, 2);
    expect(o.status).toBe("PENDING_APPROVAL");
    await expect(send(o.id)).rejects.toThrow(/owner has to approve/);
    // the manager can't approve or raise the limit
    await expect(approveWholesaleOrder(o.id)).rejects.toThrow();
    await expect(saveDealerTerms(saved.id, { creditLimit: 9999, paymentTermsDays: 30, priceListId: "", active: true })).rejects.toThrow();
    expect((await db.wholesaleOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PENDING_APPROVAL");
    expect((await attention(owner, { all: true })).find((x) => x.key === "wholesale")?.text).toContain("1 wholesale order");

    actAs(owner);
    expect(await approveWholesaleOrder(o.id)).toEqual({ ok: true });
    expect(await approveWholesaleOrder(o.id)).toMatchObject({ ok: false });
    expect(await db.wholesaleOrder.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "CONFIRMED", approvedById: owner.id, approvedExposure: 200_000 });
    actAs(manager);
    expect((await dispatchWholesaleOrder(o.id, shop.id)).ok).toBe(true);
    // the same PAN can't be added twice
    expect(await saveDealerDetails(null, { businessName: "Copy", pan: "301234567", district: "Kaski", address: "Lakeside", contactName: "Maya", phone: "9800000001" })).toMatchObject({ ok: false, error: expect.stringContaining("Pokhara Style") });
  });

  it("checks the limit again when sending: a cut limit stops an order that fitted before", async () => {
    const p = await makeProduct({ price: 1000 });
    const d = await makeDealer(5000);
    const o = await place(d.id, p, 5);
    await db.dealer.update({ where: { id: d.id }, data: { creditLimit: 100_000 } });
    await expect(send(o.id)).rejects.toThrow(/now over the credit limit/);
    actAs(owner);
    expect((await approveWholesaleOrder(o.id)).ok).toBe(true);
    await send(o.id);
  });

  it("a dealer on hold can't order or be sent goods, but can pay", async () => {
    const p = await makeProduct({ price: 1000 });
    const d = await makeDealer(5000);
    const [sent, open] = [await place(d.id, p, 1), await place(d.id, p, 1)];
    await send(sent.id);
    await db.dealer.update({ where: { id: d.id }, data: { active: false } });
    await expect(place(d.id, p, 1)).rejects.toThrow(/on hold/);
    await expect(send(open.id)).rejects.toThrow(/on hold/);
    await pay(d.id, 1000);
    await balanced(d.id);
    // paid the day it was sent: the invoice comes first, so the running balance never dips below zero
    expect((await dealerStatement(d.id)).rows.map((r) => [r.kind, r.balance])).toEqual([["invoice", 100_000], ["payment", 0]]);
  });

  it("cancelling frees the credit; a sent order can't be cancelled", async () => {
    const p = await makeProduct({ price: 1000 });
    const d = await makeDealer(2000);
    const a = await place(d.id, p, 2);
    await db.$transaction((tx) => cancelOrder(tx, manager, a.id, "changed their mind"));
    const b = await place(d.id, p, 2);
    expect(b.status).toBe("CONFIRMED");
    await send(b.id);
    await expect(db.$transaction((tx) => cancelOrder(tx, manager, b.id, "too late"))).rejects.toThrow(/can't be cancelled/);
  });
});

describe("prices", () => {
  it("come from the dealer's list on the server; a stale total is refused; the same form twice is one order", async () => {
    const [a, b] = [await makeProduct({ name: "Kurta", price: 2399 }), await makeProduct({ name: "Shawl", price: 1000 })];
    actAs(owner);
    const list = await saveDealerPriceList(null, { name: "Standard", discountPercent: 30 });
    if (!list.ok) throw new Error(list.error);
    expect(await saveDealerPriceList(null, { name: "standard", discountPercent: 10 })).toMatchObject({ ok: false });
    expect(await saveDealerPrice(list.id, b.id, "550")).toEqual({ ok: true });
    expect(await saveDealerPrice(list.id, b.id, "1001")).toMatchObject({ ok: false }); // above the shop price
    const d = await makeDealer(100_000, { priceListId: list.id });
    actAs(manager);
    expect((await searchDealerItems(d.id, "kurta m")).map((i) => [i.name, i.price, i.shopPrice])).toEqual([["Kurta", 168_000, 239_900]]);
    await db.variant.create({ data: { productId: a.id, sku: "KURTA-MAROON-L", color: "Maroon", colorHex: "#800000", size: "L" } });
    expect(await searchDealerItems(d.id, "kurta m")).toHaveLength(1); // M is the size, not Maroon
    expect(await searchDealerItems(d.id, "kurta maroon")).toHaveLength(1);
    const input = { clientRef: uuid(), dealerId: d.id, lines: [{ variantId: a.variants[0].id, quantity: 2 }, { variantId: b.variants[0].id, quantity: 1 }] };
    expect(await placeWholesaleOrder({ ...input, expectedTotal: 1 })).toMatchObject({ ok: false, error: expect.stringContaining("Prices changed") });
    const [x, y] = await Promise.all([placeWholesaleOrder({ ...input, expectedTotal: 391_000 }), placeWholesaleOrder({ ...input, expectedTotal: 391_000 })]);
    expect(x).toMatchObject({ ok: true, waiting: false });
    expect(y).toEqual(x);
    expect(await db.wholesaleOrder.count()).toBe(1);
    await expect(saveDealerPriceList(list.id, { name: "Standard", discountPercent: 80 })).rejects.toThrow(); // not the manager's
  });
});

describe("dispatch", () => {
  it("takes the stock through the ledger, fixes the cost, issues a full tax invoice with the PAN and sets the due date", async () => {
    const p = await makeProduct({ price: 1130, cost: 500, stock: { M: 10 } });
    const d = await makeDealer(50_000, { terms: 15 });
    const o = await place(d.id, p, 4);
    expect(await stockAt(shop.id, p.variants[0].id)).toBe(10); // nothing reserved or taken yet
    const inv = await send(o.id);
    expect(await stockAt(shop.id, p.variants[0].id)).toBe(6);
    expect(await db.inventoryLog.findFirstOrThrow({ where: { variantId: p.variants[0].id }, orderBy: { createdAt: "desc" } })).toMatchObject({ reason: "WHOLESALE", delta: -4, storeId: shop.id });
    expect(inv).toMatchObject({ orderId: null, wholesaleId: o.id, series: "DLR", seq: 1, buyerPan: d.pan, buyerName: d.businessName, abbreviated: false, total: 452_000, ...splitVat(452_000) });
    const after = await db.wholesaleOrder.findUniqueOrThrow({ where: { id: o.id }, include: { items: true } });
    expect(after.items[0].unitCost).toBe(50_000);
    expect(ktmDate(after.dueDate!)).toBe(ktmDate(new Date(Date.now() + 15 * 86_400_000)));
    expect(await db.cbmsSync.count({ where: { status: "QUEUED" } })).toBe(1);
    expect((await invoiceView({ id: inv.id }))?.lines).toHaveLength(1);
    await expect(send(o.id)).rejects.toThrow(/already sent/);
  });

  it("is all or nothing: one short size leaves stock, invoices and numbers untouched", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 10, L: 1 } });
    const d = await makeDealer(50_000);
    const o = await db.$transaction((tx) => placeOrder(tx, manager, { clientRef: uuid(), dealerId: d.id, lines: [{ variantId: p.variants[0].id, quantity: 3 }, { variantId: p.variants[1].id, quantity: 2 }], expectedTotal: 500_000 }));
    await expect(send(o.id)).rejects.toThrow(/doesn't have 2/);
    expect([await stockAt(shop.id, p.variants[0].id), await stockAt(shop.id, p.variants[1].id)]).toEqual([10, 1]);
    expect(await db.taxInvoice.count()).toBe(0);
    const ok = await place(d.id, p, 1);
    expect((await send(ok.id)).seq).toBe(1); // no gap
  });

  it("two people sending the same order send it once, and two orders can't take the same stock", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 5 } });
    const [a, b] = [await makeDealer(50_000), await makeDealer(50_000)];
    const [x, y] = [await place(a.id, p, 3), await place(b.id, p, 3)];
    expect((await Promise.allSettled([send(x.id), send(x.id)])).filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(send(y.id)).rejects.toThrow(/doesn't have 3/);
    expect(await stockAt(shop.id, p.variants[0].id)).toBe(2);
  });

  it("only from a location the person works at", async () => {
    const p = await makeProduct({ price: 1000 });
    const other = await makeLocation({ code: "OTHER" });
    const local = await makeUser("MANAGER", { locations: [other.id] });
    const o = await place((await makeDealer(50_000)).id, p, 1);
    actAs(local);
    expect(await dispatchWholesaleOrder(o.id, shop.id)).toMatchObject({ ok: false });
    expect(await stockAt(shop.id, p.variants[0].id)).toBe(10);
  });
});

describe("payments and statement", () => {
  it("settle the oldest due first, keep the rest as credit and use it on the next invoice", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 50 } });
    const d = await makeDealer(50_000);
    const [a, b] = [await place(d.id, p, 3), await place(d.id, p, 2)];
    await send(a.id, daysAgo(5)); await send(b.id);
    await pay(d.id, 4000);
    const paid = async (id: string) => (await db.wholesaleOrder.findUniqueOrThrow({ where: { id } })).paid;
    expect([await paid(a.id), await paid(b.id)]).toEqual([300_000, 100_000]);
    const p2 = await pay(d.id, 3000);
    expect(p2.unallocated).toBe(200_000);
    expect((await creditPosition(db, d.id)).exposure).toBe(-200_000);
    const c = await place(d.id, p, 5);
    await send(c.id);
    expect(await paid(c.id)).toBe(200_000);
    await balanced(d.id);

    // the bounced cheque: what it paid is owed again
    await db.$transaction((tx) => voidPayment(tx, owner, p2.id, "bounced"));
    expect([await paid(b.id), await paid(c.id)]).toEqual([100_000, 0]);
    await expect(db.$transaction((tx) => voidPayment(tx, owner, p2.id, "again"))).rejects.toThrow(/already void/);
    await balanced(d.id);
  });

  it("concurrent payments and a dispatch keep the books balanced", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 50 } });
    const d = await makeDealer(50_000);
    const [a, b] = [await place(d.id, p, 5), await place(d.id, p, 5)];
    await send(a.id);
    await Promise.all([pay(d.id, 3000), pay(d.id, 3000), send(b.id), pay(d.id, 3000)]);
    expect((await creditPosition(db, d.id))).toMatchObject({ owed: 100_000, credit: 0 });
    await balanced(d.id);
  });

  it("a payment sent twice is recorded once; staff without finance can't record or void one", async () => {
    const d = await makeDealer(0);
    const input = { clientRef: uuid(), dealerId: d.id, amount: 500, method: "CHEQUE" as const, reference: "000123", receivedAt: today };
    actAs(manager);
    await expect(recordDealerPayment(input)).rejects.toThrow();
    actAs(owner);
    expect(await recordDealerPayment({ ...input, reference: "" })).toMatchObject({ ok: false });
    await Promise.all([recordDealerPayment(input), recordDealerPayment(input)]);
    const all = await db.dealerPayment.findMany();
    expect(all).toHaveLength(1);
    actAs(manager);
    await expect(voidDealerPayment(all[0].id, "nope")).rejects.toThrow();
  });

  it("ages open invoices by days late and reports the same totals everywhere", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 50 } });
    const d = await makeDealer(50_000, { terms: 10 });
    for (const [qty, ago] of [[1, 0], [2, 20], [3, 45], [4, 75], [5, 120]]) await send((await place(d.id, p, qty)).id, daysAgo(ago));
    const s = await dealerStatement(d.id);
    expect(s.age.buckets).toEqual({ current: 100_000, d30: 200_000, d60: 300_000, d90: 400_000, d90plus: 500_000 });
    const r = await receivables();
    expect(r.rows[0]).toMatchObject({ total: 1_500_000, overdue: 1_400_000, left: 3_500_000 });
    expect(await receivablesTotals()).toEqual({ owed: 1_500_000, overdue: 1_400_000, overdueCount: 4 });
    expect((await attention(manager, { all: true })).find((x) => x.key === "receivables")?.text).toContain("4 dealer invoices");
    expect(s.rows.map((x) => x.balance)).toEqual([500_000, 900_000, 1_200_000, 1_400_000, 1_500_000]); // by date
  });

  it("money dated in a closed month is locked", async () => {
    const d = await makeDealer(0);
    const last = ktmDate(new Date(new Date(`${today.slice(0, 7)}-01T12:00:00+05:45`).getTime() - 5 * 86_400_000));
    const early = await pay(d.id, 100, last);
    await db.$transaction((tx) => closeMonth(tx, owner, last.slice(0, 7), { acceptWarnings: true }));
    await expect(pay(d.id, 100, last)).rejects.toThrow(/closed/);
    await expect(db.$transaction((tx) => voidPayment(tx, owner, early.id, "late change"))).rejects.toThrow(/closed/);
    await expect(db.dealerPayment.update({ where: { id: early.id }, data: { amount: 1 } })).rejects.toThrow(); // the database agrees
  });
});

describe("the books", () => {
  it("retail figures, shop P&L and invoice numbers don't change; wholesale is shown apart and its VAT is declared", async () => {
    const p = await makeProduct({ price: 1130, cost: 500, stock: { M: 100 } });
    const d = await makeDealer(500_000);
    const month = today.slice(0, 7), start = new Date(`${month}-01T00:00:00+05:45`), end = new Date(Date.now() + 86_400_000);
    const pnl = () => profitAndLoss(start, end, `${month}-01`, `${month}-32`);
    const sell = async () => {
      const r = await createPosSale({ clientRef: `t-${uuid()}`, lines: [{ variantId: p.variants[0].id, quantity: 1 }], discount: null, tenders: [{ method: "CASH", amount: 113_000 }] });
      if (!r.ok) throw new Error(r.error);
    };
    // wholesale before the first retail invoice doesn't count as the start of retail invoicing
    await send((await place(d.id, p, 1)).id);
    expect(await invoicingStart()).toBeNull();

    actAs(owner);
    await openShift(1000);
    await sell();
    const [pl1, shops1, vat1, sum1] = [await pnl(), await shopPl(month), await computeVat(today, today), await accountingSummary({ from: today, to: today })];
    await send((await place(d.id, p, 10)).id);
    const [pl2, shops2, vat2, sum2] = [await pnl(), await shopPl(month), await computeVat(today, today), await accountingSummary({ from: today, to: today })];

    const retail = (x: typeof pl1) => ({ ...x, wholesale: null, totalProfit: null });
    expect(retail(pl2)).toEqual(retail(pl1));
    expect(shops2).toEqual(shops1);
    expect(pl2.netSales).toBe(113_000);
    expect(pl2.wholesale).toMatchObject({ orders: 2, sales: 1_243_000, cogs: 550_000, grossProfit: 693_000, unitsWithoutCost: 0 });
    expect(pl2.totalProfit).toBe(pl2.netProfit + 693_000);

    // the law wants every tax invoice in the register and the VAT return
    expect(sum2.sales.total - sum1.sales.total).toBe(1_130_000);
    expect(sum2.sales.total - sum2.wholesale.total).toBe(113_000); // the rest is retail, as in the P&L
    expect(sum2.uninvoiced).toEqual(sum1.uninvoiced);
    expect(vat2.outputVat - vat1.outputVat).toBe(130_000);
    expect((await salesRegister({ from: today, to: today })).filter((r) => r.channel === "Wholesale").map((r) => [r.pan, r.paid, r.total])).toEqual([[d.pan, "PENDING", 113_000], [d.pan, "PENDING", 1_130_000]]);

    await sell();
    expect((await db.taxInvoice.findMany({ where: { series: "FLAGSHIP" }, orderBy: { seq: "asc" } })).map((i) => i.seq)).toEqual([1, 2]);
    expect((await db.taxInvoice.findMany({ where: { series: "DLR" }, orderBy: { seq: "asc" } })).map((i) => i.seq)).toEqual([1, 2]);
  });

  it("the database refuses broken records and changes to an issued wholesale invoice", async () => {
    const p = await makeProduct({ price: 1000 });
    const d = await makeDealer(50_000);
    const o = await place(d.id, p, 1);
    const inv = await send(o.id);
    await expect(db.taxInvoice.update({ where: { id: inv.id }, data: { total: 1 } })).rejects.toThrow();
    await expect(db.taxInvoice.update({ where: { id: inv.id }, data: { wholesaleId: null } })).rejects.toThrow();
    await expect(db.wholesaleOrder.update({ where: { id: o.id }, data: { paid: 100_001 } })).rejects.toThrow();
    await expect(db.wholesaleOrder.delete({ where: { id: o.id } })).rejects.toThrow();
    await expect(db.dealer.update({ where: { id: d.id }, data: { pan: "123" } })).rejects.toThrow();
  });
});

describe("dealers under the profit rules", () => {
  const cfg = store as { vatRegisteredFrom: string | null };
  afterEach(() => { cfg.vatRegisteredFrom = null; });
  const pnl = (m: string) => { const { start, end, next } = monthBounds(m); return profitAndLoss(start, end, `${m}-01`, `${next}-01`); };
  const day = (d: string) => new Date(`${d}T12:00:00+05:45`);

  it("VAT comes out of dealer sales from the registration date, by dispatch day, and a dispatch is never lost stock", async () => {
    const p = await makeProduct({ price: 1130, cost: 600, stock: { M: 50 }, at: shop.id }), d = await makeDealer(100_000);
    for (const on of ["2026-10-05", "2026-10-20"]) await send((await place(d.id, p, 1)).id, day(on));
    expect((await pnl("2026-10")).wholesale).toMatchObject({ orders: 2, sales: 226_000, grossProfit: 106_000 });
    cfg.vatRegisteredFrom = "2026-10-10";
    expect((await pnl("2026-10")).wholesale).toMatchObject({ orders: 2, sales: 213_000, cogs: 120_000, grossProfit: 93_000 });
    cfg.vatRegisteredFrom = "2026-10-01";
    expect(await pnl("2026-10")).toMatchObject({ netSales: 0, stockLosses: 0, wholesale: { sales: 200_000 }, totalProfit: 80_000 });
    expect((await pnl(ktmDate().slice(0, 7))).stockLosses).toBe(0); // the stock left today
  });

  it("lost stock counts in the profit with wholesale; a closed month keeps its dealer figures, and the year adds them", async () => {
    const p = await makeProduct({ price: 1000, cost: 600, stock: { M: 50 }, at: shop.id }), d = await makeDealer(100_000);
    await send((await place(d.id, p, 2)).id, day("2026-10-20"));
    await db.inventoryLog.create({ data: { variantId: p.variants[0].id, storeId: shop.id, delta: 0, reason: "MANUAL_ADJUST", lost: 1, unitCost: 60_000, createdAt: day("2026-10-21") } });
    expect(await pnl("2026-10")).toMatchObject({ netProfit: -60_000, totalProfit: 20_000 });
    await db.$transaction((tx) => closeMonth(tx, owner, "2026-10", { acceptWarnings: true }));
    await db.wholesaleItem.updateMany({ data: { unitCost: 90_000 } }); // a later correction never moves a closed month
    expect(await monthPl("2026-10")).toMatchObject({ frozen: true, pl: { wholesale: { grossProfit: 80_000 }, totalProfit: 20_000 } });
    await db.fiscalYearClose.create({ data: { label: "2083/84", from: "2026-07-17", to: "2027-07-16", createdById: owner.id } });
    expect((await yearPack("2083/84")).wholesale).toMatchObject({ orders: 1, sales: 200_000, grossProfit: 80_000, totalProfit: 20_000 });
  });
});
