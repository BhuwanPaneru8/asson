"use client";

import { Smartphone } from "lucide-react";
import { useInstallMode, InstallAppButton } from "./app-install";
import { useT } from "./i18n-provider";

/** After an order, the moment the app is useful: follow the parcel from the home screen. Hidden once installed. */
export function InstallCard() {
  const { t } = useT();
  if (!useInstallMode()) return null;
  return (
    <div className="mx-auto mb-10 flex max-w-md items-start gap-4 border border-line bg-white p-4 text-left">
      <Smartphone className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.6} aria-hidden />
      <div className="min-w-0">
        <p className="text-[14.5px] font-semibold">{t("app.cardTitle")}</p>
        <p className="mt-0.5 text-[13.5px] text-ink-soft">{t("app.cardBody")}</p>
        <InstallAppButton className="mt-2 inline-flex min-h-10 items-center text-[14px] font-medium underline underline-offset-4" />
      </div>
    </div>
  );
}
