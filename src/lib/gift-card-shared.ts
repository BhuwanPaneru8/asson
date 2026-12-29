// Client-safe gift card helpers (server logic: lib/gift-cards.ts).

/** No 0/O, 1/I/L: codes are read aloud and typed by hand. 16 of these is about 79 bits, far beyond guessing. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 16;

/** What someone typed or scanned → the bare code, or null when it can't be one. */
export function normaliseCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === CODE_LENGTH && [...c].every((x) => CODE_ALPHABET.includes(x)) ? c : null;
}

/** "ABCDEFGHJKMNPQRS" → "ABCD-EFGH-JKMN-PQRS" (how it's shown and printed). */
export const formatCode = (code: string) => code.match(/.{1,4}/g)!.join("-");

/** The card's number: on the receipt, safe to show; it can't spend the card. */
export const giftCardNo = (n: number) => `GC-${String(n).padStart(6, "0")}`;
/** "GC-000012", "gc12" or "12" → 12. */
export function parseGiftCardNo(s: string) {
  const m = /^\s*(?:GC-?)?0*(\d{1,9})\s*$/i.exec(s);
  return m ? Number(m[1]) : null;
}

/** How staff and customers see which card it was, without the code. */
export const maskedCard = (c: { number: number; last4: string }) => `${giftCardNo(c.number)} ••••${c.last4}`;

type Money = { total: number; giftCardAmount: number };
/** What the customer pays in cash, by QR or online: the total less what gift cards covered. */
export const payable = (o: Money) => o.total - o.giftCardAmount;
/** What is still to be collected right now. */
export const amountDue = (o: Money & { paymentStatus: string }) => (o.paymentStatus === "PAID" ? 0 : payable(o));
