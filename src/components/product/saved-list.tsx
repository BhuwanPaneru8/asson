"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { getSavedProducts } from "@/actions/wishlist";
import type { ProductCardData } from "@/lib/catalog";
import { EmptyState } from "@/components/ui/misc";
import { ProductGridSkeleton } from "@/components/ui/skeletons";
import { buttonClass } from "@/components/ui/button";
import { useSavedReady, useShop } from "@/components/site/shop-provider";
import { useT } from "@/components/site/i18n-provider";
import { ProductGrid } from "./product-card";

export function SavedList() {
  const { wishlist } = useShop();
  const savedReady = useSavedReady();
  const { t } = useT();
  const ids = [...wishlist];
  const key = ids.join(",");
  const [data, setData] = useState<{ key: string; products: ProductCardData[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!key) return;
    let live = true;
    getSavedProducts(key.split(",")).then((products) => { if (live) { setData({ key, products }); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [key]);
  const products = data?.products.filter((p) => wishlist.has(p.id)) ?? []; // a heart tapped off goes at once

  if (savedReady && (!ids.length || (data?.key === key && !products.length)))
    return <EmptyState icon={<Heart className="h-10 w-10" strokeWidth={1.2} />} title={t("acc.wishEmpty")} body={t("acc.wishEmptyBody")} action={<Link href="/shop" className={buttonClass()}>{t("acc.discover")}</Link>} />;
  if (failed && !products.length) return <p role="alert" className="mt-6 text-[14.5px] text-ink-soft">{t("saved.failed")}</p>;
  return (
    <>
      <p className="mb-8 mt-3 max-w-md text-[14.5px] text-ink-soft">{t("saved.onPhone")} <Link href="/login?next=%2Faccount%2Fwishlist" className="font-medium text-ink underline underline-offset-4">{t("saved.signIn")}</Link></p>
      {products.length ? <ProductGrid products={products} /> : <ProductGridSkeleton count={4} />}
    </>
  );
}
