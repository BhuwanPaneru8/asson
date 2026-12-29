import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { store } from "@/lib/config";
import { creditPosition, dealerStatement } from "@/lib/dealers";
import { DEALER_AGEING, dealerNo, wholesaleNo, WHOLESALE_LABEL, WHOLESALE_TONE } from "@/lib/dealer-shared";
import { cn, formatDate, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { DealerForm, DealerPaymentForm, OrderLink, TermsForm, VoidPayment } from "@/components/admin/dealer-forms";
import { PrintButton } from "@/components/admin/print-button";

export const metadata = { title: "Dealer" };

// One dealer's account. Printing the page prints only the statement.
export default async function DealerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAnyPermission("dealers", "finance");
  const { id } = await params;
  const d = await db.dealer.findUnique({ where: { id }, include: { priceList: { select: { name: true, discountPercent: true } } } });
  if (!d) notFound();
  const [position, s, orders, lists] = await Promise.all([
    creditPosition(db, id),
    dealerStatement(id),
    db.wholesaleOrder.findMany({ where: { dealerId: id }, orderBy: { number: "desc" }, take: 50 }),
    can(me, "dealers.credit") ? db.dealerPriceList.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, discountPercent: true } }) : [],
  ]);
  const left = d.creditLimit - position.exposure;
  const facts: [string, string, boolean?][] = [
    ["Unpaid invoices", formatPrice(position.owed)],
    ["Overdue", formatPrice(s.age.overdue), s.age.overdue > 0],
    ["Orders ready to send", formatPrice(position.committed)],
    ["Credit in hand", formatPrice(position.credit)],
    ["Credit limit", formatPrice(d.creditLimit)],
    ["Left of the limit", formatPrice(left), left < 0],
    ["Payment terms", `${d.paymentTermsDays} days`],
    ["Prices", d.priceList ? `${d.priceList.name} (${d.priceList.discountPercent}% off)` : "Shop prices"],
  ];
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={d.businessName} description={`${dealerNo(d.number)} · PAN ${d.pan} · ${d.address}, ${d.district} · ${d.contactName}, ${d.phone}`} actions={can(me, "dealers") && d.active ? <Link href={`/admin/dealers/${id}/order`} className="flex h-10 items-center rounded-md bg-ink px-4 text-[14px] text-white">New order</Link> : undefined} />
        {!d.active && <p className="mb-4 rounded-md bg-danger-soft px-4 py-3 text-[14px] text-danger">On hold: no new orders and nothing can be sent until the owner lifts it. Payments can still be recorded.</p>}
        <dl className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">{facts.map(([l, v, bad]) => (
          <div key={l} className="bg-white p-4"><dt className="text-[12.5px] text-muted">{l}</dt><dd className={cn("mt-0.5 text-[16px] font-semibold tabular-nums", bad && "text-danger")}>{v}</dd></div>
        ))}</dl>
        <Card title="Orders" className="mb-4">
          {!orders.length ? <p className="p-5 text-[14px] text-muted">No orders yet.</p> : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto" tabIndex={0} aria-label="Orders">{orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-2.5 text-[14px]">
                <span><OrderLink id={o.id}>{wholesaleNo(o.number)}</OrderLink> <span className="text-muted">· {formatDate(o.createdAt)}</span></span>
                <span className="flex items-center gap-3"><span className="tabular-nums">{formatPrice(o.total)}</span><Pill tone={WHOLESALE_TONE[o.status]}>{WHOLESALE_LABEL[o.status]}</Pill></span>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>

      <Card className="print:border-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div>
            <h2 className="text-[16px] font-semibold">Statement of account</h2>
            <p className="hidden text-[13px] print:block">From {store.name}</p>
            <p className="hidden text-[13px] print:block">To {d.businessName}, {d.address}, {d.district} · PAN {d.pan}</p>
            <p className="text-[13px] text-muted">As of {formatDate(`${s.today}T12:00:00+05:45`)}</p>
          </div>
          {s.rows.length > 0 && <div className="-mt-6"><PrintButton /></div>}
        </div>
        {!s.rows.length ? <p className="p-5 text-[14px] text-muted">Nothing sent or paid yet.</p> : <>
          <dl className="mx-5 my-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[13.5px] sm:grid-cols-3 lg:grid-cols-6">
            {DEALER_AGEING.map((b) => <div key={b.key}><dt className="text-[12px] text-muted">{b.label}</dt><dd className={cn("tabular-nums", b.key !== "current" && s.age.buckets[b.key] > 0 && "font-medium text-danger")}>{formatPrice(s.age.buckets[b.key])}</dd></div>)}
            <div><dt className="text-[12px] text-muted">{s.balance < 0 ? "In credit" : "Balance to pay"}</dt><dd className="font-semibold tabular-nums" data-testid="balance">{formatPrice(Math.abs(s.balance))}</dd></div>
          </dl>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Statement">
            <table className="w-full text-[13.5px]">
              <thead className="border-y border-line"><tr><Th>Date</Th><Th>Document</Th><Th className="text-right">Invoiced</Th><Th className="text-right">Paid</Th><Th className="text-right">Balance</Th></tr></thead>
              <tbody className="divide-y divide-line">{s.rows.map((r) => (
                <tr key={r.id} className={r.void ? "text-muted" : ""}>
                  <Td className="whitespace-nowrap">{formatDate(r.date)}</Td>
                  <Td>
                    <span className={cn("font-medium", r.void && "line-through")}>{r.invoiceId ? <Link href={`/admin/finance/invoices/${r.invoiceId}`} className="hover:underline">{r.label}</Link> : r.label}</span>
                    {r.kind === "payment" && !r.void && can(me, "finance") && <span className="ml-2"><VoidPayment id={r.id} no={r.label} /></span>}
                    <span className="block text-[12.5px] text-muted">{r.detail}{r.void && ` · void: ${r.void}`}{!!r.outstanding && <span className={r.late ? "text-danger" : ""}> · {formatPrice(r.outstanding)} unpaid{r.late ? `, ${r.late} day${r.late === 1 ? "" : "s"} late` : ""}</span>}</span>
                  </Td>
                  <Td className="whitespace-nowrap text-right tabular-nums">{r.debit ? formatPrice(r.debit) : ""}</Td>
                  <Td className={cn("whitespace-nowrap text-right tabular-nums", r.void && "line-through")}>{r.credit ? formatPrice(r.credit) : ""}</Td>
                  <Td className="whitespace-nowrap text-right font-medium tabular-nums">{formatPrice(r.balance)}</Td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>}
      </Card>

      <div className="mt-4 grid gap-4 print:hidden xl:grid-cols-2">
        {can(me, "finance") && <Card title="Record a payment"><DealerPaymentForm dealerId={id} owed={position.owed} today={s.today} /></Card>}
        {can(me, "dealers.credit") && <Card title="Credit and prices"><TermsForm key={d.updatedAt.toISOString()} id={id} lists={lists} initial={{ creditLimit: d.creditLimit, paymentTermsDays: d.paymentTermsDays, priceListId: d.priceListId ?? "", active: d.active }} /></Card>}
        {can(me, "dealers") && <Card title="Details"><DealerForm id={id} initial={{ businessName: d.businessName, pan: d.pan, district: d.district, address: d.address, contactName: d.contactName, phone: d.phone, email: d.email ?? "", note: d.note ?? "" }} /></Card>}
      </div>
    </>
  );
}
