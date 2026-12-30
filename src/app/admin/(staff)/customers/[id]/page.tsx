import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerNoteForm, EraseCustomer } from "@/components/admin/customer-forms";
import { ResetLinkButton } from "@/components/admin/team-forms";
import { requirePermission } from "@/lib/auth";
import { STATUS_LABEL as CARE_LABEL } from "@/lib/care";
import { SEGMENTS } from "@/lib/customer-insights";
import { customerProfile } from "@/lib/customer-profile";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { formatDate, formatOrderNumber, formatPrice } from "@/lib/utils";
import { Card, headerLink, PageHeader, Pill, StatusPill } from "@/components/admin/ui";

export const metadata = { title: "Customer" };
const REASON: Record<string, string> = { EARN: "Earned", REDEEM: "Spent", REDEEM_REFUND: "Given back", RETURN_REVERSE: "Taken back after a return", ADJUST: "Adjusted", WELCOME: "Welcome" };

/** Everything about one customer, for whoever is talking to them. */
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("customers");
  const c = await customerProfile((await params).id, me);
  if (!c) notFound();
  const { person: p, totals: t } = c;
  const opensOrders = can(me, "orders"), owner = can(me, "team.manage"), shopper = p.role === "CUSTOMER";
  const segment = SEGMENTS.find((x) => x.key === c.segment);
  const order = (o: { id: string; number: number }) => (opensOrders ? <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">{formatOrderNumber(o.number)}</Link> : <span className="font-medium">{formatOrderNumber(o.number)}</span>);
  const stats: [string, string, string][] = [
    ["Spent, after returns", formatPrice(t.spent), t.kept ? `${t.kept} order${t.kept === 1 ? "" : "s"} delivered or collected` : "nothing delivered yet"],
    ["Orders", String(t.orders), `${t.open} open · ${t.cancelled} cancelled · ${t.returned} returned`],
    ["Last purchase", t.last ? formatDate(`${t.last}T12:00:00+05:45`) : "—", t.first ? `first ${formatDate(`${t.first}T12:00:00+05:45`)}` : "no purchase yet"],
    ["Points", p.points.toLocaleString("en-IN"), c.referred ? `brought ${c.referred} friend${c.referred === 1 ? "" : "s"}` : "no referrals"],
  ];
  const empty = (words: string) => <p className="px-5 py-6 text-[14px] text-muted">{words}</p>;
  const orders = (
    <Card title="Orders">
      {!c.orders.length ? empty("No orders yet.") : (
        <ul className="divide-y divide-line">{c.orders.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5 text-[14px]">
            <span>{order(o)} <span className="text-muted">· {formatDate(o.createdAt)} · {o.channel === "STORE" ? "in a shop" : "online"}{o.userId ? "" : " · as a guest"}</span></span>
            <span className="flex items-center gap-3"><span className="tabular-nums">{formatPrice(o.total)}</span><StatusPill status={o.status} /></span>
          </li>
        ))}</ul>
      )}
      {t.orders > c.orders.length && <p className="border-t border-line px-5 py-3 text-[13px] text-muted">The latest {c.orders.length} of {t.orders}.</p>}
    </Card>
  );
  if (p.erasedAt) return (
    <>
      <PageHeader title="Former customer" description={`This account was deleted on ${formatDate(p.erasedAt)}. Its orders and invoices are kept for the tax office.`} />
      {orders}
    </>
  );
  return (
    <>
      <PageHeader
        title={p.name}
        description={[p.email, p.phone, `joined ${formatDate(p.createdAt)}`, p.role === "CUSTOMER" ? null : ROLE_LABEL[p.role]].filter(Boolean).join(" · ")}
        actions={<>{p.phone && <a href={`tel:${p.phone}`} className={headerLink()}>Call</a>}{can(me, "care") && <Link href="/admin/care/new" className={headerLink()}>Log a request</Link>}{shopper && <ResetLinkButton id={p.id} name={p.name} phone={p.phone} />}</>}
      />
      {c.refundDue > 0 && <p className="mb-4 rounded-md bg-danger-soft px-4 py-3 text-[14px] text-danger">{c.refundDue === 1 ? "A refund is" : `${c.refundDue} refunds are`} still to be sent to this customer.</p>}
      <div className="stat-strip">{stats.map(([label, value, sub]) => (
        <div key={label} className="p-4 sm:p-5"><p className="text-[13px] text-muted">{label}</p><p className="mt-1.5 text-[19px] font-semibold tabular-nums tracking-tight sm:text-[22px]">{value}</p><p className="mt-0.5 text-[12.5px] text-muted">{sub}</p></div>
      ))}</div>
      {(segment || c.refused > 0) && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-[13.5px] text-ink-soft">
          {segment && <><Pill>{segment.label}</Pill><span>{segment.hint}</span></>}
          {c.refused > 0 && <Pill tone="warn">{c.refused} parcel{c.refused === 1 ? "" : "s"} came back undelivered</Pill>}
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          {orders}
          <Card title="Returns">
            {!c.returns.length ? empty("Nothing returned.") : (
              <ul className="divide-y divide-line">{c.returns.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5 text-[14px]">
                  <span className="min-w-0 break-words">{order(r.order)} <span className="text-muted">· {formatDate(r.createdAt)} · {r.reason}</span></span><span className="tabular-nums">{formatPrice(r.refundAmount)}</span>
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          {shopper && (
            <Card title="Notes">
              <CustomerNoteForm id={p.id} />
              {p.customerNotes.length > 0 && <ul className="divide-y divide-line border-t border-line">{p.customerNotes.map((n) => <li key={n.id} className="px-5 py-3 text-[14px]"><p className="whitespace-pre-wrap break-words">{n.body}</p><p className="mt-1 text-[12.5px] text-muted">{n.byName} · {formatDate(n.createdAt)}</p></li>)}</ul>}
            </Card>
          )}
          {c.cases && (
            <Card title="Customer care">
              {!c.cases.length ? empty("No cases.") : (
                <ul className="divide-y divide-line">{c.cases.map((x) => (
                  <li key={x.number}><Link href={`/admin/care/${x.number}`} className="flex items-start justify-between gap-3 px-5 py-2.5 text-[14px] hover:bg-cloud/50"><span className="min-w-0 break-words">{x.subject}<span className="block text-[12.5px] text-muted">{formatDate(x.createdAt)}{x.rating ? ` · rated ${x.rating} of 5` : ""}</span></span><Pill tone={x.status === "RESOLVED" ? "success" : "warn"}>{CARE_LABEL[x.status]}</Pill></Link></li>
                ))}</ul>
              )}
            </Card>
          )}
          <Card title="Offers by SMS"><p className="px-5 py-4 text-[14px]">{!p.phone ? "No mobile number on the account." : !c.consent ? "Never agreed to offers." : c.consent.optedIn ? `Agreed on ${formatDate(c.consent.updatedAt)}.` : `Said stop on ${formatDate(c.consent.updatedAt)}. Don't send offers.`}</p></Card>
          <Card title="Addresses">
            {!p.addresses.length ? empty("None saved.") : (
              <ul className="divide-y divide-line">{p.addresses.map((a) => <li key={a.id} className="px-5 py-3 text-[14px]"><p className="font-medium">{a.fullName} {a.isDefault && <Pill>usual</Pill>}</p><p className="text-muted">{[a.line1, a.line2, a.city, a.district].filter(Boolean).join(", ")} · {a.phone}</p></li>)}</ul>
            )}
          </Card>
          {p.reviews.length > 0 && <Card title="Reviews"><ul className="divide-y divide-line">{p.reviews.map((r) => <li key={r.id} className="px-5 py-2.5 text-[14px]"><Link href={`/p/${r.product.slug}`} className="hover:underline">{r.product.name}</Link> <span className="text-muted">· {r.rating} of 5 · {r.title}</span></li>)}</ul></Card>}
          {p.pointsEntries.length > 0 && <Card title="Points"><ul className="divide-y divide-line">{p.pointsEntries.map((x) => <li key={x.id} className="flex justify-between gap-3 px-5 py-2.5 text-[14px]"><span>{REASON[x.reason] ?? "Points"} <span className="text-muted">· {formatDate(x.createdAt)}</span></span><span className="tabular-nums">{x.delta > 0 ? "+" : "−"}{Math.abs(x.delta)}</span></li>)}</ul></Card>}
          {shopper && (
            <Card title="Privacy">
              <div className="space-y-3 p-5 text-[14px]">
                {owner ? <><p><a href={`/admin/customers/${p.id}/data`} className="font-medium underline underline-offset-4">Download their data</a></p><EraseCustomer id={p.id} /></> : <p className="text-muted">If they ask for a copy of their data or to delete the account, they can do both under Account → Profile, or the owner can do it here.</p>}
              </div>
            </Card>
          )}
          {c.referrer && <p className="px-1 text-[13px] text-muted">Referred by <Link href={`/admin/customers/${c.referrer.id}`} className="underline underline-offset-4">{c.referrer.name}</Link></p>}
        </div>
      </div>
    </>
  );
}
