import { OrderEdit } from "@/components/admin/order-edit";
import { can } from "@/lib/permissions";
import { exchangeOptions } from "@/lib/exchanges";
import { StaffExchange } from "@/components/admin/exchange-forms";
import { codRiskFor } from "@/lib/cod-risk";
import { EntityHistory } from "@/components/admin/entity-history";
import Image from "next/image";
import { requirePermission } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { db } from "@/lib/db";
import { transitionsFor } from "@/lib/order-status";
import { store } from "@/lib/config";
import { TENDER_LABEL } from "@/lib/pos";
import { addressLines, formatDateTime, formatOrderNumber, formatPrice } from "@/lib/utils";
import { Card, Pill, StatusPill } from "@/components/admin/ui";
import { OrderControls } from "@/components/admin/order-controls";
import { RefundForm } from "@/components/admin/order-money";
import { alreadyBack, refundOwed } from "@/lib/refunds";
import { REFUND_WAYS } from "@/lib/refunds-shared";
import { CallPanel } from "@/components/admin/call-panel";
import { giftCardNo, payable } from "@/lib/gift-card-shared";

type Addr = { fullName: string; phone: string; line1: string; line2?: string | null; city: string; district?: string; state: string; postalCode?: string | null; zone?: string };

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("orders");
  const { id } = await params;
  const order = await db.order.findUnique({ where: { id }, include: { invoice: { select: { id: true, number: true, creditNotes: { select: { id: true, number: true }, orderBy: { issuedAt: "asc" } } } }, items: true, tenders: true, refund: true, _count: { select: { returns: true } }, giftCardEntries: { where: { kind: "SPENT" }, select: { card: { select: { id: true, number: true } } } }, pickupStore: { select: { name: true, address: true } }, allocations: { select: { orderItemId: true, quantity: true, pickedAt: true, store: { select: { id: true, name: true } } } }, events: { orderBy: { createdAt: "desc" } }, user: { select: { id: true, name: true, createdAt: true, _count: { select: { orders: true } } } } } });
  if (!order) notFound();
  const a = order.shippingAddress as Addr;
  const owed = order.paymentStatus === "PAID" ? refundOwed(order, await alreadyBack(db, order)) : { amount: 0, delivery: 0 };
  const refundPeople = order.refund ? await db.user.findMany({ where: { id: { in: [order.refund.recordedById, order.refund.approvedById] } }, select: { id: true, name: true } }) : [];
  const nameOf = (uid: string) => refundPeople.find((u) => u.id === uid)?.name ?? "Former staff";
  const exchange = order.status === "DELIVERED" && order.channel === "ONLINE" ? await exchangeOptions(order.id) : null;
  // before packing: what each line could be swapped to (other sizes of the product in stock)
  const editable = order.channel === "ONLINE" && (order.status === "PENDING" || order.status === "CONFIRMED") && !(await db.exchange.count({ where: { replacementId: order.id } }));
  const swapTo = editable ? await db.variant.findMany({ where: { productId: { in: order.items.map((i) => i.productId) }, stock: { gt: 0 }, product: { status: "ACTIVE" } }, orderBy: { position: "asc" }, select: { id: true, productId: true, color: true, size: true, stock: true } }) : [];

  return (
    <>
      <Link href="/admin/orders" className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Orders</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[24px] font-semibold">{formatOrderNumber(order.number)}</h1>
          <StatusPill status={order.status} />
          <Pill tone={owed.amount > 0 ? "warn" : order.paymentStatus === "PAID" ? "success" : "neutral"}>{order.paymentMethod === "COD" ? "COD" : order.paymentMethod === "IN_STORE" ? "Store sale" : "Prepaid"} · {owed.amount > 0 ? "refund due" : order.paymentStatus.toLowerCase()}</Pill>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/orders/${order.id}/slip`} target="_blank" className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-[13.5px] hover:border-ink"><Printer className="h-4 w-4" /> Packing slip</Link>
          {order.invoice && <Link href={`/admin/finance/invoices/${order.invoice.id}`} target="_blank" className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-[13.5px] hover:border-ink"><Printer className="h-4 w-4" /> Tax invoice {order.invoice.number}</Link>}
          {order.invoice?.creditNotes.map((c) => <Link key={c.id} href={`/admin/finance/invoices/credit/${c.id}`} target="_blank" className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-[13.5px] hover:border-ink"><Printer className="h-4 w-4" /> {c.number}</Link>)}
          {order.channel === "ONLINE" && <Link href={`/admin/orders/${order.id}/label`} target="_blank" className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-[13.5px] hover:border-ink"><Printer className="h-4 w-4" /> Shipping label</Link>}
        </div>
      </div>
      <p className="-mt-4 mb-6 text-[13.5px] text-muted">{order.channel === "STORE" ? `Sold in store ${formatDateTime(order.createdAt)}` : `Placed ${formatDateTime(order.createdAt)} · ${order.shippingMethod === "express" ? "Express" : "Standard"} delivery`}</p>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title={`Items (${order.items.reduce((s, i) => s + i.quantity, 0)})`}>
            <ul className="divide-y divide-line">
              {order.items.map((it) => (
                <li key={it.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded bg-cloud">{it.image && <Image src={it.image} alt="" fill sizes="48px" className="object-cover" />}</div>
                  <div className="min-w-0 flex-1 text-[14px]">
                    <Link href={`/admin/products/${it.productId}`} className="font-medium hover:underline">{it.name}</Link>
                    <p className="text-[12.5px] text-muted">{it.color} · {it.size} · SKU {it.sku}</p>
                    {order.allocations.some((x) => x.orderItemId === it.id) && (
                      <p className="mt-0.5 text-[12px] text-muted">
                        From {order.allocations.filter((x) => x.orderItemId === it.id).map((x) => `${x.store.name}${x.quantity < it.quantity ? ` ×${x.quantity}` : ""}${x.pickedAt ? " ✓ picked" : ""}`).join(" + ")}
                      </p>
                    )}
                  </div>
                  <p className="text-[13.5px] tabular-nums text-muted">{formatPrice(it.unitPrice)} × {it.quantity}</p>
                  <p className="w-24 text-right text-[14px] font-medium tabular-nums">{formatPrice(it.unitPrice * it.quantity)}</p>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-line px-5 py-4 text-[14px]">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{formatPrice(order.subtotal)}</dd></div>
              {order.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount ({order.couponCode})</dt><dd className="tabular-nums">−{formatPrice(order.discount)}</dd></div>}
              {order.pointsDiscount > 0 && <div className="flex justify-between"><dt className="text-muted">Points redeemed ({order.pointsRedeemed})</dt><dd className="tabular-nums">−{formatPrice(order.pointsDiscount)}</dd></div>}
              {order.pointsEarned > 0 && <div className="flex justify-between text-[13px] text-muted"><dt>Points earned</dt><dd>+{order.pointsEarned}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd className="tabular-nums">{formatPrice(order.shippingFee)}</dd></div>
              <div className="flex justify-between pt-1 text-[15px] font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatPrice(order.total)}</dd></div>
              {order.channel === "ONLINE" && order.giftCardAmount > 0 && <>
                <div className="flex justify-between"><dt className="text-muted">Paid by gift card ({[...new Map(order.giftCardEntries.map((e) => [e.card.id, e.card])).values()].map((c, i) => <span key={c.id}>{i > 0 && ", "}{can(me, "giftcards") ? <Link href={`/admin/gift-cards/${c.id}`} className="underline">{giftCardNo(c.number)}</Link> : giftCardNo(c.number)}</span>)})</dt><dd className="tabular-nums">−{formatPrice(order.giftCardAmount)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>{order.paymentMethod === "COD" ? "To collect" : "Left to pay"}</dt><dd className="tabular-nums">{formatPrice(payable(order))}</dd></div>
              </>}
              {order.discountReason && <div className="flex justify-between text-[13px] text-muted"><dt>Discount reason</dt><dd>{order.discountReason}{order.discountApprovedById ? " · approved" : ""}</dd></div>}
              {order.tenders.map((t) => <div key={t.id} className="flex justify-between text-[13px] text-muted"><dt>{TENDER_LABEL[t.method]}{t.reference ? ` (${t.reference})` : ""}</dt><dd className="tabular-nums">{formatPrice(t.amount)}</dd></div>)}
            </dl>
          </Card>

          <Card title="Activity">
            <ol className="space-y-4 px-5 py-4">
              {order.events.map((e) => (
                <li key={e.id} className="flex gap-3 text-[14px]">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.status ? "bg-ink" : "bg-line"}`} />
                  <div><p>{e.message}</p><p className="text-[12.5px] text-muted">{formatDateTime(e.createdAt)} · {e.actor}</p></div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          {order.status === "PENDING" && order.paymentMethod === "COD" && order.channel === "ONLINE" && <CallPanel orderId={order.id} phone={order.phone} attempts={order.callAttempts} outcome={order.callOutcome} risk={(await codRiskFor([order])).get(order.id) ?? null} />}
          {owed.amount > 0 && <RefundForm orderId={order.id} amount={owed.amount} delivery={owed.delivery} canApprove={can(me, "approve.return")} />}
          {order.refund && (
            <Card title={`Refunded ${formatPrice(order.refund.amount)}`}>
              <div className="space-y-1 px-5 py-4 text-[14px]">
                <p>{REFUND_WAYS.find((w) => w.id === order.refund!.method)?.label ?? order.refund.method} · <span className="font-mono text-[13px]">{order.refund.voucherCode ?? order.refund.reference}</span></p>
                {order.refund.deliveryAmount > 0 && <p className="text-muted">Includes {formatPrice(order.refund.deliveryAmount)} delivery</p>}
                <p className="text-[13px] text-muted">{formatDateTime(order.refund.createdAt)} by {nameOf(order.refund.recordedById)} · approved by {nameOf(order.refund.approvedById)}</p>
                {order.refund.note && <p className="text-[13px]">{order.refund.note}</p>}
              </div>
            </Card>
          )}
          {order.paymentStatus === "REFUNDED" && !order.refund && order._count.returns === 0 && order.total > 0 && <p className="rounded-md bg-[#fbf1df] px-4 py-2.5 text-[13.5px] text-warn">Marked refunded before refunds were recorded here. How it was sent, and by whom, isn&apos;t known.</p>}
          <OrderControls orderId={order.id} status={order.status} next={transitionsFor(order.status, !!order.pickupStoreId).filter((s) => s !== "RETURNING" && order.status !== "RETURNING")} pickupAt={order.pickupStore?.name} refundAfter={order.paymentStatus === "PAID" && order.total > 0} paymentPending={order.paymentStatus === "PENDING" && order.paymentMethod === "ONLINE" && !["CANCELLED", "RETURNED"].includes(order.status) && (can(me, "closing") || can(me, "finance"))} carrier={order.carrier} tracking={order.trackingNumber} />
          {exchange && !exchange.blocked && can(me, "care") && exchange.items.some((i) => i.left > 0 && i.sizes.length > 0) && <Card title="Size exchange for the customer"><StaffExchange orderId={order.id} items={exchange.items} /></Card>}
          {exchange && exchange.open.length > 0 && <p className="rounded-md bg-accent-soft/50 px-4 py-2.5 text-[13.5px]">Open exchange{exchange.open.length > 1 ? "s" : ""}: {exchange.open.join(", ")} · <Link href="/admin/fulfilment/exchanges" className="underline">Exchanges</Link></p>}
          {editable && <OrderEdit orderId={order.id} paid={order.paymentStatus === "PAID"} addr={order.pickupStoreId ? null : { fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2, city: a.city, district: a.district ?? "", postalCode: a.postalCode }}
            items={order.items.map((i) => ({ id: i.id, name: i.name, color: i.color, size: i.size, quantity: i.quantity, sizes: swapTo.filter((v) => v.productId === i.productId && v.id !== i.variantId).map((v) => ({ variantId: v.id, label: `${v.color} ${v.size} (${v.stock})` })) }))} />}
          <Card title="Customer">
            <div className="space-y-1 px-5 py-4 text-[14px]">
              {order.user ? <Link href={`/admin/customers?q=${encodeURIComponent(order.email)}`} className="font-medium hover:underline">{order.user.name}</Link> : <p className="font-medium">Guest checkout</p>}
              <p className="text-ink-soft">{order.email}</p>
              <p className="text-ink-soft">{store.phonePrefix} {order.phone}</p>
              {order.user && <p className="text-[12.5px] text-muted">{order.user._count.orders} orders total</p>}
            </div>
          </Card>
          <Card title={order.channel === "STORE" ? "Store sale" : order.pickupStore ? `Pickup at ${order.pickupStore.name}` : "Ship to"}>
            {order.pickupStore && a && <p className="px-5 pt-4 text-[14px] leading-relaxed text-ink-soft">Collected by <b>{a.fullName}</b> · {a.phone}<br /><span className="text-muted">{order.pickupStore.address}</span></p>}
            {order.pickupStore && <div className="h-4" />}
            {a && !order.pickupStore && <p className="px-5 py-4 text-[14px] leading-relaxed text-ink-soft">{a.fullName}<br />{addressLines(a).map((l) => <span key={l}>{l}<br /></span>)}{a.phone}</p>}
            {order.customerNote && <p className="border-t border-line px-5 py-3 text-[13.5px]"><span className="font-medium">Note:</span> {order.customerNote}</p>}
          </Card>
          <EntityHistory type="Order" id={order.id} />
        </div>
      </div>
    </>
  );
}
