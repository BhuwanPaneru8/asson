import "server-only";
import { createHash, randomInt } from "node:crypto";
import type { GiftCard, GiftCardEntryKind, Prisma, TenderMethod } from "@prisma/client";
import { db } from "./db";
import { store } from "./config";
import { audit, type AuditActor } from "./audit";
import { forgive, withinLimit } from "./rate-limit";
import { CODE_ALPHABET, CODE_LENGTH, formatCode, giftCardNo, maskedCard, normaliseCode } from "./gift-card-shared";
import { formatPrice } from "./utils";

// Gift cards. Sold at a till for cash, card or QR; spent in part or full at any till and at online checkout.
//
//  - A sold card is money we owe (a liability), not a sale: it makes no order, invoice, revenue or VAT. Those
//    arise when it's spent, because the order it pays for keeps its full total. A gift card is a way of paying
//    (like cash), never a discount. ⚠ The accountant still has to confirm this treatment (docs/Tax-Invoices.md).
//  - The code is shown once and only its hash is stored, so nobody (staff, a database copy) can read codes back.
//  - Every movement is a GiftCardEntry. The database refuses changes to entries, a balance below zero, and any
//    commit where a card's balance isn't the sum of its entries.
//  - Spending is one conditional UPDATE, so two tills can't spend the same rupee.
//  - When an order is cancelled or returned, what cards paid goes back on those cards first, never out as cash.

type Tx = Prisma.TransactionClient;
type Actor = NonNullable<AuditActor>;
export class GiftCardError extends Error {}

/** Ways to pay for a gift card: real money only. */
export const SELL_METHODS = ["CASH", "ESEWA_QR", "KHALTI_QR", "FONEPAY_QR", "CARD"] as const satisfies readonly TenderMethod[];

// A plain (not keyed) hash on purpose: codes are random and far too long to guess, and cards never expire, so
// they must keep working if a server secret is ever changed.
const hashCode = (code: string) => createHash("sha256").update(`asson-gift-card:${code}`).digest("hex");
const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const codeFields = (code: string) => ({ codeHash: hashCode(code), last4: code.slice(-4) });

/** The balance moved: write it in the ledger. The caller has just updated (so locked) the card's row. */
async function entry(tx: Tx, cardId: string, kind: GiftCardEntryKind, delta: number, d: { orderId?: string; returnId?: string; note?: string; actorId?: string | null } = {}) {
  const { balance } = await tx.giftCard.findUniqueOrThrow({ where: { id: cardId }, select: { balance: true } });
  await tx.giftCardEntry.create({ data: { cardId, kind, delta, balanceAfter: balance, orderId: d.orderId ?? null, returnId: d.returnId ?? null, note: d.note ?? "", actorId: d.actorId ?? null } });
  return balance;
}

// ---------- looking up a code ----------

const BAD_CODE = "We don't recognise that gift card code. Please check it and try again.";
const WINDOW = 15 * 60_000;
const MAX_WRONG = 10;

export type Lookup = { ok: true; card: GiftCard } | { ok: false; error: string };

/**
 * Find a spendable card by its code. `who` is the network or staff member asking: 10 wrong codes in 15 minutes
 * and even a right one is refused. Each try is counted before the lookup (a burst can't slip through) and
 * given back when the code is right, so customers with real cards never run into it.
 */
export async function lookupCode(input: string, who: string): Promise<Lookup> {
  const key = `gift-code:${who}`;
  if (!(await withinLimit(key, MAX_WRONG, WINDOW))) return { ok: false, error: "Too many attempts. Please try again in a few minutes." };
  const code = normaliseCode(input);
  const card = code ? await db.giftCard.findUnique({ where: { codeHash: hashCode(code) } }) : null;
  if (!card || card.status === "VOID") return { ok: false, error: BAD_CODE };
  await forgive(key);
  if (card.status === "BLOCKED") return { ok: false, error: "This gift card is blocked. Please contact us." };
  return { ok: true, card };
}

// ---------- selling ----------

/** Sell a card on the cashier's open shift. The money joins that shift's drawer count and the day's closing. */
export async function sellGiftCard(tx: Tx, me: Actor, shift: { id: string; storeId: string }, d: {
  clientRef: string; value: number; method: (typeof SELL_METHODS)[number]; tendered?: number; reference?: string; buyerName?: string; buyerPhone?: string;
}) {
  const { minValue, maxValue } = store.giftCards;
  if (!Number.isInteger(d.value) || d.value % 100 || d.value < minValue || d.value > maxValue) throw new GiftCardError(`A gift card can be worth ${formatPrice(minValue)} to ${formatPrice(maxValue)}, in whole rupees.`);
  const cash = d.method === "CASH";
  const tendered = cash ? d.tendered ?? d.value : null;
  if (tendered != null && tendered < d.value) throw new GiftCardError("Cash received is less than the gift card's value.");
  await requireOpenShift(tx, shift.id, "Your shift has just been closed. Open it again to sell a gift card.");
  const code = newCode();
  const card = await tx.giftCard.create({
    data: {
      ...codeFields(code), initialValue: d.value, balance: d.value, paidBy: d.method, paidRef: cash ? null : d.reference?.trim() || null, tendered,
      storeId: shift.storeId, shiftId: shift.id, soldById: me.id, buyerName: d.buyerName?.trim() || null, buyerPhone: d.buyerPhone || null, clientRef: d.clientRef,
    },
  });
  await entry(tx, card.id, "SOLD", d.value, { actorId: me.id });
  await audit(tx, me, { action: "giftcard.sell", entity: ["GiftCard", card.id], summary: `${maskedCard(card)} sold for ${formatPrice(d.value)} (${d.method.replace("_", " ").toLowerCase()})`, changes: { value: d.value, method: d.method } });
  return { card, code: formatCode(code), change: tendered != null ? tendered - d.value : 0 };
}

/** The shift's row stays locked until we commit, so it can't be counted and closed in between. */
async function requireOpenShift(tx: Tx, shiftId: string, message: string) {
  const [s] = await tx.$queryRaw<{ status: string }[]>`SELECT "status"::text FROM "Shift" WHERE "id" = ${shiftId} FOR UPDATE`;
  if (s?.status !== "OPEN") throw new GiftCardError(message);
}

async function lockCard(tx: Tx, id: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "GiftCard" WHERE "id" = ${id} FOR UPDATE`;
  if (!row) throw new GiftCardError("Gift card not found.");
  return tx.giftCard.findUniqueOrThrow({ where: { id } });
}

/**
 * Undo a mistaken sale: only while the shift that sold it is still open, and only if the card was never spent.
 * The money goes back the way it came, and the sale leaves the drawer count. (Owner's rule, 29 Dec 2026: this is
 * the only way a gift card turns back into money.)
 */
export async function voidGiftCard(tx: Tx, me: Actor, id: string, d: { reason: string; approver: { id: string; name: string } }) {
  const reason = d.reason.trim().slice(0, 200);
  if (reason.length < 3) throw new GiftCardError("Say why the sale is being undone.");
  const card = await lockCard(tx, id);
  if (card.status === "VOID") throw new GiftCardError("This gift card is already void.");
  await requireOpenShift(tx, card.shiftId, "The shift that sold this card has closed, so it can't be turned back into money. The customer can spend it.");
  if (await tx.giftCardEntry.count({ where: { cardId: id, kind: "SPENT" } })) throw new GiftCardError("This gift card has already been used, so its sale can't be undone.");
  await tx.giftCard.update({ where: { id }, data: { status: "VOID", balance: 0, voidedAt: new Date() } });
  await entry(tx, id, "VOIDED", -card.balance, { actorId: me.id, note: reason });
  await audit(tx, me, { action: "giftcard.void", entity: ["GiftCard", id], summary: `${maskedCard(card)} sale undone, ${formatPrice(card.initialValue)} given back (${card.paidBy.replace("_", " ").toLowerCase()}): ${reason}${d.approver.id !== me.id ? ` · approved by ${d.approver.name}` : ""}` });
  return card;
}

/** A sale whose answer never reached the till: give the same card a fresh code, as the first was never seen. */
export async function reissueLostSale(tx: Tx, me: Actor, clientRef: string) {
  const found = await tx.giftCard.findUnique({ where: { clientRef }, select: { id: true } });
  if (!found) return null;
  const card = await lockCard(tx, found.id);
  const untouched = card.soldById === me.id && card.status === "ACTIVE" && card.balance === card.initialValue && Date.now() - card.createdAt.getTime() < WINDOW;
  if (!untouched) throw new GiftCardError(`This gift card was already sold as ${giftCardNo(card.number)}. A manager can give it a new code under Gift cards.`);
  const code = newCode();
  const next = await tx.giftCard.update({ where: { id: card.id }, data: codeFields(code) });
  await audit(tx, me, { action: "giftcard.code", entity: ["GiftCard", card.id], summary: `${maskedCard(next)}: new code, as the till lost the answer to the sale` });
  return { card: next, code: formatCode(code), change: card.tendered != null ? card.tendered - card.initialValue : 0 };
}

// ---------- looking after a card ----------

/** The customer lost the card but has its receipt: the old code stops working, the balance continues under a new one. */
export async function replaceCode(tx: Tx, me: Actor, id: string, reason: string) {
  const why = reason.trim().slice(0, 200);
  if (why.length < 3) throw new GiftCardError("Say why it needs a new code and what proof you saw (e.g. the receipt).");
  const card = await lockCard(tx, id);
  if (card.status === "VOID") throw new GiftCardError("This gift card is void.");
  if (!card.balance) throw new GiftCardError("There's nothing left on this gift card.");
  const code = newCode();
  const next = await tx.giftCard.update({ where: { id }, data: { ...codeFields(code), status: "ACTIVE" } });
  await audit(tx, me, { action: "giftcard.code", entity: ["GiftCard", id], summary: `${giftCardNo(card.number)}: new code (••••${card.last4} → ••••${next.last4}) with ${formatPrice(card.balance)} left — ${why}` });
  return { card: next, code: formatCode(code) };
}

export async function setBlocked(tx: Tx, me: Actor, id: string, blocked: boolean, reason: string) {
  const why = reason.trim().slice(0, 200);
  if (why.length < 3) throw new GiftCardError("Say why.");
  const res = await tx.giftCard.updateMany({ where: { id, status: blocked ? "ACTIVE" : "BLOCKED" }, data: { status: blocked ? "BLOCKED" : "ACTIVE" } });
  if (!res.count) throw new GiftCardError(`This gift card isn't ${blocked ? "active" : "blocked"}.`);
  const card = await tx.giftCard.findUniqueOrThrow({ where: { id } });
  await audit(tx, me, { action: blocked ? "giftcard.block" : "giftcard.unblock", entity: ["GiftCard", id], summary: `${maskedCard(card)} ${blocked ? "blocked" : "unblocked"} with ${formatPrice(card.balance)} on it — ${why}` });
}

// ---------- spending and giving back ----------

/** Take `amount` off a card for an order, inside the order's transaction. Fails whole if the money isn't there. */
export async function spendGiftCard(tx: Tx, d: { card: { id: string; codeHash: string }; amount: number; orderId: string; actorId?: string | null }) {
  if (!Number.isInteger(d.amount) || d.amount <= 0) throw new GiftCardError("Enter how much to take from the gift card.");
  // the hash too: a code replaced a moment ago can't be spent by whoever held the old one
  const res = await tx.giftCard.updateMany({ where: { id: d.card.id, codeHash: d.card.codeHash, status: "ACTIVE", balance: { gte: d.amount } }, data: { balance: { decrement: d.amount } } });
  if (!res.count) throw new GiftCardError("This gift card has just been used. Check its balance and try again.");
  return entry(tx, d.card.id, "SPENT", -d.amount, { orderId: d.orderId, actorId: d.actorId });
}

/** What cards paid for an order and haven't had back yet, per card (the last one used first). Locks the order. */
async function heldPerCard(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  const rows = await tx.giftCardEntry.findMany({ where: { orderId, kind: { in: ["SPENT", "RETURNED"] } }, orderBy: { createdAt: "desc" }, select: { cardId: true, delta: true } });
  const held = new Map<string, number>();
  for (const r of rows) held.set(r.cardId, (held.get(r.cardId) ?? 0) - r.delta);
  return held;
}

/** Up to how much of a refund goes back on the order's gift cards. */
export async function giftCardShare(tx: Tx, orderId: string, refund: number) {
  let held = 0;
  for (const v of (await heldPerCard(tx, orderId)).values()) held += v;
  return Math.min(held, refund);
}

/** Put up to `amount` back on the cards that paid for an order. Returns what went back (0 for other orders). */
export async function returnToGiftCards(tx: Tx, d: { orderId: string; amount: number; returnId?: string; actorId?: string | null; note?: string }) {
  let left = d.amount;
  // always lock cards in the same order, so two orders paid with the same cards can't deadlock
  const parts = [...(await heldPerCard(tx, d.orderId))].flatMap(([cardId, held]) => {
    const n = Math.min(left, held);
    left -= Math.max(0, n);
    return n > 0 ? [{ cardId, n }] : [];
  }).sort((a, b) => a.cardId.localeCompare(b.cardId));
  for (const p of parts) {
    await tx.giftCard.update({ where: { id: p.cardId }, data: { balance: { increment: p.n } } });
    await entry(tx, p.cardId, "RETURNED", p.n, { orderId: d.orderId, returnId: d.returnId, note: d.note, actorId: d.actorId });
  }
  return parts.reduce((s, p) => s + p.n, 0);
}

// ---------- the books ----------

/**
 * What we owe on gift cards at a moment, and what moved in a period:
 * opening + sold + returned − voided − spent = closing.
 */
export async function giftCardPosition(start: Date, end: Date) {
  const [before, moved, cards] = await Promise.all([
    db.giftCardEntry.aggregate({ where: { createdAt: { lt: start } }, _sum: { delta: true } }),
    db.giftCardEntry.groupBy({ by: ["kind"], where: { createdAt: { gte: start, lt: end } }, _sum: { delta: true } }),
    db.giftCard.aggregate({ where: { balance: { gt: 0 } }, _sum: { balance: true }, _count: { _all: true } }),
  ]);
  const of = (k: GiftCardEntryKind) => Math.abs(moved.find((m) => m.kind === k)?._sum.delta ?? 0);
  const opening = before._sum.delta ?? 0;
  const p = { opening, sold: of("SOLD"), spent: of("SPENT"), returned: of("RETURNED"), voided: of("VOIDED") };
  return { ...p, closing: opening + p.sold + p.returned - p.spent - p.voided, outstandingNow: cards._sum.balance ?? 0, cardsWithBalance: cards._count._all };
}
