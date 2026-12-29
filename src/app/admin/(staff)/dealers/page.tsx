import Link from "next/link";
import { requireAnyPermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { receivables } from "@/lib/dealers";
import { DEALER_AGEING, dealerNo, wholesaleNo, WHOLESALE_LABEL, WHOLESALE_TONE } from "@/lib/dealer-shared";
import { cn, formatDate, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { DealerForm, OrderLink } from "@/components/admin/dealer-forms";

export const metadata = { title: "Dealers" };

// Shops that buy from us on account: who owes what and how late, and orders waiting to be approved or sent.
export default async function DealersPage() {
  const me = await requireAnyPermission("dealers", "finance");
  const [r, waiting] = await Promise.all([
    receivables(),
    db.wholesaleOrder.findMany({ where: { status: { in: ["PENDING_APPROVAL", "CONFIRMED"] } }, orderBy: [{ status: "asc" }, { createdAt: "asc" }], take: 100, include: { dealer: { select: { businessName: true } } } }),
  ]);
  const tile = (l: string, v: string, sub: string, bad = false) => (
    <div className={cn("rounded-lg border bg-white p-4", bad ? "border-danger/40" : "border-line")}><p className="text-[12px] uppercase tracking-wider text-muted">{l}</p><p className={cn("mt-1 text-[18px] font-semibold tabular-nums sm:text-[22px]", bad && "text-danger")}>{v}</p><p className="text-[12.5px] text-muted">{sub}</p></div>
  );
  return (
    <>
      <PageHeader title="Dealers" description="Shops that buy from us at dealer prices and pay later. Every dealer has a credit limit; an order over it waits for the owner." actions={can(me, "dealers.credit") ? <Link href="/admin/dealers/prices" className="flex h-10 items-center rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink">Dealer prices</Link> : undefined} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tile("Dealers owe", formatPrice(r.owed), "on unpaid invoices")}
        {tile("Overdue", formatPrice(r.overdue), `${r.late} dealer${r.late === 1 ? "" : "s"} late`, r.overdue > 0)}
        {tile("Ready to send", formatPrice(r.committed), "confirmed orders")}
        {tile("Credit in hand", formatPrice(r.credit), "paid ahead by dealers")}
      </div>
      {waiting.length > 0 && (
        <Card title="Orders to approve or send" className="mb-4">
          <ul className="divide-y divide-line">{waiting.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-2.5 text-[14px]">
              <span><OrderLink id={o.id}>{wholesaleNo(o.number)}</OrderLink> · {o.dealer.businessName} <span className="text-muted">· {formatDate(o.createdAt)}</span></span>
              <span className="flex items-center gap-3"><span className="tabular-nums">{formatPrice(o.total)}</span><Pill tone={WHOLESALE_TONE[o.status]}>{WHOLESALE_LABEL[o.status]}</Pill></span>
            </li>
          ))}</ul>
        </Card>
      )}
      <Card title="What each dealer owes, by days past due">
        {!r.rows.length ? <p className="p-5 text-[14px] text-muted">No dealers yet. Add the first one below.</p> : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="What each dealer owes">
            <table className="w-full text-[13.5px]">
              <thead className="border-b border-line"><tr><Th>Dealer</Th><Th className="text-right">Owes</Th><Th className="text-right">Left of limit</Th>{DEALER_AGEING.map((b) => <Th key={b.key} className="text-right"><span aria-label={b.label}>{b.short}</span></Th>)}</tr></thead>
              <tbody className="divide-y divide-line">{r.rows.map((d) => (
                <tr key={d.id}>
                  <Td className="min-w-44"><Link href={`/admin/dealers/${d.id}`} className="font-medium hover:underline">{d.businessName}</Link>{!d.active && <span className="ml-2"><Pill tone="danger">On hold</Pill></span>}<span className="block text-[12.5px] text-muted">{dealerNo(d.number)} · {d.district}</span></Td>
                  <Td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatPrice(d.total)}</Td>
                  <Td className={cn("whitespace-nowrap text-right tabular-nums", d.left < 0 && "text-danger")}>{formatPrice(d.left)}<span className="block text-[12px] text-muted">of {formatPrice(d.creditLimit)}</span></Td>
                  {DEALER_AGEING.map((b) => <Td key={b.key} className={cn("whitespace-nowrap text-right tabular-nums", b.key !== "current" && d.buckets[b.key] > 0 && "text-danger")}>{d.buckets[b.key] ? formatPrice(d.buckets[b.key]) : "—"}</Td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
      {can(me, "dealers") && <Card title="Add a dealer" className="mt-4"><p className="px-4 pt-4 text-[13px] text-muted">A new dealer starts with no credit, so each order waits for the owner until a limit is set.</p><DealerForm /></Card>}
    </>
  );
}
