"use server";

import { reportError, reportErrorSoon } from "@/lib/errors";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { realEmail } from "@/lib/password-reset";
import { db } from "@/lib/db";
import { getCart } from "@/lib/cart";
import { getCurrentUser } from "@/lib/auth";
import { store, type ShippingMethodId } from "@/lib/config";
import { computeTotals, evaluateCoupon, type Totals } from "@/lib/pricing";
import { getDeliveryRates } from "@/lib/delivery";
import { rateFor, etaLabel } from "@/lib/delivery-shared";
import { addressSchema, fieldErrors, phoneSchema, type AddressInput } from "@/lib/validators";
import { onlinePaymentsEnabled } from "@/lib/payments";
import { limitReached, withinLimit } from "@/lib/rate-limit";
import { after } from "next/server";
import { dispatchNotifications, queueOrderNotice } from "@/lib/notifications";
import { formatPrice } from "@/lib/utils";
import { maxRedeemable, pointsValue } from "@/lib/loyalty-shared";
import { clientIp } from "@/lib/client-ip";
import { allocateOrder, StockError } from "@/lib/stock";
import { resolveReferral } from "@/lib/referrals";
import { getLocale, localiseResult } from "@/lib/i18n/server";
import type { GiftCard } from "@prisma/client";
import { GiftCardError, lookupCode, spendGiftCard } from "@/lib/gift-cards";
import { maskedCard } from "@/lib/gift-card-shared";
import { enqueue } from "@/lib/jobs";
import { setConsent } from "@/lib/consent";
import { metaCapiOn, readConsent } from "@/lib/marketing";

const methodIds = ["standard", "express"] as [ShippingMethodId, ...ShippingMethodId[]];

type Delivery = { known: boolean; serviceable: boolean; codAvailable: boolean; expressAvailable: boolean; eta: string | null };
export type Quote =
  | { ok: true; totals: Totals; delivery: Delivery; points: PointsQuote; giftCard?: GiftCardQuote; coupon?: { code: string; description: string | null } }
  | { ok: false; error: string; totals: Totals; delivery: Delivery; points: PointsQuote; giftCard?: GiftCardQuote };

/** used: what the card pays now; due: what's left to pay (0 = the card covers the whole order) */
type GiftCardQuote = { ok: true; card: string; balance: number; used: number; due: number } | { ok: false; error: string };

/** balance: the shopper's points; usable: how many can go on this bag; used: applied now */
type PointsQuote = { balance: number; usable: number; used: number };

async function pointsFor(userId: string | undefined, bagAfterCoupon: number, want: boolean): Promise<PointsQuote> {
  if (!userId) return { balance: 0, usable: 0, used: 0 };
  const u = await db.user.findUnique({ where: { id: userId }, select: { points: true } });
  const balance = u?.points ?? 0;
  const usable = maxRedeemable(balance, bagAfterCoupon);
  return { balance, usable, used: want ? usable : 0 };
}

/** Unknown coupon or store-credit codes one network may try in 15 minutes. */
const CODE_TRIES = 15;

/** What a gift card would pay towards `total`. The code only ever travels in the request body, never in a link. */
async function giftCardFor(code: string, ip: string, total: number): Promise<GiftCardQuote> {
  const found = await lookupCode(code.slice(0, 60), `ip:${ip}`);
  if (!found.ok) return found;
  if (!found.card.balance) return { ok: false, error: "This gift card has nothing left on it." };
  const used = Math.min(found.card.balance, total);
  return { ok: true, card: maskedCard(found.card), balance: found.card.balance, used, due: total - used };
}

/** Live price quote for the checkout summary. Always recomputed on the server. */
async function quoteCheckoutImpl(input: { couponCode?: string; shippingMethod: string; district?: string; usePoints?: boolean; pickup?: boolean; giftCardCode?: string }): Promise<Quote> {
  const [cart, user] = await Promise.all([getCart(), getCurrentUser()]);
  // click-and-collect has no delivery fee
  const rate = input.pickup ? null : rateFor(await getDeliveryRates(), input.district);
  const wanted = (methodIds as string[]).includes(input.shippingMethod) ? (input.shippingMethod as ShippingMethodId) : "standard";
  const method = wanted === "express" && !rate?.expressAvailable ? "standard" : wanted;
  const delivery: Delivery = rate
    ? { known: true, serviceable: rate.serviceable, codAvailable: rate.codAvailable, expressAvailable: rate.expressAvailable, eta: etaLabel(rate, method) }
    : { known: false, serviceable: true, codAvailable: true, expressAvailable: false, eta: null };
  const code = input.couponCode?.trim().toUpperCase();
  const lines = cart.lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity }));
  // store-credit codes are money: stop anyone trying codes until one works. Only unknown codes count, so shoppers
  // who type a real coupon (even one their bag is too small for) never run out of tries.
  const guess = code ? `code:${clientIp(await headers())}` : "";
  const blocked = !!code && (await limitReached(guess, CODE_TRIES));
  const coupon = code && !blocked ? await db.coupon.findUnique({ where: { code } }) : null;
  // not a coupon? it may be a friend's referral code (first orders only; re-checked with phone and email at order time)
  const referral = code && !blocked && !coupon ? await resolveReferral(db, code, { userId: user?.id, email: user?.email }, cart.subtotal) : null;
  if (code && !blocked && !coupon && !referral) await withinLimit(guess, CODE_TRIES, 15 * 60_000);
  const check = referral ? referral.check : code ? evaluateCoupon(coupon, cart.subtotal) : null;
  const couponDiscount = check?.ok ? check.discount : 0;
  const points = await pointsFor(user?.id, cart.subtotal - couponDiscount, !!input.usePoints);
  const totals = computeTotals(lines, { method, rate, coupon: check, pointsDiscount: pointsValue(points.used) });
  const giftCard = input.giftCardCode ? await giftCardFor(input.giftCardCode, clientIp(await headers()), totals.total) : undefined;
  if (blocked) return { ok: false, error: "Too many attempts. Please try again in a few minutes.", totals, delivery, points, giftCard };
  if (check && !check.ok) return { ok: false, error: check.reason, totals, delivery, points, giftCard };
  return { ok: true, totals, delivery, points, giftCard, ...(check?.ok ? { coupon: { code: check.coupon.code, description: check.coupon.description } } : {}) };
}

const orderSchema = z.object({
  // optional: many shoppers here have no email; the mobile number is what the rider and order texts use
  email: z.string().trim().toLowerCase().max(254).default("").refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email"),
  phone: phoneSchema,
  addressId: z.string().optional(),
  address: addressSchema.optional(),
  saveAddress: z.boolean().default(false),
  shippingMethod: z.enum(methodIds),
  paymentMethod: z.enum(["COD", "ONLINE"]),
  couponCode: z.string().trim().toUpperCase().max(40).optional(),
  note: z.string().trim().max(500).optional(),
  usePoints: z.boolean().default(false),
  /** a gift card and how much the shopper was shown it would pay */
  giftCard: z.object({ code: z.string().trim().min(1).max(60), amount: z.number().int().positive() }).optional(),
  /** they ticked "text me offers" */
  offers: z.boolean().default(false),
  /** click-and-collect instead of courier delivery */
  pickupStoreId: z.string().optional(),
  pickupName: z.string().trim().min(2, "Enter the name of the person collecting").max(80).optional(),
});

export type PlaceOrderState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

class CheckoutError extends Error {}

async function placeOrderImpl(input: z.input<typeof orderSchema>): Promise<PlaceOrderState> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { error: "Please check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const user = await getCurrentUser();
  // no email typed: a signed-in shopper's own (real) address, otherwise none
  const data = { ...parsed.data, email: parsed.data.email || (user && realEmail(user.email) ? user.email.toLowerCase() : "") };
  const locale = await getLocale(); // order SMS can follow the shopper's language

  const h = await headers();
  const ip = clientIp(h);
  if (data.couponCode && (await limitReached(`code:${ip}`, CODE_TRIES))) return { error: "Too many attempts. Please try again in a few minutes." };
  if (!(await withinLimit(`order:${ip}`, 20, 60 * 60_000))) return { error: "Too many orders from this network. Please try again later." };

  const cart = await getCart();
  if (!cart.id || cart.lines.length === 0) return { error: "Your bag is empty." };
  // Meta Conversions API: only for shoppers who chose "Accept all" (the job sends from our server)
  const jar = await cookies();
  const adReport = metaCapiOn() && (await readConsent()) === "all"
    ? { ip, userAgent: h.get("user-agent"), fbp: jar.get("_fbp")?.value ?? null, fbc: jar.get("_fbc")?.value ?? null, url: h.get("referer") }
    : null;
  const unavailable = cart.lines.find((l) => !l.available);
  if (unavailable) return { error: `${unavailable.name} (${unavailable.size}) ${unavailable.stock > 0 ? `has only ${unavailable.stock} left` : "is sold out"}. Please update your bag.` };
  if (data.paymentMethod === "ONLINE" && !(store.onlinePaymentsLive && onlinePaymentsEnabled())) return { error: "Online payment isn't available right now. Please choose Cash on Delivery." };

  // Where it goes: a shop counter (click-and-collect, free) or an address (courier)
  let address: AddressInput | undefined;
  let rate: ReturnType<typeof rateFor> = null;
  let shop: { id: string; name: string; address: string; hours: string | null; phone: string | null } | null = null;
  if (data.pickupStoreId) {
    shop = await db.store.findFirst({ where: { id: data.pickupStoreId, active: true, pickup: true, kind: "SHOP" }, select: { id: true, name: true, address: true, hours: true, phone: true } });
    if (!shop) return { error: "That shop isn't taking pickup orders right now. Please choose another one." };
    if (!data.pickupName) return { error: "Tell us who will collect the order.", fieldErrors: { pickupName: "Enter the name of the person collecting" } };
  } else {
    address = data.address;
    if (data.addressId) {
      if (!user) return { error: "Please sign in to use a saved address." };
      const saved = await db.address.findFirst({ where: { id: data.addressId, userId: user.id } });
      if (!saved) return { error: "That address is no longer available." };
      address = { fullName: saved.fullName, phone: saved.phone, line1: saved.line1, line2: saved.line2 ?? "", city: saved.city, district: saved.district, state: saved.state, postalCode: saved.postalCode ?? "" };
    }
    if (!address) return { error: "Add a delivery address.", fieldErrors: { "address.line1": "Required" } };
    rate = rateFor(await getDeliveryRates(), address.district)!;
    if (!rate.serviceable) return { error: `Sorry, we don't deliver to ${address.district} yet. Call us and we'll arrange it.` };
    if (data.shippingMethod === "express" && !rate.expressAvailable) return { error: `Express delivery isn't available in ${address.district}. Please choose standard delivery.` };
  }

  const coupon = data.couponCode ? await db.coupon.findUnique({ where: { code: data.couponCode } }) : null;
  const referral = data.couponCode && !coupon ? await resolveReferral(db, data.couponCode, { userId: user?.id, email: data.email, phone: data.phone }, cart.subtotal) : null;
  const couponCheck = referral ? referral.check : data.couponCode ? evaluateCoupon(coupon, cart.subtotal) : null;
  if (couponCheck && !couponCheck.ok) return { error: couponCheck.reason };
  const points = await pointsFor(user?.id, cart.subtotal - (couponCheck?.ok ? couponCheck.discount : 0), data.usePoints);
  const totals = computeTotals(cart.lines, { method: data.shippingMethod, rate, coupon: couponCheck, pointsDiscount: pointsValue(points.used) });
  // a gift card is a way to pay, not a discount: the order keeps its full total, and only the rest is collected
  let giftCard: GiftCard | null = null;
  let giftCardAmount = 0;
  if (data.giftCard) {
    const found = await lookupCode(data.giftCard.code, `ip:${ip}`);
    if (!found.ok) return { error: found.error };
    giftCard = found.card;
    giftCardAmount = Math.min(giftCard.balance, totals.total);
    if (giftCardAmount < Math.min(data.giftCard.amount, totals.total)) return { error: "This gift card has just been used. Check its balance and try again." };
  }
  const due = totals.total - giftCardAmount;
  const covered = giftCardAmount > 0 && due === 0;
  if (data.paymentMethod === "COD" && !covered && rate && !rate.codAvailable) return { error: `Cash on delivery isn't available in ${address!.district} yet.` };
  if (data.paymentMethod === "COD" && due > store.codMaxOrder) return { error: `${shop ? "Paying at the shop" : "Cash on Delivery"} is available for orders up to ${formatPrice(store.codMaxOrder)}.` };
  const shippingAddress = shop
    ? { pickup: true, storeId: shop.id, store: shop.name, storeAddress: shop.address, hours: shop.hours, storePhone: shop.phone, fullName: data.pickupName!, phone: data.phone, country: store.country }
    : { ...address!, line2: address!.line2 || null, postalCode: address!.postalCode || null, country: store.country, zone: rate!.zone, etaMaxDays: data.shippingMethod === "express" ? 1 : rate!.etaMaxDays };

  let orderId: string;
  try {
    orderId = await db.$transaction(async (tx) => {
      if (coupon && couponCheck?.ok && coupon.isCredit) {
        // store credit: draw down the balance atomically
        const res = await tx.coupon.updateMany({ where: { id: coupon.id, active: true, value: { gte: couponCheck.discount } }, data: { value: { decrement: couponCheck.discount }, usedCount: { increment: 1 } } });
        if (res.count === 0) throw new CheckoutError("This store credit has just been used. Please try again.");
        await tx.coupon.updateMany({ where: { id: coupon.id, value: 0 }, data: { active: false } });
      } else if (coupon && couponCheck?.ok) {
        const res = await tx.coupon.updateMany({
          where: { id: coupon.id, ...(coupon.usageLimit != null ? { usedCount: { lt: coupon.usageLimit } } : {}) },
          data: { usedCount: { increment: 1 } },
        });
        if (res.count === 0) throw new CheckoutError("This coupon has just reached its usage limit.");
      }
      if (points.used > 0) {
        // spend points atomically: never below zero, even with two checkouts at once
        const res = await tx.user.updateMany({ where: { id: user!.id, points: { gte: points.used } }, data: { points: { decrement: points.used } } });
        if (res.count === 0) throw new CheckoutError("Your points balance just changed. Please review your order and try again.");
      }
      const order = await tx.order.create({
        data: {
          userId: user?.id,
          locale,
          pointsRedeemed: points.used,
          pointsDiscount: totals.pointsDiscount,
          email: data.email,
          phone: data.phone,
          // nothing to collect: treated like any prepaid order
          paymentMethod: covered ? "ONLINE" : data.paymentMethod,
          ...(covered ? { paymentStatus: "PAID" as const } : {}),
          giftCardAmount,
          subtotal: totals.subtotal,
          discount: totals.discount,
          shippingFee: totals.shippingFee,
          total: totals.total,
          couponCode: couponCheck?.ok ? couponCheck.coupon.code : null,
          shippingMethod: shop ? "pickup" : data.shippingMethod,
          shippingAddress,
          pickupStoreId: shop?.id ?? null,
          referrerId: referral?.check.ok ? referral.referrerId : null,
          customerNote: data.note || null,
          items: {
            create: cart.lines.map((l) => ({
              variantId: l.variantId, productId: l.productId, name: l.name, slug: l.slug,
              sku: "", color: l.color, size: l.size, image: l.image, unitPrice: l.unitPrice, quantity: l.quantity,
            })),
          },
          events: { create: { status: "PENDING", message: "Order placed", actor: user?.email ?? "guest" } },
        },
        select: { id: true, items: { select: { id: true, variantId: true, quantity: true, name: true, size: true } } },
      });
      // Atomic, race-safe stock reservation per location (conditional decrements, see lib/stock.ts):
      // two shoppers can never both buy the last unit. Records where each unit comes from.
      await allocateOrder(tx, {
        orderId: order.id,
        lines: order.items.map((i) => ({ orderItemId: i.id, variantId: i.variantId!, quantity: i.quantity, label: `${i.name} (${i.size})` })),
        actorId: user?.id,
        prefer: shop?.id, // click-and-collect: take it off the pickup shop's shelf when it's there
        toDistrict: address?.district, // delivery: nearest location that can send the whole order
      });
      if (giftCard && giftCardAmount) await spendGiftCard(tx, { card: giftCard, amount: giftCardAmount, orderId: order.id, actorId: user?.id });
      // fill SKU snapshot
      const variants = await tx.variant.findMany({ where: { id: { in: cart.lines.map((l) => l.variantId) } }, select: { id: true, sku: true, costPrice: true } });
      for (const v of variants) await tx.orderItem.updateMany({ where: { orderId: order.id, variantId: v.id }, data: { sku: v.sku, unitCost: v.costPrice } });
      for (const l of cart.lines) await tx.product.update({ where: { id: l.productId }, data: { soldCount: { increment: l.quantity } } });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id! } });
      if (user && address && data.saveAddress && !data.addressId) {
        const count = await tx.address.count({ where: { userId: user.id } });
        await tx.address.create({ data: { ...address, line2: address.line2 || null, postalCode: address.postalCode || null, userId: user.id, isDefault: count === 0 } });
      }
      if (user && !user.phone) await tx.user.update({ where: { id: user.id }, data: { phone: data.phone } });
      if (user && referral?.check.ok) await tx.user.updateMany({ where: { id: user.id, referredById: null }, data: { referredById: referral.referrerId } });
      if (points.used > 0) await tx.pointsEntry.create({ data: { userId: user!.id, delta: -points.used, reason: "REDEEM", orderId: order.id } });
      if (data.offers) await setConsent(tx, data.phone, true, { source: "CHECKOUT", userId: user?.id });
      await queueOrderNotice(tx, order.id, "placed");
      if (adReport) await enqueue(tx, "ads.purchase", { orderId: order.id, ...adReport }, { key: `ads.purchase:${order.id}` });
      return order.id;
    }, { timeout: 15_000 });
  } catch (e) {
    if (e instanceof CheckoutError || e instanceof StockError || e instanceof GiftCardError) return { error: e.message };
    void reportError("placeOrder failed", e);
    return { error: "We couldn't place your order. You have not been charged — please try again." };
  }

  revalidateTag("products", { expire: 60 });
  revalidatePath("/", "layout"); // header bag count + any cached stock views
  after(() => dispatchNotifications().catch(reportErrorSoon("dispatchNotifications")));
  redirect(`/orders/${orderId}?placed=1`);
}

// Shoppers see these messages in their language (the logic above stays in English; see lib/i18n localise).
export async function quoteCheckout(...args: Parameters<typeof quoteCheckoutImpl>) {
  const q = await localiseResult(await quoteCheckoutImpl(...args));
  return q.giftCard && !q.giftCard.ok ? { ...q, giftCard: await localiseResult(q.giftCard) } : q;
}
export async function placeOrder(...args: Parameters<typeof placeOrderImpl>) { return localiseResult(await placeOrderImpl(...args)); }
