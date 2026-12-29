import { createHmac } from "node:crypto";
import { db } from "./db";

/**
 * Stored fixed-window limits: shared by every app process and kept across deploys (both colours of a release see
 * the same counters). Use it for anything someone could guess at or abuse: passwords, codes, PINs, orders, messages.
 * One atomic upsert per call. Keys are hashed with the app secret, so no phone, email or IP is stored; `jobs.prune` clears old rows.
 */
const hash = (key: string) => createHmac("sha256", `rate-limit:${process.env.AUTH_SECRET ?? ""}`).update(key).digest("hex");

/** Count one try. True while the caller is within the limit. Always `await` it. */
export async function withinLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" AS r ("key", "count", "resetAt") VALUES (${hash(key)}, 1, now() + ${windowMs}::int * interval '1 millisecond')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN r."resetAt" < now() THEN 1 ELSE r."count" + 1 END,
      "resetAt" = CASE WHEN r."resetAt" < now() THEN excluded."resetAt" ELSE r."resetAt" END
    RETURNING "count"`;
  return row.count <= limit;
}

/** Give a stored try back: for limits that only count failures (count first, forgive on success, so a burst can't slip through). */
export async function forgive(key: string) {
  await db.rateLimit.updateMany({ where: { key: hash(key), count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

/** Is this key already used up? Doesn't count a try (for limits that only count wrong answers). */
export async function limitReached(key: string, limit: number): Promise<boolean> {
  const row = await db.rateLimit.findUnique({ where: { key: hash(key) } });
  return !!row && row.resetAt > new Date() && row.count >= limit;
}

export const pruneRateLimits = async () => (await db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } })).count;

const buckets = new Map<string, { count: number; reset: number }>();

/**
 * In-memory limit for this process only. For busy, harmless routes (search suggestions, browser error reports)
 * where a database write per request would cost more than the abuse it stops.
 */
export function withinMemoryLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    return true;
  }
  b.count++;
  return b.count <= limit;
}
