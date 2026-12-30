"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { getBagSuggestions } from "@/actions/recommend";
import { addToCart } from "@/actions/cart";
import type { ProductCardData } from "@/lib/catalog";
import { formatPrice } from "@/lib/utils";
import { pick } from "@/lib/i18n";
import { useShop } from "@/components/site/shop-provider";
import { useT } from "@/components/site/i18n-provider";

type Data = { gap: number; closesGap: ProductCardData[]; others: ProductCardData[] };

/**
 * "Complete your order" in the bag: what goes with what's in it. Short of free delivery, it says how much is left
 * and leads with items that close the gap. One tap adds the size when there's only one in stock; otherwise the sizes
 * open right here, so nobody has to leave the bag.
 */
export function BagSuggestions({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { cart } = useShop();
  const { t, locale } = useT();
  const [data, setData] = useState<Data | null>(null);
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null); // whose sizes are showing
  const key = `${cart.count}:${cart.subtotal}`;
  useEffect(() => {
    if (!cart.count) return;
    let live = true;
    getBagSuggestions().then((d) => { if (live) setData(d); }).catch(() => {});
    return () => { live = false; };
  }, [key, cart.count]);

  const items = data ? [...data.closesGap, ...data.others].slice(0, compact ? 3 : 4) : [];
  if (!cart.count || !items.length) return null;

  /** what can be added: the sizes in stock of the first colour that has any (its own page has the rest) */
  const choices = (p: ProductCardData) => { const first = p.variants.find((v) => v.stock > 0); return first ? p.variants.filter((v) => v.color === first.color && v.stock > 0) : []; };
  const add = (p: ProductCardData, v: { id: string; size: string }) =>
    start(async () => {
      const r = await addToCart({ variantId: v.id });
      if (r.ok) { setOpenId(null); toast.success(t("pc.added", { name: pick(locale, p.name, p.nameNe), size: v.size })); }
      else toast.error(r.error);
    });

  return (
    <section className={compact ? "border-t border-line px-5 py-4" : "mt-10"} aria-label={t("reco.complete")}>
      <p className={compact ? "text-[13px] font-semibold" : "text-[16px] font-semibold"}>
        {data!.gap > 0 ? t("reco.gap", { amount: formatPrice(data!.gap) }) : t("reco.complete")}
      </p>
      {data!.gap > 0 && <p className="mt-0.5 text-[12.5px] text-muted">{t("reco.gapBody")}</p>}
      <ul className={compact ? "mt-3 space-y-2.5" : "mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4"}>
        {items.map((p) => {
          const sizes = choices(p), open = openId === p.id;
          const closes = data!.closesGap.some((c) => c.id === p.id);
          return (
            <li key={p.id} className={compact ? "flex flex-wrap items-center gap-3" : "flex flex-col"}>
              <Link href={`/p/${p.slug}`} onClick={onNavigate} className={compact ? "relative h-16 w-12 shrink-0 overflow-hidden bg-cloud" : "relative aspect-[3/4] overflow-hidden bg-cloud"}>
                {p.images[0] && <Image src={p.images[0].url} alt="" fill sizes={compact ? "48px" : "(min-width:640px) 20vw, 45vw"} className="object-cover" />}
              </Link>
              <div className={compact ? "min-w-0 flex-1" : "mt-2"}>
                <Link href={`/p/${p.slug}`} onClick={onNavigate} className="line-clamp-1 text-[13.5px] font-medium hover:text-accent">{pick(locale, p.name, p.nameNe)}</Link>
                <p className="text-[13px] tabular-nums">{formatPrice(p.price)}{closes && <span className="ml-1.5 text-[11.5px] font-medium text-success">{t("reco.freeDelivery")}</span>}</p>
              </div>
              {!open ? (
                <button type="button" disabled={pending} aria-expanded={sizes.length > 1 ? false : undefined}
                  aria-label={`${sizes.length === 1 ? t("reco.add") : t("reco.choose")}: ${pick(locale, p.name, p.nameNe)}`}
                  onClick={() => (sizes.length === 1 ? add(p, sizes[0]) : setOpenId(p.id))}
                  className={compact ? "h-10 shrink-0 border border-line px-3 text-[12.5px] font-medium hover:border-ink" : "mt-2 h-10 border border-line text-center text-[13px] font-medium hover:border-ink"}>
                  {sizes.length === 1 ? t("reco.add") : t("reco.choose")}
                </button>
              ) : (
                <div className={compact ? "w-full pl-[60px]" : "mt-2"}>
                  <p className="mb-1.5 text-[12.5px] text-muted">{sizes[0].color}</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("pc.chooseSize", { name: pick(locale, p.name, p.nameNe) })}>
                    {sizes.map((v) => <button key={v.id} type="button" disabled={pending} onClick={() => add(p, v)} aria-label={t("f.sizeChip", { s: v.size })} className="h-10 min-w-10 border border-line bg-white px-2 text-[13px] font-medium hover:border-ink disabled:opacity-50">{v.size}</button>)}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
