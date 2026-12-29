"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { approveCampaignAction, createCampaignAction, estimateAction, stopCampaignAction, stopForCustomerAction, testCampaignAction } from "@/actions/admin/campaigns";
import { AUDIENCES, renderCampaign, smsParts } from "@/lib/campaigns-shared";
import { DISTRICTS } from "@/lib/config";
import { cn } from "@/lib/utils";

const input = "h-10 w-full rounded-md border border-line bg-white px-3 text-[14px] outline-none focus:border-ink";
const btn = "h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-40";
const ghost = "h-10 rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink disabled:opacity-40";

function L({ label, error, className, children }: { label: string; error?: string; className?: string; children: React.ReactNode }) {
  return <label className={cn("block text-[12.5px] text-muted", className)}>{label}<span className="mt-1 block text-ink">{children}</span>{error && <span role="alert" className="mt-1 block text-danger">{error}</span>}</label>;
}

export type Start = { name: string; body: string; segments: string[]; districts: string[]; couponCode: string; holdout: number; alwaysOn: boolean };

export function CampaignForm({ coupons, suffix, start: from, owner, ready }: { coupons: string[]; suffix: string; start: Start; owner: boolean; ready: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({ ...from, sendAt: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reach, setReach] = useState<{ people: number; parts: number } | null>(null);
  const [pending, run] = useTransition();
  const change = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setReach(null); };
  const preview = renderCampaign(f.body, { name: "Sita", code: f.couponCode }) + suffix;
  const size = smsParts(preview);
  return (
    <form noValidate className="grid gap-4 p-5 lg:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        const r = await createCampaignAction(f);
        if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
        toast.success(!owner ? "Sent to the owner to approve" : ready ? "Scheduled" : "Saved. Approve it once the SMS gateway is connected");
        router.push(`/admin/campaigns/${r.number}`);
      });
    }}>
      <div className="space-y-4">
        <L label="Name (only staff see this)" error={errors.name}><input className={input} value={f.name} onChange={(e) => change({ name: e.target.value })} /></L>
        <fieldset>
          <legend className="text-[12.5px] text-muted">Who gets it (only people who agreed to offers)</legend>
          <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
            {AUDIENCES.map((a) => (
              <label key={a.key} className="flex items-start gap-2 text-[14px]"><input type="checkbox" className="mt-1" checked={f.segments.includes(a.key)} onChange={(e) => change({ segments: e.target.checked ? [...f.segments, a.key] : f.segments.filter((s) => s !== a.key) })} /><span>{a.label}<span className="block text-[12px] text-muted">{a.hint}</span></span></label>
            ))}
          </div>
          {errors.segments && <p role="alert" className="mt-1 text-[12.5px] text-danger">{errors.segments}</p>}
        </fieldset>
        <L label="Only these districts (none chosen = everywhere)">
          <select className={input} value="" onChange={(e) => e.target.value && change({ districts: [...f.districts, e.target.value] })}><option value="">Add a district</option>{DISTRICTS.filter((d) => !f.districts.includes(d)).map((d) => <option key={d}>{d}</option>)}</select>
        </L>
        {f.districts.length > 0 && <div className="flex flex-wrap gap-1.5">{f.districts.map((d) => <button key={d} type="button" className="rounded-full border border-line px-2.5 py-1 text-[12.5px] hover:border-ink" onClick={() => change({ districts: f.districts.filter((x) => x !== d) })} aria-label={`Remove ${d}`}>{d} ×</button>)}</div>}
      </div>
      <div className="space-y-4">
        <L label="Message. {name} becomes their first name" error={errors.body}><textarea className={cn(input, "h-auto min-h-24 py-2")} maxLength={400} value={f.body} onChange={(e) => change({ body: e.target.value })} /></L>
        <div className="rounded-md bg-cloud/60 p-3 text-[13.5px]"><p className="break-words">{preview}</p><p className={cn("mt-1.5 text-[12.5px]", size.parts > 2 ? "text-warn" : "text-muted")}>{size.length} characters, {size.parts} SMS per person{size.plain ? "" : " (special or Nepali letters make each SMS shorter)"}</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <L label="Coupon ({code} in the message)"><select className={input} value={f.couponCode} onChange={(e) => change({ couponCode: e.target.value })}><option value="">None</option>{coupons.map((c) => <option key={c}>{c}</option>)}</select></L>
          <L label="Send at (Nepal time)" error={errors.sendAt}><input type="datetime-local" className={input} value={f.sendAt} onChange={(e) => setF({ ...f, sendAt: e.target.value })} /></L>
          <L label="Leave out, to compare"><select className={input} value={f.holdout} onChange={(e) => change({ holdout: Number(e.target.value) })}>{[0, 5, 10, 20].map((n) => <option key={n} value={n}>{n ? `${n}% of people` : "Nobody"}</option>)}</select></L>
        </div>
        <label className="flex items-start gap-2 text-[14px]"><input type="checkbox" className="mt-1" checked={f.alwaysOn} onChange={(e) => change({ alwaysOn: e.target.checked })} /><span>Keep it running<span className="block text-[12px] text-muted">Every day, text people who have newly entered these groups. Each person gets it once.</span></span></label>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn} disabled={pending}>{!owner ? "Ask the owner" : ready ? "Schedule" : "Save for later"}</button>
          <button type="button" className={ghost} disabled={pending || !f.segments.length} onClick={() => run(async () => { const r = await estimateAction({ segments: f.segments, districts: f.districts, body: f.body, code: f.couponCode }); if (r.ok) setReach(r); else toast.error(r.error); })}>Count people</button>
          <button type="button" className={ghost} disabled={pending} onClick={() => run(async () => { const r = await testCampaignAction({ body: f.body, code: f.couponCode }); if (r.ok) toast.success(`Test sent to ${r.to}`); else toast.error(r.error); })}>Text it to me</button>
        </div>
        {reach && <p role="status" className="text-[13.5px]">{reach.people.toLocaleString("en-IN")} {reach.people === 1 ? "person" : "people"} now, about {(reach.people * reach.parts).toLocaleString("en-IN")} SMS.</p>}
      </div>
    </form>
  );
}

export function CampaignButtons({ id, status, owner }: { id: string; status: string; owner: boolean }) {
  const [sure, setSure] = useState(false);
  const [pending, run] = useTransition();
  const go = (work: () => Promise<{ ok: boolean; error?: string }>, done: string) => run(async () => { const r = await work(); if (r.ok) toast.success(done); else toast.error(r.error); setSure(false); });
  if (!["PENDING", "SCHEDULED", "SENDING"].includes(status)) return null;
  return (
    <>
      {status === "PENDING" && owner && <button className={btn} disabled={pending} onClick={() => go(() => approveCampaignAction(id), "Approved")}>Approve</button>}
      {sure ? <button className={btn} disabled={pending} onClick={() => go(() => stopCampaignAction(id), "Stopped")}>Yes, stop it</button> : <button className={ghost} onClick={() => setSure(true)}>{status === "PENDING" ? "Decline" : "Stop"}</button>}
    </>
  );
}

export function StopForCustomer() {
  const [phone, setPhone] = useState("");
  const [pending, run] = useTransition();
  return (
    <form className="flex flex-wrap items-end gap-2 p-5" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await stopForCustomerAction(phone); if (r.ok) { toast.success("No more offers to that number"); setPhone(""); } else toast.error(r.error); }); }}>
      <L label="A customer asked us to stop offers: their mobile number" className="w-full sm:w-80"><input className={input} inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} /></L>
      <button className={ghost} disabled={pending || phone.length !== 10}>Stop offers</button>
    </form>
  );
}
