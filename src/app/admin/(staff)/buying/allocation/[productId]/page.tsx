import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { allocationPlan } from "@/lib/allocation";
import { can } from "@/lib/permissions";
import { canActAt, scopeFor } from "@/lib/scope";
import { sp } from "@/lib/utils";
import { Card, PageHeader } from "@/components/admin/ui";
import { AllocationEditor } from "@/components/admin/allocation-editor";

export const metadata = { title: "First allocation" };
const input = "mt-1 h-9 rounded-md border border-line bg-white px-2.5 text-[13.5px]";

export default async function AllocationPlanPage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<{ from?: string | string[]; share?: string | string[] }> }) {
  const me = await requirePermission("purchasing");
  const [{ productId }, q, scope] = await Promise.all([params, searchParams, scopeFor(me)]);
  const share = Number(sp(q.share) || NaN);
  const plan = await allocationPlan(productId, { warehouseId: sp(q.from), sharePercent: Number.isFinite(share) ? share : undefined });
  if (!plan) notFound();
  const { curve, warehouse } = plan;
  const blocked = !warehouse ? null : !can(me, "transfers") ? "Drafting transfers needs the Transfers permission. Ask the owner to add it in Team & access." : !canActAt(scope, warehouse.id) ? `Only people who work at ${warehouse.name} can draft transfers from it.` : null;
  const basis = curve.basis === "category" ? `${curve.units} sales in ${plan.product.category}` : curve.basis === "department" ? `${curve.units} sales across the department (too few in ${plan.product.category} yet)` : "an even split (not enough sales in these sizes yet)";
  return (
    <>
      <Link href="/admin/buying/allocation" className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Allocation</Link>
      <PageHeader title={`First allocation · ${plan.product.name}`} description={`${plan.product.category}${plan.product.status === "DRAFT" ? " · not on sale yet" : ""}`} />
      {!warehouse ? <Card><p className="p-8 text-center text-muted">There&apos;s no active warehouse to send from.</p></Card> : (
        <>
          <div className="mb-4 grid gap-4 *:min-w-0 lg:grid-cols-2">
            <Card title="Plan from">
              <form className="flex flex-wrap items-end gap-3 p-4">
                <label className="text-[13px] text-ink-soft">Warehouse<select name="from" defaultValue={warehouse.id} className={`${input} block`}>{plan.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.units})</option>)}</select></label>
                <label className="text-[13px] text-ink-soft">Share for shops, %<input name="share" type="number" min={0} max={100} defaultValue={plan.sharePercent} className={`${input} block w-24 text-right`} /></label>
                <button className="h-9 rounded-md border border-ink px-4 text-[13.5px] font-medium">Plan again</button>
              </form>
              <p className="px-4 pb-4 text-[12.5px] text-muted">The rest of every size stays at {warehouse.name} for online orders and restocking. Shops are graded on {plan.gradeBasis === "department" ? "this department's sales" : "everything they sell"}.</p>
            </Card>
            <Card title="Size curve">
              <div className="overflow-x-auto"><table className="w-full text-[13.5px]"><thead><tr className="text-right text-[11.5px] uppercase tracking-wider text-muted"><th className="px-4 py-2 text-left">Size</th>{curve.sizes.map((s) => <th key={s.size} className="px-3">{s.size}</th>)}</tr></thead>
                <tbody className="divide-y divide-line border-t border-line"><tr className="text-right tabular-nums"><th scope="row" className="px-4 py-2 text-left font-medium">Sells</th>{curve.sizes.map((s) => <td key={s.size} className="px-3">{s.percent}%</td>)}</tr><tr className="text-right tabular-nums"><th scope="row" className="px-4 py-2 text-left font-medium">We can send</th>{curve.sizes.map((s) => <td key={s.size} className="px-3">{s.stockPercent}%</td>)}</tr></tbody></table></div>
              <p className="px-4 py-3 text-[12.5px] text-muted">From {basis}. Each shop&apos;s own sales pull its curve towards what it sells.</p>
            </Card>
          </div>
          <AllocationEditor key={`${warehouse.id}:${plan.sharePercent}:${plan.stamp}`} productId={plan.product.id} warehouse={warehouse} stamp={plan.stamp} shops={plan.shops.map((s) => ({ id: s.storeId, name: s.name, grade: s.grade }))} lines={plan.lines} blocked={blocked} />
        </>
      )}
    </>
  );
}
