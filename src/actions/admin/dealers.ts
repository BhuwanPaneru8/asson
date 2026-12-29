"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { syncSoon } from "@/lib/cbms";
import { DISTRICTS } from "@/lib/config";
import { MAX_AMOUNT, wholesaleNo } from "@/lib/dealer-shared";
import { DealerError, findItems, saveDealer, savePriceList, setDealerPrice, setDealerTerms } from "@/lib/dealers";
import { reportError } from "@/lib/errors";
import { InvoiceError } from "@/lib/invoices";
import { ScopeError } from "@/lib/scope";
import { StockError } from "@/lib/stock";
import { approveOrder, cancelOrder, dispatchOrder, placeOrder, recordPayment, voidPayment } from "@/lib/wholesale";

// Dealers (lib/dealers.ts, lib/wholesale.ts): "dealers" runs accounts and orders, "dealers.credit" (owner) decides
// credit and prices, "finance" records the money.

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function failure(e: unknown, where: string): { ok: false; error: string } {
  if (e instanceof DealerError || e instanceof StockError || e instanceof ScopeError || e instanceof InvoiceError) return { ok: false, error: e.message };
  void reportError(where, e);
  return { ok: false, error: "Couldn't save that. Nothing was recorded — please try again." };
}
const invalid = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Check the details." });

const id = z.string().min(1).max(40);
const reasonSchema = z.string().trim().min(3, "Say why (it stays in the activity log)").max(300);
const rupees = z.coerce.number({ error: "Enter an amount in rupees" }).finite().min(0, "Enter an amount in rupees").max(MAX_AMOUNT / 100, "That amount is too large").transform((n) => Math.round(n * 100));

const dealerSchema = z.object({
  businessName: z.string().trim().min(2, "Enter the business name").max(120),
  pan: z.string().trim().regex(/^\d{9}$/, "The PAN is 9 digits"),
  district: z.string().refine((d) => DISTRICTS.includes(d), "Choose a district"),
  address: z.string().trim().min(2, "Enter the address").max(200),
  contactName: z.string().trim().min(2, "Enter the contact person").max(80),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,20}$/, "Enter a phone number"),
  email: z.union([z.literal(""), z.email("That email doesn't look right").max(120)]).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function saveDealerDetails(dealerId: string | null, input: z.input<typeof dealerSchema>): Promise<R<{ id: string }>> {
  const me = await requirePermission("dealers");
  const p = dealerSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const d = await db.$transaction((tx) => saveDealer(tx, me, dealerId, p.data));
    refresh();
    return { ok: true, id: d.id };
  } catch (e) {
    return failure(e, "saveDealerDetails");
  }
}

const termsSchema = z.object({
  creditLimit: rupees,
  paymentTermsDays: z.coerce.number().int("Terms are whole days").min(0).max(180, "Terms can be at most 180 days"),
  priceListId: z.string().max(40).transform((v) => v || null),
  active: z.boolean(),
});

export async function saveDealerTerms(dealerId: string, input: z.input<typeof termsSchema>): Promise<R> {
  const me = await requirePermission("dealers.credit");
  const p = termsSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    await db.$transaction((tx) => setDealerTerms(tx, me, dealerId, p.data));
    refresh();
    return { ok: true };
  } catch (e) {
    return failure(e, "saveDealerTerms");
  }
}

const listSchema = z.object({ name: z.string().trim().min(2, "Name the price list").max(60), discountPercent: z.coerce.number().int("Use a whole percentage").min(0).max(90, "At most 90%") });

export async function saveDealerPriceList(listId: string | null, input: z.input<typeof listSchema>): Promise<R<{ id: string }>> {
  const me = await requirePermission("dealers.credit");
  const p = listSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const l = await db.$transaction((tx) => savePriceList(tx, me, listId, p.data));
    refresh();
    return { ok: true, id: l.id };
  } catch (e) {
    return failure(e, "saveDealerPriceList");
  }
}

/** An empty price goes back to the list's percentage. */
export async function saveDealerPrice(listId: string, productId: string, price: string): Promise<R> {
  const me = await requirePermission("dealers.credit");
  const p = z.union([z.literal("").transform(() => null), rupees.refine((n) => n > 0, "Enter a price above zero")]).safeParse(price.trim());
  if (!p.success) return { ok: false, error: "Enter a price in rupees, or leave it empty." };
  try {
    await db.$transaction((tx) => setDealerPrice(tx, me, listId, productId, p.data));
    refresh();
    return { ok: true };
  } catch (e) {
    return failure(e, "saveDealerPrice");
  }
}

export async function searchDealerItems(dealerId: string, q: string) {
  await requirePermission("dealers");
  return findItems(String(dealerId), String(q).slice(0, 80));
}

const orderSchema = z.object({
  clientRef: z.uuid(), dealerId: id,
  lines: z.array(z.object({ variantId: id, quantity: z.number().int().min(1, "Quantities are at least 1").max(10_000, "At most 10,000 of one size") })).min(1, "Add at least one item").max(300, "At most 300 lines on one order"),
  expectedTotal: z.number().int().min(0),
  note: z.string().trim().max(500).optional(),
});

export async function placeWholesaleOrder(input: z.input<typeof orderSchema>): Promise<R<{ id: string; number: string; waiting: boolean }>> {
  const me = await requirePermission("dealers");
  const p = orderSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const o = await db.$transaction((tx) => placeOrder(tx, me, p.data), { timeout: 20_000 });
    refresh();
    return { ok: true, id: o.id, number: wholesaleNo(o.number), waiting: o.status === "PENDING_APPROVAL" };
  } catch (e) {
    return failure(e, "placeWholesaleOrder");
  }
}

export async function approveWholesaleOrder(orderId: string): Promise<R> {
  const me = await requirePermission("dealers.credit");
  try {
    await db.$transaction((tx) => approveOrder(tx, me, orderId));
    refresh();
    return { ok: true };
  } catch (e) {
    return failure(e, "approveWholesaleOrder");
  }
}

export async function cancelWholesaleOrder(orderId: string, reason: string): Promise<R> {
  const me = await requirePermission("dealers");
  const p = reasonSchema.safeParse(reason);
  if (!p.success) return invalid(p.error);
  try {
    await db.$transaction((tx) => cancelOrder(tx, me, orderId, p.data));
    refresh();
    return { ok: true };
  } catch (e) {
    return failure(e, "cancelWholesaleOrder");
  }
}

export async function dispatchWholesaleOrder(orderId: string, storeId: string): Promise<R<{ invoiceId: string; invoice: string }>> {
  const me = await requirePermission("dealers");
  if (!storeId) return { ok: false, error: "Pick where the goods leave from." };
  try {
    const inv = await db.$transaction((tx) => dispatchOrder(tx, me, { orderId, storeId }), { timeout: 30_000 });
    syncSoon();
    refresh();
    return { ok: true, invoiceId: inv.id, invoice: inv.number };
  } catch (e) {
    return failure(e, "dispatchWholesaleOrder");
  }
}

const paymentSchema = z.object({
  clientRef: z.uuid(), dealerId: id,
  amount: rupees.refine((n) => n > 0, "Enter the amount received"),
  method: z.enum(["CASH", "BANK", "CHEQUE", "ESEWA", "KHALTI", "FONEPAY"]),
  reference: z.string().trim().max(60).optional(),
  receivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
  note: z.string().trim().max(500).optional(),
});

export async function recordDealerPayment(input: z.input<typeof paymentSchema>): Promise<R<{ credit: number }>> {
  const me = await requirePermission("finance");
  const p = paymentSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const r = await db.$transaction((tx) => recordPayment(tx, me, p.data), { timeout: 20_000 });
    refresh();
    return { ok: true, credit: r.unallocated };
  } catch (e) {
    return failure(e, "recordDealerPayment");
  }
}

export async function voidDealerPayment(paymentId: string, reason: string): Promise<R> {
  const me = await requirePermission("finance");
  const p = reasonSchema.safeParse(reason);
  if (!p.success) return invalid(p.error);
  try {
    await db.$transaction((tx) => voidPayment(tx, me, paymentId, p.data), { timeout: 20_000 });
    refresh();
    return { ok: true };
  } catch (e) {
    return failure(e, "voidDealerPayment");
  }
}
