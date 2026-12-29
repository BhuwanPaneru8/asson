"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { draftAllocationAction } from "@/actions/admin/buying";
import { cn } from "@/lib/utils";
import { Card } from "./ui";

type Line = { id: string; sku: string; color: string; size: string; spare: number; cells: { have: number; send: number }[] };
type Shop = { id: string; name: string; grade: string };

/** The plan as a grid (sizes down, shops across); every number can be changed before drafting. */
export function AllocationEditor({ productId, warehouse, stamp, shops, lines, blocked }: { productId: string; warehouse: { id: string; name: string }; stamp: string; shops: Shop[]; lines: Line[]; blocked: string | null }) {
  const [units, setUnits] = useState(() => lines.map((l) => l.cells.map((c) => c.send)));
  const [pending, start] = useTransition();
  const rowTotal = (i: number) => units[i].reduce((a, b) => a + b, 0);
  const shopTotal = (j: number) => units.reduce((a, r) => a + r[j], 0);
  const all = lines.reduce((s, _, i) => s + rowTotal(i), 0);
  const over = lines.filter((l, i) => rowTotal(i) > l.spare);
  const anyThere = lines.some((l) => l.cells.some((c) => c.have > 0));
  const going = shops.filter((_, j) => shopTotal(j) > 0).length;
  if (!shops.length) return <Card><p className="p-8 text-center text-muted">There are no open shops to send to.</p></Card>;
  return (
    <Card title="Units for each shop">
      {anyThere && <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">Small numbers are units a shop already has or has coming; the plan only adds what&apos;s missing. See <Link href="/admin/transfers?status=DRAFT" className="underline">Transfers</Link>.</p>}
      <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
        <thead className="border-b border-line bg-cloud/40"><tr className="text-right text-[12px] text-muted"><th className="px-4 py-2 text-left font-medium">Colour and size</th><th className="px-3 font-medium">Can send</th>{shops.map((s) => <th key={s.id} className="min-w-24 px-2 font-medium"><span className="block text-ink">{s.name}</span>grade {s.grade}</th>)}<th className="px-4 font-medium">Stays</th></tr></thead>
        <tbody className="divide-y divide-line">
          {lines.map((l, i) => {
            const stays = l.spare - rowTotal(i);
            return (
              <tr key={l.id} className="text-right tabular-nums">
                <th scope="row" className="whitespace-nowrap px-4 py-1.5 text-left font-normal">{l.color} <b>{l.size}</b> <span className="font-mono text-[11.5px] text-muted">{l.sku}</span></th>
                <td className="px-3">{l.spare}</td>
                {shops.map((s, j) => (
                  <td key={s.id} className="px-2 py-1.5"><input className="h-8 w-16 rounded border border-line bg-white px-2 text-right tabular-nums outline-none focus:border-ink" inputMode="numeric" value={units[i][j]} onChange={(e) => { const v = Number(e.target.value.replace(/\D/g, "").slice(0, 6)); setUnits(units.map((r, a) => (a === i ? r.map((x, b) => (b === j ? v : x)) : r))); }} aria-label={`${l.color} ${l.size} for ${s.name}`} />{l.cells[j].have > 0 && <span className="block text-[11.5px] text-muted">{l.cells[j].have} there</span>}</td>
                ))}
                <td className={cn("px-4", stays < 0 && "font-semibold text-danger")}>{stays}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t border-line bg-cloud/40 font-semibold"><tr className="text-right tabular-nums"><th scope="row" className="px-4 py-2 text-left">Total</th><td className="px-3">{lines.reduce((s, l) => s + l.spare, 0)}</td>{shops.map((s, j) => <td key={s.id} className="px-2 pr-4">{shopTotal(j)}</td>)}<td className="px-4">{lines.reduce((s, l) => s + l.spare, 0) - all}</td></tr></tfoot>
      </table></div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
        <p className={cn("text-[13px]", over.length || blocked ? "text-danger" : "text-muted")} role={over.length || blocked ? "status" : undefined}>
          {blocked ?? (over.length ? `More than ${warehouse.name} can spare: ${over.map((l) => `${l.color} ${l.size}`).join(", ")}.` : all ? "Drafts don't move stock: the warehouse packs and sends them from Transfers." : "Nothing left to send with this share.")}
        </p>
        <button type="button" disabled={pending || !all || over.length > 0 || !!blocked} onClick={() => start(async () => {
          const r = await draftAllocationAction({ productId, warehouseId: warehouse.id, stamp, lines: lines.flatMap((l, i) => shops.map((s, j) => ({ storeId: s.id, variantId: l.id, quantity: units[i][j] })).filter((x) => x.quantity > 0)) });
          if (r.ok) toast.success(`Drafted ${r.drafted.join(", ")}: ${r.units} units. Open Transfers to pack and send.`); else toast.error(r.error);
        })} className="h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-40">{pending ? "Drafting…" : `Draft ${going} transfer${going === 1 ? "" : "s"} · ${all} unit${all === 1 ? "" : "s"}`}</button>
      </div>
    </Card>
  );
}
