import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { maskPhone } from "@/lib/sign-in";
import { StopOffers } from "@/components/site/stop-offers";

// referrer: the link is the key to this choice, so it isn't passed on to other sites
export const metadata: Metadata = { title: "Stop offers", robots: { index: false }, referrer: "no-referrer" };

export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [c, { t }] = await Promise.all([db.marketingConsent.findUnique({ where: { token }, select: { phone: true, optedIn: true } }), getT()]);
  return (
    <div className="container-page flex justify-center py-20">
      <div className="max-w-md text-center">
        {c ? <StopOffers token={token} phone={maskPhone(c.phone)} stopped={!c.optedIn} /> : <><h1 className="font-display text-4xl">{t("stop.badTitle")}</h1><p className="mt-3 text-[15px] text-ink-soft">{t("stop.bad")}</p></>}
      </div>
    </div>
  );
}
