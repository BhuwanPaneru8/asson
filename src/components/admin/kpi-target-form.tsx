"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setKpiTargetAction } from "@/actions/admin/kpis";

export function KpiTargetForm({ kpi, label, current, unit, custom, standard }: { kpi: string; label: string; current: number; unit: string; custom: boolean; standard: string }) {
  const [v, setV] = useState(String(current));
  const [pending, start] = useTransition();
  const save = (typed: number | null) => start(async () => {
    const r = await setKpiTargetAction(kpi, typed);
    if (!r.ok) { toast.error(r.error); return; }
    if (typed === null) setV("");
    toast.success("Target saved");
  });
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save(v.trim() === "" ? NaN : Number(v)); }}>
      <label className="text-[13px] text-muted">New target
        <span className="mt-1 flex items-center gap-1.5 text-[14px] text-ink"><input value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.-]/g, ""))} inputMode="decimal" aria-label={`Target for ${label}`} className="h-10 w-24 rounded-md border border-line bg-white px-3 text-right tabular-nums outline-none focus:border-ink" />{unit}</span>
      </label>
      <button disabled={pending || !v.trim()} className="h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white hover:bg-ink-soft disabled:opacity-40">Save target</button>
      {custom && <button type="button" disabled={pending} onClick={() => save(null)} className="h-10 rounded-md border border-line px-4 text-[14px] hover:border-ink disabled:opacity-40">Back to {standard}</button>}
    </form>
  );
}
