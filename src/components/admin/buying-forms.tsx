"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveBuyingBudgetsAction, saveSeasonAction, suggestBuyingBudgetsAction } from "@/actions/admin/buying";
import { cn, formatPrice } from "@/lib/utils";

const field = "h-9 w-full rounded-md border border-line bg-white px-2.5 text-[13.5px] outline-none focus:border-ink";
const secondary = "h-9 rounded-md border border-line bg-white px-3 text-[13.5px] hover:border-ink disabled:opacity-40";

/** Add a season, or change one's name and dates. */
export function SeasonForm({ season }: { season?: { id: string; name: string; startsOn: string; endsOn: string } }) {
  const router = useRouter();
  const [d, setD] = useState({ name: season?.name ?? "", startsOn: season?.startsOn ?? "", endsOn: season?.endsOn ?? "" });
  const [pending, start] = useTransition();
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <form className="grid gap-3 p-4 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await saveSeasonAction({ id: season?.id, ...d });
        if (!r.ok) { toast.error(r.error); return; }
        toast.success(season ? "Season saved" : `${d.name} added: now set its budgets`);
        if (!season) { setD({ name: "", startsOn: "", endsOn: "" }); router.push(`/admin/buying?season=${r.id}`); }
      });
    }}>
      <label className="text-[13px] text-ink-soft">Season name<input className={cn(field, "mt-1")} value={d.name} onChange={set("name")} placeholder="Winter 2083" maxLength={60} required /></label>
      <label className="text-[13px] text-ink-soft">Goods due from<input type="date" className={cn(field, "mt-1")} value={d.startsOn} onChange={set("startsOn")} required /></label>
      <label className="text-[13px] text-ink-soft">Goods due until<input type="date" className={cn(field, "mt-1")} value={d.endsOn} onChange={set("endsOn")} min={d.startsOn || undefined} required /></label>
      <button className={secondary} disabled={pending}>{pending ? "Saving…" : season ? "Save season" : "Add season"}</button>
    </form>
  );
}

type Cat = { id: string; label: string; name: string; depth: number; rupees: number | null };
const clean = (v: string) => v.replace(/[^\d.]/g, "");

/** One amount per category. A parent's budget covers every category under it that has none of its own. */
export function BuyingBudgetEditor({ seasonId, categories }: { seasonId: string; categories: Cat[] }) {
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((c) => [c.id, c.rupees === null ? "" : String(c.rupees)])));
  const [uplift, setUplift] = useState("10");
  const [pending, start] = useTransition();
  const total = categories.reduce((s, c) => s + (Number(amounts[c.id]) || 0), 0);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-4 text-[13.5px]">
        <span>Fill from what the same dates cost last year, plus</span>
        <input className={cn(field, "h-8 w-16 text-right tabular-nums")} value={uplift} onChange={(e) => setUplift(e.target.value.replace(/[^\d.-]/g, ""))} inputMode="decimal" aria-label="Uplift percent" /><span>%</span>
        <button type="button" className={cn(secondary, "h-8")} disabled={pending} onClick={() => start(async () => {
          const r = await suggestBuyingBudgetsAction(seasonId, Number(uplift) || 0);
          if (!r.ok) { toast.error(r.error); return; }
          if (!r.rows.length) { toast.error("No sales in those dates last year: enter the budgets yourself."); return; }
          setAmounts({ ...Object.fromEntries(categories.map((c) => [c.id, ""])), ...Object.fromEntries(r.rows.map((x) => [x.categoryId, String(x.rupees)])) });
          toast.success("Filled in: check, then save");
        })}>Fill</button>
        <span className="text-muted sm:ml-auto">Total: <b className="tabular-nums text-ink">{formatPrice(Math.round(total * 100))}</b></span>
      </div>
      <ul className="divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-1.5">
            <span className={cn("text-[13.5px]", c.depth === 0 ? "font-semibold" : "text-ink-soft")} style={{ paddingLeft: c.depth * 16 }}>{c.name}</span>
            <span className="flex w-44 shrink-0 items-center gap-1.5 text-[13px] text-muted">Rs.<input className={cn(field, "h-8 text-right tabular-nums")} value={amounts[c.id]} onChange={(e) => setAmounts({ ...amounts, [c.id]: clean(e.target.value) })} inputMode="decimal" aria-label={`${c.label} budget`} /></span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
        <p className="max-w-xl text-[12.5px] text-muted">At landed cost, not selling price. Use a top category for one shared budget, or its sub-categories for separate ones; an order counts against the closest budget only. Empty means no budget.</p>
        <button type="button" className="h-10 shrink-0 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-40" disabled={pending} onClick={() => start(async () => {
          const r = await saveBuyingBudgetsAction({ seasonId, rows: categories.map((c) => ({ categoryId: c.id, rupees: amounts[c.id] === "" ? null : Number(amounts[c.id]) })) });
          if (r.ok) toast.success(r.changed ? `Saved ${r.changed} budget${r.changed === 1 ? "" : "s"}` : "Nothing to change"); else toast.error(r.error);
        })}>{pending ? "Working…" : "Save budgets"}</button>
      </div>
    </div>
  );
}
