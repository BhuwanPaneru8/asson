"use client";

import { createPortal } from "react-dom";
import type { SoldCard } from "@/actions/gift-cards";
import { store } from "@/lib/config";
import { code128Svg } from "@/lib/barcode";
import { formatDateTime, formatPrice } from "@/lib/utils";

/**
 * The slip the customer takes: the only place the code is ever written down. It's printed straight from this
 * screen (see printOfflineReceipt), because the server can't show the code again.
 */
export function GiftCardSlip({ card, shop, at }: { card: SoldCard; shop?: string; at: string }) {
  return createPortal(
    <div id="till-receipt" className="hidden print:block">
      <div className="mx-auto w-[302px] bg-white p-3 text-center font-mono text-[12px] leading-snug text-black print:p-0">
        <p className="font-display text-[22px]">{store.name.toLowerCase()}.</p>
        <p>{shop ?? store.storeAddress}</p>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="text-[14px] font-bold">GIFT CARD</p>
        <p className="text-[24px] font-bold">{formatPrice(card.value)}</p>
        <p className="mt-2 text-[11px]">Code</p>
        <p className="whitespace-nowrap text-[17px] font-bold">{card.code}</p>
        <div className="mt-2 h-[14mm] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: code128Svg(card.code.replaceAll("-", "")) }} />
        <p className="mt-2">{card.no} · {formatDateTime(at)}</p>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="text-[11px]">Spend it in our shops or online, all at once or a little at a time. It never expires and can&apos;t be exchanged for cash.</p>
        <p className="mt-1 text-[11px] font-bold">Keep this slip safe: whoever has the code can spend it.</p>
        <p className="mt-1 text-[11px]">This is not a tax invoice. You get one when you spend the card.</p>
        <p className="mt-1 text-[11px]">{store.supportPhone}</p>
      </div>
    </div>,
    document.body,
  );
}

/** Shown once, after a sale or a new code. */
export function CodeOnce({ card }: { card: SoldCard }) {
  return (
    <div className="mt-3 rounded-md bg-accent-soft p-4 text-center">
      <p className="text-[12.5px] text-muted">{card.no} · {formatPrice(card.value)}</p>
      <p data-testid="gift-code" className="mt-1 whitespace-nowrap font-mono text-[19px] font-bold tracking-wide">{card.code}</p>
      <p className="mt-2 text-[12.5px]">Print it now. The code is shown only this once.</p>
    </div>
  );
}
