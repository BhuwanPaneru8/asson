"use client";

import { useState, useTransition } from "react";
import type { ApprovalKind } from "@prisma/client";
import { toast } from "sonner";
import { decideApproval, saveApprovalRule } from "@/actions/admin/approvals";

export function DecideButtons({ id, what }: { id: string; what: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const decide = (yes: boolean) => start(async () => {
    const r = await decideApproval(id, yes, note);
    if (r.ok) toast.success(yes ? "Approved and placed" : "Refused"); else toast.error(r.error);
  });
  return (
    <div className="flex flex-wrap gap-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label={`Note about ${what}`} placeholder="Note (needed to refuse)" className="h-10 min-w-0 flex-1 basis-48 rounded-md border border-line bg-white px-3 text-[14px] outline-none focus:border-ink" />
      <button onClick={() => decide(true)} disabled={pending} className="h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-60">Approve and place</button>
      <button onClick={() => decide(false)} disabled={pending || !note.trim()} className="h-10 rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink disabled:opacity-60">Refuse</button>
    </div>
  );
}

export function ApprovalRuleForm({ kind, enabled, limit, info }: { kind: ApprovalKind; enabled: boolean; limit: number; info: { label: string; help: string; limit?: string } }) {
  const [on, setOn] = useState(enabled);
  const [rupees, setRupees] = useState(limit ? String(limit / 100) : "");
  const [pending, start] = useTransition();
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (on && info.limit && !/^\d+$/.test(rupees.trim())) return void toast.error("Enter the limit in whole rupees.");
    start(async () => {
      const r = await saveApprovalRule({ kind, enabled: on, limit: info.limit ? Number(rupees || 0) * 100 : 0 });
      if (r.ok) toast.success("Saved"); else toast.error(r.error);
    });
  };
  return (
    <form onSubmit={save} aria-label={info.label} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 max-w-2xl flex-1 basis-72">
        <label className="flex items-center gap-2.5 text-[14.5px] font-medium"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-4 w-4 accent-ink" />{info.label}</label>
        <p className="mt-1 text-[13px] text-muted">{info.help}</p>
      </div>
      <div className="flex items-end gap-2">
        {info.limit && <label className="text-[13px] text-ink-soft">{info.limit}<input value={rupees} onChange={(e) => setRupees(e.target.value)} inputMode="numeric" disabled={!on} className="mt-1 block h-10 w-36 rounded-md border border-line bg-white px-3 text-right text-[14px] tabular-nums outline-none focus:border-ink disabled:bg-cloud" /></label>}
        <button disabled={pending} className="h-10 rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink disabled:opacity-60">Save</button>
      </div>
    </form>
  );
}
