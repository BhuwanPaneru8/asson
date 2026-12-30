import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerNoteForm, EraseCustomer } from "@/components/admin/customer-forms";
import { ResetLinkButton } from "@/components/admin/team-forms";
import { Card, headerLink, PageHeader, Pill, StatusPill } from "@/components/admin/ui";
import { requirePermission } from "@/lib/auth";
import { SEGMENTS } from "@/lib/customer-insights";
import { customerView } from "@/lib/customer-data";
import { can } from "@/lib/permissions";
import { formatDate, formatOrderNumber, formatPrice } from "@/lib/utils";

export const metadata = { title: "Customer" };
const REASON: Record<string, string> = { EARN: "Earned", REDEEM: "Spent", REDEEM_REFUND: "Given back", RETURN_REVERSE: "Taken back after a return", ADJUST: "Adjusted", WELCOME: "Welcome" };
const CASE: Record<string, string> = { NEW: "New", OPEN: "Open", WAITING: "Waiting for them", RESOLVED: "Resolved" };
type Orders = NonNullable<Awaited<ReturnType<typeof customerView>>>["orders"];

function OrderList({ orders, link }: { orders: Orders; link: boolean }) {
  return (
    <ul className="divide-y divide-line">{orders.map((o) => (
      <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-[14px]">
        <span>{link ? <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">{formatOrderNumber(o.number)}</Link> : <span className="font-medium">{formatOrderNumber(o.number)}</span>} <span className="text-muted">· {formatDate(o.createdAt)} · {o.channel === "ONLINE" ? "Online" : "In a shop"}</span></span>
        <span className="flex items-center gap-3"><StatusPill status={o.status} /><span className="tabular-nums">{formatPrice(o.total)}</span></span>
      </li>
    ))}</ul>
  );
}

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("customers");
  const v = await customerView((await params).id);
  if (!v || v.user.role !== "CUSTOMER") notFound();
  const { user } = v;
  const owner = can(me, "team.manage"), care = can(me, "care"), orders = can(me, "orders");
  const segment = SEGMENTS.find((s) => s.key === v.segment);
  const empty = (text: string) => <p className="p-5 text-[14px] text-muted">{text}</p>;
  if (user.erasedAt) return (
    <>
      <PageHeader title="Former customer" description={`This account was deleted on ${formatDate(user.erasedAt)}. Its orders and invoices are kept for the tax office.`} />
      <Card title="Orders">{v.orders.length ? <OrderList orders={v.orders} link={orders} /> : empty("No orders.")}</Card>
    </>
  );
  return (
    <>
      <PageHeader title={user.name} description={`${user.email}${user.phone ? ` · ${user.phone}` : ""} · customer since ${formatDate(user.createdAt)}`}
        actions={<>{care && <Link href="/admin/care/new" className={headerLink()}>Log a request</Link>}<ResetLinkButton id={user.id} name={user.name} phone={user.phone} /></>} />
      <div className="mb-4 stat-strip">
        {([["Spent", formatPrice(v.spent)], ["Orders", String(v.bought)], ["Last order", v.last ? formatDate(v.last) : "—"], ["Points", user.points.toLocaleString("en-IN")]] as const).map(([l, x]) => (
          <Card key={l}><div className="p-4"><p className="text-[12px] text-muted">{l}</p><p className="mt-1 text-[20px] font-semibold tabular-nums">{x}</p></div></Card>
        ))}
      </div>
      {(segment || v.refused > 0 || v.returned > 0) && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-[13.5px] text-ink-soft">
          {segment && <><Pill>{segment.label}</Pill><span>{segment.hint}</span></>}
          {v.refused > 0 && <Pill tone="warn">{v.refused} parcel{v.refused === 1 ? "" : "s"} came back undelivered</Pill>}
          {v.returned > 0 && <Pill>{v.returned} order{v.returned === 1 ? "" : "s"} returned</Pill>}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title="Orders" action={orders && user._count.orders > v.orders.length ? <Link href={`/admin/orders?q=${encodeURIComponent(user.email)}`} className="text-[13px] underline">All {user._count.orders}</Link> : undefined}>
            {v.orders.length ? <OrderList orders={v.orders} link={orders} /> : empty("No orders yet.")}
          </Card>
          {v.guest.length > 0 && <Card title="Bought without signing in"><p className="px-5 pt-3 text-[13px] text-muted">Same mobile number. Probably them, not confirmed.</p><OrderList orders={v.guest} link={orders} /></Card>}
          <Card title="Requests to customer care">
            {!user.careCases.length ? empty("None.") : <ul className="divide-y divide-line">{user.careCases.map((c) => (
              <li key={c.number} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[14px]">
                {care ? <Link href={`/admin/care/${c.number}`} className="font-medium hover:underline">{c.subject}</Link> : <span className="font-medium">{c.subject}</span>}
                <span className="text-[13px] text-muted">{CASE[c.status]} · {formatDate(c.createdAt)}{c.rating ? ` · rated ${c.rating}/5` : ""}</span>
              </li>
            ))}</ul>}
          </Card>
          <Card title="Reviews">
            {!user.reviews.length ? empty("None.") : <ul className="divide-y divide-line">{user.reviews.map((r) => <li key={r.id} className="px-5 py-3 text-[14px]"><Link href={`/p/${r.product.slug}`} className="font-medium hover:underline">{r.product.name}</Link> <span className="text-muted">· {r.rating}/5 · {r.title}</span></li>)}</ul>}
          </Card>
        </div>
        <aside className="space-y-4">
          <Card title="Notes">
            <CustomerNoteForm id={user.id} />
            {user.customerNotes.length > 0 && <ul className="divide-y divide-line border-t border-line">{user.customerNotes.map((n) => <li key={n.id} className="px-5 py-3 text-[14px]"><p className="whitespace-pre-wrap break-words">{n.body}</p><p className="mt-1 text-[12.5px] text-muted">{n.byName} · {formatDate(n.createdAt)}</p></li>)}</ul>}
          </Card>
          <Card title="Addresses">
            {!user.addresses.length ? empty("None saved.") : <ul className="divide-y divide-line">{user.addresses.map((a) => <li key={a.id} className="px-5 py-3 text-[14px]"><p className="font-medium">{a.fullName}{a.isDefault && <span className="font-normal text-muted"> · usual</span>}</p><p className="text-ink-soft">{[a.line1, a.line2, a.city, a.district].filter(Boolean).join(", ")}</p><p className="text-muted">{a.phone}</p></li>)}</ul>}
          </Card>
          <Card title="Points">
            {!user.pointsEntries.length ? empty("None yet.") : <ul className="divide-y divide-line">{user.pointsEntries.map((p) => <li key={p.id} className="flex justify-between gap-3 px-5 py-2.5 text-[14px]"><span>{REASON[p.reason] ?? "Points"} <span className="text-muted">· {formatDate(p.createdAt)}</span></span><span className="tabular-nums">{p.delta > 0 ? "+" : "−"}{Math.abs(p.delta)}</span></li>)}</ul>}
          </Card>
          <Card title="Privacy">
            <div className="space-y-3 p-5 text-[14px]">
              <p>{v.consent ? "Agreed to offers by SMS from this account." : "Hasn't agreed to offers by SMS from this account."}</p>
              {owner ? <><p><a href={`/admin/customers/${user.id}/data`} className="font-medium underline underline-offset-4">Download their data</a></p><EraseCustomer id={user.id} /></> : <p className="text-muted">If they ask for a copy of their data or to delete the account, they can do both under Account → Profile, or the owner can do it here.</p>}
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
