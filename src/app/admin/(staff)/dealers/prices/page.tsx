import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { dealerPrice } from "@/lib/dealer-shared";
import { cn, formatPrice, sp } from "@/lib/utils";
import { AdminPager, Card, PageHeader, Td, Th } from "@/components/admin/ui";
import { FixedPrice, PriceListForm } from "@/components/admin/dealer-forms";

export const metadata = { title: "Dealer prices" };

const PER_PAGE = 50;

// Owner only. A list is a percentage off the shop price, with a fixed price for any product that needs one.
export default async function DealerPricesPage({ searchParams }: { searchParams: Promise<{ list?: string; q?: string; page?: string }> }) {
  await requirePermission("dealers.credit");
  const params = await searchParams;
  const q = (sp(params.q) ?? "").trim().slice(0, 80), page = Math.max(1, Math.floor(Number(sp(params.page))) || 1);
  const lists = await db.dealerPriceList.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { dealers: true, prices: true } } } });
  const list = lists.find((l) => l.id === params.list) ?? lists[0];
  const where = { status: "ACTIVE" as const, ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}) };
  const [products, count] = list ? await Promise.all([
    db.product.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE, select: { id: true, name: true, price: true, dealerPrices: { where: { priceListId: list.id }, select: { price: true } } } }),
    db.product.count({ where }),
  ]) : [[], 0];
  const href = (p: number) => `/admin/dealers/prices?${new URLSearchParams({ list: list?.id ?? "", ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <>
      <PageHeader title="Dealer prices" description="Each list is a percentage off the shop price, VAT included. Give a product its own fixed price where the percentage doesn't suit. Orders already entered keep their price." actions={<Link href="/admin/dealers" className="flex h-10 items-center rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink">Dealers</Link>} />
      {lists.length > 0 && <nav aria-label="Price lists" className="mb-4 flex flex-wrap gap-1.5">{lists.map((l) => <Link key={l.id} href={`/admin/dealers/prices?list=${l.id}`} aria-current={l.id === list.id ? "page" : undefined} className={cn("rounded-full border px-3 py-1 text-[13px]", l.id === list.id ? "border-ink bg-ink text-white" : "border-line bg-white")}>{l.name} · {l._count.dealers} dealer{l._count.dealers === 1 ? "" : "s"}</Link>)}</nav>}
      <div className="mb-4 grid gap-4 xl:grid-cols-2">
        {list && <Card title={list.name}><PriceListForm key={`${list.id}-${list.updatedAt.toISOString()}`} id={list.id} initial={{ name: list.name, discountPercent: String(list.discountPercent) }} /></Card>}
        <Card title="Add a price list"><PriceListForm /></Card>
      </div>
      {list && (
        <Card title={`Products on ${list.name}`}>
          <form className="flex gap-2 border-b border-line p-4"><input type="hidden" name="list" value={list.id} /><input name="q" defaultValue={q} aria-label="Find a product" placeholder="Find a product" className="h-10 w-full max-w-sm rounded-md border border-line px-3 text-[14px]" /><button className="h-10 rounded-md border border-line px-4 text-[14px] hover:border-ink">Find</button></form>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Products">
            <table className="w-full text-[13.5px]">
              <thead className="border-b border-line"><tr><Th>Product</Th><Th className="text-right">Shop</Th><Th className="text-right">Dealer</Th><Th className="text-right">Fixed price (Rs.)</Th></tr></thead>
              <tbody className="divide-y divide-line">{products.map((p) => {
                const fixed = p.dealerPrices[0]?.price ?? null;
                return <tr key={p.id}><Td className="font-medium">{p.name}</Td><Td className="whitespace-nowrap text-right tabular-nums text-muted">{formatPrice(p.price)}</Td><Td className="whitespace-nowrap text-right tabular-nums">{formatPrice(dealerPrice(p.price, list.discountPercent, fixed))}</Td><Td><FixedPrice key={`${list.id}-${p.id}-${fixed}`} listId={list.id} productId={p.id} name={p.name} price={fixed} /></Td></tr>;
              })}</tbody>
            </table>
          </div>
          {!products.length && <p className="p-5 text-[14px] text-muted">No products found.</p>}
          <AdminPager page={page} pages={Math.ceil(count / PER_PAGE)} href={href} />
        </Card>
      )}
    </>
  );
}
