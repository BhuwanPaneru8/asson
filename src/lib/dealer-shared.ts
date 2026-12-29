// Dealers and wholesale: numbers, labels and the pure sums. Client-safe.

export type WholesaleState = "PENDING_APPROVAL" | "CONFIRMED" | "DISPATCHED" | "CANCELLED";
export const WHOLESALE_LABEL: Record<WholesaleState, string> = { PENDING_APPROVAL: "Waiting for the owner", CONFIRMED: "Ready to send", DISPATCHED: "Sent", CANCELLED: "Cancelled" };
export const WHOLESALE_TONE: Record<WholesaleState, "warn" | "neutral" | "success"> = { PENDING_APPROVAL: "warn", CONFIRMED: "neutral", DISPATCHED: "success", CANCELLED: "neutral" };

export const dealerNo = (n: number) => `D${String(n).padStart(4, "0")}`;
export const wholesaleNo = (n: number) => `W${String(n).padStart(5, "0")}`;
export const receiptNo = (n: number) => `RCV-${String(n).padStart(5, "0")}`;

/** Paisa are stored as 32-bit whole numbers: the largest order, payment or credit limit we accept (Rs. 2 crore). */
export const MAX_AMOUNT = 2_000_000_000;

/**
 * What a dealer pays per piece (paisa, VAT included): the list's fixed price for the product, else the shop price
 * less the list's percentage. The discount rounds down to whole rupees, like every other discount.
 */
export function dealerPrice(shopPrice: number, discountPercent: number, fixed?: number | null) {
  if (fixed != null) return fixed;
  return shopPrice - Math.floor((shopPrice * discountPercent) / 10_000) * 100;
}

/** owed: unpaid invoices; committed: confirmed orders not sent yet; credit: money received and not used. */
export type CreditPosition = { owed: number; committed: number; credit: number; exposure: number };
export const creditPositionOf = (p: { owed: number; committed: number; credit: number }): CreditPosition => ({ ...p, exposure: p.owed + p.committed - p.credit });
export const withinLimit = (exposure: number, creditLimit: number) => exposure <= creditLimit;

export type AgeKey = "current" | "d30" | "d60" | "d90" | "d90plus";
export const DEALER_AGEING: { key: AgeKey; label: string; short: string; upTo: number }[] = [
  { key: "current", label: "Not yet due", short: "Not due", upTo: 0 },
  { key: "d30", label: "1–30 days late", short: "1–30 days", upTo: 30 },
  { key: "d60", label: "31–60 days late", short: "31–60 days", upTo: 60 },
  { key: "d90", label: "61–90 days late", short: "61–90 days", upTo: 90 },
  { key: "d90plus", label: "90+ days late", short: "90+ days", upTo: Infinity },
];

/** Whole days between two Nepal dates (YYYY-MM-DD): positive when `today` is after `due`. */
export const daysLate = (due: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);

export function ageInvoices(open: { due: string; outstanding: number }[], today: string) {
  const buckets: Record<AgeKey, number> = { current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 };
  for (const o of open) buckets[DEALER_AGEING.find((b) => daysLate(o.due, today) <= b.upTo)!.key] += o.outstanding;
  const total = open.reduce((s, o) => s + o.outstanding, 0);
  return { buckets, total, overdue: total - buckets.current };
}
