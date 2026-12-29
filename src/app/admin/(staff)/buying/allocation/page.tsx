import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { store } from "@/lib/config";
import { productsToAllocate, salesProfile } from "@/lib/allocation";
import { Card, PageHeader, Pill } from "@/components/admin/ui";
import { BuyingTabs } from "../tabs";

export const metadata = { title: "Allocation" };
const GRADE_TONE = { A: "success", B: "neutral", C: "warn" } as const;

export default async function AllocationPage() {
  await requirePermission("purchasing");
  const [products, profile] = await Promise.all([productsToAllocate(), salesProfile()]);
  const { shops } = profile.grades(), curves = profile.categoryCurves(), cfg = store.allocation;
  return (
    <>
      <PageHeader title="Allocation" description="Send a new product to the right shops in the right sizes the first time. After that, replenishment keeps each shop stocked from its own sales." />
      <BuyingTabs active="allocation" />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-2">
        <Card title="New products waiting for the shops" className="xl:col-span-2">
          {!products.length ? <p className="p-8 text-center text-[14px] text-muted">Nothing is waiting. A product appears here once a warehouse has received it and no shop has had it yet.</p> : (
            <ul className="divide-y divide-line text-[13.5px]">
              {products.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
                  <span><Link href={`/admin/buying/allocation/${p.id}`} className="font-semibold hover:underline">{p.name}</Link> <span className="text-muted">{profile.label(p.categoryId)}</span>{p.status === "DRAFT" && <span className="ml-1.5"><Pill>not on sale yet</Pill></span>}</span>
                  <span className="flex items-center gap-3"><span className="tabular-nums">{p.atWarehouse} at the warehouse</span>{p.planned > 0 && <Pill tone="success">{p.planned} on {p.planned === 1 ? "its" : "their"} way</Pill>}<Link href={`/admin/buying/allocation/${p.id}`} aria-label={`Plan ${p.name}`} className="rounded-md border border-line px-3 py-1.5 hover:border-ink">Plan</Link></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Store grades">
          <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
            <thead className="border-b border-line bg-cloud/40"><tr className="text-right text-[11.5px] uppercase tracking-wider text-muted"><th className="px-4 py-2 text-left">Shop</th><th className="px-3 text-left">Grade</th><th className="px-3">Units sold</th><th className="px-3">A day</th><th className="px-4">Against average</th></tr></thead>
            <tbody className="divide-y divide-line">{shops.map((s) => (
              <tr key={s.storeId} className="text-right tabular-nums"><td className="px-4 py-2 text-left font-medium">{s.name}{s.district && <span className="block text-[12px] font-normal text-muted">{s.district}</span>}</td><td className="px-3 text-left"><Pill tone={GRADE_TONE[s.grade]}>{s.grade}</Pill>{s.isNew && <span className="ml-1.5 text-[12px] text-muted">new shop, taken as average</span>}</td><td className="px-3">{s.units}</td><td className="px-3">{s.perDay.toFixed(1)}</td><td className="px-4">{s.index === null ? "—" : `${Math.round(s.index * 100)}%`}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="border-t border-line px-4 py-3 text-[12.5px] text-muted">From the last {cfg.historyDays} days of sales. A: {Math.round(cfg.gradeA * 100)}% of the average shop or more. C: under {Math.round(cfg.gradeC * 100)}%. For each unit a C shop gets, a B gets {cfg.weights.B} and an A gets {cfg.weights.A}. A product&apos;s plan grades shops on its own department when there are enough sales.</p>
        </Card>
        <Card title="Size curves">
          {!curves.length ? <p className="p-8 text-center text-[14px] text-muted">Not enough sales yet. New products are split evenly across sizes until a category has sold {cfg.minCurveUnits} units.</p> : (
            <ul className="divide-y divide-line text-[13.5px]">
              {curves.map((c) => (
                <li key={c.categoryId} className="px-4 py-2.5"><p className="flex justify-between gap-3"><span className="font-medium">{c.label}</span><span className="text-[12.5px] tabular-nums text-muted">{c.units} sold</span></p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">{c.sizes.map((s) => <span key={s.size}><span className="text-muted">{s.size}</span> {s.percent}%</span>)}</p></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
