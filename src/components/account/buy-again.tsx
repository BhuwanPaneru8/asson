"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addToCart } from "@/actions/cart";
import type { BuyAgainItem } from "@/lib/recommend";
import { Button } from "@/components/ui/button";
import { useShop } from "@/components/site/shop-provider";
import { useT } from "@/components/site/i18n-provider";
import { pick } from "@/lib/i18n";
import { formatPrice } from "@/lib/utils";

/** Things they've had before, in the same colour and size, one tap from the bag. */
export function BuyItAgain({ items }: { items: BuyAgainItem[] }) {
  const { t, locale } = useT();
  const { openCart } = useShop();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState<string | null>(null);
  if (!items.length) return null;
  const add = (i: BuyAgainItem) => { setAdding(i.variantId); start(async () => {
    const r = await addToCart({ variantId: i.variantId });
    if (r.ok) toast.success(t("pc.added", { name: pick(locale, i.name, i.nameNe), size: i.size }), { action: { label: t("pc.viewBag"), onClick: openCart } });
    else toast.error(r.error);
  }); };
  return (
    <section aria-labelledby="again-h">
      <h2 id="again-h" className="mb-4 text-[18px] font-semibold">{t("acc.again")}</h2>
      <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-6 md:px-0">
        {items.map((i) => {
          const name = pick(locale, i.name, i.nameNe);
          return (
            <li key={i.variantId} className="flex w-36 shrink-0 snap-start flex-col md:w-auto">
              <Link href={`/p/${i.slug}?color=${encodeURIComponent(i.color)}`} aria-label={name} className="relative aspect-[3/4] overflow-hidden bg-cloud">{i.image && <Image src={i.image} alt="" fill sizes="144px" className="object-cover" />}</Link>
              <p className="mt-2 line-clamp-1 text-[13.5px] font-medium">{name}</p>
              <p className="line-clamp-1 text-[12.5px] text-muted">{t("line.variant", { color: i.color, size: i.size })}</p>
              <p className="text-[13.5px] font-semibold tabular-nums">{formatPrice(i.price)}</p>
              <Button variant="secondary" size="sm" className="mt-2 h-10 w-full" onClick={() => add(i)} loading={pending && adding === i.variantId} disabled={pending} aria-label={`${t("pp.add")}: ${name}`}>{t("reco.add")}</Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
