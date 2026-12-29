"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { applyForJob } from "@/actions/careers";
import { useT } from "@/components/site/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { DISTRICTS } from "@/lib/config";

export function ApplyForm({ vacancy, months }: { vacancy: number; months: number }) {
  const { t } = useT();
  const [f, setF] = useState({ name: "", phone: "", email: "", district: "", experience: "", why: "", knowsStaff: "", website: "" });
  const [err, setErr] = useState<{ error?: string; fields?: Record<string, string> }>({});
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  if (done) return (
    <div role="status" className="mt-5 bg-[#e6f1ea] p-5">
      <p className="flex items-center gap-2 text-[16px] font-semibold text-success"><CheckCircle2 className="h-5 w-5" aria-hidden />{t("jobs.thanksTitle")}</p>
      <p className="mt-1 text-[14.5px]">{t("jobs.thanksBody")}</p>
    </div>
  );
  return (
    <form noValidate className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await applyForJob({ ...f, vacancy });
        if (r.ok) setDone(true); else setErr({ error: r.error, fields: r.fieldErrors });
      });
    }}>
      {err.error && !err.fields && <p role="alert" className="bg-danger-soft p-3 text-[14px] text-danger sm:col-span-2">{err.error}</p>}
      <Field label={t("care.name")} error={err.fields?.name}><Input value={f.name} onChange={set("name")} autoComplete="name" required maxLength={80} /></Field>
      <Field label={t("care.phone")} error={err.fields?.phone}><Input value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98XXXXXXXX" required /></Field>
      <Field label={t("care.email")} error={err.fields?.email}><Input value={f.email} onChange={set("email")} type="email" autoComplete="email" /></Field>
      <Field label={t("jobs.district")} error={err.fields?.district}><Select value={f.district} onChange={set("district")} required><option value="">{t("jobs.districtPick")}</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
      <Field label={t("jobs.experience")} hint={t("jobs.experienceHint")} error={err.fields?.experience} className="sm:col-span-2"><Textarea value={f.experience} onChange={set("experience")} rows={4} maxLength={3000} required /></Field>
      <Field label={t("jobs.why")} error={err.fields?.why} className="sm:col-span-2"><Textarea value={f.why} onChange={set("why")} rows={3} maxLength={2000} required /></Field>
      <Field label={t("jobs.knows")} hint={t("jobs.knowsHint")} className="sm:col-span-2"><Input value={f.knowsStaff} onChange={set("knowsStaff")} maxLength={200} /></Field>
      {/* spam trap: hidden from people */}
      <input type="text" name="website" value={f.website} onChange={set("website")} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <p className="text-[13px] text-muted sm:col-span-2">{t("jobs.privacy", { months })}</p>
      <div className="sm:col-span-2"><Button type="submit" size="lg" loading={pending}>{pending ? t("jobs.sending") : t("jobs.send")}</Button></div>
    </form>
  );
}
