import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { campaignList, campaignRef, exampleSuffix } from "@/lib/campaigns";
import { audienceLabel, CAMPAIGN_STATUS } from "@/lib/campaigns-shared";
import { store } from "@/lib/config";
import { db } from "@/lib/db";
import { now } from "@/lib/utils";
import { smsProvider } from "@/lib/notifications";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { AdminPager, Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { CampaignForm } from "@/components/admin/campaign-forms";

export const metadata = { title: "Campaigns" };
const TONE: Record<string, "neutral" | "success" | "warn" | "danger"> = { PENDING: "warn", SCHEDULED: "neutral", SENDING: "warn", DONE: "success", CANCELLED: "neutral" };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string }> }) {
  const me = await requirePermission("coupons");
  const q = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(q.page) || 1));
  const at = new Date(now());
  const [list, coupons, old] = await Promise.all([
    campaignList(page),
    db.coupon.findMany({ where: { active: true, isCredit: false, OR: [{ endsAt: null }, { endsAt: { gt: at } }] }, orderBy: { createdAt: "desc" }, take: 100, select: { code: true } }),
    /^\d{1,9}$/.test(q.from ?? "") ? db.campaign.findUnique({ where: { number: Number(q.from) } }) : null,
  ]);
  const start = old
    ? { name: old.name, body: old.body, segments: old.segments, districts: old.districts, couponCode: coupons.some((c) => c.code === old.couponCode) ? old.couponCode! : "", holdout: old.holdout, alwaysOn: old.alwaysOn }
    : { name: "", body: "", segments: [], districts: [], couponCode: "", holdout: 10, alwaysOn: false };
  const c = store.campaigns;
  return (
    <>
      <PageHeader title="Campaigns" description={`Offers by SMS to the ${list.optedIn.toLocaleString("en-IN")} ${list.optedIn === 1 ? "person" : "people"} who agreed. Sent between ${c.fromHour}:00 and ${c.toHour}:00, at most one per person every ${c.everyDays} days, always with a link to stop.`} />
      {!smsProvider() && <p className="mb-4 rounded-md bg-warn-soft px-4 py-3 text-[14px] text-warn">No SMS gateway is connected yet, so campaigns can be prepared but not approved.</p>}
      <Card title="Campaigns">
        {!list.rows.length ? <p className="p-8 text-center text-[14px] text-muted">No campaigns yet. Write the first one below.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[14px]">
            <thead className="border-b border-line bg-cloud/40"><tr><Th>Campaign</Th><Th>Who</Th><Th>Status</Th><Th>Send time</Th><Th className="text-right">Messaged</Th></tr></thead>
            <tbody className="divide-y divide-line">{list.rows.map((r) => (
              <tr key={r.id}>
                <Td><Link href={`/admin/campaigns/${r.number}`} className="font-medium underline-offset-4 hover:underline">{r.name}</Link> <span className="text-[12px] text-muted">{campaignRef(r.number)}</span></Td>
                <Td>{r.segments.map(audienceLabel).join(", ")}{r.districts.length > 0 && <span className="block text-[12.5px] text-muted">{r.districts.join(", ")}</span>}</Td>
                <Td><Pill tone={TONE[r.status]}>{r.alwaysOn && r.status === "SENDING" ? "Running" : CAMPAIGN_STATUS[r.status]}</Pill></Td>
                <Td className="whitespace-nowrap">{formatDateTime(r.sendAt)}</Td>
                <Td className="text-right tabular-nums">{r._count.recipients.toLocaleString("en-IN")}</Td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <AdminPager page={page} pages={list.pages} href={(p) => `/admin/campaigns?page=${p}`} />
      </Card>
      <Card title="New campaign" className="mt-4"><CampaignForm key={old?.id ?? "new"} coupons={coupons.map((x) => x.code)} suffix={exampleSuffix()} start={start} owner={can(me, "team.manage")} ready={!!smsProvider()} /></Card>
    </>
  );
}
