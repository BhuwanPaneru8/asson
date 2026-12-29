import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { GiftCardEntryKind } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { canActAt, scopeFor } from "@/lib/scope";
import { TENDER_LABEL } from "@/lib/pos";
import { maskedCard } from "@/lib/gift-card-shared";
import { formatDateTime, formatOrderNumber, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { EntityHistory } from "@/components/admin/entity-history";
import { GiftCardControls } from "@/components/admin/gift-card-forms";

export const metadata = { title: "Gift card" };

const KIND: Record<GiftCardEntryKind, string> = { SOLD: "Sold", SPENT: "Spent", RETURNED: "Returned to the card", VOIDED: "Sale undone" };

export default async function GiftCardPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("giftcards");
  const { id } = await params;
  const c = await db.giftCard.findUnique({ where: { id }, include: { store: { select: { name: true } }, entries: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, include: { order: { select: { id: true, number: true } } } } } });
  if (!c || !canActAt(await scopeFor(me), c.storeId)) notFound();
  const people = await db.user.findMany({ where: { id: { in: [c.soldById, ...c.entries.flatMap((e) => (e.actorId ? [e.actorId] : []))] } }, select: { id: true, name: true, role: true } });
  const who = (uid: string | null) => { const p = people.find((x) => x.id === uid); return !p ? "Website" : p.role === "CUSTOMER" ? "Website" : p.name; };
  const facts: [string, string][] = [
    ["Sold at", c.store.name], ["Sold by", who(c.soldById)], ["Paid by", `${TENDER_LABEL[c.paidBy]}${c.paidRef ? ` (${c.paidRef})` : ""}`],
    ["Buyer", [c.buyerName, c.buyerPhone].filter(Boolean).join(" · ") || "not given"], ["Expires", "Never"],
  ];
  return (
    <>
      <Link href="/admin/gift-cards" className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Gift cards</Link>
      <PageHeader title={maskedCard(c)} description={`${formatPrice(c.balance)} left of ${formatPrice(c.initialValue)} · sold ${formatDateTime(c.createdAt)}`} actions={c.status === "BLOCKED" ? <Pill tone="danger">Blocked</Pill> : c.status === "VOID" ? <Pill>Sale undone</Pill> : c.balance ? <Pill tone="success">Active</Pill> : <Pill>Used up</Pill>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Movements" className="xl:col-span-2">
          <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
            <thead className="border-b border-line"><tr><Th>When</Th><Th>What</Th><Th>By</Th><Th className="text-right">Amount</Th><Th className="text-right">Balance</Th></tr></thead>
            <tbody className="divide-y divide-line">{c.entries.map((e) => (
              <tr key={e.id}>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(e.createdAt)}</Td>
                <Td>{KIND[e.kind]}{e.order && <> · {can(me, "orders") ? <Link href={`/admin/orders/${e.order.id}`} className="underline">{formatOrderNumber(e.order.number)}</Link> : formatOrderNumber(e.order.number)}</>}{e.note && <span className="text-muted"> · {e.note}</span>}</Td>
                <Td>{who(e.actorId)}</Td>
                <Td className="text-right tabular-nums">{e.delta > 0 ? "+" : "−"}{formatPrice(Math.abs(e.delta))}</Td>
                <Td className="text-right font-medium tabular-nums">{formatPrice(e.balanceAfter)}</Td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
        <div className="space-y-4">
          <Card title="Card"><dl className="space-y-1.5 px-5 py-4 text-[13.5px]">{facts.map(([l, v]) => <div key={l} className="flex justify-between gap-4"><dt className="text-muted">{l}</dt><dd className="text-right">{v}</dd></div>)}</dl></Card>
          {c.status !== "VOID" && <Card title="Lost or stolen"><GiftCardControls id={c.id} blocked={c.status === "BLOCKED"} hasBalance={c.balance > 0} /></Card>}
          <EntityHistory type="GiftCard" id={c.id} />
        </div>
      </div>
    </>
  );
}
