import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireAnyPermission } from "@/lib/auth";
import { ktmDate } from "@/lib/pos";
import { kpiBoard, kpiRows, kpiTargets, periodIndex, type KpiRow } from "@/lib/kpis";
import { AREAS, evidence, formatKpi, formatTarget, valueOf } from "@/lib/kpis-shared";
import { cn } from "@/lib/utils";
import { Card, PageHeader, Step, choice, headerLink } from "@/components/admin/ui";
import { Bars, Status, kpiAccess, periodName, type KpiParams } from "./parts";

export const metadata = { title: "KPIs" };

/** How far off, as a share of the target, so different units can be put in order. */
const gap = (r: KpiRow) => Math.abs((valueOf(r.point) ?? 0) - r.target) / Math.max(Math.abs(r.target), 0.05);
const TREND = { better: "Better than", worse: "Worse than", same: "Same as" } as const;

export default async function KpisPage({ searchParams }: { searchParams: Promise<KpiParams> }) {
  const me = await requireAnyPermission("insights", "finance", "ops.manage");
  const { company, shops, shop, kind, see, href } = await kpiAccess(me, await searchParams);
  if (!company && !shop) return <><PageHeader title="KPIs" /><Card><p className="p-5 text-[14px] text-muted">You don&apos;t have a shop yet. Ask the owner to add yours in Team &amp; access.</p></Card></>;
  const [board, targets, sp] = [await kpiBoard(kind), await kpiTargets(), await searchParams];
  const at = periodIndex(board, sp.at, ktmDate()), last = board.periods.length - 1;
  const rows = kpiRows(board, targets, at, { shopId: shop?.id, see });
  const count = (s: KpiRow["status"]) => rows.filter((r) => r.status === s).length;
  const first = rows.filter((r) => r.status === "off").sort((a, b) => gap(b) - gap(a)).slice(0, 3);
  const link = (r: KpiRow) => href(`/admin/kpis/${r.def.key}`, { at: board.periods[at].key });
  const name = periodName(board.periods[at], kind);
  return (
    <>
      <PageHeader title={`KPIs · ${shop ? shop.name : "Company"}`} description="The numbers we run the company by. Each has a target, one owner and a first step when it's off. Click one for its history and exactly how it's worked out." actions={<Link href="/admin/handbook/owner-kpis" className={headerLink()}>How to use this page</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={href("/admin/kpis", { period: undefined, at: undefined })} className={choice(kind === "month")} aria-current={kind === "month" ? "true" : undefined}>Months</Link>
        <Link href={href("/admin/kpis", { period: "week", at: undefined })} className={choice(kind === "week")} aria-current={kind === "week" ? "true" : undefined}>Weeks</Link>
        <span className="mx-1 h-5 w-px bg-line" />
        {at > 0 && <Step to="prev" href={href("/admin/kpis", { at: board.periods[at - 1].key })}>{periodName(board.periods[at - 1], kind, true)}</Step>}
        <span className="px-1 text-[14px] font-medium">{name}{at === last ? " so far" : ""}</span>
        {at < last && <Step to="next" href={href("/admin/kpis", { at: board.periods[at + 1].key })}>{periodName(board.periods[at + 1], kind, true)}</Step>}
        {shops.length > (company ? 0 : 1) && (
          <form action="/admin/kpis" className="flex items-center gap-2 sm:ml-auto">
            {kind === "week" && <input type="hidden" name="period" value="week" />}
            <input type="hidden" name="at" value={board.periods[at].key} />
            <select key={shop?.id ?? ""} name="shop" defaultValue={shop?.id ?? ""} aria-label="Show" className="h-9 max-w-[220px] rounded-md border border-line bg-white px-2 text-[13.5px]">
              {company && <option value="">Whole company</option>}
              {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className={choice(false)}>Show</button>
          </form>
        )}
      </div>

      <div className="mb-4 stat-strip">
        {([["good", "On target"], ["near", "Close to target"], ["off", "Off target"], ["none", "Can't judge yet"]] as const).map(([s, label]) => (
          <Card key={s}><div className="p-4"><p className="text-[12.5px] text-muted">{label}</p><p className={cn("mt-1 text-[24px] font-semibold tabular-nums", s === "off" && count(s) > 0 && "text-danger")}>{count(s)}</p></div></Card>
        ))}
      </div>

      {first.length > 0 && (
        <Card title="Start here" className="mb-4">
          <ol className="divide-y divide-line">
            {first.map((r) => (
              <li key={r.def.key} className="px-5 py-4">
                <p className="text-[14.5px]"><Link href={link(r)} className="font-medium underline-offset-4 hover:underline">{r.def.label}</Link>: <b className="tabular-nums">{formatKpi(r.def, valueOf(r.point))}</b> <span className="text-muted">against {formatTarget(r.def, r.target)}. Who acts: {r.def.owner.toLowerCase()}.</span></p>
                <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-ink-soft">{r.def.act}</p>
                <Link href={r.def.href} className="mt-1.5 inline-flex items-center gap-1 text-[13.5px] underline underline-offset-4">Open {r.def.hrefLabel}<ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden /></Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {AREAS.map((a) => {
        const list = rows.filter((r) => r.def.area === a.key);
        if (!list.length) return null;
        return (
          <Card key={a.key} className="mb-4">
            <div className="border-b border-line px-5 py-3.5"><h2 className="text-[15px] font-semibold">{a.label}</h2><p className="text-[13px] text-muted">{a.question}</p></div>
            <ul className="divide-y divide-line">
              {list.map((r) => (
                <li key={r.def.key} className="grid gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_130px] md:items-center">
                  <div className="min-w-0">
                    <Link href={link(r)} className="text-[14.5px] font-medium underline-offset-4 hover:underline">{r.def.label}</Link>
                    <p className="mt-0.5 text-[13px] leading-snug text-muted">{r.def.means}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="text-[20px] font-semibold tabular-nums">{formatKpi(r.def, valueOf(r.point))}</span><Status status={r.status} warn={r.point?.warn} /></p>
                    <p className="text-[12.5px] text-muted">{r.period !== board.periods[at] && `${periodName(r.period, kind)}: `}{evidence(r.def, r.point)}</p>
                    {r.point?.warn && <p className="mt-0.5 text-[12.5px] text-warn">{r.point.warn}</p>}
                  </div>
                  <div className="text-[13px]">
                    <p>Target {formatTarget(r.def, r.target)}</p>
                    <p className="text-muted">{r.def.owner}</p>
                    {r.trend && <p className={cn(r.trend === "better" ? "text-success" : r.trend === "worse" ? "text-danger" : "text-muted")}>{TREND[r.trend]} {periodName(board.periods[board.periods.indexOf(r.period) - 1], kind, true)}</p>}
                  </div>
                  <div className="max-md:hidden"><Bars def={r.def} points={r.history} periods={board.periods} kind={kind} at={board.periods.indexOf(r.period)} target={r.target} /></div>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      <p className="text-[12.5px] leading-relaxed text-muted">
        Worked out from the system&apos;s own records at most 15 minutes ago. The dashed line is the target. {kind === "week" && "Margin, profit, returning customers and districts are measured by month only. "}{shop && "Only the KPIs a shop can change are shown for one shop. "}
        For yesterday&apos;s sales and anything unusual, see the <Link href="/admin/insights" className="underline underline-offset-4">KPI pulse</Link>.
      </p>
    </>
  );
}
