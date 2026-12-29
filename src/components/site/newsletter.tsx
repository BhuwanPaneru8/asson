"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { joinOffers } from "@/actions/offers";
import { useT } from "./i18n-provider";

/** Footer sign-up for offers by SMS (lib/consent.ts). */
export function NewsletterForm() {
  const [phone, setPhone] = useState("");
  const [pending, start] = useTransition();
  const { t } = useT();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await joinOffers(phone);
          if (!r.ok) { toast.error(t(r.reason === "invalid" ? "news.invalid" : "news.tooMany")); return; }
          toast.success(t("news.done"));
          setPhone("");
        });
      }}
      className="max-w-sm"
    >
      <div className="flex">
        <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder={t("news.placeholder")} aria-label={t("news.label")} className="h-11 min-w-0 flex-1 border border-r-0 border-line bg-white px-3 text-[14.5px] outline-none focus:border-ink" />
        <button disabled={pending} className="h-11 bg-ink px-4 text-[13.5px] font-medium text-white hover:bg-ink-soft disabled:opacity-50">{t("news.subscribe")}</button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-ink-soft">{t("news.note")}</p>
    </form>
  );
}
