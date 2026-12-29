/** Ways money goes back for an online order. No cash: that leaves a counted drawer, so it's a return at a till. */
export const REFUND_WAYS = [
  { id: "ESEWA_QR", label: "eSewa" },
  { id: "KHALTI_QR", label: "Khalti" },
  { id: "FONEPAY_QR", label: "Fonepay" },
  { id: "BANK", label: "Bank transfer" },
  { id: "CARD", label: "Card" },
  { id: "STORE_CREDIT", label: "Store credit" },
] as const;
export type RefundWay = (typeof REFUND_WAYS)[number]["id"];

/** Ways an online payment can have reached us when it's marked received by hand. */
export const PAID_WAYS = REFUND_WAYS.filter((w) => w.id !== "STORE_CREDIT");
