import Link from "next/link";
import type { BudgetCheck } from "@/lib/open-to-buy";
import { cn, formatPrice } from "@/lib/utils";
import { Card, Pill } from "./ui";

export const money = (v: number) => (v < 0 ? `−${formatPrice(-v)}` : formatPrice(v));

/** On a purchase order: what it leaves of its season's buying budgets (from the saved order). */
export function OrderBudget({ check, draft }: { check: BudgetCheck; draft: boolean }) {
  if (!check.season || !check.rows.length) return null;
  const over = check.over.length > 0;
  return (
    <Card title={`Open-to-buy · ${check.season.name}`} className="mt-4" action={<Link href={`/admin/buying?season=${check.season.id}`} className="text-[13px] underline underline-offset-4">Buying plan</Link>}>
      {over && <p role="status" className="border-b border-line bg-danger-soft px-5 py-3 text-[13.5px] text-danger">{draft ? "Placing this order goes" : "This order goes"} over the buying budget for {check.over.map((r) => r.label).join(", ")}.{draft && " Trim it, move the delivery date, or place it and accept going over."}</p>}
      <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
        <thead className="border-b border-line bg-cloud/40"><tr className="text-right text-[11.5px] uppercase tracking-wider text-muted"><th className="px-5 py-2 text-left">Category</th><th className="px-3">Budget</th><th className="px-3">Left before</th><th className="px-3">This order</th><th className="px-5">Left after</th></tr></thead>
        <tbody className="divide-y divide-line">{check.rows.map((r) => (
          <tr key={r.categoryId} className="text-right tabular-nums">
            <td className="px-5 py-2 text-left font-medium">{r.label}</td>
            <td className="px-3">{r.budget === null ? <Pill tone="warn">no budget</Pill> : money(r.budget)}</td>
            <td className="px-3">{r.before === null ? "—" : money(r.before)}</td>
            <td className="px-3">{money(r.order)}</td>
            <td className={cn("px-5 font-semibold", r.after !== null && r.after < 0 && "text-danger")}>{r.after === null ? "—" : money(r.after)}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <p className="border-t border-line px-5 py-2.5 text-[12.5px] text-muted">At landed cost, from the order as last saved. The season follows the expected delivery date.</p>
    </Card>
  );
}
