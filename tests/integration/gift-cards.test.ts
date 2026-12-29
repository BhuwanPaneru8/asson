import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addToCart } from "@/actions/cart";
import { closeShift, collectPickup, createPosSale, listPickups, lockDay, openShift } from "@/actions/pos";
import { findReturnableOrder, processReturn } from "@/actions/returns";
import { placeOrder, quoteCheckout } from "@/actions/checkout";
import { recordCodRemittance, refundOrder, updateOrderStatus } from "@/actions/admin/orders";
import { blockGiftCard, checkGiftCard, giftCardBalance, newGiftCardCode, sellGiftCardAction, shiftGiftCards, voidGiftCardAction } from "@/actions/gift-cards";
import { giftCardPosition } from "@/lib/gift-cards";
import { forgive, withinLimit } from "@/lib/rate-limit";
import { REFUND_DUE } from "@/lib/refunds";
import { transitionOrder } from "@/lib/orders";
import { reduceItem } from "@/lib/order-edits";
import { buildDaySummary, expectedCashForShift, ktmDate } from "@/lib/pos";
import { cashPosition, codOwed, codPosition } from "@/lib/cash";
import { accountingSummary, giftCardRegister } from "@/lib/accounting";
import { profitAndLoss } from "@/lib/finance";
import { session, RedirectError } from "../support/next-mocks";
import { actAs, makeLocation, makeProduct, makeUser, resetDb } from "../support/db";

const ref = () => `test-${Math.random().toString(36).slice(2, 12)}`;
const rs = (n: number) => n * 100;
const today = () => ({ from: ktmDate(), to: ktmDate() });
type Actor = Awaited<ReturnType<typeof makeUser>>;

async function till(role: "CASHIER" | "MANAGER" = "CASHIER", storeId?: string) {
  const user = await makeUser(role);
  actAs(user);
  const r = await openShift(1000, storeId);
  if (!r.ok) throw new Error(r.error);
  return { user, shift: await db.shift.findFirstOrThrow({ where: { cashierId: user.id } }) };
}
async function sell(value: number, method: "CASH" | "ESEWA_QR" = "CASH", clientRef = ref()) {
  const r = await sellGiftCardAction({ clientRef, value: rs(value), method });
  if (!r.ok) throw new Error(r.error);
  return r.card;
}
const card = (id: string) => db.giftCard.findUniqueOrThrow({ where: { id }, include: { entries: { orderBy: { createdAt: "asc" } } } });
const buy = (variantId: string, tenders: Parameters<typeof createPosSale>[0]["tenders"], quantity = 1, clientRef = ref()) => createPosSale({ clientRef, lines: [{ variantId, quantity }], discount: null, tenders });
const gift = (code: string, amount: number) => ({ method: "GIFT_CARD" as const, amount: rs(amount), reference: code });
const cash = (amount: number) => ({ method: "CASH" as const, amount: rs(amount) });

/** A guest's online order in Kathmandu-like district with Rs 100 delivery. */
async function online(variantId: string, extra: Partial<Parameters<typeof placeOrder>[0]> = {}, quantity = 1) {
  session.user = null; session.cookies.clear();
  await db.deliveryRate.upsert({ where: { district: "Kaski" }, update: {}, create: { district: "Kaski", province: "Gandaki", zone: "OUTSIDE", fee: rs(100), etaMinDays: 3, etaMaxDays: 5 } });
  for (let i = 0; i < quantity; i++) await addToCart({ variantId });
  try {
    const r = await placeOrder({ email: "", phone: "9841234567", address: { fullName: "Sita Rai", phone: "9841234567", line1: "Ward 4, House 12", city: "Town", district: "Kaski", postalCode: "" }, shippingMethod: "standard", paymentMethod: "COD", ...extra });
    return { error: r?.error, order: null };
  } catch (e) {
    if (!(e instanceof RedirectError)) throw e;
    return { error: undefined, order: await db.order.findFirstOrThrow({ orderBy: { number: "desc" } }) };
  }
}

beforeEach(resetDb);

describe("selling at the till", () => {
  it("takes cash into the drawer, gives a code stored only as a hash, and is not a sale", async () => {
    const { shift } = await till();
    const r = await sellGiftCardAction({ clientRef: ref(), value: rs(2000), method: "CASH", tendered: rs(2500), buyerName: "Asha", buyerPhone: "9841234567" });
    expect(r).toMatchObject({ ok: true, card: { no: "GC-000001", value: rs(2000), change: rs(500) } });
    if (!r.ok) return;
    expect(r.card.code).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
    const c = await card(r.card.id);
    const bare = r.card.code.replaceAll("-", "");
    expect(c).toMatchObject({ balance: rs(2000), status: "ACTIVE", last4: bare.slice(-4) });
    expect(c.entries).toMatchObject([{ kind: "SOLD", delta: rs(2000), balanceAfter: rs(2000) }]);
    // the code is nowhere: not on the card, in its ledger or in the activity log
    const everything = JSON.stringify([c, await db.auditLog.findMany()]);
    expect(everything).not.toContain(bare);
    expect(everything).not.toContain(r.card.code);

    expect(await expectedCashForShift(shift.id)).toBe(rs(3000));
    expect((await cashPosition({ all: true })).find((x) => x.storeId === shift.storeId)!.inTills).toBe(rs(3000));
    expect([await db.order.count(), await db.taxInvoice.count(), await db.tender.count()]).toEqual([0, 0, 0]);
  });

  it("a QR sale stays out of the drawer; the value must be Rs 100 to Rs 10,000 in whole rupees; a shift is needed", async () => {
    const cashier = await makeUser("CASHIER"); actAs(cashier);
    expect(await sellGiftCardAction({ clientRef: ref(), value: rs(500), method: "CASH" })).toMatchObject({ ok: false, error: expect.stringMatching(/shift/) });
    const { shift } = await till();
    await sell(10_000, "ESEWA_QR");
    expect(await expectedCashForShift(shift.id)).toBe(rs(1000));
    for (const value of [rs(10_001), rs(99), rs(500) + 50]) expect((await sellGiftCardAction({ clientRef: ref(), value, method: "CASH" })).ok).toBe(false);
    expect((await sellGiftCardAction({ clientRef: ref(), value: rs(500), method: "CASH", tendered: rs(400) })).ok).toBe(false);
    expect(await db.giftCard.count()).toBe(1);
  });

  it("sent twice, it sells one card for one payment, and only the last code works", async () => {
    const { shift } = await till();
    const r = ref();
    const first = await sell(1000, "CASH", r), second = await sell(1000, "CASH", r);
    expect(second.id).toBe(first.id);
    expect(await checkGiftCard(first.code)).toMatchObject({ ok: false });
    expect(await checkGiftCard(second.code)).toMatchObject({ ok: true, balance: rs(1000) });
    const input = { clientRef: ref(), value: rs(700), method: "CASH" as const };
    const both = await Promise.all([sellGiftCardAction(input), sellGiftCardAction(input)]);
    expect(both.every((x) => x.ok)).toBe(true);
    expect(await db.giftCard.count()).toBe(2);
    expect(await expectedCashForShift(shift.id)).toBe(rs(2700));
  });

  it("a mistake is undone with a manager's PIN while the shift is open, and never after", async () => {
    await makeUser("MANAGER", { pin: "4821" });
    const p = await makeProduct({ price: 500 });
    const { shift } = await till();
    const wrong = await sell(1000), used = await sell(1000), late = await sell(1000);
    expect((await voidGiftCardAction(wrong.id, "Typed the wrong value")).ok).toBe(false);
    expect((await voidGiftCardAction(wrong.id, "Typed the wrong value", "4821")).ok).toBe(true);
    expect(await card(wrong.id)).toMatchObject({ status: "VOID", balance: 0, entries: [{ kind: "SOLD" }, { kind: "VOIDED", delta: -rs(1000), balanceAfter: 0 }] });
    expect(await checkGiftCard(wrong.code)).toMatchObject({ ok: false });
    expect(await expectedCashForShift(shift.id)).toBe(rs(3000));
    expect((await shiftGiftCards()).find((c) => c.id === wrong.id)).toMatchObject({ status: "VOID", canUndo: false });

    expect((await buy(p.variants[0].id, [gift(used.code, 500)])).ok).toBe(true);
    expect(await voidGiftCardAction(used.id, "Changed mind", "4821")).toMatchObject({ ok: false, error: expect.stringMatching(/already been used/) });

    expect((await closeShift(3000)).ok).toBe(true);
    expect((await openShift(0)).ok).toBe(true); // a new shift doesn't bring the old one's cards back
    expect((await voidGiftCardAction(late.id, "Changed mind", "4821")).ok).toBe(false);
    expect(await card(late.id)).toMatchObject({ status: "ACTIVE", balance: rs(1000) });
  });
});

describe("spending at the till", () => {
  it("pays part or all of a sale; the sale, its invoice and VAT are for the full amount", async () => {
    const p = await makeProduct({ price: 1500 });
    const { shift } = await till();
    const g = await sell(2000);
    const r = await buy(p.variants[0].id, [gift(g.code, 1000), cash(500)]);
    if (!r.ok) throw new Error(r.error);
    const o = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { tenders: { orderBy: { amount: "desc" } }, invoice: true } });
    expect(o).toMatchObject({ total: rs(1500), giftCardAmount: rs(1000), paymentStatus: "PAID" });
    expect(o.invoice).toMatchObject({ total: rs(1500), vat: expect.any(Number) });
    expect(o.invoice!.vat).toBeGreaterThan(0);
    expect(o.invoice!.paymentMethod).toMatch(/Gift card/);
    const c = await card(g.id);
    expect(o.tenders[0]).toMatchObject({ method: "GIFT_CARD", amount: rs(1000), reference: `GC-000001 ••••${c.last4}` }); // never the code
    expect(c).toMatchObject({ balance: rs(1000), entries: [{ kind: "SOLD" }, { kind: "SPENT", delta: -rs(1000), balanceAfter: rs(1000), orderId: o.id }] });
    expect(await expectedCashForShift(shift.id)).toBe(rs(1000 + 2000 + 500));

    expect((await buy(p.variants[0].id, [gift(g.code, 1000), cash(500)])).ok).toBe(true);
    expect((await card(g.id)).balance).toBe(0);
    expect(await buy(p.variants[0].id, [gift(g.code, 1500)])).toMatchObject({ ok: false, error: expect.stringMatching(/only Rs\. 0 left/) });
  });

  it("two tills spending one card at once: one sale goes through, the other takes nothing", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 10 } });
    const a = await till();
    const g = await sell(1000);
    const b = await till();
    const at = (u: Actor) => { actAs(u); return buy(p.variants[0].id, [gift(g.code, 1000)]); };
    const results = await Promise.all([at(a.user), at(b.user)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: expect.stringMatching(/just been used|has only/) });
    expect(await card(g.id)).toMatchObject({ balance: 0, entries: [{ kind: "SOLD" }, { kind: "SPENT" }] });
    expect(await db.order.count()).toBe(1);
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(9);
  });

  it("many at once never spend more than the card holds", async () => {
    const p = await makeProduct({ price: 300, stock: { M: 50 } });
    await till();
    const g = await sell(1000);
    const results = await Promise.all(Array.from({ length: 8 }, () => buy(p.variants[0].id, [gift(g.code, 300)])));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect((await card(g.id)).balance).toBe(rs(100));
  });

  it("a double tap spends once, and a sale that fails gives the card its money back", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 1 } });
    await till();
    const g = await sell(5000);
    const r = ref();
    const [x, y] = await Promise.all([buy(p.variants[0].id, [gift(g.code, 1000)], 1, r), buy(p.variants[0].id, [gift(g.code, 1000)], 1, r)]);
    expect(x.ok && y.ok && x.orderId === y.orderId).toBe(true);
    expect((await card(g.id)).balance).toBe(rs(4000));
    expect((await buy(p.variants[0].id, [gift(g.code, 1000)])).ok).toBe(false); // out of stock
    expect((await card(g.id)).balance).toBe(rs(4000));
  });

  it("isn't taken offline", async () => {
    const p = await makeProduct({ price: 1000 });
    const { shift } = await till();
    const g = await sell(1000);
    const r = await createPosSale({ clientRef: ref(), lines: [{ variantId: p.variants[0].id, quantity: 1 }], discount: null, tenders: [gift(g.code, 1000)], offline: { soldAt: new Date().toISOString(), shiftId: shift.id, prices: [{ variantId: p.variants[0].id, price: rs(1000), issuedAt: new Date().toISOString(), sig: "x" }] } });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/can't take offline/) });
  });
});

describe("returns at the till", () => {
  async function sale(giftPart: number, cashPart: number, quantity = 2) {
    const p = await makeProduct({ price: 1000 });
    const t = await till("MANAGER");
    const g = await sell(giftPart);
    const r = await buy(p.variants[0].id, [gift(g.code, giftPart), ...(cashPart ? [cash(cashPart)] : [])], quantity);
    if (!r.ok) throw new Error(r.error);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: r.orderId } });
    const back = (quantity: number, refundMethod: "CASH" | "STORE_CREDIT" | "GIFT_CARD") => processReturn({ clientRef: ref(), orderId: r.orderId, lines: [{ orderItemId: item.id, quantity, condition: "RESELLABLE" }], reason: "Size", refundMethod });
    return { ...t, g, orderId: r.orderId, number: r.number, back };
  }

  it("the gift card's part goes back on the card first, only the rest as cash", async () => {
    const s = await sale(1500, 500);
    const drawer = await expectedCashForShift(s.shift.id);
    expect(await findReturnableOrder(s.number)).toMatchObject({ ok: true, order: { giftCardHeld: rs(1500) } });
    expect(await s.back(1, "CASH")).toMatchObject({ ok: true, refund: rs(1000), onGiftCard: rs(1000), voucherCode: null });
    expect(await expectedCashForShift(s.shift.id)).toBe(drawer); // no cash left the drawer
    expect(await db.return.findFirstOrThrow()).toMatchObject({ refundMethod: "GIFT_CARD", refundAmount: rs(1000), giftCardAmount: rs(1000) });
    expect(await findReturnableOrder(s.number)).toMatchObject({ ok: true, order: { giftCardHeld: rs(500) } });
    expect(await s.back(1, "GIFT_CARD")).toMatchObject({ ok: false, error: expect.stringMatching(/Rs\. 500/) });
    expect(await s.back(1, "CASH")).toMatchObject({ ok: true, refund: rs(1000), onGiftCard: rs(500) });
    expect(await expectedCashForShift(s.shift.id)).toBe(drawer - rs(500));
    expect((await cashPosition({ all: true })).find((x) => x.storeId === s.shift.storeId)!.inTills).toBe(drawer - rs(500));
    expect(await card(s.g.id)).toMatchObject({ balance: rs(1500) });
    const day = await buildDaySummary(s.shift.storeId, ktmDate());
    expect(day.refunds).toEqual({ total: rs(2000), cash: rs(500), credit: 0, damagedUnits: 0 });
    expect(day.giftCards).toMatchObject({ count: 1, total: rs(1500), returned: rs(1500) });
  });

  it("store credit is only for the part the card didn't pay", async () => {
    const s = await sale(1500, 500);
    const r = await s.back(2, "STORE_CREDIT");
    expect(r).toMatchObject({ ok: true, refund: rs(2000), onGiftCard: rs(1500) });
    expect(await db.coupon.findFirstOrThrow({ where: { isCredit: true } })).toMatchObject({ value: rs(500) });
  });

  it("two returns at once never put back more than was spent", async () => {
    const s = await sale(2000, 0);
    await Promise.all([s.back(1, "CASH"), s.back(1, "CASH")]);
    expect((await card(s.g.id)).balance).toBeLessThanOrEqual(rs(2000));
    expect((await card(s.g.id)).entries.filter((e) => e.kind === "RETURNED").reduce((n, e) => n + e.delta, 0)).toBe(rs(2000));
  });
});

describe("online checkout", () => {
  it("part paid: the rest is cash on delivery, and couriers owe only the rest", async () => {
    const p = await makeProduct({ price: 1500 });
    await till();
    const g = await sell(1000);
    const { order } = await online(p.variants[0].id, { giftCard: { code: g.code.toLowerCase(), amount: rs(1000) } });
    expect(order).toMatchObject({ total: rs(1600), giftCardAmount: rs(1000), paymentMethod: "COD", paymentStatus: "PENDING" });
    expect((await card(g.id)).balance).toBe(0);

    const boss = await makeUser("ADMIN"); actAs(boss);
    for (const to of ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"] as const) await transitionOrder({ orderId: order!.id, to, actor: boss.email, actorId: boss.id, ...(to === "SHIPPED" ? { shipping: { carrier: "NCM" } } : {}) });
    expect((await db.notification.findMany({ where: { orderId: order!.id } })).map((n) => n.body).join("\n")).toContain("Rs. 600"); // the cash to keep ready
    expect(await db.taxInvoice.findFirstOrThrow()).toMatchObject({ total: rs(1600), paymentMethod: "Gift card + Cash on delivery" });
    expect((await codPosition()).owedTotal).toBe(rs(600));
    expect((await recordCodRemittance({ carrier: "NCM", reference: "R1", received: rs(600), orderIds: [order!.id] })).ok).toBe(true);
    expect(await db.codRemittance.findFirstOrThrow()).toMatchObject({ expected: rs(600), received: rs(600) });

    // returned whole: goods only (not delivery), on the card first
    for (const to of ["RETURN_REQUESTED", "RETURNED"] as const) await transitionOrder({ orderId: order!.id, to, actor: boss.email, actorId: boss.id });
    expect((await card(g.id)).balance).toBe(rs(1000));
  });

  it("part paid, then returned before the courier pays: the courier still owes the cash it collected, never the gift card part", async () => {
    const p = await makeProduct({ price: 1500 });
    await till();
    const g = await sell(1000);
    const { order } = await online(p.variants[0].id, { giftCard: { code: g.code, amount: rs(1000) } });
    const boss = await makeUser("ADMIN"); actAs(boss);
    for (const to of ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED", "RETURN_REQUESTED", "RETURNED"] as const) await transitionOrder({ orderId: order!.id, to, actor: boss.email, actorId: boss.id, ...(to === "SHIPPED" ? { shipping: { carrier: "NCM" } } : {}) });
    expect((await card(g.id)).balance).toBe(rs(1000)); // the customer has the card money back
    expect((await codPosition()).owed).toMatchObject([{ carrier: "NCM", amount: rs(600), orders: 1 }]);
    expect((await codOwed()).map((o) => o.total - o.giftCardAmount)).toEqual([rs(600)]);
    expect((await recordCodRemittance({ carrier: "NCM", reference: "R2", received: rs(600), orderIds: [order!.id] })).ok).toBe(true);
    expect(await db.codRemittance.findFirstOrThrow()).toMatchObject({ expected: rs(600), received: rs(600) });
    expect((await codPosition()).owedTotal).toBe(0);
  });

  it("paid in full: nothing to collect, even where cash on delivery is off; cancelling puts it all back", async () => {
    const p = await makeProduct({ price: 1500 });
    await db.deliveryRate.create({ data: { district: "Kaski", province: "Gandaki", zone: "OUTSIDE", fee: rs(100), etaMinDays: 3, etaMaxDays: 5, codAvailable: false } });
    await till();
    const g = await sell(5000);
    expect((await online(p.variants[0].id)).error).toMatch(/Cash on delivery isn't available/);
    const { order } = await online(p.variants[0].id, { giftCard: { code: g.code, amount: rs(1600) } });
    expect(order).toMatchObject({ total: rs(1600), giftCardAmount: rs(1600), paymentMethod: "ONLINE", paymentStatus: "PAID" });
    expect((await card(g.id)).balance).toBe(rs(3400));
    await transitionOrder({ orderId: order!.id, to: "CANCELLED", actor: "guest" });
    expect(await card(g.id)).toMatchObject({ balance: rs(5000), entries: [{ kind: "SOLD" }, { kind: "SPENT" }, { kind: "RETURNED", delta: rs(1600), orderId: order!.id }] });
    expect(await db.order.findUniqueOrThrow({ where: { id: order!.id } })).toMatchObject({ status: "CANCELLED", paymentStatus: "REFUNDED" });
  });

  it("the quote shows what the card pays; a card used meanwhile stops the order rather than charging more", async () => {
    const p = await makeProduct({ price: 1500, stock: { M: 20 } });
    await till();
    const g = await sell(1000);
    session.user = null; session.cookies.clear();
    await addToCart({ variantId: p.variants[0].id });
    expect(await quoteCheckout({ shippingMethod: "standard", giftCardCode: g.code })).toMatchObject({ ok: true, totals: { total: expect.any(Number) }, giftCard: { ok: true, balance: rs(1000), used: rs(1000) } });
    expect(await quoteCheckout({ shippingMethod: "standard", giftCardCode: "WRONG" })).toMatchObject({ ok: true, giftCard: { ok: false } });
    expect((await quoteCheckout({ shippingMethod: "standard" })).giftCard).toBeUndefined();
    await till();
    expect((await buy(p.variants[0].id, [gift(g.code, 400), cash(1100)])).ok).toBe(true);
    expect((await online(p.variants[0].id, { giftCard: { code: g.code, amount: rs(1000) } })).error).toMatch(/just been used/);
    expect((await card(g.id)).balance).toBe(rs(600));
  });

  it("taking an item off so the card covers the rest puts the extra back and marks the order paid", async () => {
    const p = await makeProduct({ price: 1000 });
    await till();
    const g = await sell(1500);
    const { order } = await online(p.variants[0].id, { giftCard: { code: g.code, amount: rs(1500) } }, 2);
    expect(order).toMatchObject({ total: rs(2100), giftCardAmount: rs(1500) });
    const boss = await makeUser("ADMIN");
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order!.id } });
    await db.$transaction((tx) => reduceItem(tx, boss, { orderId: order!.id, orderItemId: item.id, quantity: 1 }));
    expect(await db.order.findUniqueOrThrow({ where: { id: order!.id } })).toMatchObject({ total: rs(1100), giftCardAmount: rs(1100), paymentStatus: "PAID", paymentMethod: "ONLINE" });
    expect((await card(g.id)).balance).toBe(rs(400));
  });

  it("click-and-collect: the shop takes only what the card didn't cover", async () => {
    const shop = await makeLocation({ code: "FLAGSHIP", pickup: true });
    const p = await makeProduct({ price: 1500 });
    const t = await till();
    const g = await sell(1000);
    const { order } = await online(p.variants[0].id, { address: undefined, pickupStoreId: shop.id, pickupName: "Sita Rai", giftCard: { code: g.code, amount: rs(1000) } });
    for (const to of ["CONFIRMED", "PACKED"] as const) await transitionOrder({ orderId: order!.id, to, actor: "staff" });
    actAs(t.user);
    const before = await expectedCashForShift(t.shift.id);
    expect(await listPickups()).toMatchObject({ ok: true, rows: [{ due: rs(500) }] });
    expect(await collectPickup({ orderId: order!.id, method: "CASH", tendered: rs(1000) })).toMatchObject({ ok: true, change: rs(500) });
    expect(await expectedCashForShift(t.shift.id)).toBe(before + rs(500));
    expect((await db.taxInvoice.findFirstOrThrow()).paymentMethod).toBe("Gift card + Cash");
  });
});

describe("looking after cards", () => {
  it("a lost card gets a new code: the old one stops, the balance stays, and the log has no codes", async () => {
    await till();
    const g = await sell(3000);
    actAs(await makeUser("CASHIER"));
    await expect(newGiftCardCode(g.id, "Lost it, has the slip")).rejects.toThrow(); // managers only
    actAs(await makeUser("MANAGER"));
    const r = await newGiftCardCode(g.id, "Lost it, has the slip");
    if (!r.ok) throw new Error(r.error);
    expect(r.card.code).not.toBe(g.code);
    expect(await checkGiftCard(g.code)).toMatchObject({ ok: false });
    expect(await checkGiftCard(r.card.code)).toMatchObject({ ok: true, balance: rs(3000) });
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "giftcard.code" } });
    expect(JSON.stringify(log)).not.toContain(r.card.code);
    expect(JSON.stringify(log)).not.toContain(r.card.code.replaceAll("-", ""));
  });

  it("a blocked card can't be spent until it's unblocked; managers act only for their own shops", async () => {
    const p = await makeProduct({ price: 1000 });
    const other = await makeLocation({ code: "PKR" });
    const t = await till("MANAGER");
    const g = await sell(1000);
    actAs(await makeUser("MANAGER", { locations: [other.id] }));
    expect((await blockGiftCard(g.id, true, "Reported stolen")).ok).toBe(false);
    actAs(t.user);
    expect((await blockGiftCard(g.id, true, "Reported stolen")).ok).toBe(true);
    expect(await buy(p.variants[0].id, [gift(g.code, 1000)])).toMatchObject({ ok: false, error: expect.stringMatching(/blocked/) });
    expect((await blockGiftCard(g.id, false, "Found again")).ok).toBe(true);
    expect((await buy(p.variants[0].id, [gift(g.code, 1000)])).ok).toBe(true);
  });

  it("ten wrong codes lock that person out, even with the right code; right codes never count", async () => {
    await till();
    const g = await sell(1000);
    for (let i = 0; i < 15; i++) expect((await checkGiftCard(g.code)).ok).toBe(true);
    for (let i = 0; i < 10; i++) expect(await checkGiftCard(`AAAA-AAAA-AAAA-AAA${"BCDEFGHJKM"[i]}`)).toMatchObject({ error: expect.stringMatching(/don't recognise/) });
    expect(await checkGiftCard(g.code)).toMatchObject({ ok: false, error: expect.stringMatching(/Too many attempts/) });
    await till(); // another cashier isn't affected
    expect((await checkGiftCard(g.code)).ok).toBe(true);
  });

  it("the website's balance check answers with the balance and the card's number, never the code", async () => {
    await till();
    const g = await sell(1000);
    session.user = null;
    const form = new FormData(); form.set("code", g.code);
    const r = await giftCardBalance(undefined, form);
    expect(r).toMatchObject({ balance: rs(1000), card: expect.stringMatching(/^GC-000001 /) });
    form.set("code", "nope");
    expect(await giftCardBalance(undefined, form)).toMatchObject({ error: expect.stringMatching(/don't recognise/) });
  });
});

describe("the database itself", () => {
  it("refuses to change the ledger, overdraw a card, or move a balance without an entry", async () => {
    await till();
    const g = await sell(1000);
    await expect(db.giftCardEntry.updateMany({ data: { delta: 1 } })).rejects.toThrow();
    await expect(db.giftCardEntry.deleteMany()).rejects.toThrow();
    await expect(db.giftCard.update({ where: { id: g.id }, data: { balance: -1 } })).rejects.toThrow();
    await expect(db.giftCard.update({ where: { id: g.id }, data: { balance: rs(500) } })).rejects.toThrow();
    expect((await card(g.id)).balance).toBe(rs(1000));
  });
});

describe("the books", () => {
  /** Everything finance and closing report for a day of ordinary trade. */
  async function books(storeId: string) {
    const d = ktmDate(), start = new Date(`${d}T00:00:00+05:45`), end = new Date(start.getTime() + 86_400_000);
    const day = await buildDaySummary(storeId, d);
    return {
      pl: await profitAndLoss(start, end, d, `${d}z`),
      accounts: await accountingSummary(today()),
      day: { store: day.store, tenders: day.tenders, refunds: day.refunds, profit: day.profit, online: day.online, cash: day.cash },
      cod: await codPosition(),
    };
  }

  it("a day without gift cards has the same totals as before they existed", async () => {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 20 } });
    const t = await till("MANAGER");
    const a = await buy(p.variants[0].id, [cash(1000), { method: "ESEWA_QR", amount: rs(1000), reference: "E1" }], 2);
    if (!a.ok) throw new Error(a.error);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: a.orderId } });
    expect((await processReturn({ clientRef: ref(), orderId: a.orderId, lines: [{ orderItemId: item.id, quantity: 1, condition: "RESELLABLE" }], reason: "Size", refundMethod: "CASH" })).ok).toBe(true);
    const { order } = await online(p.variants[0].id);
    for (const to of ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"] as const) await transitionOrder({ orderId: order!.id, to, actor: "staff" });
    const b = await books(t.shift.storeId);
    // worked out by hand: float 1,000 + cash 1,000 − refund 1,000
    expect(await expectedCashForShift(t.shift.id)).toBe(rs(1000));
    expect(b.day.cash).toMatchObject({ floats: rs(1000), sales: rs(1000), refunds: rs(1000), expected: rs(1000), giftCards: 0 });
    expect(b.day.store).toMatchObject({ transactions: 1, units: 2, gross: rs(2000), discounts: 0, net: rs(2000) });
    expect(b.day.refunds).toEqual({ total: rs(1000), cash: rs(1000), credit: 0, damagedUnits: 0 });
    expect(b.accounts.sales).toMatchObject({ count: 2, total: rs(3100) });
    expect(b.accounts.returns).toMatchObject({ count: 1, total: rs(1000) });
    expect(b.cod.owedTotal).toBe(rs(1100));
    expect(await giftCardPosition(new Date(0), new Date(Date.now() + 1000))).toMatchObject({ sold: 0, closing: 0, outstandingNow: 0 });
  });

  it("selling a card changes no sales, profit or VAT: only cash and what we owe", async () => {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 20 } });
    const t = await till();
    expect((await buy(p.variants[0].id, [cash(1000)])).ok).toBe(true);
    const before = await books(t.shift.storeId);
    await sell(3000);
    await sell(2000, "ESEWA_QR");
    const after = await books(t.shift.storeId);
    expect(after.pl).toEqual(before.pl);
    expect({ ...after.accounts, giftCards: null }).toEqual({ ...before.accounts, giftCards: null });
    expect(after.day).toEqual({ ...before.day, cash: { ...before.day.cash, giftCards: rs(3000), expected: before.day.cash.expected + rs(3000) } });
    expect((await buildDaySummary(t.shift.storeId, ktmDate())).giftCards).toMatchObject({ count: 2, total: rs(5000) });
  });

  it("the liability follows every movement and ends at the cards' balances; the sale counts when it's spent", async () => {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 20 } });
    const t = await till("MANAGER");
    const a = await sell(3000), b = await sell(500);
    expect((await voidGiftCardAction(b.id, "Wrong value")).ok).toBe(true);
    expect((await buy(p.variants[0].id, [gift(a.code, 1000)])).ok).toBe(true);
    const { order } = await online(p.variants[0].id, { giftCard: { code: a.code, amount: rs(1100) } });
    await transitionOrder({ orderId: order!.id, to: "CANCELLED", actor: "guest" });
    const pos = await giftCardPosition(new Date(Date.now() - 86_400_000), new Date(Date.now() + 1000));
    expect(pos).toEqual({ opening: 0, sold: rs(3500), voided: rs(500), spent: rs(2100), returned: rs(1100), closing: rs(2000), outstandingNow: rs(2000), cardsWithBalance: 1 });
    expect((await giftCardRegister(today())).reduce((s, r) => s + r.amount, 0)).toBe(rs(2000));
    const acc = await accountingSummary(today());
    expect(acc.sales).toMatchObject({ count: 1, total: rs(1000) });
    expect(acc.giftCards.count).toBe(6);
    actAs(t.user);
    expect((await closeShift(4000)).ok).toBe(true); // 1,000 float + 3,000 for the card that stands
    expect((await lockDay(ktmDate(), undefined, t.shift.storeId)).ok).toBe(true);
  });
});

describe("refunding an online order a gift card helped pay for", () => {
  /** Rs 1,000 a piece + Rs 100 delivery, `value` of it from a card, the rest paid online */
  async function paidWith(value: number, quantity = 1) {
    await till("MANAGER");
    const c = await sell(value);
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 10 } });
    const { order, error } = await online(p.variants[0].id, { giftCard: { code: c.code, amount: rs(value) } }, quantity);
    if (!order) throw new Error(error);
    await db.order.update({ where: { id: order.id }, data: { paymentMethod: "ONLINE", paymentStatus: "PAID" } });
    actAs(await makeUser("ADMIN"));
    return { id: order.id, cardId: c.id };
  }
  const move = async (id: string, ...to: Parameters<typeof updateOrderStatus>[0]["to"][]) => { for (const s of to) expect(await updateOrderStatus({ orderId: id, to: s, carrier: "Pathao", trackingNumber: "T1" })).toEqual({ ok: true }); };
  const DELIVER = ["PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
  const due = () => db.order.count({ where: REFUND_DUE });
  const send = (orderId: string, withDelivery = false) => refundOrder({ orderId, method: "BANK", reference: ref(), withDelivery });
  const refund = (orderId: string) => db.refund.findUnique({ where: { orderId } });

  it("cancelled: the card gets its part back and only the rest is sent as money", async () => {
    const o = await paidWith(600);
    await move(o.id, "CANCELLED");
    expect((await card(o.cardId)).balance).toBe(rs(600));
    expect(await due()).toBe(1);
    expect((await send(o.id)).ok).toBe(true);
    expect(await refund(o.id)).toMatchObject({ amount: rs(500), deliveryAmount: 0 });
  });

  it("returned: goods come off the card's part first, and delivery only when we were at fault", async () => {
    const o = await paidWith(600);
    await move(o.id, "CONFIRMED", ...DELIVER, "RETURN_REQUESTED", "RETURNED");
    expect((await card(o.cardId)).balance).toBe(rs(600));
    expect((await send(o.id, true)).ok).toBe(true);
    expect(await refund(o.id)).toMatchObject({ amount: rs(500), deliveryAmount: rs(100) });
  });

  it("paid wholly by card: nothing is left to send, so it isn't waiting for a refund", async () => {
    const o = await paidWith(1100);
    await move(o.id, "CANCELLED");
    expect((await card(o.cardId)).balance).toBe(rs(1100));
    expect(await due()).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).paymentStatus).toBe("REFUNDED");
    expect((await send(o.id)).ok).toBe(false);
  });

  it("part taken back at a till first: nothing is paid back twice", async () => {
    const o = await paidWith(1500, 2); // Rs 2,100: 1,500 by card, 600 online
    await move(o.id, "CONFIRMED", ...DELIVER);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: o.id } });
    expect(await processReturn({ clientRef: ref(), orderId: o.id, reason: "Wrong size", refundMethod: "BANK", lines: [{ orderItemId: item.id, quantity: 1, condition: "RESELLABLE" }] })).toMatchObject({ ok: true, onGiftCard: rs(1000) });
    await move(o.id, "RETURN_REQUESTED", "RETURNED");
    expect((await card(o.cardId)).balance).toBe(rs(1500));
    expect((await send(o.id)).ok).toBe(true);
    expect((await refund(o.id))!.amount).toBe(rs(500)); // 2,000 of goods − 1,500 on the card
  });
});

it("a limit that forgives successes only counts failures", async () => {
  const key = ref(), attempt = () => withinLimit(key, 2, 60_000);
  for (let i = 0; i < 10; i++) { expect(await attempt()).toBe(true); await forgive(key); }
  expect([await attempt(), await attempt(), await attempt()]).toEqual([true, true, false]);
});
