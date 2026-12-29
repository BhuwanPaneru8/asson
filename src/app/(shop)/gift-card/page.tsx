import type { Metadata } from "next";
import { GiftCardBalance } from "@/components/account/gift-card-balance";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "Gift card balance" };

export default async function GiftCardPage() {
  const { t } = await getT();
  return (
    <div className="container-page flex justify-center py-16">
      <div className="w-full max-w-md">
        <h1 className="text-center font-display text-4xl">{t("gc.title")}</h1>
        <p className="mt-2 text-center text-[14.5px] text-muted">{t("gc.body")}</p>
        <GiftCardBalance />
        <p className="mt-6 text-center text-[13.5px] text-muted">{t("gc.where")}</p>
      </div>
    </div>
  );
}
