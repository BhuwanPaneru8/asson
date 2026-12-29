import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { creditPosition } from "@/lib/dealers";
import { PageHeader } from "@/components/admin/ui";
import { NewOrder } from "@/components/admin/wholesale-forms";

export const metadata = { title: "New wholesale order" };

export default async function NewWholesaleOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("dealers");
  const { id } = await params;
  const d = await db.dealer.findUnique({ where: { id }, include: { priceList: { select: { name: true } } } });
  if (!d) notFound();
  if (!d.active) redirect(`/admin/dealers/${id}`);
  const position = await creditPosition(db, id);
  return (
    <>
      <PageHeader title={`New order for ${d.businessName}`} description={`${d.priceList ? `Prices from ${d.priceList.name}` : "Shop prices"}, VAT included. Stock is taken when the order is sent, not now.`} actions={<Link href={`/admin/dealers/${id}`} className="flex h-10 items-center rounded-md border border-line bg-white px-4 text-[14px] hover:border-ink">Back to the dealer</Link>} />
      <NewOrder dealerId={id} creditLimit={d.creditLimit} exposure={position.exposure} />
    </>
  );
}
