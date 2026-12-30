import { Circle, CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { can, type Permission } from "@/lib/permissions";
import { scopeFor, type ScopedUser } from "@/lib/scope";
import { db } from "@/lib/db";
import type { Period, PeriodKind } from "@/lib/kpis";
import { evidence, formatKpi, formatTarget, STATUS_WORD, valueOf, type KpiDef, type KpiStatus, type Point } from "@/lib/kpis-shared";
import { cn, formatDate } from "@/lib/utils";

const LOOK = { good: [CircleCheck, "bg-success-soft text-success"], near: [TriangleAlert, "bg-warn-soft text-warn"], off: [CircleX, "bg-danger-soft text-danger"], none: [Circle, "bg-cloud text-ink-soft"] } as const;
/** The status in a word, an icon and a colour. */
export function Status({ status, warn }: { status: KpiStatus; warn?: string }) {
  const [Icon, tone] = LOOK[status];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", tone)}><Icon className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{warn ? "Can't judge yet" : STATUS_WORD[status]}</span>;
}

export function periodName(p: Period, kind: PeriodKind, short = false) {
  if (kind === "month") return new Date(`${p.key}-15T12:00:00+05:45`).toLocaleDateString("en-GB", { month: short ? "short" : "long", ...(short ? {} : { year: "numeric" }), timeZone: "Asia/Kathmandu" });
  const first = new Date(`${p.from}T12:00:00+05:45`);
  if (short) return first.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kathmandu" });
  return `Week of ${formatDate(first)}`;
}

/** Twelve bars, the chosen one dark, with the target as a dashed line. Each bar tells its figure on hover; the page also has them as a table. */
export function Bars({ def, points, periods, kind, at, target, tall }: { def: KpiDef; points: (Point | null)[]; periods: Period[]; kind: PeriodKind; at: number; target: number; tall?: boolean }) {
  const v = points.map(valueOf);
  const known = v.filter((x): x is number => x !== null);
  const max = Math.max(target, 0, ...known) * 1.05 || 1, min = Math.min(target, 0, ...known) * 1.05;
  const y = (x: number) => ((max - x) / (max - min)) * 100; // % from the top
  return (
    <div role="img" aria-label={`${def.label}, last ${periods.length} ${kind}s, against a target of ${formatTarget(def, target)}`}>
      <div className={cn("relative flex gap-0.5", tall ? "h-48 sm:gap-2" : "h-9")}>
        {v.map((x, i) => (
          <div key={periods[i].key} className="relative flex-1" title={`${periodName(periods[i], kind)}: ${formatKpi(def, x)} (${evidence(def, points[i])})`}>
            {x === null
              ? <span className="absolute inset-x-0 h-px bg-line" style={{ top: `${y(0)}%` }} />
              : <span className={cn("absolute inset-x-0", x >= 0 ? "rounded-t-[3px]" : "rounded-b-[3px]", i === at ? "bg-ink" : "bg-ink/25")} style={{ top: `${Math.min(y(x), y(0))}%`, height: `max(2px, ${Math.abs(y(x) - y(0))}%)` }} />}
          </div>
        ))}
        <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-accent" style={{ top: `${y(target)}%` }} />
      </div>
      {tall && <div className="mt-2 flex gap-0.5 text-center text-[11px] text-muted sm:gap-2" aria-hidden>{periods.map((p, i) => <span key={p.key} className={cn("min-w-0 flex-1", i % 2 && "max-sm:invisible", i === at && "font-semibold text-ink")}>{periodName(p, kind, true)}</span>)}</div>}
    </div>
  );
}

export type KpiParams = { period?: string; at?: string; shop?: string };
/** Who may see what: company figures need Insights or Finance (or every location); others see their own shops only. */
export async function kpiAccess(me: ScopedUser & { role: string; permissions?: readonly Permission[] | null }, sp: KpiParams) {
  const scope = await scopeFor(me);
  const company = scope.all || can(me, "insights") || can(me, "finance");
  const shops = await db.store.findMany({ where: { active: true, kind: "SHOP", ...(scope.all ? {} : { id: { in: scope.storeIds } }) }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const shop = shops.find((s) => s.id === sp.shop) ?? (company ? null : shops[0] ?? null);
  const kind: PeriodKind = sp.period === "week" ? "week" : "month";
  const see = (d: KpiDef) => !d.perm || can(me, d.perm);
  const href = (path: string, q: KpiParams) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ period: kind === "week" ? "week" : undefined, at: sp.at, shop: shop?.id, ...q })) if (v) p.set(k, v);
    return `${path}${p.size ? `?${p}` : ""}`;
  };
  return { company, shops, shop, kind, see, href };
}
