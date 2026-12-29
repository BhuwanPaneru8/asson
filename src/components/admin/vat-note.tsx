import { store } from "@/lib/config";
import { vatStart } from "@/lib/vat-basis";

/** Shown with profit figures until the accountant confirms when the business became VAT-registered. */
export function VatNote() {
  if (vatStart()) return null;
  return <p className="mb-4 rounded-md bg-[#fbf1df] px-4 py-3 text-[14px] text-warn">Sales here still include the {store.vatPercent}% VAT in our prices, because the VAT registration date isn&apos;t confirmed. If we&apos;re registered, that VAT isn&apos;t ours and real profit is lower. Ask the accountant for the date.</p>;
}
