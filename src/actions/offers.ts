"use server";

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { setConsent } from "@/lib/consent";
import { withinLimit } from "@/lib/rate-limit";
import { phoneSchema } from "@/lib/validators";

// Joining and stopping offers by SMS. The forms show the words, so these return only what happened.

export async function joinOffers(input: string): Promise<{ ok: true } | { ok: false; reason: "invalid" | "tooMany" }> {
  const p = phoneSchema.safeParse(input);
  if (!p.success) return { ok: false, reason: "invalid" };
  if (!(await withinLimit(`offers:${clientIp(await headers())}`, 5, 60 * 60_000))) return { ok: false, reason: "tooMany" };
  const user = await getCurrentUser();
  await db.$transaction((tx) => setConsent(tx, p.data, true, { source: "FOOTER", userId: user?.phone === p.data ? user.id : null }));
  return { ok: true };
}

/** From the link in a message. A button press, never the page load: phones and apps open links to preview them. */
export async function stopOffers(token: string): Promise<{ ok: boolean }> {
  if (typeof token !== "string" || token.length > 40) return { ok: false };
  const c = await db.marketingConsent.findUnique({ where: { token }, select: { phone: true } });
  if (!c) return { ok: false };
  await db.$transaction((tx) => setConsent(tx, c.phone, false, { source: "STOP_LINK" }));
  return { ok: true };
}
