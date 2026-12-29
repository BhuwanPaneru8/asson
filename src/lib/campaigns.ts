import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit, type AuditActor } from "./audit";
import { store } from "./config";
import { segmentSql } from "./customer-insights";
import { smsProvider } from "./notifications";
import { can } from "./permissions";
import { AUDIENCES, audienceLabel, inSendWindow, renderCampaign, smsParts, stopSuffix, TOKEN_LENGTH } from "./campaigns-shared";

// SMS campaigns to customers who agreed to offers (lib/consent.ts).
//   request → the owner approves → at the send time the audience is worked out once → messages go to the outbox in
//   small batches, in the daytime → results compare buyers with a group that was left out on purpose.
// Always-on campaigns repeat the audience step daily, so "win back people going quiet" runs by itself, once per person.

type Tx = Prisma.TransactionClient;
type Actor = NonNullable<AuditActor>;
export class CampaignError extends Error {}
export const campaignRef = (n: number) => `CMP-${n}`;

const DAY = 86_400_000;
const BATCH = 400;
const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const exampleSuffix = () => stopSuffix(siteUrl(), "x".repeat(TOKEN_LENGTH));

export type Audience = { segments: string[]; districts: string[] };
export type CampaignInput = Audience & { name: string; body: string; couponCode: string | null; holdout: number; alwaysOn: boolean; sendAt: Date };

/** Everyone who agreed, in the chosen groups, who hasn't had a campaign message in the last few days. */
function audienceSql(a: Audience, now: Date, exceptCampaignId: string | null) {
  const at = Prisma.sql`(${now}::timestamptz AT TIME ZONE 'UTC')`; // columns are UTC wall time
  const since = Prisma.sql`(${new Date(now.getTime() - store.campaigns.everyDays * DAY)}::timestamptz AT TIME ZONE 'UTC')`;
  const days = Prisma.sql`FLOOR(EXTRACT(EPOCH FROM (${at} - h."last")) / 86400)`;
  return Prisma.sql`
    WITH o AS (
      SELECT right(regexp_replace("phone", '[^0-9]', '', 'g'), 10) AS "phone", "createdAt", "shippingAddress"->>'fullName' AS "name", "shippingAddress"->>'district' AS "district"
      FROM "Order" WHERE "status" NOT IN ('CANCELLED', 'RETURNED')
    ), h AS (
      SELECT o."phone", COUNT(*) AS "orders", MAX(o."createdAt") AS "last",
        (array_agg(o."name" ORDER BY o."createdAt" DESC) FILTER (WHERE o."name" <> '' AND o."name" <> 'Walk-in customer'))[1] AS "name",
        (array_agg(o."district" ORDER BY o."createdAt" DESC) FILTER (WHERE o."district" <> ''))[1] AS "district"
      FROM o JOIN "MarketingConsent" m ON m."phone" = o."phone" AND m."optedIn" GROUP BY o."phone"
    ), a AS (
      SELECT m."phone", COALESCE(h."name", u."name") AS "name", h."district",
        CASE WHEN h."orders" IS NULL THEN 'none' ELSE ${segmentSql(Prisma.sql`h."orders"`, days)} END AS "segment"
      FROM "MarketingConsent" m LEFT JOIN h ON h."phone" = m."phone" LEFT JOIN "User" u ON u."id" = m."userId"
      WHERE m."optedIn"
    )
    SELECT a."phone", a."name", a."segment" FROM a
    WHERE a."segment" = ANY(${a.segments}::text[])
      AND (cardinality(${a.districts}::text[]) = 0 OR a."district" = ANY(${a.districts}::text[]))
      AND NOT EXISTS (SELECT 1 FROM "CampaignRecipient" r WHERE r."phone" = a."phone" AND r."status" IN ('PENDING', 'QUEUED')
        AND r."createdAt" > ${since} AND r."campaignId" <> ${exceptCampaignId ?? ""})`;
}

export async function estimate(a: Audience, now = new Date()) {
  const [r] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS "n" FROM (${audienceSql(a, now, null)}) x`;
  return Number(r.n);
}

async function usableCoupon(tx: Tx, code: string, now: Date) {
  const c = await tx.coupon.findUnique({ where: { code } });
  // store credit belongs to one customer: never broadcast its code
  return !!c && !c.isCredit && c.active && (!c.endsAt || c.endsAt > now) && (c.usageLimit == null || c.usedCount < c.usageLimit);
}

export async function createCampaign(tx: Tx, me: Actor, d: CampaignInput, now = new Date()) {
  if (!can(me, "coupons")) throw new CampaignError("You can't create campaigns.");
  if (!d.segments.length || d.segments.some((s) => !AUDIENCES.some((a) => a.key === s))) throw new CampaignError("Choose who gets it.");
  if (d.sendAt.getTime() < now.getTime() - 60_000 * 10) throw new CampaignError("Choose a time in the future.");
  if (d.body.includes("{code}") !== !!d.couponCode) throw new CampaignError(d.couponCode ? "Put {code} in the message where the coupon code goes." : "Choose the coupon for {code}.");
  if (d.couponCode && !(await usableCoupon(tx, d.couponCode, d.sendAt))) throw new CampaignError("That coupon won't work at the send time. Check it under Coupons.");
  // the owner's own campaign needs nobody's approval, but without a gateway it waits like the others
  const direct = can(me, "team.manage") && !!smsProvider();
  const c = await tx.campaign.create({ data: { ...d, createdById: me.id, createdByName: me.name, ...(direct ? { status: "SCHEDULED", approvedById: me.id, approvedByName: me.name } : {}) } });
  await audit(tx, me, { action: "campaign.create", entity: ["Campaign", c.id], summary: `${campaignRef(c.number)} ${c.name}: ${direct ? "scheduled" : "sent for approval"} (${d.segments.map(audienceLabel).join(", ")}${d.alwaysOn ? ", always on" : ""})`, changes: { body: d.body } });
  return c;
}
const NO_GATEWAY = "No SMS gateway is connected yet, so nothing can be sent. Connect one first.";

export async function approveCampaign(tx: Tx, me: Actor, id: string, now = new Date()) {
  if (!can(me, "team.manage")) throw new CampaignError("The owner approves campaigns.");
  if (!smsProvider()) throw new CampaignError(NO_GATEWAY);
  const c = await tx.campaign.findUnique({ where: { id } });
  if (c?.couponCode && !(await usableCoupon(tx, c.couponCode, c.sendAt > now ? c.sendAt : now))) throw new CampaignError("Its coupon no longer works. Decline it and ask for a new one.");
  const res = await tx.campaign.updateMany({ where: { id, status: "PENDING" }, data: { status: "SCHEDULED", approvedById: me.id, approvedByName: me.name } });
  if (!c || !res.count) throw new CampaignError("This campaign was already decided.");
  await audit(tx, me, { action: "campaign.approve", entity: ["Campaign", id], summary: `${campaignRef(c.number)} ${c.name} approved` });
}

async function stop(tx: Tx, id: string, reason: string, now: Date) {
  const res = await tx.campaign.updateMany({ where: { id, status: { in: ["PENDING", "SCHEDULED", "SENDING"] } }, data: { status: "CANCELLED", stopReason: reason, finishedAt: now } });
  if (!res.count) return false;
  await tx.notification.updateMany({ where: { bulk: true, status: { in: ["QUEUED", "FAILED"] }, campaignRecipient: { campaignId: id } }, data: { status: "SKIPPED", error: "Campaign stopped" } });
  await tx.campaignRecipient.updateMany({ where: { campaignId: id, status: "PENDING" }, data: { status: "SKIPPED" } });
  return true;
}

/** Decline a request, or stop one that's running: messages not sent yet are dropped. */
export async function stopCampaign(tx: Tx, me: Actor, id: string, now = new Date()) {
  if (!can(me, "coupons")) throw new CampaignError("You can't stop campaigns.");
  await tx.$queryRaw`SELECT "id" FROM "Campaign" WHERE "id" = ${id} FOR UPDATE`;
  const c = await tx.campaign.findUnique({ where: { id } });
  if (!c || !(await stop(tx, id, `Stopped by ${me.name}`, now))) throw new CampaignError("This campaign is already finished.");
  await audit(tx, me, { action: "campaign.stop", entity: ["Campaign", id], summary: `${campaignRef(c.number)} ${c.name} stopped` });
}

// ---------- the minute job ----------

export async function runCampaigns(now = new Date()) {
  const due = await db.campaign.findMany({ where: { OR: [{ status: "SCHEDULED", sendAt: { lte: now } }, { status: "SENDING" }] }, orderBy: { sendAt: "asc" }, select: { id: true }, take: 50 });
  // no gateway, or night time: everything waits, so nobody gets a stale pile of offers at once
  if (!due.length || !smsProvider() || !inSendWindow(now)) return { waiting: due.length, queued: 0 };
  let queued = 0;
  for (const { id } of due) queued += await db.$transaction((tx) => step(tx, id, now), { timeout: 60_000 });
  return { waiting: 0, queued };
}

async function step(tx: Tx, id: string, now: Date) {
  // one worker at a time: two campaigns working out their audiences together could both pick the same person
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('campaigns.run'))`;
  await tx.$queryRaw`SELECT "id" FROM "Campaign" WHERE "id" = ${id} FOR UPDATE`;
  const c = await tx.campaign.findUniqueOrThrow({ where: { id } });
  if (c.status !== "SCHEDULED" && c.status !== "SENDING") return 0;
  if (c.couponCode && !(await usableCoupon(tx, c.couponCode, now))) { await stop(tx, id, `Coupon ${c.couponCode} ended`, now); return 0; }

  if (!c.audienceAt || (c.alwaysOn && now.getTime() - c.audienceAt.getTime() >= DAY)) {
    // the left-out group is picked by a hash, so it's fair and doesn't change
    await tx.$executeRaw`
      INSERT INTO "CampaignRecipient" ("id", "campaignId", "phone", "name", "segment", "status", "createdAt")
      SELECT gen_random_uuid()::text, ${id}, x."phone", x."name", x."segment",
        (CASE WHEN abs(hashtext(${id} || x."phone")::bigint) % 100 < ${c.holdout} THEN 'CONTROL' ELSE 'PENDING' END)::"RecipientStatus", (${now}::timestamptz AT TIME ZONE 'UTC')
      FROM (${audienceSql(c, now, id)}) x
      ON CONFLICT ("campaignId", "phone") DO NOTHING`;
    await tx.campaign.update({ where: { id }, data: { status: "SENDING", audienceAt: now, startedAt: c.startedAt ?? now } });
  }

  // a small backlog only: someone who stops offers, or a campaign that's stopped, takes effect at once
  const backlog = await tx.notification.count({ where: { bulk: true, status: "QUEUED" } });
  const batch = backlog >= BATCH ? [] : await tx.campaignRecipient.findMany({ where: { campaignId: id, status: "PENDING" }, orderBy: { id: "asc" }, take: BATCH - backlog });
  if (batch.length) {
    const consents = new Map((await tx.marketingConsent.findMany({ where: { phone: { in: batch.map((r) => r.phone) }, optedIn: true }, select: { phone: true, token: true } })).map((m) => [m.phone, m.token]));
    const rows = batch.filter((r) => consents.has(r.phone)).map((r) => ({ recipient: r.id, id: randomUUID(), to: r.phone, body: renderCampaign(c.body, { name: r.name, code: c.couponCode }) + stopSuffix(siteUrl(), consents.get(r.phone)!) }));
    if (rows.length) {
      await tx.notification.createMany({ data: rows.map((r) => ({ id: r.id, channel: "SMS" as const, template: "campaign", to: r.to, body: r.body, bulk: true, createdAt: now })) });
      await tx.$executeRaw`UPDATE "CampaignRecipient" r SET "status" = 'QUEUED', "notificationId" = v."n"
        FROM unnest(${rows.map((r) => r.recipient)}::text[], ${rows.map((r) => r.id)}::text[]) AS v("r", "n") WHERE r."id" = v."r"`;
    }
    const gone = batch.filter((r) => !consents.has(r.phone)).map((r) => r.id);
    if (gone.length) await tx.campaignRecipient.updateMany({ where: { id: { in: gone } }, data: { status: "SKIPPED" } });
  }
  if (!c.alwaysOn && !(await tx.campaignRecipient.count({ where: { campaignId: id, status: "PENDING" } }))) await tx.campaign.update({ where: { id }, data: { status: "DONE", finishedAt: now } });
  return batch.length;
}

// ---------- reading ----------

export const PAGE = 30;
export async function campaignList(page = 1) {
  const [rows, total, optedIn] = await Promise.all([
    db.campaign.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { _count: { select: { recipients: { where: { status: "QUEUED" } } } } } }),
    db.campaign.count(),
    db.marketingConsent.count({ where: { optedIn: true } }),
  ]);
  return { rows, pages: Math.max(1, Math.ceil(total / PAGE)), optedIn };
}

export async function campaignDetail(number: number) {
  const c = await db.campaign.findUnique({ where: { number } });
  if (!c) return null;
  const from = Prisma.sql`(${c.startedAt ?? c.sendAt}::timestamptz AT TIME ZONE 'UTC')`;
  const [groups, delivery, stopped, coupon] = await Promise.all([
    // each person's orders in the days after their message; the left-out group is counted the same way
    db.$queryRaw<{ control: boolean; people: bigint; buyers: bigint; revenue: bigint | null }[]>`
      WITH o AS (
        SELECT right(regexp_replace("phone", '[^0-9]', '', 'g'), 10) AS "phone", "createdAt", "total" - "shippingFee" AS "goods"
        FROM "Order" WHERE "createdAt" >= ${from} AND "status" NOT IN ('CANCELLED', 'RETURNED')
      ), p AS (
        SELECT r."id", r."status" = 'CONTROL' AS "control", COUNT(o."phone") AS "orders", SUM(o."goods") AS "goods"
        FROM "CampaignRecipient" r LEFT JOIN o ON o."phone" = r."phone" AND o."createdAt" >= r."createdAt" AND o."createdAt" < r."createdAt" + make_interval(days => ${store.campaigns.resultDays}::int)
        WHERE r."campaignId" = ${c.id} AND r."status" IN ('QUEUED', 'CONTROL') GROUP BY r."id", r."status"
      )
      SELECT "control", COUNT(*) AS "people", COUNT(*) FILTER (WHERE "orders" > 0) AS "buyers", SUM("goods") AS "revenue" FROM p GROUP BY 1`,
    db.notification.groupBy({ by: ["status"], where: { campaignRecipient: { campaignId: c.id } }, _count: { _all: true } }),
    db.consentEvent.count({ where: { campaignId: c.id, optedIn: false } }),
    c.couponCode ? db.order.count({ where: { couponCode: c.couponCode, createdAt: { gte: c.startedAt ?? c.sendAt }, status: { notIn: ["CANCELLED", "RETURNED"] } } }) : null,
  ]);
  const group = (control: boolean) => {
    const g = groups.find((x) => x.control === control);
    const people = Number(g?.people ?? 0), buyers = Number(g?.buyers ?? 0);
    return { people, buyers, revenue: Number(g?.revenue ?? 0), rate: people ? Math.round((buyers / people) * 1000) / 10 : 0 };
  };
  const messaged = group(false), control = group(true);
  const by = (s: string) => delivery.find((x) => x.status === s)?._count._all ?? 0;
  return {
    campaign: c, messaged, control, stopped, couponOrders: coupon,
    pending: await db.campaignRecipient.count({ where: { campaignId: c.id, status: "PENDING" } }),
    sent: by("SENT"), waiting: by("QUEUED") + by("SENDING"), failed: by("FAILED"),
    // a tiny comparison group says nothing: only estimate a difference with at least 100 people in each
    extraBuyers: messaged.people >= 100 && control.people >= 100 ? Math.round(messaged.people * (messaged.buyers / messaged.people - control.buyers / control.people)) : null,
    parts: smsParts(renderCampaign(c.body, { name: "Customer", code: c.couponCode }) + exampleSuffix()),
  };
}
