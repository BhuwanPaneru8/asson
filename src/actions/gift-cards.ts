"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { findApproverByPin } from "@/lib/approvals";
import { getOpenShift } from "@/lib/pos";
import { reportError } from "@/lib/errors";
import { clientIp } from "@/lib/client-ip";
import { localiseResult } from "@/lib/i18n/server";
import { requireStoreAccess, ScopeError } from "@/lib/scope";
import { GiftCardError, lookupCode, reissueLostSale, replaceCode, SELL_METHODS, sellGiftCard, setBlocked, voidGiftCard } from "@/lib/gift-cards";
import { giftCardNo, maskedCard } from "@/lib/gift-card-shared";
import { formatPrice } from "@/lib/utils";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (where: string, e: unknown, message: string) => {
  if (e instanceof GiftCardError || e instanceof ScopeError) return { ok: false as const, error: e.message };
  void reportError(where, e);
  return { ok: false as const, error: message };
};

// ---------- at the till ----------

const sellSchema = z.object({
  clientRef: z.string().min(8).max(64),
  value: z.number().int().positive(),
  method: z.enum(SELL_METHODS),
  tendered: z.number().int().positive().optional(),
  reference: z.string().trim().max(60).optional(),
  buyerName: z.string().trim().max(80).optional(),
  buyerPhone: z.string().trim().regex(/^9[678]\d{8}$/).optional().or(z.literal("")),
});
export type SoldCard = { id: string; no: string; code: string; value: number; change: number };

/** Sell a gift card. The code is in this answer and nowhere else: only its hash is stored. */
export async function sellGiftCardAction(input: z.input<typeof sellSchema>): Promise<R<{ card: SoldCard }>> {
  const me = await requirePermission("pos.sell");
  const p = sellSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].path[0] === "buyerPhone" ? "Enter a valid 10-digit mobile number, or leave it empty." : "Check the gift card's value and payment." };
  const shift = await getOpenShift(me.id);
  if (!shift) return { ok: false, error: "Open your shift before selling a gift card." };
  const view = (r: { card: { id: string; number: number; initialValue: number }; code: string; change: number }) => ({ ok: true as const, card: { id: r.card.id, no: giftCardNo(r.card.number), code: r.code, value: r.card.initialValue, change: r.change } });
  try {
    // the same sale sent again (the till never got the answer): one card, one payment, a fresh code
    const again = await db.$transaction((tx) => reissueLostSale(tx, me, p.data.clientRef));
    if (again) return view(again);
    const sold = await db.$transaction((tx) => sellGiftCard(tx, me, shift, p.data));
    refresh();
    return view(sold);
  } catch (e) {
    // the same sale arrived twice at once: the other one won, so hand back that card
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const won = await db.$transaction((tx) => reissueLostSale(tx, me, p.data.clientRef)).catch(() => null);
      if (won) return view(won);
    }
    return fail("sellGiftCard", e, "The gift card wasn't sold and no money is recorded. Please try again.");
  }
}

/** Balance check at the till. */
export async function checkGiftCard(code: string): Promise<R<{ no: string; balance: number }>> {
  const me = await requirePermission("pos.sell");
  const r = await lookupCode(String(code).slice(0, 60), `staff:${me.id}`);
  return r.ok ? { ok: true, no: maskedCard(r.card), balance: r.card.balance } : r;
}

export type ShiftCard = { id: string; no: string; value: number; method: string; at: string; status: "ACTIVE" | "BLOCKED" | "VOID"; canUndo: boolean };

/** Gift cards sold on this cashier's open shift, newest first. */
export async function shiftGiftCards(): Promise<ShiftCard[]> {
  const me = await requirePermission("pos.sell");
  const shift = await getOpenShift(me.id);
  if (!shift) return [];
  const cards = await db.giftCard.findMany({ where: { shiftId: shift.id }, orderBy: { createdAt: "desc" }, take: 50, include: { _count: { select: { entries: { where: { kind: "SPENT" } } } } } });
  return cards.map((c) => ({ id: c.id, no: maskedCard(c), value: c.initialValue, method: c.paidBy, at: c.createdAt.toISOString(), status: c.status, canUndo: c.status !== "VOID" && !c._count.entries }));
}

/** Undo a mistaken sale while its shift is open (needs a manager's PIN, like a return). */
export async function voidGiftCardAction(id: string, reason: string, pin?: string): Promise<R<{ message: string }>> {
  const me = await requirePermission("pos.sell");
  const shift = await getOpenShift(me.id);
  const card = await db.giftCard.findUnique({ where: { id: String(id) }, select: { shiftId: true } });
  if (!card || !shift || card.shiftId !== shift.id) return { ok: false, error: "Only a gift card sold on your open shift can be undone." };
  let approver = { id: me.id, name: me.name };
  if (!can(me, "approve.return")) {
    const found = await findApproverByPin(me.id, pin, "approve.return");
    if (!found.ok) return { ok: false, error: `A manager must approve this. ${found.error}` };
    approver = found.approver;
  }
  try {
    const c = await db.$transaction((tx) => voidGiftCard(tx, me, id, { reason: String(reason), approver }));
    refresh();
    return { ok: true, message: `Give back ${formatPrice(c.initialValue)}${c.paidBy === "CASH" ? " from the drawer" : " the way it was paid"}.` };
  } catch (e) {
    return fail("voidGiftCard", e, "The sale wasn't undone. Please try again.");
  }
}

// ---------- looking after cards (managers) ----------

/** Throws a readable error unless the card was sold at one of this person's shops. */
async function atMyShop(me: Awaited<ReturnType<typeof requirePermission>>, id: string) {
  const card = await db.giftCard.findUnique({ where: { id: String(id) }, select: { storeId: true } });
  if (!card) throw new GiftCardError("Gift card not found.");
  await requireStoreAccess(me, card.storeId);
}

/** A new code for a lost card. The old one stops working; the balance stays. */
export async function newGiftCardCode(id: string, reason: string): Promise<R<{ card: SoldCard }>> {
  const me = await requirePermission("giftcards"); // outside the try: its redirect must not be caught
  try {
    await atMyShop(me, id);
    const r = await db.$transaction((tx) => replaceCode(tx, me, id, String(reason)));
    refresh();
    return { ok: true, card: { id: r.card.id, no: giftCardNo(r.card.number), code: r.code, value: r.card.balance, change: 0 } };
  } catch (e) {
    return fail("newGiftCardCode", e, "The code wasn't changed. Please try again.");
  }
}

export async function blockGiftCard(id: string, blocked: boolean, reason: string): Promise<R> {
  const me = await requirePermission("giftcards");
  try {
    await atMyShop(me, id);
    await db.$transaction((tx) => setBlocked(tx, me, id, !!blocked, String(reason)));
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("blockGiftCard", e, "Nothing was changed. Please try again.");
  }
}

// ---------- shoppers ----------

export type BalanceState = { error?: string; card?: string; balance?: number } | undefined;

/** Balance check on the website. The code is sent in the form's body, so it never lands in a link or a log. */
export async function giftCardBalance(_: BalanceState, form: FormData): Promise<BalanceState> {
  const r = await lookupCode(String(form.get("code") ?? "").slice(0, 60), `ip:${clientIp(await headers())}`);
  return localiseResult(r.ok ? { card: maskedCard(r.card), balance: r.card.balance } : { error: r.error });
}
