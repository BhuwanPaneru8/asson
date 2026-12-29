import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { creditPosition } from "@/lib/dealers";
import { receiptNo, wholesaleNo, WHOLESALE_LABEL, WHOLESALE_TONE, withinLimit } from "@/lib/dealer-shared";
import { scopeFor, storeFilter } from "@/lib/scope";
import { cn, formatDate, formatDateTime, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { OrderActions } from "@/components/admin/wholesale-forms";

export const metadata = { title: "Wholesale order" };

export default async function WholesaleOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAnyPermission("dealers", "finance");
  const o = await db.wholesaleOrder.findUnique({
    where: { id: (await params).id },
    include: { dealer: true, items: { orderBy: [{ name: "asc" }, { color: "asc" }, { sku: "asc" }] }, store: { select: { name: true } }, invoice: { select: { id: true, number: true, taxable: true, vat: true } }, allocations: { where: { payment: { voidedAt: null } }, include: { payment: { select: { number: true, receivedAt: true } } } } },
  });
  if (!o) notFound();
  const no = wholesaleNo(o.number), open = o.status === "PENDING_APPROVAL" || o.status === "CONFIRMED";
  const people = new Map((await db.user.findMany({ where: { id: { in: [o.createdById, o.approvedById, o.dispatchedById].filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const by = (id: string | null) => (id && people.get(id) ? ` by ${people.get(id)}` : "");
  const position = open ? await creditPosition(db, o.dealerId) : null;
  // a confirmed order can stop fitting when a payment is voided or the limit is cut: then it needs the owner too
  const needsApproval = !!position && (o.status === "PENDING_APPROVAL" || (!o.approvedAt && !withinLimit(position.exposure, o.dealer.creditLimit)));
  const canSend = o.status === "CONFIRMED" && !needsApproval && o.dealer.active;
  const locations = canSend && can(me, "dealers") ? (await db.store.findMany({
    where: { active: true, ...storeFilter(await scopeFor(me)) }, orderBy: [{ kind: "asc" }, { name: "asc" }],
    select: { id: true, name: true, stock: { where: { variantId: { in: o.items.flatMap((i) => i.variantId ?? []) } }, select: { variantId: true, quantity: true } } },
  })).map((l) => ({ id: l.id, name: l.name, short: o.items.reduce((s, i) => s + Math.max(0, i.quantity - (l.stock.find((x) => x.variantId === i.variantId)?.quantity ?? 0)), 0) })) : [];
  const steps = [
    `Entered ${formatDateTime(o.createdAt)}${by(o.createdById)}`,
    o.approvedAt && `Approved ${formatDateTime(o.approvedAt)}${by(o.approvedById)}: they would owe ${formatPrice(o.approvedExposure ?? 0)}`,
    o.dispatchedAt && `Sent from ${o.store?.name} ${formatDateTime(o.dispatchedAt)}${by(o.dispatchedById)}`,
    o.cancelledAt && `Cancelled ${formatDateTime(o.cancelledAt)}: ${o.cancelReason}`,
  ].filter(Boolean);
  return (
    <>
      <PageHeader title={`Wholesale order ${no}`} description={`${o.dealer.businessName} · PAN ${o.dealer.pan}`} actions={<Link href={`/admin/dealers/${o.dealerId}`} className="flex h-10 items-center rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink">Dealer account</Link>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card title="Items" className="min-w-0" action={<Pill tone={WHOLESALE_TONE[o.status]}>{WHOLESALE_LABEL[o.status]}</Pill>}>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Items">
            <table className="w-full text-[13.5px]">
              <thead className="border-b border-line"><tr><Th>Item</Th><Th className="text-right">Price</Th><Th className="text-right">Qty</Th><Th className="text-right">Amount</Th></tr></thead>
              <tbody className="divide-y divide-line">{o.items.map((i) => (
                <tr key={i.id}><Td><span className="font-medium">{i.name}</span><span className="block text-[12.5px] text-muted">{i.color} / {i.size} · {i.sku}</span></Td><Td className="whitespace-nowrap text-right tabular-nums">{formatPrice(i.unitPrice)}</Td><Td className="text-right tabular-nums">{i.quantity}</Td><Td className="whitespace-nowrap text-right tabular-nums">{formatPrice(i.unitPrice * i.quantity)}</Td></tr>
              ))}</tbody>
              <tfoot className="border-t border-line font-semibold"><tr><Td>Total incl. VAT</Td><Td /><Td className="text-right tabular-nums">{o.items.reduce((s, i) => s + i.quantity, 0)}</Td><Td className="whitespace-nowrap text-right tabular-nums">{formatPrice(o.total)}</Td></tr></tfoot>
            </table>
          </div>
          {o.note && <p className="border-t border-line px-5 py-3 text-[13.5px]">Note: {o.note}</p>}
        </Card>
        <div className="space-y-4">
          {open && can(me, "dealers") && (
            <Card title="Next step">
              {!o.dealer.active && <p className="px-4 pt-4 text-[13px] text-danger">The dealer is on hold: this can&apos;t be sent.</p>}
              <OrderActions id={o.id} no={no} needsApproval={needsApproval} canApprove={can(me, "dealers.credit") && o.dealer.active} canSend={canSend} locations={locations} />
            </Card>
          )}
          {o.invoice && (
            <Card title="Tax invoice">
              <div className="space-y-1 p-5 text-[14px]">
                <p className="flex justify-between"><span>Number</span><Link href={`/admin/finance/invoices/${o.invoice.id}`} className="font-medium underline underline-offset-4">{o.invoice.number}</Link></p>
                <p className="flex justify-between text-muted"><span>Taxable / VAT</span><span className="tabular-nums">{formatPrice(o.invoice.taxable)} / {formatPrice(o.invoice.vat)}</span></p>
                <p className="flex justify-between"><span>Due</span><span>{formatDate(o.dueDate!)}</span></p>
                {o.allocations.map((a) => <p key={a.id} className="flex justify-between text-muted"><span>{receiptNo(a.payment.number)} · {formatDate(a.payment.receivedAt)}</span><span className="tabular-nums">−{formatPrice(a.amount)}</span></p>)}
                <p className={cn("flex justify-between border-t border-line pt-1 font-semibold", o.paid < o.total ? "" : "text-success")}><span>{o.paid < o.total ? "Still to pay" : "Paid in full"}</span><span className="tabular-nums">{formatPrice(o.total - o.paid)}</span></p>
              </div>
            </Card>
          )}
          <Card title="History"><ul className="space-y-1.5 p-5 text-[13.5px] text-ink-soft">{steps.map((s) => <li key={String(s)}>{s}</li>)}</ul></Card>
        </div>
      </div>
    </>
  );
}
