import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { scopeFor } from "@/lib/scope";
import { giftCardNo, maskedCard, parseGiftCardNo } from "@/lib/gift-card-shared";
import { cn, formatDate, formatPrice } from "@/lib/utils";
import { AdminPager, Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";

export const metadata = { title: "Gift cards" };

const VIEWS = [["open", "With a balance"], ["spent", "Used up"], ["blocked", "Blocked"], ["void", "Undone sales"], ["all", "All"]] as const;
const WHERE: Record<(typeof VIEWS)[number][0], Prisma.GiftCardWhereInput> = { open: { balance: { gt: 0 }, status: "ACTIVE" }, spent: { balance: 0, status: "ACTIVE" }, blocked: { status: "BLOCKED" }, void: { status: "VOID" }, all: {} };
const PER = 50;

/** Gift cards sold at this person's shops. Searched by number or phone: the code can't be looked up here. */
export default async function GiftCardsPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string }> }) {
  const me = await requirePermission("giftcards");
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().slice(0, 20);
  const view = VIEWS.find(([v]) => v === sp.view)?.[0] ?? (q ? "all" : "open");
  const page = Math.max(1, Math.trunc(Number(sp.page)) || 1);
  const scope = await scopeFor(me);
  const mine: Prisma.GiftCardWhereInput = scope.all ? {} : { storeId: { in: scope.storeIds } };
  const number = parseGiftCardNo(q);
  const phone = /^9[678]\d{8}$/.test(q);
  const where: Prisma.GiftCardWhereInput = { AND: [mine, WHERE[view], q ? (phone ? { buyerPhone: q } : { number: number ?? -1 }) : {}] };
  const [cards, count, owed] = await Promise.all([
    db.giftCard.findMany({ where, orderBy: { number: "desc" }, skip: (page - 1) * PER, take: PER, include: { store: { select: { name: true } } } }),
    db.giftCard.count({ where }),
    db.giftCard.aggregate({ where: { ...mine, balance: { gt: 0 } }, _sum: { balance: true }, _count: { _all: true } }),
  ]);
  const href = (o: { view?: string; page?: number }) => `/admin/gift-cards?${new URLSearchParams({ view: o.view ?? view, ...(q ? { q } : {}), ...(o.page && o.page > 1 ? { page: String(o.page) } : {}) })}`;
  return (
    <>
      <PageHeader title="Gift cards" description={`${formatPrice(owed._sum.balance ?? 0)} still to be spent on ${owed._count._all} card${owed._count._all === 1 ? "" : "s"}${scope.all ? "" : " sold at your shops"}. Cards are sold at the till.`} />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {VIEWS.map(([v, l]) => <Link key={v} href={href({ view: v })} className={cn("rounded-full border px-3 py-1 text-[13px]", v === view ? "border-ink bg-ink text-white" : "border-line bg-white")}>{l}</Link>)}
        <form action="/admin/gift-cards" className="ml-auto flex gap-1"><input name="q" defaultValue={q} placeholder="GC-000012 or buyer's mobile" aria-label="Search gift cards" className="h-8 w-56 rounded-md border border-line bg-white px-2 text-[13px]" /><button className="h-8 rounded-md border border-line bg-white px-2 text-[13px]">Search</button></form>
      </div>
      <Card>
        {!cards.length ? <p className="p-6 text-[14px] text-muted">{q ? "No gift card matches." : "Nothing here."}</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
            <thead className="border-b border-line"><tr><Th>Card</Th><Th>Sold</Th><Th>Shop</Th><Th>Buyer</Th><Th className="text-right">Value</Th><Th className="text-right">Left</Th><Th /></tr></thead>
            <tbody className="divide-y divide-line">{cards.map((c) => (
              <tr key={c.id}>
                <Td><Link href={`/admin/gift-cards/${c.id}`} aria-label={giftCardNo(c.number)} className="whitespace-nowrap font-medium hover:underline">{maskedCard(c)}</Link></Td>
                <Td className="whitespace-nowrap">{formatDate(c.createdAt)}</Td><Td>{c.store.name}</Td><Td>{c.buyerName ?? "—"}</Td>
                <Td className="text-right tabular-nums">{formatPrice(c.initialValue)}</Td><Td className="text-right font-medium tabular-nums">{formatPrice(c.balance)}</Td>
                <Td>{c.status === "BLOCKED" ? <Pill tone="danger">blocked</Pill> : c.status === "VOID" ? <Pill>undone</Pill> : c.balance === 0 ? <Pill>used up</Pill> : null}</Td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <AdminPager page={page} pages={Math.ceil(count / PER)} href={(p) => href({ page: p })} />
      </Card>
    </>
  );
}
