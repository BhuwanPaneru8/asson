import "server-only";
import { randomInt } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { TOKEN_LENGTH } from "./campaigns-shared";

// Consent to receive offers by SMS. It belongs to a phone number, not an account: guests buy too.
// Nobody is opted in by silence, and stopping always works: from the link in the message, the profile, or by asking staff.

type Db = PrismaClient | Prisma.TransactionClient;
export type ConsentSource = "CHECKOUT" | "PROFILE" | "FOOTER" | "STOP_LINK" | "STAFF";
// letters and digits only: phones cut a trailing "-" or "_" off a link
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const newToken = () => Array.from({ length: TOKEN_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""); // about 70 bits

export async function setConsent(tx: Db, phone: string, optedIn: boolean, by: { source: ConsentSource; userId?: string | null; name?: string }) {
  // Insert-if-missing, then update-if-different: safe when two checkouts with the same number land together
  // (Prisma's upsert isn't, and a clash here would lose the shopper's order).
  const made = optedIn || by.source === "STAFF" ? await tx.marketingConsent.createMany({ data: [{ phone, optedIn, userId: by.userId ?? null, token: newToken() }], skipDuplicates: true }) : { count: 0 };
  const changed = made.count || (await tx.marketingConsent.updateMany({ where: { phone, optedIn: !optedIn }, data: { optedIn } })).count;
  if (!made.count && by.userId) await tx.marketingConsent.updateMany({ where: { phone }, data: { userId: by.userId } });
  if (!changed) return; // already so: no new event
  let campaignId: string | null = null;
  if (!optedIn) {
    const last = await tx.campaignRecipient.findFirst({ where: { phone, status: "QUEUED", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { createdAt: "desc" }, select: { campaignId: true } });
    campaignId = last?.campaignId ?? null;
    // anything still waiting to go out to them is dropped now, including failed ones that would be retried
    await tx.campaignRecipient.updateMany({ where: { phone, status: "PENDING" }, data: { status: "SKIPPED" } });
    await tx.notification.updateMany({ where: { to: phone, bulk: true, status: { in: ["QUEUED", "FAILED"] } }, data: { status: "SKIPPED", error: "Stopped offers" } });
  }
  await tx.consentEvent.create({ data: { phone, optedIn, source: by.source, byName: by.name ?? null, campaignId } });
}

/** The profile's switch: on only when this account agreed for this number (never reveals someone else's choice). */
export async function profileConsent(db: Db, userId: string, phone: string | null) {
  return !!phone && !!(await db.marketingConsent.findFirst({ where: { phone, userId, optedIn: true }, select: { phone: true } }));
}
