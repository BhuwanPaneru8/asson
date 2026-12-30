import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/auth";
import { ktmDate } from "@/lib/pos";
import { kpiBoard, kpiRows, kpiTargets, periodIndex } from "@/lib/kpis";
import { evidence, formatKpi, formatTarget, judge, kpiByKey, typedTarget, valueOf } from "@/lib/kpis-shared";
import { cn, formatDate } from "@/lib/utils";
import { Card, PageHeader, Td, Th, headerLink } from "@/components/admin/ui";
import { KpiTargetForm } from "@/components/admin/kpi-target-form";
import { Bars, Status, kpiAccess, periodName, type KpiParams } from "../parts";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  return { title: kpiByKey((await params).key)?.label ?? "KPI" };
}

export default async function KpiPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<KpiParams> }) {
  const me = await requireAnyPermission("insights", "finance", "ops.manage");
  const def = kpiByKey((await params).key), sp = await searchParams;
  if (!def) notFound();
  const { company, shops, shop, kind: asked, see, href } = await kpiAccess(me, sp);
  if (!see(def) || (!company && !shop) || (shop && !def.byShop)) notFound();
  const kind = def.monthly ? "month" : asked;
  const [board, targets] = await Promise.all([kpiBoard(kind), kpiTargets()]);
  const at = periodIndex(board, sp.at, ktmDate());
  const r = kpiRows(board, targets, at, { shopId: shop?.id, see }).find((x) => x.def.key === def.key)!;
  const i = board.periods.indexOf(r.period), running = i === board.periods.length - 1;
  const own = targets.get(def.key);
  const perShop = !shop && def.byShop
    ? shops.map((s) => { const p = board.series[def.key]?.shops?.[s.id]?.[i] ?? null; return { ...s, p, status: judge(def, r.target, p), v: valueOf(p) }; })
        .sort((a, b) => (a.v === null ? 1 : b.v === null ? -1 : def.goodWhen === "high" ? a.v - b.v : b.v - a.v))
    : [];
  const fact = (label: string, body: React.ReactNode) => <div><dt className="text-[12.5px] text-muted">{label}</dt><dd className="mt-0.5 text-[14px] leading-relaxed">{body}</dd></div>;
  return (
    <>
      <p className="mb-2 text-[13.5px]"><Link href={href("/admin/kpis", {})} className="text-muted underline-offset-4 hover:underline">All KPIs</Link></p>
      <PageHeader title={shop ? `${def.label} · ${shop.name}` : def.label} description={def.means} actions={<Link href={def.href} className={headerLink(true)}>Open {def.hrefLabel}</Link>} />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={`Last 12 ${kind}s`} action={<span className="text-[12.5px] text-muted">Dashed line: target</span>}>
          <div className="p-5">
            <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-[30px] font-semibold leading-none tabular-nums">{formatKpi(def, valueOf(r.point))}</span><Status status={r.status} warn={r.point?.warn} /><span className="text-[13.5px] text-muted">{periodName(r.period, kind)}{running && !def.daily ? " so far" : ""} · {evidence(def, r.point)}</span></p>
            {r.point?.warn && <p className="-mt-3 mb-5 text-[13.5px] text-warn">{r.point.warn}</p>}
            <Bars def={def} points={r.history} periods={board.periods} kind={kind} at={i} target={r.target} tall />
          </div>
        </Card>
        <Card title="What it means">
          <dl className="space-y-4 p-5">
            {fact("Target", <>{formatTarget(def, r.target)}{own ? <span className="text-muted"> · set by {own.byName}, {formatDate(own.at)}</span> : def.suggested && <span className="text-muted"> · our suggestion, for the owner to confirm</span>}</>)}
            {fact("Who owns it", def.owner)}
            {fact("How it's worked out", def.how)}
            {fact("If it's off target", def.act)}
          </dl>
          {me.role === "ADMIN" && <div className="border-t border-line p-5"><KpiTargetForm key={r.target} kpi={def.key} label={def.label} current={typedTarget(def, r.target)} unit={def.format === "pct" ? "%" : def.format === "rating" ? "out of 5" : def.noun} custom={!!own} standard={formatKpi(def, def.target)} /></div>}
        </Card>
        {perShop.length > 0 && (
          <Card className="lg:col-span-3" title={`By shop · ${periodName(r.period, kind)}`} action={<span className="text-[12.5px] text-muted">Furthest behind first</span>}>
            <div className="overflow-x-auto"><table className="w-full text-[14px]">
              <thead className="border-b border-line"><tr><Th>Shop</Th><Th className="text-right">Figure</Th><Th>Status</Th><Th>From</Th></tr></thead>
              <tbody className="divide-y divide-line">{perShop.map((s) => (
                <tr key={s.id}><Td><Link href={href(`/admin/kpis/${def.key}`, { shop: s.id })} className="font-medium underline-offset-4 hover:underline">{s.name}</Link></Td><Td className="text-right tabular-nums">{formatKpi(def, s.v)}</Td><Td><Status status={s.status} /></Td><Td className="whitespace-nowrap text-muted">{evidence(def, s.p)}</Td></tr>
              ))}</tbody>
            </table></div>
          </Card>
        )}
        <Card className="lg:col-span-3" title="History">
          <div className="overflow-x-auto"><table className="w-full text-[14px]">
            <thead className="border-b border-line"><tr><Th>{kind === "month" ? "Month" : "Week"}</Th><Th className="text-right">Figure</Th><Th>Status</Th><Th>From</Th></tr></thead>
            <tbody className="divide-y divide-line">{board.periods.map((p, j) => ({ p, j })).reverse().map(({ p, j }) => (
              <tr key={p.key} className={cn(j === i && "bg-cloud/50")}><Td className="whitespace-nowrap">{periodName(p, kind)}{j === board.periods.length - 1 && !def.daily ? " so far" : ""}</Td><Td className="text-right tabular-nums">{formatKpi(def, valueOf(r.history[j]))}</Td><Td><Status status={judge(def, r.target, r.history[j])} warn={r.history[j]?.warn} /></Td><Td className="whitespace-nowrap text-muted">{evidence(def, r.history[j])}</Td></tr>
            ))}</tbody>
          </table></div>
          <p className="border-t border-line px-5 py-3 text-[12.5px] text-muted">Every period is compared with today&apos;s target. {def.daily && "This one describes a moment, so a day's figure is kept from the day this page went live. "}{def.format !== "count" && !def.money && `Fewer than ${def.min} ${def.noun} is too few to judge.`}</p>
        </Card>
      </div>
    </>
  );
}
