import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { store } from "@/lib/config";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { openVacancy } from "@/lib/recruitment";
import { formatDate, formatPrice } from "@/lib/utils";
import { ApplyForm } from "@/components/site/apply-form";

type P = { params: Promise<{ number: string }> };
const find = async (params: P["params"]) => {
  const raw = (await params).number;
  return /^\d{1,9}$/.test(raw) ? openVacancy(Number(raw)) : null; // 9 digits always fit the column
};

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const j = await find(params);
  return j ? { title: `${j.title}: careers`, description: j.description.slice(0, 155) } : { title: "Careers" };
}

export default async function JobPage({ params }: P) {
  const [j, { t }] = await Promise.all([find(params), getT()]);
  if (!j) notFound();
  const place = j.store ? [j.store.name, j.store.district].filter(Boolean).join(", ") : t("jobs.headOffice");
  // Google for Jobs reads this; "<" is escaped so text can't close the script tag
  const ld = {
    "@context": "https://schema.org", "@type": "JobPosting", title: j.title, description: `${j.description}\n\n${j.mustHaves}`, datePosted: j.createdAt.toISOString().slice(0, 10), validThrough: `${j.closesOn}T23:59:59+05:45`,
    employmentType: j.hours === "TRAINEE" ? "INTERN" : j.hours, totalJobOpenings: j.openings, hiringOrganization: { "@type": "Organization", name: store.name },
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", streetAddress: j.store?.address, addressLocality: j.store?.district ?? "Kathmandu", addressCountry: "NP" } },
    baseSalary: { "@type": "MonetaryAmount", currency: "NPR", value: { "@type": "QuantitativeValue", minValue: j.payMin / 100, maxValue: j.payMax / 100, unitText: "MONTH" } },
  };
  return (
    <div className="container-page py-10 md:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <Link href="/careers" className="text-[14px] underline underline-offset-4">{t("jobs.all")}</Link>
      <h1 className="mt-4 font-display text-4xl md:text-5xl">{j.title}</h1>
      <p className="mt-2 text-[15px] text-ink-soft">{place} · {t(`jobs.hours.${j.hours}` as MessageKey)} · {t("jobs.pay", { min: formatPrice(j.payMin), max: formatPrice(j.payMax) })}</p>
      <p className="mt-1 text-[14px] text-muted">{t("jobs.closes", { date: formatDate(`${j.closesOn}T12:00:00+05:45`) })}</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_520px]">
        <div className="space-y-8">
          {([["jobs.about", j.description], ["jobs.need", j.mustHaves], ["jobs.offer", t("jobs.offerBody")]] as const).map(([k, body]) => (
            <section key={k}><h2 className="font-display text-2xl">{t(k)}</h2><p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{body}</p></section>
          ))}
        </div>
        <section className="border border-line bg-white p-6">
          <h2 className="font-display text-2xl">{t("jobs.apply")}</h2>
          <ApplyForm vacancy={j.number} months={Math.round(store.hiring.keepDays / 30)} />
        </section>
      </div>
    </div>
  );
}
