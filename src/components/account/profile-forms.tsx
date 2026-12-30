"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteMyAccount, updateProfile } from "@/actions/account";
import { changePassword } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useT } from "@/components/site/i18n-provider";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Gregorian months as Nepali shoppers write them
const MONTHS_NE = ["जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर"];

export function ProfileForms({ user }: { user: { name: string; email: string; phone: string; birthday: string; customer: boolean; offers: boolean } }) {
  const { t, locale } = useT();
  const [name, setName] = useState(user.name);
  const [bMonth, setBMonth] = useState(user.birthday.slice(0, 2));
  const [bDay, setBDay] = useState(user.birthday.slice(3, 5));
  const [phone, setPhone] = useState(user.phone);
  const [offers, setOffers] = useState(user.offers);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [pw, pwAction, pwPending] = useActionState(async (s: unknown, fd: FormData) => {
    const r = await changePassword(undefined, fd);
    if (r?.ok) toast.success(t("prof.pwDone"));
    return r;
  }, undefined);

  return (
    <div className="max-w-xl space-y-12">
      <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateProfile({ name, phone, birthday: bMonth && bDay ? `${bMonth}-${bDay}` : "", offers: offers && !!phone }); if (r.ok) { toast.success(t("prof.saved")); setErrors({}); } else setErrors(r.fieldErrors ?? {}); }); }} className="space-y-4">
        <h2 className="text-[18px] font-semibold">{t("prof.details")}</h2>
        <Field label={t("co.fullName")} error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t("co.email")} hint={t("prof.emailHint")}><Input value={user.email} disabled /></Field>
        <Field label={t("co.mobile")} error={errors.phone}><Input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" /></Field>
        <fieldset>
          <legend className="mb-1.5 text-[13.5px] font-medium text-ink-soft">{t("prof.birthday")} <span className="font-normal text-muted">{t("prof.birthdayNote")}</span></legend>
          <div className="grid grid-cols-2 gap-3">
            <select value={bMonth} onChange={(e) => setBMonth(e.target.value)} aria-label={t("prof.monthAria")} className="h-11 border border-line bg-white px-3 text-[15px] outline-none focus:border-ink">
              <option value="">{t("prof.month")}</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{locale === "ne" ? MONTHS_NE[i] : m}</option>)}
            </select>
            <select value={bDay} onChange={(e) => setBDay(e.target.value)} aria-label={t("prof.dayAria")} className="h-11 border border-line bg-white px-3 text-[15px] outline-none focus:border-ink">
              <option value="">{t("prof.day")}</option>{Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => <option key={d} value={d}>{Number(d)}</option>)}
            </select>
          </div>
          {errors.birthday && <p className="mt-1 text-[13px] text-danger">{errors.birthday}</p>}
        </fieldset>
        <label className="flex items-start gap-2.5 text-[14px]"><input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-ink" /> {t("offers.agree")}</label>
        <Button type="submit" loading={pending}>{t("prof.save")}</Button>
      </form>
      <form action={pwAction} className="space-y-4">
        <h2 className="text-[18px] font-semibold">{t("prof.changePw")}</h2>
        {pw?.error && <p role="alert" className="bg-danger-soft p-3 text-[14px] text-danger">{pw.error}</p>}
        <Field label={t("prof.current")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
        <Field label={t("prof.newPw")} hint={t("prof.newPwHint")}><Input name="next" type="password" autoComplete="new-password" required /></Field>
        <Button type="submit" variant="secondary" loading={pwPending}>{t("prof.updatePw")}</Button>
      </form>
      {/* staff accounts are managed in Team & access */}
      {user.customer && <><section className="space-y-3">
        <h2 className="text-[18px] font-semibold">{t("prof.dataTitle")}</h2>
        <p className="text-[14px] text-ink-soft">{t("prof.dataBody")}</p>
        <a href="/account/data" download className="inline-block text-[14px] font-medium underline underline-offset-4">{t("prof.dataGet")}</a>
      </section>
      <DeleteAccount /></>}
    </div>
  );
}

function DeleteAccount() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 border-t border-line pt-8">
      <h2 className="text-[18px] font-semibold">{t("prof.delTitle")}</h2>
      <p className="text-[14px] text-ink-soft">{t("prof.delBody")}</p>
      {!open ? <button type="button" onClick={() => setOpen(true)} className="text-[14px] font-medium text-danger underline underline-offset-4">{t("prof.delStart")}</button> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(""); start(async () => {
          const r = await deleteMyAccount(password);
          if (!r.ok) { setError(r.error ?? ""); return; }
          toast.success(t("prof.delDone"));
          window.location.assign("/"); // a full load: nothing from the old session stays on screen
        }); }}>
          <p className="text-[14px] text-ink-soft">{t("prof.delKeep")}</p>
          {error && <p role="alert" className="bg-danger-soft p-3 text-[14px] text-danger">{error}</p>}
          <Field label={t("prof.current")} hint={t("prof.delNoPw")}><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={pending} disabled={!password}>{t("prof.delGo")}</Button>
            <Button type="button" variant="secondary" onClick={() => { setOpen(false); setPassword(""); setError(""); }}>{t("prof.delCancel")}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
