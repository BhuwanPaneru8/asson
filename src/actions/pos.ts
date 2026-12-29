"use server";

import { reportError } from "@/lib/errors";
import { refresh, revalidateTag } from "next/cache";
import { earnForOrder } from "@/lib/loyalty";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { GiftCard, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission, verifyPassword, getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { onShiftClose, onShiftOpen } from "@/lib/cash";
import { can, discountLimitPercent, type Role } from "@/lib/permissions";
import { buildDaySummary, dayBounds, expectedCashForShift, getOpenShift, getShop, isDayLocked, ktmDate, lookupVariants } from "@/lib/pos";
import { allocateOrder, StockError, stockByLocation } from "@/lib/stock";
import { findApproverByPin } from "@/lib/approvals";
import { scopeFor } from "@/lib/scope";
import { transitionOrder, TransitionError } from "@/lib/orders";
import { formatOrderNumber, formatPrice } from "@/lib/utils";
import { store as storeConfig } from "@/lib/config";
import { flagOfflineSale, offlineSaleTime, priceIsGenuine, unsyncedOffline } from "@/lib/pos-offline";
import { createShopOrder, ShopOrderError, stockElsewhere } from "@/lib/shop-orders";
import { issueInvoice } from "@/lib/invoices";
import { GiftCardError, lookupCode, spendGiftCard } from "@/lib/gift-cards";
import { amountDue, giftCardNo, maskedCard } from "@/lib/gift-card-shared";
import { syncSoon } from "@/lib/cbms";
import { dispatchNotifications } from "@/lib/notifications";
import { after } from "next/server";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const rupeesToPaisa = (n: number) => Math.round(n * 100);

// ---------- Product lookup (scan or search) ----------

export type PosItem = { variantId: string; sku: string; name: string; color: string; size: string; price: number; stock: number; image: string | null };

export async function posLookup(query: string): Promise<PosItem[]> {
  const me = await requirePermission("pos.sell");
  // the till sells from its own shop, so show that shop's count (never the purchase cost)
  const [hits, shift] = await Promise.all([lookupVariants(query), getOpenShift(me.id)]);
  const here = shift ? await stockByLocation(hits.map((h) => h.variantId)) : null;
  return hits.map((v) => ({ variantId: v.variantId, sku: v.sku, name: v.name, color: v.color, size: v.size, price: v.price, stock: here ? here.get(v.variantId)?.get(shift!.storeId) ?? 0 : v.stock, image: v.image }));
}

// ---------- Shifts ----------

export async function openShift(openingFloatRupees: number, storeId?: string): Promise<R> {
  const me = await requirePermission("pos.sell");
  const float = rupeesToPaisa(openingFloatRupees);
  if (!Number.isFinite(float) || float < 0 || float > 50_000_00) return { ok: false, error: "Enter the cash in the drawer (Rs. 0 – 50,000)." };
  if (await getOpenShift(me.id)) return { ok: false, error: "You already have an open shift." };
  // only at a shop this cashier works at
  const store = await getShop(storeId, await scopeFor(me));
  if (!store) return { ok: false, error: "You're not assigned to a shop yet. Ask the owner to add you under Customers & team." };
  if (storeId && store.id !== storeId) return { ok: false, error: "You can only open a shift at a shop you work at." };
  if (await isDayLocked(store.id, ktmDate())) return { ok: false, error: `Today has already been closed and locked at ${store.name}. Ask the owner to reopen tomorrow.` };
  await db.$transaction(async (tx) => {
    const s = await tx.shift.create({ data: { storeId: store.id, cashierId: me.id, openingFloat: float } });
    await onShiftOpen(tx, s, me); // the float leaves the shop's safe
    await audit(tx, me, { action: "shift.open", entity: ["Shift", s.id], summary: `${me.name} opened a shift at ${store.name} with ${formatPrice(float)} in the drawer` });
  });
  refresh();
  return { ok: true };
}

export async function closeShift(countedCashRupees: number, note?: string): Promise<R<{ expected: number; counted: number; difference: number }>> {
  const me = await requirePermission("pos.sell");
  const shift = await getOpenShift(me.id);
  if (!shift) return { ok: false, error: "No open shift." };
  // a till still holding offline sales for this shift would leave them out of the count
  const waiting = await unsyncedOffline({ shiftId: shift.id });
  if (waiting.sales) return { ok: false, error: `${waiting.sales} sale${waiting.sales > 1 ? "s" : ""} made offline on this shift ${waiting.sales > 1 ? "haven't" : "hasn't"} reached the server yet. Connect the till to the internet and let ${waiting.sales > 1 ? "them" : "it"} sync, then close the shift.` };
  const counted = rupeesToPaisa(countedCashRupees);
  if (!Number.isFinite(counted) || counted < 0) return { ok: false, error: "Enter the cash you counted." };
  const expected = await expectedCashForShift(shift.id);
  const difference = counted - expected;
  if (difference !== 0 && !note?.trim()) return { ok: false, error: `Cash is ${difference > 0 ? "over" : "short"} by ${formatPrice(Math.abs(difference))}. Add a note explaining why.` };
  // close, put the counted cash back in the safe's book, and log it: all or nothing
  const closed = await db.$transaction(async (tx) => {
    const res = await tx.shift.updateMany({
      where: { id: shift.id, status: "OPEN" },
      data: { status: "CLOSED", closedAt: new Date(), expectedCash: expected, countedCash: counted, difference, closeNote: note?.trim().slice(0, 300) || null, closedById: me.id },
    });
    if (!res.count) return false;
    await onShiftClose(tx, shift, counted, me);
    await audit(tx, me, { action: "shift.close", entity: ["Shift", shift.id], summary: `${me.name} closed the shift: counted ${formatPrice(counted)}, expected ${formatPrice(expected)}${difference ? ` — ${difference > 0 ? "over" : "SHORT"} ${formatPrice(Math.abs(difference))}: ${note?.trim().slice(0, 120)}` : " — balanced"}`, changes: { expected, counted, difference } });
    return true;
  });
  if (!closed) return { ok: false, error: "This shift was already closed." };
  refresh();
  return { ok: true, expected, counted, difference };
}

// ---------- Sale ----------

const saleSchema = z.object({
  clientRef: z.string().min(8).max(64),
  lines: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(50) })).min(1).max(100),
  discount: z.object({ type: z.enum(["PERCENT", "AMOUNT"]), value: z.number().min(0), reason: z.string().trim().max(120) }).nullable(),
  approverPin: z.string().regex(/^\d{4,6}$/).optional(),
  tenders: z.array(z.object({
    method: z.enum(["CASH", "ESEWA_QR", "KHALTI_QR", "FONEPAY_QR", "CARD", "BANK", "VOUCHER", "GIFT_CARD"]),
    amount: z.number().int().positive(),
    tendered: z.number().int().positive().optional(),
    reference: z.string().trim().max(60).optional(),
  })).min(1).max(6),
  customer: z.object({
    name: z.string().trim().max(80).optional(),
    phone: z.string().trim().regex(/^9[678]\d{8}$/).optional().or(z.literal("")),
    /** a business buyer's PAN: printed on a full tax invoice (they can claim the VAT) */
    pan: z.string().trim().regex(/^\d{9}$/).optional().or(z.literal("")),
  }).optional(),
  /** A sale the till made while offline, now being sent: when it happened, on which shift, at which prices. */
  offline: z.object({
    soldAt: z.iso.datetime(),
    shiftId: z.string().min(1).max(40),
    prices: z.array(z.object({ variantId: z.string(), price: z.number().int().positive(), issuedAt: z.iso.datetime(), sig: z.string().max(64) })).min(1).max(100),
  }).optional(),
});

export type PosSaleInput = z.input<typeof saleSchema>;

class SaleError extends Error {}

export async function createPosSale(input: PosSaleInput): Promise<R<{ orderId: string; number: string; change: number }>> {
  const me = await requirePermission("pos.sell");
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Some sale details are invalid. Check items and payments." };
  const d = parsed.data;

  // Idempotency: a double-tap or a retried request returns the original sale
  const existing = await db.order.findUnique({ where: { clientRef: d.clientRef }, select: { id: true, number: true } });
  if (existing) return { ok: true, orderId: existing.id, number: formatOrderNumber(existing.number), change: 0 };

  // An offline sale belongs to the shift it was made on (it may have closed since), and only its own cashier sends it
  const off = d.offline;
  const shift = off ? await db.shift.findFirst({ where: { id: off.shiftId, cashierId: me.id } }) : await getOpenShift(me.id);
  if (!shift) return { ok: false, error: off ? "This sale was made on another cashier's shift. The cashier who made it must sign in on this till to send it." : "Open your shift before selling." };

  // Merge duplicate scans of the same variant
  const qty = new Map<string, number>();
  for (const l of d.lines) qty.set(l.variantId, (qty.get(l.variantId) ?? 0) + l.quantity);
  const variants = await db.variant.findMany({
    where: { id: { in: [...qty.keys()] } },
    include: { product: { select: { id: true, name: true, slug: true, price: true, status: true, images: { take: 1, orderBy: { position: "asc" }, select: { url: true } } } } },
  });
  if (variants.length !== qty.size) return { ok: false, error: "An item in this sale no longer exists. Remove it and rescan." };

  // Prices always come from the database, never from the till. Offline, the till charged a price from a list
  // we signed; that price stands (it's what the customer paid). One we can't verify is kept and flagged.
  const unitPrice = new Map(variants.map((v) => [v.id, v.product.price]));
  const unverified: string[] = [];
  if (off) {
    for (const v of variants) {
      const p = off.prices.find((x) => x.variantId === v.id);
      if (!p) return { ok: false, error: "An item in this offline sale has no price. Contact your manager." };
      if (p.price !== v.product.price && !priceIsGenuine({ storeId: shift.storeId, ...p }, shift.openedAt)) unverified.push(v.id);
      unitPrice.set(v.id, p.price);
    }
  }
  const subtotal = variants.reduce((s, v) => s + unitPrice.get(v.id)! * qty.get(v.id)!, 0);

  // Discount with accountability: employee + amount + reason + approver
  let discount = 0;
  let approverId: string | null = null;
  if (d.discount && d.discount.value > 0) {
    discount = d.discount.type === "PERCENT" ? Math.floor((subtotal * Math.min(d.discount.value, 100)) / 100 / 100) * 100 : Math.min(rupeesToPaisa(d.discount.value), subtotal);
    if (!d.discount.reason) return { ok: false, error: "Add a reason for the discount." };
    const percent = (discount / subtotal) * 100;
    // no approval PIN can be checked offline, so the till only allows the cashier's own limit (and never above the offline cap)
    if (off && (d.approverPin || percent > Math.min(discountLimitPercent(me.role as Role), storeConfig.posOffline.maxDiscountPercent))) return { ok: false, error: "This offline sale has a discount above what's allowed without a manager. Contact your manager." };
    if (percent > discountLimitPercent(me.role as Role)) {
      if (!d.approverPin) return { ok: false, error: `A ${percent.toFixed(1)}% discount needs a ${percent > 15 ? "owner" : "manager"}'s PIN.` };
      const found = await findApproverByPin(me.id, d.approverPin, "approve.discount");
      if (!found.ok) return { ok: false, error: found.error };
      if (percent > discountLimitPercent(found.approver.role)) return { ok: false, error: "Discounts above 15% need the owner's PIN." };
      approverId = found.approver.id;
    }
  }
  const total = subtotal - discount;

  // Tenders must cover the sale exactly; cash may be over-tendered (we give change)
  const paid = d.tenders.reduce((s, t) => s + t.amount, 0);
  if (paid !== total) return { ok: false, error: `Payments (${formatPrice(paid)}) must equal the total (${formatPrice(total)}).` };
  let change = 0;
  for (const t of d.tenders) {
    if (t.method === "CASH" && t.tendered != null) {
      if (t.tendered < t.amount) return { ok: false, error: "Cash received is less than the cash amount." };
      change += t.tendered - t.amount;
    }
  }

  if (off && d.tenders.some((t) => t.method === "VOUCHER" || t.method === "GIFT_CARD" || t.method === "BANK" || (t.method !== "CASH" && !t.reference))) return { ok: false, error: "This offline sale has a payment the till can't take offline. Contact your manager." };

  // Store-credit vouchers: must exist, be active and cover the amount applied
  const voucherTenders = d.tenders.filter((t) => t.method === "VOUCHER");
  for (const t of voucherTenders) {
    const code = t.reference?.trim().toUpperCase();
    if (!code) return { ok: false, error: "Enter the voucher code." };
    const v = await db.coupon.findUnique({ where: { code } });
    if (!v || !v.isCredit || !v.active || (v.endsAt && v.endsAt < new Date())) return { ok: false, error: `Voucher ${code} isn't valid.` };
    if (v.value < t.amount) return { ok: false, error: `Voucher ${code} has only ${formatPrice(v.value)} left.` };
    t.reference = code;
  }

  // Gift cards: found by their secret code, which is then forgotten (the sale keeps only the card's number)
  const giftCards: { card: GiftCard; amount: number }[] = [];
  for (const t of d.tenders.filter((x) => x.method === "GIFT_CARD")) {
    const found = await lookupCode(t.reference ?? "", `staff:${me.id}`);
    if (!found.ok) return { ok: false, error: found.error };
    if (found.card.balance < t.amount) return { ok: false, error: `Gift card ${giftCardNo(found.card.number)} has only ${formatPrice(found.card.balance)} left.` };
    t.reference = maskedCard(found.card);
    giftCards.push({ card: found.card, amount: t.amount });
  }
  giftCards.sort((a, b) => a.card.id.localeCompare(b.card.id)); // always lock cards in the same order
  const giftCardAmount = giftCards.reduce((s, g) => s + g.amount, 0);

  // Link a known customer by phone (counts toward their history)
  const phone = d.customer?.phone || "";
  const customer = phone ? await db.user.findFirst({ where: { phone, role: "CUSTOMER" }, select: { id: true, email: true } }) : null;
  const store = await db.store.findUniqueOrThrow({ where: { id: shift.storeId }, select: { id: true, name: true } });
  // (an offline sale is recorded even if the product was taken off sale since: the goods have left)
  const inactive = off ? undefined : variants.find((v) => v.product.status !== "ACTIVE");
  if (inactive) return { ok: false, error: `${inactive.product.name} is not for sale.` };
  const when = off ? offlineSaleTime(off.soldAt, shift.openedAt) : { at: new Date(), clockWasOff: false };
  const offlineNote = off ? ` · made offline${when.clockWasOff ? " (the till's clock was wrong, so it's dated when it reached the server)" : ""}` : "";

  try {
    const order = await db.$transaction(async (tx) => {
      for (const t of voucherTenders) {
        const res = await tx.coupon.updateMany({ where: { code: t.reference!, active: true, isCredit: true, value: { gte: t.amount } }, data: { value: { decrement: t.amount }, usedCount: { increment: 1 } } });
        if (!res.count) throw new SaleError(`Voucher ${t.reference} was just used. Check its balance.`);
        await tx.coupon.updateMany({ where: { code: t.reference!, value: 0 }, data: { active: false } });
      }
      const o = await tx.order.create({
        data: {
          channel: "STORE",
          clientRef: d.clientRef,
          createdAt: when.at,
          userId: customer?.id,
          email: customer?.email ?? "",
          phone,
          status: "DELIVERED",
          paymentStatus: "PAID",
          paymentMethod: "IN_STORE",
          subtotal, discount, shippingFee: 0, total, giftCardAmount,
          discountReason: discount ? d.discount!.reason : null,
          discountApprovedById: approverId,
          cashierId: me.id,
          shiftId: shift.id,
          shippingMethod: "store",
          shippingAddress: { store: store.name, fullName: d.customer?.name || "Walk-in customer", phone } as Prisma.InputJsonValue,
          items: {
            create: variants.map((v) => ({
              variantId: v.id, productId: v.product.id, name: v.product.name, slug: v.product.slug, sku: v.sku,
              color: v.color, size: v.size, image: v.product.images[0]?.url ?? "", unitPrice: unitPrice.get(v.id)!, quantity: qty.get(v.id)!,
              unitCost: v.costPrice,
            })),
          },
          tenders: { create: d.tenders.map((t) => ({ method: t.method, amount: t.amount, tendered: t.method === "CASH" ? t.tendered ?? t.amount : null, reference: t.reference || null })) },
          events: { create: { status: "DELIVERED", actor: me.email, createdAt: when.at, message: `Sold in store by ${me.name}${discount ? ` · discount ${formatPrice(discount)} (${d.discount!.reason})` : ""}${offlineNote}` } },
        },
        select: { id: true, number: true, items: { select: { id: true, variantId: true, quantity: true } } },
      });
      for (const g of giftCards) await spendGiftCard(tx, { ...g, orderId: o.id, actorId: me.id });
      // stock comes from this shop only, handed over on the spot (picked)
      // offline: the goods already left, so take what the system has and flag the rest (never below zero)
      const short = await allocateOrder(tx, { orderId: o.id, only: store.id, picked: true, actorId: me.id, allowShort: !!off, note: `Store sale · ${store.name}${off ? " (offline)" : ""}`, lines: o.items.map((i) => ({ orderItemId: i.id, variantId: i.variantId!, quantity: i.quantity, label: i.variantId! })) });
      if (off) await flagOfflineSale(tx, me, { orderId: o.id, number: o.number, storeId: store.id, shift, soldAt: when.at, short, unverified, variants });
      for (const v of variants) await tx.product.update({ where: { id: v.product.id }, data: { soldCount: { increment: qty.get(v.id)! } } });
      if (customer) await earnForOrder(tx, o.id); // a store sale is delivered on the spot
      // the tax invoice is numbered with the sale: if anything here fails, the number isn't used
      await issueInvoice(tx, o.id, { actorId: me.id, buyerPan: d.customer?.pan || null, buyerName: d.customer?.name || null });
      if (discount) {
        const approver = approverId ? await tx.user.findUnique({ where: { id: approverId }, select: { name: true } }) : null;
        await audit(tx, me, { action: "pos.discount", entity: ["Order", o.id], summary: `${formatOrderNumber(o.number)}: ${formatPrice(discount)} discount (${((discount / subtotal) * 100).toFixed(1)}%) on ${formatPrice(subtotal)} — ${d.discount!.reason}${approver ? ` · approved by ${approver.name}` : ""}`, changes: { subtotal, discount, approverId } });
      }
      return o;
    });
    revalidateTag("products", { expire: 60 });
    syncSoon();
    refresh(); // shift totals on the till
    return { ok: true, orderId: order.id, number: formatOrderNumber(order.number), change };
  } catch (e) {
    if (e instanceof SaleError || e instanceof GiftCardError) return { ok: false, error: e.message };
    if (e instanceof StockError) {
      const v = variants.find((x) => x.id === e.variantId);
      const here = v ? (await stockByLocation([v.id])).get(v.id)?.get(store.id) ?? 0 : 0;
      return { ok: false, error: v ? `${v.product.name} (${v.color} ${v.size}): the system shows only ${here} at ${store.name}. Recount, or ask a manager to adjust or transfer stock.` : e.message };
    }
    // a concurrent duplicate submit hit the unique clientRef — return the sale that won
    const dup = await db.order.findUnique({ where: { clientRef: d.clientRef }, select: { id: true, number: true } });
    if (dup) return { ok: true, orderId: dup.id, number: formatOrderNumber(dup.number), change };
    void reportError("createPosSale", e);
    return { ok: false, error: "The sale didn't go through and no stock was taken. Please try again." };
  }
}

// ---------- Click-and-collect hand-over ----------

export type PickupRow = { orderId: string; number: string; name: string; phone: string; units: number; due: number; readyAt: string | null };

/** Orders waiting at this till's shop. Search by order number (AS001234 / 1234) or phone. */
export async function listPickups(query = ""): Promise<{ ok: true; rows: PickupRow[] } | { ok: false; error: string }> {
  const me = await requirePermission("pos.sell");
  const shift = await getOpenShift(me.id);
  if (!shift) return { ok: false, error: "Open your shift first." };
  const q = query.trim();
  const num = Number(q.replace(/^AS0*/i, ""));
  const rows = await db.order.findMany({
    where: {
      pickupStoreId: shift.storeId, status: "PACKED",
      ...(q ? { OR: [...(Number.isInteger(num) && num > 0 ? [{ number: num }] : []), { phone: { contains: q.replace(/\D/g, "") || q } }] } : {}),
    },
    select: { id: true, number: true, phone: true, total: true, giftCardAmount: true, paymentStatus: true, shippingAddress: true, items: { select: { quantity: true } }, events: { where: { status: "PACKED" }, select: { createdAt: true }, take: 1 } },
    orderBy: { updatedAt: "asc" },
    take: 50,
  });
  return {
    ok: true,
    rows: rows.map((o) => ({
      orderId: o.id, number: formatOrderNumber(o.number), name: (o.shippingAddress as { fullName?: string }).fullName ?? "", phone: o.phone,
      units: o.items.reduce((s, i) => s + i.quantity, 0), due: amountDue(o), readyAt: o.events[0]?.createdAt.toISOString() ?? null,
    })),
  };
}

const collectSchema = z.object({
  orderId: z.string(),
  method: z.enum(["CASH", "ESEWA_QR", "KHALTI_QR", "FONEPAY_QR", "CARD", "BANK"]).optional(),
  tendered: z.number().int().positive().optional(),
  reference: z.string().trim().max(60).optional(),
});

/**
 * Hand a ready pickup order to the customer. Anything still due is taken here and recorded as a
 * tender on this cashier's shift, so it's in the drawer count and the day's closing.
 */
export async function collectPickup(input: z.input<typeof collectSchema>): Promise<R<{ change: number }>> {
  const me = await requirePermission("pos.sell");
  const p = collectSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the payment details." };
  const d = p.data;
  const shift = await getOpenShift(me.id);
  if (!shift) return { ok: false, error: "Open your shift before handing over orders." };
  const order = await db.order.findUnique({ where: { id: d.orderId }, select: { number: true, status: true, total: true, giftCardAmount: true, paymentStatus: true, pickupStoreId: true, shiftId: true, pickupStore: { select: { name: true } } } });
  if (!order?.pickupStoreId) return { ok: false, error: "This isn't a pickup order." };
  if (order.pickupStoreId !== shift.storeId) return { ok: false, error: `This order is for pickup at ${order.pickupStore?.name}, not this shop.` };
  if (order.status !== "PACKED") return { ok: false, error: "This order isn't ready for pickup." };
  const due = amountDue(order);
  let change = 0;
  if (due > 0) {
    if (!d.method) return { ok: false, error: `Take ${formatPrice(due)} before handing it over.` };
    if (d.method === "CASH") {
      const given = d.tendered ?? due;
      if (given < due) return { ok: false, error: "Cash received is less than the amount due." };
      change = given - due;
    } else if (!d.reference) return { ok: false, error: "Enter the payment reference." };
  }
  try {
    await transitionOrder({
      orderId: d.orderId, to: "DELIVERED", actor: me.email, actorId: me.id, handover: true,
      message: `Collected at ${order.pickupStore?.name}${due ? ` · paid ${formatPrice(due)} at the counter` : ""}`,
      within: async (tx) => {
        // money taken now goes on this shift; an order already paid at a till keeps that shift (its cash is in that drawer)
        await tx.order.update({ where: { id: d.orderId }, data: { cashierId: me.id, ...(due > 0 || !order.shiftId ? { shiftId: shift.id } : {}) } });
        if (due > 0) await tx.tender.create({ data: { orderId: d.orderId, method: d.method!, amount: due, tendered: d.method === "CASH" ? d.tendered ?? due : null, reference: d.reference || null } });
      },
    });
  } catch (e) {
    if (e instanceof TransitionError) return { ok: false, error: e.message };
    void reportError("collectPickup", e);
    return { ok: false, error: "Couldn't record the hand-over. Nothing was saved — please try again." };
  }
  refresh();
  return { ok: true, change };
}

// ---------- Daily closing ----------

export async function lockDay(date: string, note?: string, storeId?: string): Promise<R> {
  const me = await requirePermission("closing");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > ktmDate()) return { ok: false, error: "Invalid date." };
  const store = await getShop(storeId, await scopeFor(me));
  if (!store || (storeId && store.id !== storeId)) return { ok: false, error: "You can only close the day at a shop you manage." };
  if (await isDayLocked(store.id, date)) return { ok: false, error: "This day is already locked." };
  const summary = await buildDaySummary(store.id, date);
  if (!summary.allShiftsClosed) return { ok: false, error: "Close every shift before locking the day." };
  const waiting = await unsyncedOffline({ storeId: store.id, before: dayBounds(date).end });
  if (waiting.sales) return { ok: false, error: `${waiting.sales} offline sale${waiting.sales > 1 ? "s" : ""} on ${waiting.tills > 1 ? `${waiting.tills} tills` : "a till"} here ${waiting.sales > 1 ? "haven't" : "hasn't"} synced yet. Connect ${waiting.tills > 1 ? "them" : "it"} to the internet first.` };
  if (summary.cash.difference !== 0 && !note?.trim()) return { ok: false, error: "There is a cash difference. Add a closing note before locking." };
  await db.$transaction(async (tx) => {
    const dc = await tx.dayClose.create({ data: { storeId: store.id, date, summary: summary as unknown as Prisma.InputJsonValue, note: note?.trim().slice(0, 500) || null, lockedById: me.id } });
    await audit(tx, me, { action: "day.lock", entity: ["DayClose", dc.id], summary: `Locked ${date} at ${store.name}${summary.cash.difference ? ` with cash difference ${formatPrice(summary.cash.difference)}: ${note?.trim().slice(0, 120)}` : " (cash balanced)"}` });
  });
  refresh();
  return { ok: true };
}

// ---------- Approval PIN ----------

export async function setApprovalPin(password: string, pin: string): Promise<R> {
  const me = await getCurrentUser();
  if (!me || !can(me, "approve.discount")) return { ok: false, error: "Only managers and owners can set an approval PIN." };
  if (!/^\d{4,6}$/.test(pin)) return { ok: false, error: "PIN must be 4–6 digits." };
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) return { ok: false, error: "Choose a less guessable PIN (no repeats or sequences)." };
  const user = await db.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(password, user.passwordHash))) return { ok: false, error: "Your password is incorrect." };
  // PINs must be unique across approvers so the till knows who approved
  const others = await db.user.findMany({ where: { id: { not: me.id }, approvalPinHash: { not: null } }, select: { approvalPinHash: true } });
  for (const o of others) if (await bcrypt.compare(pin, o.approvalPinHash!)) return { ok: false, error: "Choose a different PIN." };
  await db.user.update({ where: { id: me.id }, data: { approvalPinHash: await bcrypt.hash(pin, 10) } });
  await audit(db, me, { action: "auth.pin_set", entity: ["User", me.id], summary: `${me.name} set a new approval PIN` });
  return { ok: true };
}

// ---------- Ordering from another location ----------

export type ElsewhereItem = PosItem & { elsewhere: { storeId: string; name: string; quantity: number }[] };

/** Search for the "order for a customer" panel: this shop's count and where else it is. */
export async function posOrderLookup(query: string): Promise<ElsewhereItem[]> {
  const me = await requirePermission("pos.sell");
  const shift = await getOpenShift(me.id);
  if (!shift) return [];
  const hits = await posLookup(query);
  const other = await stockElsewhere(hits.map((h) => h.variantId), shift.storeId);
  return hits.map((h) => ({ ...h, elsewhere: other.get(h.variantId) ?? [] }));
}

const shopOrderSchema = z.object({
  clientRef: z.string().min(8).max(64),
  lines: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(50) })).min(1).max(30),
  customer: z.object({ name: z.string().max(80), phone: z.string().max(20) }),
  fulfil: z.enum(["PICKUP", "DELIVERY"]),
  address: z.object({ line1: z.string().max(200), city: z.string().max(80), district: z.string().max(40) }).optional(),
  pay: z.enum(["NOW", "LATER"]),
  tender: z.object({ method: z.enum(["CASH", "ESEWA_QR", "KHALTI_QR", "FONEPAY_QR", "CARD", "BANK"]), tendered: z.number().int().positive().optional(), reference: z.string().max(60).optional() }).optional(),
});

/** The cashier orders sizes the shop doesn't have, from another location: collect here later, or delivered. */
export async function createShopOrderAction(input: z.input<typeof shopOrderSchema>): Promise<R<{ orderId: string; number: string; total: number; change: number }>> {
  const me = await requirePermission("pos.sell");
  const p = shopOrderSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the order details." };
  const shift = await getOpenShift(me.id);
  if (!shift) return { ok: false, error: "Open your shift first." };
  try {
    const o = await db.$transaction((tx) => createShopOrder(tx, { ...me, email: me.email }, shift, p.data), { timeout: 15_000 });
    revalidateTag("products", { expire: 60 });
    after(() => dispatchNotifications().catch(() => {}));
    refresh();
    return { ok: true, orderId: o.id, number: formatOrderNumber(o.number), total: o.total, change: o.change };
  } catch (e) {
    if (e instanceof ShopOrderError) return { ok: false, error: e.message };
    const dup = await db.order.findUnique({ where: { clientRef: p.data.clientRef }, select: { id: true, number: true, total: true } });
    if (dup) return { ok: true, orderId: dup.id, number: formatOrderNumber(dup.number), total: dup.total, change: 0 };
    void reportError("createShopOrder", e);
    return { ok: false, error: "The order didn't go through and nothing was taken. Please try again." };
  }
}
