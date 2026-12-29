import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, MapPin, Wallet } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { openVacancies } from "@/lib/recruitment";
import { formatDate, formatPrice } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Careers", description: "Jobs at Asson: shops, warehouse and head office across Nepal. See the pay and apply online." };

export default async function CareersPage() {
  const [jobs, { t }] = await Promise.all([openVacancies(), getT()]);
  return (
    <div className="container-page py-10 md:py-14">
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-accent">{t("jobs.eyebrow")}</p>
      <h1 className="mt-2 font-display text-4xl md:text-5xl">{t("jobs.title")}</h1>
      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{t("jobs.body")}</p>
      {!jobs.length ? <p className="mt-10 border border-line bg-white p-8 text-center text-[15px] text-ink-soft">{t("jobs.none")}</p> : (
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {jobs.map((j) => (
            <li key={j.number} className="flex flex-col border border-line bg-white p-6">
              <h2 className="font-display text-2xl">{j.title}</h2>
              <p className="mt-1 text-[13px] text-muted">{t(`jobs.hours.${j.hours}` as MessageKey)}{j.openings > 1 ? ` · ${t("jobs.openings", { n: j.openings })}` : ""}</p>
              <ul className="mt-4 space-y-2.5 text-[14.5px] text-ink-soft">
                <li className="flex gap-2.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />{j.store ? [j.store.name, j.store.district].filter(Boolean).join(", ") : t("jobs.headOffice")}</li>
                <li className="flex gap-2.5"><Wallet className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />{t("jobs.pay", { min: formatPrice(j.payMin), max: formatPrice(j.payMax) })}</li>
                <li className="flex gap-2.5"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />{t("jobs.closes", { date: formatDate(`${j.closesOn}T12:00:00+05:45`) })}</li>
              </ul>
              <Link href={`/careers/${j.number}`} className={buttonClass("primary", "md", "mt-6 self-start")} aria-label={`${t("jobs.view")}: ${j.title}`}>{t("jobs.view")}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
