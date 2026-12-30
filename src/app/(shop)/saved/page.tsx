import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getProductRail } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { ProductRail } from "@/components/product/product-rail";
import { SavedList } from "@/components/product/saved-list";

export const metadata: Metadata = { title: "Saved items", robots: { index: false } };

/** What a shopper without an account has saved on this phone. Signed in, it's the account's wishlist. */
export default async function SavedPage() {
  if (await getCurrentUser()) redirect("/account/wishlist");
  const [{ t }, popular] = await Promise.all([getT(), getProductRail("trending", 8)]);
  return (
    <>
      <div className="container-page py-8 md:py-12">
        <h1 className="font-display text-4xl">{t("nav.wishlist")}</h1>
        <SavedList />
      </div>
      <ProductRail title={t("bag.popular")} products={popular} />
    </>
  );
}
