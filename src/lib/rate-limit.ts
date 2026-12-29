/**
 * Fixed-window in-memory rate limiter.
 * Good for a single instance; when running multiple app instances, back this with Redis
 * (same interface) so limits are shared.
 */
const buckets = new Map<string, { count: number; reset: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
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

/** Give a try back: for limits that should only count failures (count first, forgive on success). */
export function forgive(key: string) {
  const b = buckets.get(key);
  if (b && b.count > 0) b.count--;
}
