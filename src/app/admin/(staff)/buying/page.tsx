import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { ktmDate } from "@/lib/pos";
import { categoryTree, listSeasons, openToBuy } from "@/lib/open-to-buy";
import { cn, formatDate, sp } from "@/lib/utils";
import { Card, PageHeader, Pill } from "@/components/admin/ui";
import { BuyingBudgetEditor, SeasonForm } from "@/components/admin/buying-forms";
import { money } from "@/components/admin/order-budget";
import { BuyingTabs } from "./tabs";

export const metadata = { title: "Buying plan" };
const th = "px-3 py-2.5 text-right text-[11.5px] font-medium uppercase tracking-wider text-muted whitespace-nowrap";
const day = (d: string) => formatDate(`${d}T12:00:00+05:45`);

export default async function BuyingPage({ searchParams }: { searchParams: Promise<{ season?: string | string[] }> }) {
  await requirePermission("purchasing");
  const [seasons, tree, params] = await Promise.all([listSeasons(), categoryTree(), searchParams]);
  const today = ktmDate(), wanted = sp(params.season);
  // the one asked for, else the current one, else the next to start, else the latest
  const season = seasons.find((s) => s.id === wanted) ?? seasons.find((s) => s.startsOn <= today && s.endsOn >= today) ?? seasons.filter((s) => s.startsOn > today).at(-1) ?? seasons[0];
  const r = season ? await openToBuy(season) : null;
  return (
    <>
      <PageHeader title="Buying plan" description="What may be spent on stock each season, what's already promised to suppliers or received, and what's left to buy." />
      <BuyingTabs active="budgets" />
      {seasons.length > 0 && (
        <nav aria-label="Seasons" className="mb-4 flex flex-wrap gap-2">
          {seasons.map((s) => <Link key={s.id} href={`/admin/buying?season=${s.id}`} aria-current={s.id === season.id ? "page" : undefined} className={cn("rounded-md border px-3 py-1.5 text-[13.5px]", s.id === season.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}>{s.name}</Link>)}
        </nav>
      )}
      {r && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([["Budget", r.total.budget], ["Committed (on order)", r.total.committed], ["Received", r.total.received], ["Open-to-buy", r.total.remaining]] as const).map(([l, v]) => (
              <Card key={l}><div className="p-4"><p className="text-[12px] text-muted">{l}</p><p className={cn("mt-1 text-[20px] font-semibold tabular-nums", v < 0 && "text-danger")}>{money(v)}</p></div></Card>
            ))}
          </div>
          <Card title={`${r.season.name} · goods due ${day(r.season.startsOn)} to ${day(r.season.endsOn)}`} className="mb-4">
            {!r.rows.length ? <p className="p-8 text-center text-[14px] text-muted">No budgets and no purchase orders in these dates yet. Set the budgets below.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
                <thead className="border-b border-line bg-cloud/40"><tr><th className={cn(th, "px-4 text-left")}>Category</th><th className={th}>Budget</th><th className={th}>Committed</th><th className={th}>Received</th><th className={th}>Open-to-buy</th><th className={th}>Used</th><th className={cn(th, "px-4")}>In drafts</th></tr></thead>
                <tbody className="divide-y divide-line">{r.rows.map((x) => (
                  <tr key={x.categoryId} className="text-right tabular-nums">
                    <td className="px-4 py-2 text-left font-medium">{x.label}</td>
                    <td className="px-3">{x.budget === null ? <Pill tone="warn">no budget</Pill> : money(x.budget)}</td>
                    <td className="px-3">{money(x.committed)}</td>
                    <td className="px-3">{money(x.received)}</td>
                    <td className={cn("px-3 font-semibold", x.remaining !== null && x.remaining < 0 && "text-danger")}>{x.remaining === null ? "—" : money(x.remaining)}{x.remaining !== null && x.remaining >= 0 && x.draft > x.remaining && <span className="block text-[12px] font-normal text-warn">drafts would go over</span>}</td>
                    <td className="px-3">{x.usedPercent === null ? "—" : `${x.usedPercent}%`}</td>
                    <td className="px-4 text-muted">{x.draft ? money(x.draft) : "—"}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            <p className="border-t border-line px-4 py-3 text-[12.5px] text-muted">At landed cost. Committed is what placed orders still have to deliver; units rejected on arrival use no budget. An order counts in the season its expected delivery falls in, or the day it was placed if it has none.{r.total.unbudgeted > 0 && <span className="text-warn"> {money(r.total.unbudgeted)} was spent in categories without a budget.</span>}</p>
          </Card>
          {r.orders.length > 0 && (
            <Card title={`Purchase orders in ${r.season.name}`} className="mb-4">
              <ul className="divide-y divide-line text-[13.5px]">
                {r.orders.slice(0, 50).map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
                    <span><Link href={`/admin/purchasing/${o.id}`} className="font-semibold hover:underline">PO-{String(o.number).padStart(5, "0")}</Link> · {o.supplier}{o.due ? <span className="text-muted"> · due {day(o.due)}</span> : null}</span>
                    <span className="flex items-center gap-3"><Pill tone={o.status === "RECEIVED" ? "success" : o.status === "DRAFT" ? "neutral" : "warn"}>{o.status.replace("_", " ").toLowerCase()}</Pill><span className="tabular-nums">{money(o.value)}</span></span>
                  </li>
                ))}
              </ul>
              {r.orders.length > 50 && <p className="border-t border-line px-4 py-2.5 text-[12.5px] text-muted">The newest 50 of {r.orders.length}. All of them count in the figures above.</p>}
            </Card>
          )}
          <Card title={`Set budgets · ${r.season.name}`} className="mb-4">
            <BuyingBudgetEditor key={r.season.id} seasonId={r.season.id} categories={tree.list.map((c) => ({ id: c.id, label: c.label, name: c.name, depth: c.depth, rupees: r.budgets.has(c.id) ? r.budgets.get(c.id)! / 100 : null }))} />
          </Card>
          <Card title={`Name and dates · ${r.season.name}`} className="mb-4"><SeasonForm key={r.season.id} season={r.season} /></Card>
        </>
      )}
      <Card title={season ? "Add a season" : "Add your first season"}>
        {!season && <p className="px-4 pt-4 text-[13.5px] text-muted">A season is the period its goods are due in, for example Winter from September to November. Seasons can&apos;t overlap.</p>}
        <SeasonForm />
      </Card>
    </>
  );
}
