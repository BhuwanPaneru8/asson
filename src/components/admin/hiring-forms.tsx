"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addCandidateAction, addNoteAction, addScoreAction, approveOfferAction, bookInterviewAction, closeVacancyAction, decideVacancyAction, hireAction, proposeOfferAction, rejectAction, rejectRemainingAction, requestVacancyAction, shortlistAction, toReferencesAction, toTrialAction, withdrawAction } from "@/actions/admin/hiring";
import { DISTRICTS } from "@/lib/config";
import { InviteLink } from "@/components/admin/team-forms";
import { JOBS } from "@/lib/permissions";
import { HOURS_LABEL, REJECT_REASONS, SCORE_AREAS, SOURCE_LABEL, SOURCES } from "@/lib/recruitment-shared";
import { cn } from "@/lib/utils";

const input = "h-10 w-full rounded-md border border-line bg-white px-3 text-[14px] outline-none focus:border-ink";
const area = cn(input, "h-auto min-h-20 py-2");
const btn = "h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-40";
const ghost = "h-10 rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink disabled:opacity-40";
type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Run an action: say what happened, or what's wrong. */
function useAction() {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const go = <T extends Result>(work: () => Promise<T>, done: string, then?: (r: Extract<T, { ok: true }>) => void) => start(async () => {
    const r = await work();
    if (r.ok) { setErrors({}); toast.success(done); then?.(r as Extract<T, { ok: true }>); } else { setErrors((r as { fieldErrors?: Record<string, string> }).fieldErrors ?? {}); toast.error((r as { error: string }).error); }
  });
  return { pending, errors, go };
}

function L({ label, error, className, children }: { label: string; error?: string; className?: string; children: React.ReactNode }) {
  return <label className={cn("block text-[12.5px] text-muted", className)}>{label}<span className="mt-1 block text-ink">{children}</span>{error && <span role="alert" className="mt-1 block text-danger">{error}</span>}</label>;
}

export function RequestVacancy({ locations, headOffice, owner }: { locations: { id: string; name: string }[]; headOffice: boolean; owner: boolean }) {
  const blank = { title: "", job: "cashier", storeId: headOffice ? "" : locations[0]?.id ?? "", openings: "1", hours: "FULL_TIME", payMin: "", payMax: "", closesOn: "", description: "", mustHaves: "", reason: "" };
  const [f, setF] = useState(blank);
  const { pending, errors, go } = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form noValidate className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
      e.preventDefault();
      go(() => requestVacancyAction({ ...f, storeId: f.storeId || null, openings: Number(f.openings), payMin: Number(f.payMin), payMax: Number(f.payMax) }), owner ? "Open, and on the careers page" : "Sent to the owner to approve", () => setF(blank));
    }}>
      <L label="Role, as people will read it" error={errors.title} className="sm:col-span-2"><input className={input} value={f.title} onChange={set("title")} placeholder="e.g. Sales associate" /></L>
      <L label="Job in the system"><select className={input} value={f.job} onChange={set("job")}>{JOBS.filter((j) => j.key !== "owner").map((j) => <option key={j.key} value={j.key}>{j.label}</option>)}</select></L>
      <L label="Where"><select className={input} value={f.storeId} onChange={set("storeId")}>{headOffice && <option value="">Head office</option>}{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></L>
      <L label="How many people" error={errors.openings}><input className={input} type="number" min={1} value={f.openings} onChange={set("openings")} /></L>
      <L label="Hours"><select className={input} value={f.hours} onChange={set("hours")}>{Object.entries(HOURS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></L>
      <L label="Lowest pay a month (Rs.)" error={errors.payMin}><input className={input} type="number" min={1} value={f.payMin} onChange={set("payMin")} /></L>
      <L label="Highest pay a month (Rs.)" error={errors.payMax}><input className={input} type="number" min={1} value={f.payMax} onChange={set("payMax")} /></L>
      <L label="What they'll do" error={errors.description} className="sm:col-span-2"><textarea className={area} value={f.description} onChange={set("description")} /></L>
      <L label="Must-haves (one per line)" error={errors.mustHaves} className="sm:col-span-2"><textarea className={area} value={f.mustHaves} onChange={set("mustHaves")} /></L>
      <L label="Why it's needed (only staff see this)" error={errors.reason} className="sm:col-span-2"><input className={input} value={f.reason} onChange={set("reason")} /></L>
      <L label="Last day to apply" error={errors.closesOn}><input className={input} type="date" value={f.closesOn} onChange={set("closesOn")} /></L>
      <div className="flex items-end"><button className={btn} disabled={pending}>{pending ? "Saving…" : owner ? "Open this job" : "Ask the owner"}</button></div>
    </form>
  );
}

export function DecideVacancy({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const { pending, go } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2 p-4">
      <input className={cn(input, "sm:w-72")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (needed if you decline)" aria-label="Note to the manager" />
      <button className={btn} disabled={pending} onClick={() => go(() => decideVacancyAction(id, true, note), "Approved, and on the careers page")}>Approve and advertise</button>
      <button className={ghost} disabled={pending} onClick={() => go(() => decideVacancyAction(id, false, note), "Declined")}>Decline</button>
    </div>
  );
}

export function CloseVacancy({ id }: { id: string }) {
  const { pending, go } = useAction();
  return <button className={ghost} disabled={pending} onClick={() => go(() => closeVacancyAction(id), "Closed: no new applications")}>Stop applications</button>;
}

export function TellTheRest({ id, count }: { id: string; count: number }) {
  const [sure, setSure] = useState(false);
  const { pending, go } = useAction();
  if (!sure) return <button className={ghost} onClick={() => setSure(true)}>Tell the other {count} it&apos;s filled</button>;
  return <button className={btn} disabled={pending} onClick={() => go(() => rejectRemainingAction(id), "Everyone has been told", () => setSure(false))}>{pending ? "Telling them…" : `Yes, turn down ${count} and send the SMS`}</button>;
}

export function AddCandidate({ vacancy }: { vacancy: number }) {
  const router = useRouter();
  const [f, setF] = useState({ name: "", phone: "", email: "", district: "", experience: "", why: "", knowsStaff: "", source: "WALK_IN" as (typeof SOURCES)[number] });
  const { pending, errors, go } = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <details>
      <summary className="cursor-pointer px-5 py-3.5 text-[14px] font-medium">Add someone who walked in or was referred</summary>
      <form noValidate className="grid gap-3 border-t border-line p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); go(() => addCandidateAction({ ...f, vacancy }), "Added", (r) => router.push(`/admin/hiring/candidate/${r.number}`)); }}>
        <L label="Full name" error={errors.name}><input className={input} value={f.name} onChange={set("name")} /></L>
        <L label="Mobile number" error={errors.phone}><input className={input} inputMode="tel" value={f.phone} onChange={set("phone")} /></L>
        <L label="Email" error={errors.email}><input className={input} type="email" value={f.email} onChange={set("email")} /></L>
        <L label="District"><select className={input} value={f.district} onChange={set("district")}><option value="">Not known</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></L>
        <L label="How they came to us"><select className={input} value={f.source} onChange={set("source")}>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></L>
        <L label="Family or friends working here"><input className={input} value={f.knowsStaff} onChange={set("knowsStaff")} /></L>
        <L label="Experience" error={errors.experience} className="sm:col-span-2"><textarea className={area} value={f.experience} onChange={set("experience")} /></L>
        <div><button className={btn} disabled={pending}>{pending ? "Adding…" : "Add candidate"}</button></div>
      </form>
    </details>
  );
}

// ---------- one candidate ----------

type Step = { id: string; name: string; phone: string; stage: string; owner: boolean; iScored: boolean; canPass: boolean; offerOk: boolean; email: string; place: string; pay: number; payMin: number; payMax: number };

/** Only the next step is shown, with what it needs. */
export function NextStep(p: Step) {
  const { pending, go } = useAction();
  const [link, setLink] = useState(""); // the one-time sign-in link, shown once after hiring
  if (link) return <div className="p-4"><InviteLink name={p.name} link={link} phone={p.phone} /></div>;
  if (p.stage === "APPLIED") return <div className="p-4"><p className="mb-3 text-[13.5px] text-muted">Do they have the must-haves? Judge only that for now.</p><button className={btn} disabled={pending} onClick={() => go(() => shortlistAction(p.id), "Shortlisted")}>Shortlist</button></div>;
  if (p.stage === "SHORTLISTED") return <Interview id={p.id} place={p.place} label="Book the interview" />;
  if (p.stage === "INTERVIEW") return (
    <div className="divide-y divide-line">
      {p.iScored ? <p className="p-4 text-[13.5px] text-muted">Your scorecard is in.</p> : <Scorecard id={p.id} />}
      <div className="p-4"><button className={btn} disabled={pending || !p.canPass} onClick={() => go(() => toTrialAction(p.id), "On to the practical trial")}>Go to the practical trial</button>{!p.canPass && <p className="mt-2 text-[12.5px] text-muted">Opens when two scorecards pass.</p>}</div>
      <details><summary className="cursor-pointer p-4 text-[13.5px]">Move the interview</summary><Interview id={p.id} place={p.place} label="Move it and send an SMS" /></details>
    </div>
  );
  if (p.stage === "TRIAL") return <Trial id={p.id} />;
  if (p.stage === "REFERENCES") return <Offer {...p} />;
  if (p.stage === "OFFER") {
    if (!p.owner) return <p className="p-4 text-[13.5px] text-muted">{p.offerOk ? "Approved. Give them the written offer; the owner adds them to the team when they accept." : "Waiting for the owner to approve the offer. Don't promise anything yet."}</p>;
    if (!p.offerOk) return <div className="p-4"><button className={btn} disabled={pending} onClick={() => go(() => approveOfferAction(p.id), "Offer approved")}>Approve the offer</button></div>;
    return <Hire id={p.id} email={p.email} onLink={setLink} />;
  }
  return <p className="p-4 text-[13.5px] text-muted">Nothing left to do here.</p>;
}

function Interview({ id, place, label }: { id: string; place: string; label: string }) {
  const [at, setAt] = useState("");
  const [where, setWhere] = useState(place);
  const { pending, go } = useAction();
  return (
    <form className="grid gap-3 p-4" onSubmit={(e) => { e.preventDefault(); go(() => bookInterviewAction({ id, at, place: where }), "Booked. They'll get an SMS"); }}>
      <L label="Date and time (Nepal)"><input className={input} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} required /></L>
      <L label="Interview place"><input className={input} value={where} onChange={(e) => setWhere(e.target.value)} required /></L>
      <div><button className={btn} disabled={pending}>{label}</button></div>
    </form>
  );
}

function Scorecard({ id }: { id: string }) {
  const [s, setS] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");
  const [independent, setIndependent] = useState(false);
  const { pending, go } = useAction();
  return (
    <form className="space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); go(() => addScoreAction({ id, honesty: s.honesty ?? 0, customer: s.customer ?? 0, accuracy: s.accuracy ?? 0, skills: s.skills ?? 0, attitude: s.attitude ?? 0, notes, independent }), "Scorecard saved"); }}>
      <p className="text-[13.5px] text-muted">Score what they said, not whether you like them. You see the other scores after yours.</p>
      {SCORE_AREAS.map((a) => (
        <fieldset key={a.key}>
          <legend className="text-[13.5px] font-medium">{a.label}</legend>
          <div className="mt-1 flex gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <label key={n} className={cn("flex h-10 w-12 cursor-pointer items-center justify-center rounded-md border text-[14px] focus-within:ring-2 focus-within:ring-ink", s[a.key] === n ? "border-ink bg-ink text-white" : "border-line hover:border-ink")}>
                <input type="radio" className="sr-only" name={a.key} checked={s[a.key] === n} onChange={() => setS({ ...s, [a.key]: n })} aria-label={`${a.label}: ${n}`} />{n}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[12px] text-muted">1: {a.low} · 4: {a.high}</p>
        </fieldset>
      ))}
      <L label="What they said that led to these scores"><textarea className={area} value={notes} onChange={(e) => setNotes(e.target.value)} /></L>
      <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-1" checked={independent} onChange={(e) => setIndependent(e.target.checked)} />I&apos;m not a relative or friend of this person</label>
      <button className={btn} disabled={pending || SCORE_AREAS.some((a) => !s[a.key]) || !independent}>Save scorecard</button>
    </form>
  );
}

function Trial({ id }: { id: string }) {
  const [notes, setNotes] = useState("");
  const { pending, go } = useAction();
  return <form className="grid gap-3 p-4" onSubmit={(e) => { e.preventDefault(); go(() => toReferencesAction(id, notes), "On to references"); }}><L label="How the practical trial went"><textarea className={area} value={notes} onChange={(e) => setNotes(e.target.value)} /></L><div><button className={btn} disabled={pending}>Passed: check references</button></div></form>;
}

function Offer({ id, payMin, payMax }: Step) {
  const [f, setF] = useState({ references: "", idChecked: false, pay: "", startOn: "" });
  const { pending, errors, go } = useAction();
  return (
    <form noValidate className="grid gap-3 p-4" onSubmit={(e) => { e.preventDefault(); go(() => proposeOfferAction({ id, references: f.references, idChecked: f.idChecked, pay: Number(f.pay), startOn: f.startOn }), "Offer sent to the owner to approve"); }}>
      <L label="Two references: who you called and what they said"><textarea className={area} value={f.references} onChange={(e) => setF({ ...f, references: e.target.value })} /></L>
      <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={f.idChecked} onChange={(e) => setF({ ...f, idChecked: e.target.checked })} />I&apos;ve seen their identity documents</label>
      <L label={`Pay a month, Rs. ${payMin / 100} to ${payMax / 100}`} error={errors.pay}><input className={input} type="number" value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })} /></L>
      <L label="First day" error={errors.startOn}><input className={input} type="date" value={f.startOn} onChange={(e) => setF({ ...f, startOn: e.target.value })} /></L>
      <div><button className={btn} disabled={pending}>Propose the offer</button></div>
    </form>
  );
}

function Hire({ id, email: initial, onLink }: { id: string; email: string; onLink: (link: string) => void }) {
  const [email, setEmail] = useState(initial);
  const { pending, go } = useAction();
  return (
    <form className="grid gap-3 p-4" onSubmit={(e) => { e.preventDefault(); go(() => hireAction(id, email), "Added to the team", (r) => onLink(r.link)); }}>
      <p className="text-[13.5px] text-muted">When they&apos;ve signed: this makes their staff account with the right job and location.</p>
      <L label="Email they'll sign in with"><input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></L>
      <div><button className={btn} disabled={pending}>They accepted: add to the team</button></div>
    </form>
  );
}

/** Turn someone down (with an SMS), note that they withdrew, or add a note. */
export function FinishOrNote({ id, active }: { id: string; active: boolean }) {
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const { pending, go } = useAction();
  return (
    <div className="divide-y divide-line">
      <form className="grid gap-2 p-4" onSubmit={(e) => { e.preventDefault(); go(() => addNoteAction(id, note), "Note added", () => setNote("")); }}>
        <L label="Add a note"><textarea className={area} value={note} onChange={(e) => setNote(e.target.value)} /></L>
        <div><button className={ghost} disabled={pending || note.trim().length < 2}>Add note</button></div>
      </form>
      {active && (
        <div className="grid gap-2 p-4">
          <L label="Not going further"><select className={input} value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose the reason</option>{REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}</select></L>
          <div className="flex flex-wrap gap-2">
            <button className={ghost} disabled={pending || !reason} onClick={() => go(() => rejectAction(id, reason), "Turned down. They'll get a polite SMS")}>Turn down</button>
            <button className={ghost} disabled={pending} onClick={() => go(() => withdrawAction(id, ""), "Marked as withdrawn")}>They withdrew</button>
          </div>
        </div>
      )}
    </div>
  );
}
