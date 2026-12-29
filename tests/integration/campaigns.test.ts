import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { attention } from "@/lib/attention";
import { updateProfile } from "@/actions/account";
import { joinOffers, stopOffers } from "@/actions/offers";
import { stopForCustomerAction } from "@/actions/admin/campaigns";
import { approveCampaign, campaignDetail, createCampaign, estimate, runCampaigns, stopCampaign, type CampaignInput } from "@/lib/campaigns";
import { profileConsent, setConsent } from "@/lib/consent";
import { segmentOf, segmentSql } from "@/lib/customer-insights";
import { dispatchNotifications, providers } from "@/lib/notifications";
import { scopeFor } from "@/lib/scope";
import { actAs, makeUser, resetDb } from "../support/db";

type U = Awaited<ReturnType<typeof makeUser>>;
type Tx = Prisma.TransactionClient;
const tx = <T,>(f: (t: Tx) => Promise<T>) => db.$transaction(f);
const DAY = 86_400_000;
// tomorrow noon in Nepal: always daytime, whenever the tests run
const NOON = new Date(`${new Date(Date.now() + DAY).toISOString().slice(0, 10)}T12:00:00+05:45`);
const later = (ms: number) => new Date(NOON.getTime() + ms);
const phone = (i: number) => `98${String(i).padStart(8, "0")}`;
const optIn = (p: string) => tx((t) => setConsent(t, p, true, { source: "CHECKOUT" }));
const bought = (p: string, daysAgo: number, over: Partial<Prisma.OrderCreateInput> = {}) =>
  db.order.create({ data: { phone: p, email: "", status: "DELIVERED", paymentMethod: "COD", subtotal: 1000_00, total: 1100_00, shippingFee: 100_00, shippingMethod: "standard", shippingAddress: { fullName: "Sita Rai", district: "Kaski" }, createdAt: later(-daysAgo * DAY), ...over } });

describe("campaigns", () => {
  let owner: U, marketer: U, sentTo: string[];
  const old = process.env.NOTIFY_SMS_PROVIDER;
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN");
    marketer = { ...(await makeUser("STAFF")), permissions: ["coupons"] };
    sentTo = [];
    providers.test = { name: "test", send: async (to) => { sentTo.push(to); return { ok: true }; } };
    process.env.NOTIFY_SMS_PROVIDER = "test";
  });
  afterEach(() => { process.env.NOTIFY_SMS_PROVIDER = old; if (old === undefined) delete process.env.NOTIFY_SMS_PROVIDER; });

  const input = (over: Partial<CampaignInput> = {}): CampaignInput => ({ name: "Dashain", body: "Hi {name}, the new shirts are here", segments: ["new", "none"], districts: [], couponCode: null, holdout: 0, alwaysOn: false, sendAt: NOON, ...over });
  const make = (over: Partial<CampaignInput> = {}, who: U = owner) => tx((t) => createCampaign(t, who, input(over)));
  const states = async (id: string) => Object.fromEntries((await db.campaignRecipient.findMany({ where: { campaignId: id } })).map((r) => [r.phone, r.status]));

  it("only texts people who agreed, once, with their name and a stop link", async () => {
    await bought(phone(1), 5); await bought(phone(2), 5); // number 2 never agreed
    await optIn(phone(1));
    await optIn(phone(3)); // agreed, never bought
    const c = await make();
    expect(await runCampaigns(later(-60_000))).toMatchObject({ queued: 0 }); // not yet
    await runCampaigns(NOON);
    await runCampaigns(later(60_000)); // safe to run again
    const out = await db.notification.findMany({ where: { template: "campaign" }, orderBy: { to: "asc" } });
    expect(out.map((n) => n.to)).toEqual([phone(1), phone(3)]);
    expect(out[0].body).toMatch(/^Hi Sita, the new shirts are here Stop: \S+\/stop\/[A-Za-z0-9]{12}$/);
    expect(out[1].body).toMatch(/^Hi there,/);
    expect(await db.campaign.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ status: "DONE" });
  });

  it("marketing asks, the owner approves; without a gateway nothing can be approved", async () => {
    await optIn(phone(1));
    const c = await make({}, marketer);
    expect(c.status).toBe("PENDING");
    await runCampaigns(NOON);
    expect(await db.campaignRecipient.count()).toBe(0);
    expect((await attention(owner, await scopeFor(owner))).some((a) => a.text === "1 campaign to approve")).toBe(true);
    await expect(tx((t) => approveCampaign(t, marketer, c.id))).rejects.toThrow(/owner/);
    process.env.NOTIFY_SMS_PROVIDER = "nothing";
    await expect(tx((t) => approveCampaign(t, owner, c.id))).rejects.toThrow(/gateway/);
    expect((await make({ name: "Owner's own" })).status).toBe("PENDING"); // kept, not lost
    process.env.NOTIFY_SMS_PROVIDER = "test";
    await tx((t) => approveCampaign(t, owner, c.id));
    await expect(tx((t) => approveCampaign(t, owner, c.id))).rejects.toThrow(/already decided/);
    const cashier = await makeUser("CASHIER");
    await expect(make({}, cashier)).rejects.toThrow(/can't create/);
  });

  it("groups and districts pick the right people; the SQL rules match segmentOf", async () => {
    const cells = [1, 2, 3, 5].flatMap((o) => [0, 60, 61, 120, 121, 365, 366].map((d) => [o, d] as const));
    const rows = await db.$queryRaw<{ s: string }[]>`SELECT ${segmentSql(Prisma.sql`x.o`, Prisma.sql`x.d`)} AS s FROM unnest(${cells.map((c) => c[0])}::int[], ${cells.map((c) => c[1])}::int[]) WITH ORDINALITY AS x(o, d, i) ORDER BY i`;
    expect(rows.map((r) => r.s)).toEqual(cells.map(([o, d]) => segmentOf(o, d)));
    await bought(phone(1), 5); await bought(phone(2), 200); await bought(phone(2), 210); await bought(phone(3), 5, { shippingAddress: { fullName: "Hari", district: "Kathmandu" } });
    await bought(phone(4), 5, { status: "CANCELLED" }); // never really bought
    for (const i of [1, 2, 3, 4]) await optIn(phone(i));
    const count = (segments: string[], districts: string[] = []) => estimate({ segments, districts }, NOON);
    expect(await count(["new"])).toBe(2);
    expect(await count(["new"], ["Kaski"])).toBe(1);
    expect(await count(["at_risk"])).toBe(1);
    expect(await count(["none"])).toBe(1);
  });

  it("stopping works at once, even for a message already waiting to go out", async () => {
    await optIn(phone(1)); await optIn(phone(2));
    const c = await make();
    await runCampaigns(NOON);
    const { token } = await db.marketingConsent.findUniqueOrThrow({ where: { phone: phone(1) } });
    expect(await stopOffers(token)).toEqual({ ok: true });
    expect(await stopOffers(token)).toEqual({ ok: true });
    expect(await stopOffers("nope")).toEqual({ ok: false });
    await dispatchNotifications(50, NOON);
    expect(sentTo).toEqual([phone(2)]);
    expect(await campaignDetail(c.number)).toMatchObject({ stopped: 1, sent: 1 });
    expect(await db.consentEvent.count({ where: { phone: phone(1), optedIn: false } })).toBe(1);
  });

  it("order texts go first, and offers never go out at night", async () => {
    await optIn(phone(1));
    await make();
    await runCampaigns(NOON);
    await db.notification.create({ data: { channel: "SMS", template: "placed", to: phone(9), body: "Your order", createdAt: later(60_000) } });
    await dispatchNotifications(50, later(9 * 3_600_000)); // 21:00
    expect(sentTo).toEqual([phone(9)]);
    await db.notification.create({ data: { channel: "SMS", template: "placed", to: phone(8), body: "Your order", createdAt: later(DAY) } });
    await dispatchNotifications(50, later(DAY));
    expect(sentTo).toEqual([phone(9), phone(8), phone(1)]); // newer order text still first
    await optIn(phone(2));
    await make({ sendAt: later(DAY + 9 * 3_600_000) });
    expect(await runCampaigns(later(DAY + 10 * 3_600_000))).toMatchObject({ queued: 0 });
  });

  it("nobody gets two campaigns within the week, even when both start together", async () => {
    for (let i = 1; i <= 20; i++) await optIn(phone(i));
    await make(); await make({ name: "Second" });
    await Promise.all([runCampaigns(NOON), runCampaigns(NOON)]);
    const sent = await db.notification.findMany({ where: { template: "campaign" } });
    expect(sent).toHaveLength(20);
    expect(new Set(sent.map((s) => s.to)).size).toBe(20);
    expect(await estimate({ segments: ["none"], districts: [] }, later(6 * DAY))).toBe(0);
    expect(await estimate({ segments: ["none"], districts: [] }, later(8 * DAY))).toBe(20);
  });

  it("always-on: texts new people each day, each person once, until it's stopped", async () => {
    await optIn(phone(1));
    const c = await make({ alwaysOn: true, segments: ["none"] });
    await runCampaigns(NOON);
    await optIn(phone(2));
    await runCampaigns(later(3_600_000)); // same day: not again yet
    expect(Object.keys(await states(c.id))).toEqual([phone(1)]);
    await runCampaigns(later(DAY)); await runCampaigns(later(30 * DAY));
    expect(await states(c.id)).toEqual({ [phone(1)]: "QUEUED", [phone(2)]: "QUEUED" });
    await tx((t) => stopCampaign(t, marketer, c.id));
    expect(await db.notification.count({ where: { template: "campaign", status: "QUEUED" } })).toBe(0);
    await optIn(phone(3));
    await runCampaigns(later(31 * DAY));
    expect(await db.campaignRecipient.count()).toBe(2);
  });

  it("stops by itself when its coupon ends, and never shares a customer's store credit", async () => {
    await db.coupon.create({ data: { code: "FEST10", type: "PERCENT", value: 10, endsAt: later(DAY / 2) } });
    await db.coupon.create({ data: { code: "CREDIT", type: "FIXED", value: 500_00, isCredit: true } });
    await expect(make({ body: "Use {code} for this", couponCode: "CREDIT" })).rejects.toThrow(/won't work/);
    await expect(make({ couponCode: "FEST10" })).rejects.toThrow(/Put \{code\}/);
    await optIn(phone(1));
    const c = await make({ body: "Use {code} for this", couponCode: "FEST10", alwaysOn: true });
    await runCampaigns(NOON);
    expect((await db.notification.findFirstOrThrow({ where: { template: "campaign" } })).body).toContain("Use FEST10 for this");
    await runCampaigns(later(DAY));
    expect(await db.campaign.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ status: "CANCELLED", stopReason: "Coupon FEST10 ended" });
  });

  it("results compare people who got it with people left out", async () => {
    await db.marketingConsent.createMany({ data: Array.from({ length: 1000 }, (_, i) => ({ phone: phone(i), optedIn: true, token: `t${i}` })) });
    const c = await make({ holdout: 20 });
    for (let i = 0; i < 4; i++) { await runCampaigns(later(i * 60_000)); await dispatchNotifications(1000, later(i * 60_000)); }
    const all = await states(c.id);
    const got = Object.keys(all).filter((p) => all[p] === "QUEUED"), left = Object.keys(all).filter((p) => all[p] === "CONTROL");
    expect(got.length + left.length).toBe(1000);
    expect(left.length).toBeGreaterThan(140); expect(left.length).toBeLessThan(260);
    for (const p of got.slice(0, 40)) await bought(p, -2);
    await bought(got[50], -9); // too late to count
    await bought(got[51], 1); // before the message
    const d = (await campaignDetail(c.number))!;
    expect(d).toMatchObject({ sent: got.length, messaged: { people: got.length, buyers: 40, revenue: 40 * 1000_00 }, control: { people: left.length, buyers: 0 }, extraBuyers: 40 });
  });

  it("two checkouts with the same new number at once both go through, with one consent event", async () => {
    await Promise.all(Array.from({ length: 8 }, () => optIn(phone(1))));
    expect(await db.marketingConsent.count()).toBe(1);
    expect(await db.consentEvent.count()).toBe(1);
  });

  it("consent: footer, profile and staff; one account can't see or switch off another's choice", async () => {
    expect(await joinOffers("123")).toEqual({ ok: false, reason: "invalid" });
    expect(await joinOffers(phone(1))).toEqual({ ok: true });
    const me = await makeUser("CUSTOMER");
    actAs(me);
    // someone puts number 1 on their profile: it doesn't show as agreed, and saving doesn't stop it
    await updateProfile({ name: "Someone", phone: phone(1), offers: false });
    expect(await profileConsent(db, me.id, phone(1))).toBe(false);
    expect((await db.marketingConsent.findUniqueOrThrow({ where: { phone: phone(1) } })).optedIn).toBe(true);
    // their own number, then a new number: the old one is switched off
    await updateProfile({ name: "Someone", phone: phone(2), offers: true });
    expect(await profileConsent(db, me.id, phone(2))).toBe(true);
    await updateProfile({ name: "Someone", phone: phone(3), offers: true });
    expect((await db.marketingConsent.findUniqueOrThrow({ where: { phone: phone(2) } })).optedIn).toBe(false);
    // a customer calls: also remembered for a number that never agreed
    actAs(owner);
    expect(await stopForCustomerAction(phone(7))).toEqual({ ok: true });
    expect((await db.marketingConsent.findUniqueOrThrow({ where: { phone: phone(7) } })).optedIn).toBe(false);
    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain(phone(7));
  });
});
