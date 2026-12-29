import { store } from "./config";

// Whether a figure has VAT to take out. Prices and delivery fees include VAT, which belongs to the government, so
// profit is counted without it, from the day the business is registered (`store.vatRegisteredFrom`). Until the
// accountant confirms that day nothing is taken out, and the screens say the figures include VAT.

/** The first moment of the registration day in Nepal, or null while it isn't confirmed. */
export const vatStart = () => (store.vatRegisteredFrom ? new Date(`${store.vatRegisteredFrom}T00:00:00+05:45`) : null);

/** Is VAT taken out of a sale made at this moment? */
export function vatApplies(at: Date = new Date()) {
  const from = vatStart();
  return !!from && at >= from;
}

/** A VAT-inclusive amount (paisa) without its VAT, rounded as on the tax invoice. */
export const withoutVat = (inclusive: number) => inclusive - Math.round((inclusive * store.vatPercent) / (100 + store.vatPercent));

/** What a price brings in, for a margin worked out today. */
export const netPrice = (price: number, at?: Date) => (vatApplies(at) ? withoutVat(price) : price);

/** Adds up amounts of which some include VAT to take out, rounding once at the end. */
export class VatSum {
  private taxed = 0;
  private plain = 0;
  add(amount: number, taxed: boolean) { if (taxed) this.taxed += amount; else this.plain += amount; return this; }
  get gross() { return this.taxed + this.plain; }
  get net() { return withoutVat(this.taxed) + this.plain; }
}
