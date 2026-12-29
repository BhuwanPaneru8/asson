"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { approveCampaign, CampaignError, createCampaign, estimate, exampleSuffix, stopCampaign } from "@/lib/campaigns";
import { AUDIENCES, renderCampaign, smsParts } from "@/lib/campaigns-shared";
import { DISTRICTS } from "@/lib/config";
import { setConsent } from "@/lib/consent";
import { db } from "@/lib/db";
import { reportErrorSoon } from "@/lib/errors";
import { dispatchNotifications } from "@/lib/notifications";
import { withinLimit } from "@/lib/rate-limit";
import { maskPhone } from "@/lib/sign-in";
import { fieldErrors, phoneSchema } from "@/lib/validators";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> };
type Me = Awaited<ReturnType<typeof requirePermission>>;

async function run<T extends object>(me: Me, work: (tx: Prisma.TransactionClient) => Promise<T | void>): Promise<R<T>> {
  try {
    const out = await db.$transaction(work);
    refresh();
    return { ok: true, ...((out ?? {}) as T) };
  } catch (e) {
    if (e instanceof CampaignError) return { ok: false, error: e.message };
    throw e;
  }
}

const audience = z.object({
  segments: z.array(z.string().refine((s) => AUDIENCES.some((a) => a.key === s))).min(1, "Choose who gets it").max(AUDIENCES.length),
  districts: z.array(z.string().refine((d) => DISTRICTS.includes(d))).max(77),
});
const schema = audience.extend({
  name: z.string().trim().min(3, "Name the campaign").max(80),
  body: z.string().trim().min(15, "Write the message").max(400, "Keep it under 400 characters"),
  couponCode: z.string().trim().toUpperCase().max(40),
  holdout: z.number().int().min(0).max(30),
  alwaysOn: z.boolean(),
  sendAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose when to send"),
});

export async function createCampaignAction(input: z.input<typeof schema>): Promise<R<{ number: number }>> {
  const me = await requirePermission("coupons");
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details.", fieldErrors: fieldErrors(p.error) };
  const { sendAt, couponCode, ...d } = p.data;
  return run(me, async (tx) => ({ number: (await createCampaign(tx, me, { ...d, couponCode: couponCode || null, sendAt: new Date(`${sendAt}:00+05:45`) })).number })); // Nepal time
}

/** How many people would get it now, and how many SMS that costs. */
export async function estimateAction(input: z.input<typeof audience> & { body: string; code: string }): Promise<R<{ people: number; parts: number; plain: boolean }>> {
  await requirePermission("coupons");
  const p = audience.extend({ body: z.string().max(400), code: z.string().max(40) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details." };
  const { parts, plain } = smsParts(renderCampaign(p.data.body, { name: "Customer", code: p.data.code }) + exampleSuffix());
  return { ok: true, people: await estimate(p.data), parts, plain };
}

/** Text the message to yourself first. */
export async function testCampaignAction(input: { body: string; code: string }): Promise<R<{ to: string }>> {
  const me = await requirePermission("coupons");
  const p = z.object({ body: z.string().trim().min(15, "Write the message").max(400), code: z.string().max(40) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the message." };
  const phone = phoneSchema.safeParse(me.phone ?? "");
  if (!phone.success) return { ok: false, error: "Add your mobile number to your account first." };
  if (!(await withinLimit(`campaign-test:${me.id}`, 10, 60 * 60_000))) return { ok: false, error: "That's a lot of tests. Try again in an hour." };
  await db.notification.create({ data: { channel: "SMS", template: "campaign_test", to: phone.data, body: renderCampaign(p.data.body, { name: me.name, code: p.data.code }) + exampleSuffix() } });
  after(() => dispatchNotifications().catch(reportErrorSoon("dispatchNotifications")));
  return { ok: true, to: maskPhone(phone.data) };
}

const id = z.string().min(1).max(40);
export async function approveCampaignAction(campaignId: string): Promise<R> { const me = await requirePermission("team.manage"); return run(me, (tx) => approveCampaign(tx, me, id.parse(campaignId))); }
export async function stopCampaignAction(campaignId: string): Promise<R> { const me = await requirePermission("coupons"); return run(me, (tx) => stopCampaign(tx, me, id.parse(campaignId))); }

/** A customer called or wrote asking to stop. Staff can only switch offers off: agreeing is the customer's own act. */
export async function stopForCustomerAction(input: string): Promise<R> {
  const me = await requirePermission("customers");
  const p = phoneSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Enter a valid 10-digit mobile number." };
  return run(me, async (tx) => {
    await setConsent(tx, p.data, false, { source: "STAFF", name: me.name });
    await audit(tx, me, { action: "consent.stop", entity: ["MarketingConsent", null], summary: `Offers by SMS stopped for ${maskPhone(p.data)} at the customer's request` });
  });
}
