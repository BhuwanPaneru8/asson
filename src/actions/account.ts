"use server";

import { refresh, revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { destroySession, getCurrentUser, requireUser, verifyPassword } from "@/lib/auth";
import { CustomerDataError, eraseCustomer } from "@/lib/customer-data";
import { withinLimit } from "@/lib/rate-limit";
import { addressFields, fieldErrors, phoneSchema, withProvince } from "@/lib/validators";
import { CUSTOMER_CANCELLABLE, TransitionError, transitionOrder } from "@/lib/orders";
import { store } from "@/lib/config";
import { after } from "next/server";
import { dispatchNotifications } from "@/lib/notifications";
import { localiseResult } from "@/lib/i18n/server";
import { createExchange, ExchangeError } from "@/lib/exchanges";
import { changeAddress, EditError, reduceItem, swapSize } from "@/lib/order-edits";
import { ensureCartId } from "@/lib/cart";
import { StockError } from "@/lib/stock";
import { profileConsent, setConsent } from "@/lib/consent";

type R = { ok: boolean; error?: string; fieldErrors?: Record<string, string> };

async function saveAddressImpl(input: unknown, id?: string): Promise<R & { id?: string }> {
  const user = await requireUser();
  const parsed = addressFields.extend({ isDefault: z.boolean().optional() }).transform(withProvince).safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  const { isDefault, ...a } = parsed.data;
  const count = await db.address.count({ where: { userId: user.id } });
  const makeDefault = isDefault || count === 0;
  const saved = await db.$transaction(async (tx) => {
    if (makeDefault) await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    if (id) {
      const own = await tx.address.findFirst({ where: { id, userId: user.id } });
      if (!own) throw new Error("not found");
      return tx.address.update({ where: { id }, data: { ...a, line2: a.line2 || null, postalCode: a.postalCode || null, ...(makeDefault ? { isDefault: true } : {}) } });
    }
    return tx.address.create({ data: { ...a, line2: a.line2 || null, postalCode: a.postalCode || null, userId: user.id, isDefault: makeDefault } });
  });
  refresh();
  return { ok: true, id: saved.id };
}

async function deleteAddressImpl(id: string): Promise<R> {
  const user = await requireUser();
  const a = await db.address.findFirst({ where: { id, userId: user.id } });
  if (!a) return { ok: false, error: "Address not found." };
  await db.address.delete({ where: { id } });
  if (a.isDefault) {
    const next = await db.address.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
    if (next) await db.address.update({ where: { id: next.id }, data: { isDefault: true } });
  }
  refresh();
  return { ok: true };
}

async function setDefaultAddressImpl(id: string): Promise<R> {
  const user = await requireUser();
  await db.$transaction([
    db.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } }),
    db.address.updateMany({ where: { id, userId: user.id }, data: { isDefault: true } }),
  ]);
  refresh();
  return { ok: true };
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema.or(z.literal("")),
  // "MM-DD", no year: we only need the day to say happy birthday
  birthday: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a valid day").refine((d) => !["02-30", "02-31", "04-31", "06-31", "09-31", "11-31"].includes(d), "Choose a valid day").optional().or(z.literal("")),
  offers: z.boolean().optional(),
});

async function updateProfileImpl(input: unknown): Promise<R> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  const { name, birthday, offers } = parsed.data, phone = parsed.data.phone || null;
  await db.$transaction(async (tx) => {
    const before = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } });
    await tx.user.update({ where: { id: user.id }, data: { name, phone, ...(birthday !== undefined ? { birthday: birthday || null } : {}) } });
    if (offers === undefined) return;
    // only this account's own agreement can be switched off here, and it doesn't stay behind on an old number
    for (const p of new Set([before.phone, phone])) if (p && (p !== phone || !offers) && (await profileConsent(tx, user.id, p))) await setConsent(tx, p, false, { source: "PROFILE", userId: user.id });
    if (offers && phone) await setConsent(tx, phone, true, { source: "PROFILE", userId: user.id });
  });
  refresh();
  return { ok: true };
}

/** Delete my account: needs the password, so a phone left signed in isn't enough. Can't be undone. */
async function deleteMyAccountImpl(password: string): Promise<R> {
  const user = await requireUser();
  if (!(await withinLimit(`erase:${user.id}`, 5, 15 * 60_000))) return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (typeof password !== "string" || !(await verifyPassword(password, passwordHash))) return { ok: false, error: "Current password is incorrect." };
  try {
    // no name in the activity log: it can't be erased later
    await db.$transaction((tx) => eraseCustomer(tx, { id: user.id, name: "Customer", role: "CUSTOMER" }, user.id, "by the customer"));
  } catch (e) {
    if (e instanceof CustomerDataError) return { ok: false, error: e.message };
    throw e;
  }
  await destroySession();
  return { ok: true };
}

async function ownOrder(orderId: string) {
  const user = await getCurrentUser();
  const order = await db.order.findUnique({ where: { id: orderId }, select: { id: true, userId: true, email: true, status: true, updatedAt: true, events: { where: { status: "DELIVERED" }, select: { createdAt: true } } } });
  if (!order) return null;
  // signed-in owners, or guests holding the unguessable order link
  if (order.userId && order.userId !== user?.id) return null;
  return { order, actor: user?.email ?? order.email };
}

async function cancelOrderImpl(orderId: string, reason?: string): Promise<R> {
  const o = await ownOrder(orderId);
  if (!o) return { ok: false, error: "Order not found." };
  if (!CUSTOMER_CANCELLABLE.includes(o.order.status)) return { ok: false, error: "This order has already been packed and can't be cancelled. You can return it after delivery." };
  try {
    await transitionOrder({ orderId, to: "CANCELLED", actor: o.actor, message: `Cancelled by customer${reason ? `: ${reason.slice(0, 200)}` : ""}` });
  } catch (e) {
    return { ok: false, error: e instanceof TransitionError ? e.message : "Couldn't cancel. Please contact support." };
  }
  revalidateTag("products", { expire: 60 });
  after(() => dispatchNotifications().catch(() => {}));
  refresh();
  return { ok: true };
}

async function requestReturnImpl(orderId: string, reason: string): Promise<R> {
  const o = await ownOrder(orderId);
  if (!o) return { ok: false, error: "Order not found." };
  if (o.order.status !== "DELIVERED") return { ok: false, error: "Only delivered orders can be returned." };
  const deliveredAt = o.order.events[0]?.createdAt ?? o.order.updatedAt;
  if (Date.now() - deliveredAt.getTime() > store.returnWindowDays * 86400000) return { ok: false, error: `The ${store.returnWindowDays}-day return window for this order has closed.` };
  try {
    await transitionOrder({ orderId, to: "RETURN_REQUESTED", actor: o.actor, message: `Return requested: ${reason.slice(0, 200) || "No reason given"}` });
  } catch (e) {
    return { ok: false, error: e instanceof TransitionError ? e.message : "Couldn't request a return." };
  }
  refresh();
  return { ok: true };
}

const exchangeSchema = z.object({ lines: z.array(z.object({ orderItemId: z.string(), quantity: z.number().int().min(0).max(99), newVariantId: z.string() })).min(1).max(50), reason: z.string().max(300) });

async function requestExchangeImpl(orderId: string, input: unknown): Promise<R> {
  const o = await ownOrder(orderId);
  if (!o) return { ok: false, error: "Order not found." };
  const p = exchangeSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Choose the new size for at least one item." };
  try {
    await db.$transaction((tx) => createExchange(tx, { orderId, lines: p.data.lines, reason: p.data.reason, actor: o.actor }), { timeout: 15_000 });
  } catch (e) {
    if (e instanceof ExchangeError || e instanceof StockError) return { ok: false, error: e.message };
    throw e;
  }
  revalidateTag("products", { expire: 60 });
  after(() => dispatchNotifications().catch(() => {}));
  refresh();
  return { ok: true };
}

// ---------- Changing my order before it's packed ----------

/** The customer as the one making the change (on the order timeline; their own id if signed in). */
async function asCustomer(orderId: string) {
  const o = await ownOrder(orderId);
  if (!o) return null;
  const user = await getCurrentUser();
  return { id: user?.id ?? "", name: o.actor, role: "CUSTOMER" };
}
async function myEdit(orderId: string, f: (actor: { id: string; name: string; role: string }) => Promise<unknown>): Promise<R> {
  const me = await asCustomer(orderId);
  if (!me) return { ok: false, error: "Order not found." };
  try {
    await f(me);
  } catch (e) {
    if (e instanceof EditError || e instanceof StockError) return { ok: false, error: e.message };
    throw e;
  }
  revalidateTag("products", { expire: 60 });
  after(() => dispatchNotifications().catch(() => {}));
  refresh();
  return { ok: true };
}
async function changeMyAddressImpl(orderId: string, address: unknown): Promise<R> {
  return myEdit(orderId, (me) => db.$transaction((tx) => changeAddress(tx, me, { orderId, address })));
}
async function reduceMyItemImpl(orderId: string, orderItemId: string, quantity: number): Promise<R> {
  return myEdit(orderId, (me) => db.$transaction((tx) => reduceItem(tx, me, { orderId, orderItemId: String(orderItemId), quantity: Number(quantity) })));
}
async function swapMySizeImpl(orderId: string, orderItemId: string, newVariantId: string): Promise<R> {
  return myEdit(orderId, (me) => db.$transaction((tx) => swapSize(tx, me, { orderId, orderItemId: String(orderItemId), newVariantId: String(newVariantId) })));
}

/** Put the same sizes back in the bag (what's still on sale and in stock). */
async function buyAgainImpl(orderId: string): Promise<R & { added?: number; skipped?: number }> {
  const o = await ownOrder(orderId);
  if (!o) return { ok: false, error: "Order not found." };
  const items = await db.orderItem.findMany({ where: { orderId }, select: { variantId: true, quantity: true, variant: { select: { stock: true, product: { select: { status: true } } } } } });
  const cartId = await ensureCartId();
  let added = 0, skipped = 0;
  for (const i of items) {
    if (!i.variantId || !i.variant || i.variant.product.status !== "ACTIVE" || i.variant.stock <= 0) { skipped++; continue; }
    const existing = await db.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId: i.variantId } }, select: { quantity: true } });
    const quantity = Math.min((existing?.quantity ?? 0) + i.quantity, i.variant.stock, store.maxQtyPerItem);
    await db.cartItem.upsert({ where: { cartId_variantId: { cartId, variantId: i.variantId } }, update: { quantity }, create: { cartId, variantId: i.variantId, quantity } });
    added++;
  }
  if (added) await db.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } });
  refresh();
  if (!added) return { ok: false, error: "None of these are available right now." };
  return { ok: true, added, skipped };
}

const reviewSchema = z.object({
  productId: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(2, "Add a short title").max(80),
  body: z.string().trim().min(10, "Tell us a little more (10+ characters)").max(2000),
  fit: z.enum(["Runs small", "True to size", "Runs large"]).optional(),
});

async function submitReviewImpl(input: unknown): Promise<R> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in to write a review." };
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const purchased = await db.orderItem.findFirst({ where: { productId: d.productId, order: { userId: user.id, status: "DELIVERED" } }, select: { id: true } });
  await db.$transaction(async (tx) => {
    await tx.review.upsert({
      where: { productId_userId: { productId: d.productId, userId: user.id } },
      update: { rating: d.rating, title: d.title, body: d.body, fit: d.fit, verified: !!purchased },
      create: { ...d, userId: user.id, verified: !!purchased },
    });
    const agg = await tx.review.aggregate({ where: { productId: d.productId, status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
    await tx.product.update({ where: { id: d.productId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count._all } });
  });
  revalidateTag("products", { expire: 0 });
  refresh();
  return { ok: true };
}

// Shoppers see these messages in their language (see lib/i18n localise).
export async function saveAddress(...args: Parameters<typeof saveAddressImpl>) { return localiseResult(await saveAddressImpl(...args)); }
export async function deleteAddress(...args: Parameters<typeof deleteAddressImpl>) { return localiseResult(await deleteAddressImpl(...args)); }
export async function setDefaultAddress(...args: Parameters<typeof setDefaultAddressImpl>) { return localiseResult(await setDefaultAddressImpl(...args)); }
export async function updateProfile(...args: Parameters<typeof updateProfileImpl>) { return localiseResult(await updateProfileImpl(...args)); }
export async function deleteMyAccount(...args: Parameters<typeof deleteMyAccountImpl>) { return localiseResult(await deleteMyAccountImpl(...args)); }
export async function cancelOrder(...args: Parameters<typeof cancelOrderImpl>) { return localiseResult(await cancelOrderImpl(...args)); }
export async function requestReturn(...args: Parameters<typeof requestReturnImpl>) { return localiseResult(await requestReturnImpl(...args)); }
export async function requestExchange(...args: Parameters<typeof requestExchangeImpl>) { return localiseResult(await requestExchangeImpl(...args)); }
export async function changeMyAddress(...args: Parameters<typeof changeMyAddressImpl>) { return localiseResult(await changeMyAddressImpl(...args)); }
export async function reduceMyItem(...args: Parameters<typeof reduceMyItemImpl>) { return localiseResult(await reduceMyItemImpl(...args)); }
export async function swapMySize(...args: Parameters<typeof swapMySizeImpl>) { return localiseResult(await swapMySizeImpl(...args)); }
export async function buyAgain(...args: Parameters<typeof buyAgainImpl>) { return localiseResult(await buyAgainImpl(...args)); }
export async function submitReview(...args: Parameters<typeof submitReviewImpl>) { return localiseResult(await submitReviewImpl(...args)); }
