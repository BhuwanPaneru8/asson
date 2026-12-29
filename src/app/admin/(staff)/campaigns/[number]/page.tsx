import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { campaignDetail, campaignRef } from "@/lib/campaigns";
import { audienceLabel, CAMPAIGN_STATUS } from "@/lib/campaigns-shared";
import { store } from "@/lib/config";
import { can } from "@/lib/permissions";
import { formatDateTime, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill } from "@/components/admin/ui";
import { CampaignButtons } from "@/components/admin/campaign-forms";

type P = { params: Promise<{ number: string }> };
export async function generateMetadata({ params }: P) { return { title: `CMP-${(await params).number}` }; }

export default async function CampaignPage({ params }: P) {
  const me = await requirePermission("coupons");
  const raw = (await params).number;
  if (!/^\d{1,9}$/.test(raw)) notFound();
  const d = await campaignDetail(Number(raw));
  if (!d) notFound();
  const c = d.campaign;
  const n = (x: number) => x.toLocaleString("en-IN");
  const facts: [string, string][] = [
    ["Who", c.segments.map(audienceLabel).join(", ")], ["Where", c.districts.length ? c.districts.join(", ") : "Everywhere"], ["Send time", formatDateTime(c.sendAt)],
    ["Left out to compare", c.holdout ? `${c.holdout}%` : "Nobody"], ["Written by", c.createdByName], ["Approved by", c.approvedByName ?? "Not yet"],
  ];
  const delivery: [string, number][] = [["Sent", d.sent], ["On the way", d.pending + d.waiting], ["Failed", d.failed], ["Stopped offers after it", d.stopped]];
  return (
    <>
      <PageHeader title={c.name} description={`${campaignRef(c.number)}${c.alwaysOn ? " · keeps running" : ""}`} actions={<><CampaignButtons id={c.id} status={c.status} owner={can(me, "team.manage")} /><Link href={`/admin/campaigns?from=${c.number}`} className="self-center text-[13.5px] underline underline-offset-4">Use again</Link><Link href="/admin/campaigns" className="self-center text-[13.5px] underline underline-offset-4">All campaigns</Link></>} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <div className="space-y-4 p-5">
            <p className="flex flex-wrap items-center gap-2"><Pill tone={c.status === "DONE" ? "success" : c.status === "PENDING" ? "warn" : "neutral"}>{CAMPAIGN_STATUS[c.status]}</Pill>{c.stopReason && <span className="text-[13.5px] text-muted">{c.stopReason}</span>}</p>
            <p className="whitespace-pre-line break-words rounded-md bg-cloud/60 p-3 text-[14.5px]">{c.body}</p>
            <p className="text-[12.5px] text-muted">{d.parts.parts} SMS per person, with the stop link{c.couponCode ? `. Coupon ${c.couponCode}` : ""}</p>
            <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">{facts.map(([k, x]) => <div key={k}><dt className="text-[12.5px] text-muted">{k}</dt><dd>{x}</dd></div>)}</dl>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Delivery"><dl className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">{delivery.map(([k, x]) => <div key={k}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="text-[20px] font-semibold tabular-nums">{n(x)}</dd></div>)}</dl></Card>
          <Card title={`What they bought within ${store.campaigns.resultDays} days`}>
            <div className="overflow-x-auto p-5">
              <table className="w-full text-[14px]">
                <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-1.5 font-medium">Group</th><th className="pb-1.5 text-right font-medium">People</th><th className="pb-1.5 text-right font-medium">Bought</th><th className="pb-1.5 text-right font-medium">Rate</th><th className="pb-1.5 text-right font-medium">Sales</th></tr></thead>
                <tbody className="divide-y divide-line">{([["Got the message", d.messaged], ["Left out", d.control]] as const).map(([k, g]) => <tr key={k}><td className="py-2">{k}</td><td className="text-right tabular-nums">{n(g.people)}</td><td className="text-right tabular-nums">{n(g.buyers)}</td><td className="text-right tabular-nums">{g.rate}%</td><td className="text-right tabular-nums">{formatPrice(g.revenue)}</td></tr>)}</tbody>
              </table>
              <p className="mt-3 text-[13.5px]">{d.extraBuyers == null ? "An estimate of the real effect shows once at least 100 people got the message and 100 were left out." : d.extraBuyers > 0 ? `Estimate: about ${n(d.extraBuyers)} more people bought than would have without the message.` : "Estimate: no more people bought than if they'd been left alone."}</p>
              {d.couponOrders != null && <p className="mt-1 text-[13.5px] text-muted">Coupon {c.couponCode} was used on {n(d.couponOrders)} {d.couponOrders === 1 ? "order" : "orders"} since then.</p>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
