// Recommendation maths, pure so every rule is unit-tested (tests/unit/recommend.test.ts). Nothing here talks to
// the database; lib/recommend.ts feeds it and stores what it finds.
//
// Two kinds of link between products:
//   BOUGHT_WITH: association rules from real orders. For "A → B":
//       support    = orders containing both
//       confidence = support / orders containing A          (how often A's buyers also take B)
//       lift       = confidence / share of all orders with B (how much more than chance)
//     Score = smoothed confidence × log2(1 + lift). The +SMOOTH in the denominator keeps a single coincidental
//     order from looking like a strong rule; a pair needs MIN_SUPPORT orders before it counts at all.
//   SIMILAR: what a product is: same category (and parent), audience, shared tags (Jaccard), similar price
//     (log ratio), shared colours. Used for "you may also like", and where there are no orders yet.

export const MIN_SUPPORT = 2;
const SMOOTH = 5;

export type Link = { productId: string; otherId: string; score: number; support: number };

/** Association rules from baskets of product ids (one basket per order). Returns, per product, its best partners. */
export function boughtTogether(baskets: string[][], perProduct = 12): Map<string, Link[]> {
  const count = new Map<string, number>();
  const pair = new Map<string, number>();
  let n = 0;
  for (const raw of baskets) {
    const b = [...new Set(raw)];
    if (!b.length) continue;
    n++;
    for (const a of b) count.set(a, (count.get(a) ?? 0) + 1);
    if (b.length < 2 || b.length > 30) continue; // a huge wholesale order says little about taste
    for (let i = 0; i < b.length; i++) for (let j = 0; j < b.length; j++) if (i !== j) {
      const k = `${b[i]}|${b[j]}`;
      pair.set(k, (pair.get(k) ?? 0) + 1);
    }
  }
  const out = new Map<string, Link[]>();
  for (const [k, support] of pair) {
    if (support < MIN_SUPPORT) continue;
    const [a, b] = k.split("|");
    const ca = count.get(a)!, cb = count.get(b)!;
    const confidence = support / (ca + SMOOTH);
    const lift = (support / ca) / (cb / n);
    const score = confidence * Math.log2(1 + lift);
    const list = out.get(a) ?? [];
    list.push({ productId: a, otherId: b, score, support });
    out.set(a, list);
  }
  for (const [a, list] of out) out.set(a, list.sort((x, y) => y.score - x.score || x.otherId.localeCompare(y.otherId)).slice(0, perProduct));
  return out;
}

export type Item = { id: string; categoryId: string; parentId: string | null; gender: string; tags: string[]; price: number; colors: string[] };

/** 0–1: how alike two products are, from what they are. */
export function similarity(a: Item, b: Item) {
  if (a.id === b.id) return 0;
  let s = 0;
  if (a.categoryId === b.categoryId) s += 0.4;
  else if (a.parentId && a.parentId === b.parentId) s += 0.15;
  if (a.gender === b.gender) s += 0.15;
  else if (a.gender === "UNISEX" || b.gender === "UNISEX") s += 0.08;
  const ta = new Set(a.tags.map((t) => t.toLowerCase())), tb = new Set(b.tags.map((t) => t.toLowerCase()));
  const inter = [...ta].filter((t) => tb.has(t)).length, union = new Set([...ta, ...tb]).size;
  if (union) s += 0.2 * (inter / union);
  if (a.price > 0 && b.price > 0) s += 0.15 * Math.max(0, 1 - Math.abs(Math.log(a.price / b.price)) / Math.log(2)); // within 2× of each other
  if (a.colors.some((c) => b.colors.includes(c))) s += 0.1;
  return Math.round(s * 1000) / 1000;
}

/** Each product's most similar others (same audience or unisex only: a man's shirt never suggests a dress). */
export function similarItems(items: Item[], perProduct = 12): Map<string, Link[]> {
  const out = new Map<string, Link[]>();
  for (const a of items) {
    const list: Link[] = [];
    for (const b of items) {
      if (a.id === b.id) continue;
      if (!sameAudience(a.gender, b.gender)) continue;
      const score = similarity(a, b);
      if (score >= 0.3) list.push({ productId: a.id, otherId: b.id, score, support: 0 });
    }
    out.set(a.id, list.sort((x, y) => y.score - x.score || x.otherId.localeCompare(y.otherId)).slice(0, perProduct));
  }
  return out;
}

export type Interest = "viewed" | "saved" | "bought";

/**
 * How much a link counts, given what the person did with the product it starts from. Someone still looking at a
 * shirt wants other shirts (SIMILAR); someone who bought it wants what goes with it (BOUGHT_WITH), not another.
 * BOUGHT_WITH scores are on their own scale (confidence × lift), so they're divided by that product's best one.
 */
export function linkWeight(interest: Interest, kind: "BOUGHT_WITH" | "SIMILAR", score: number, bestBought: number) {
  const strength = kind === "SIMILAR" ? score : bestBought > 0 ? score / bestBought : 0;
  const w = { viewed: { SIMILAR: 1, BOUGHT_WITH: 0.5 }, saved: { SIMILAR: 0.8, BOUGHT_WITH: 0.8 }, bought: { SIMILAR: 0.4, BOUGHT_WITH: 1 } }[interest][kind];
  return w * strength;
}

/**
 * Personal picks from what someone bought, saved and viewed. Each item's neighbours are added with weight ×
 * recency × the link's score; `boost` then favours what suits the person (their size in stock, wanted now).
 * Already-bought products are dropped, and one category can take at most `maxPerCategory` places so the row stays
 * varied. `rank` is the item's place within its own list (0 = newest): a purchase isn't stale because the person
 * also looked at twelve things since. Without it, the place in `history` counts.
 */
export function personalPicks<H extends { productId: string; weight: number; rank?: number }>(
  history: H[],
  neighbours: (id: string, from: H) => Link[],
  opts: { exclude: Set<string>; categoryOf: (id: string) => string | undefined; boost?: (id: string) => number; limit?: number; maxPerCategory?: number },
) {
  const score = new Map<string, number>();
  history.forEach((h, i) => {
    const recency = 1 / (1 + (h.rank ?? i) * 0.25);
    for (const l of neighbours(h.productId, h)) {
      if (opts.exclude.has(l.otherId)) continue;
      score.set(l.otherId, (score.get(l.otherId) ?? 0) + h.weight * recency * l.score);
    }
  });
  if (opts.boost) for (const [id, s] of score) score.set(id, s * opts.boost(id));
  const ranked = [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id);
  return capPerGroup(ranked, opts.categoryOf, opts.maxPerCategory ?? 3).slice(0, opts.limit ?? 8);
}

/** Keeps the order but lets each group (category) in at most `max` times. */
export function capPerGroup<T>(ranked: T[], groupOf: (x: T) => string | undefined, max: number): T[] {
  const seen = new Map<string, number>();
  return ranked.filter((x) => {
    const g = groupOf(x) ?? "?", n = seen.get(g) ?? 0;
    seen.set(g, n + 1);
    return n < max;
  });
}

// ---------- what's wanted now ----------

const HALF_LIFE = 14; // days: an order two weeks ago counts half as much as one today
const NEW_DAYS = 30;
const fade = (days: number) => 0.5 ** (Math.max(0, days) / HALF_LIFE);

/**
 * How wanted a product is right now. An order says far more than an add to bag, and that more than a look; all
 * fade with age, so last year's best seller doesn't sit on top for ever. Multiplied down when most sizes are gone
 * (most people who tap it would be disappointed).
 */
export function demand(p: { orders: number[]; stats: { daysAgo: number; views: number; adds: number }[]; sizesInStock: number /* 0–1 */ }) {
  const d = p.orders.reduce((s, days) => s + fade(days), 0) + p.stats.reduce((s, x) => s + fade(x.daysAgo) * (x.adds * 0.2 + x.views * 0.01), 0);
  return d * (0.4 + 0.6 * p.sizesInStock);
}

/** New products have no sales yet: they start level with a middling product and earn their place over 30 days. */
export function trendScores(items: { id: string; demand: number; ageDays: number; sizesInStock: number }[]): Map<string, number> {
  const sorted = items.map((i) => i.demand).filter((d) => d > 0).sort((a, b) => a - b);
  const middle = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  return new Map(items.map((i) => {
    const start = i.ageDays < NEW_DAYS && i.sizesInStock > 0 ? middle * (1 - Math.max(0, i.ageDays) / NEW_DAYS) : 0;
    return [i.id, Math.round((i.demand + start) * 1000) / 1000];
  }));
}

// ---------- who it's for ----------

/** Men's goes with men's, women's with women's, unisex with either. */
export const sameAudience = (a: string, b: string) => a === b || (a !== "KIDS" && b !== "KIDS" && (a === "UNISEX" || b === "UNISEX"));

const sizeKind = (size: string) => (/^\d{2}$/.test(size) ? "waist" : /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL)$/i.test(size) ? "letter" : null);

/**
 * The size someone usually buys, per audience and kind of size (letters, waist), from their orders newest first.
 * The most bought wins, recent orders counting more. Children grow out of sizes, so kids' sizes are never assumed.
 */
export function usualSizes(bought: { size: string; gender: string }[]): Map<string, string> {
  const tally = new Map<string, Map<string, number>>();
  bought.forEach((b, i) => {
    const kind = sizeKind(b.size);
    if (!kind || b.gender === "KIDS") return;
    const key = `${b.gender}:${kind}`;
    const t = tally.get(key) ?? new Map<string, number>();
    t.set(b.size, (t.get(b.size) ?? 0) + 1 / (1 + i * 0.1));
    tally.set(key, t);
  });
  return new Map([...tally].map(([k, t]) => [k, [...t].sort((a, b) => b[1] - a[1])[0][0]]));
}

/** Their usual size among these sizes, or null when it isn't known (never a guess across men's and women's). */
export function usualSizeAmong(usual: Map<string, string>, gender: string, sizes: string[]): string | null {
  if (gender === "KIDS") return null;
  const kind = sizes.map(sizeKind).find(Boolean);
  if (!kind) return null;
  const size = usual.get(`${gender}:${kind}`) ?? usual.get(`UNISEX:${kind}`);
  return size && sizes.includes(size) ? size : null;
}

/** 1 when the person can wear it today, or we don't know their size; well down when their size is sold out. */
export function sizeFit(usual: Map<string, string>, p: { gender: string; variants: { size: string; stock: number }[] }) {
  const size = usualSizeAmong(usual, p.gender, [...new Set(p.variants.map((v) => v.size))]);
  return !size || p.variants.some((v) => v.size === size && v.stock > 0) ? 1 : 0.3;
}

/**
 * Bag add-ons. Short of free delivery: products that close the gap, cheapest-that-does first (spending a little
 * to save the fee is a good deal for the shopper), never more than `maxOver` beyond it. Otherwise: by score.
 */
export function bagAddOns(cands: { id: string; price: number; score: number }[], gap: number, opts: { limit?: number; maxOver?: number } = {}) {
  const limit = opts.limit ?? 4, maxOver = opts.maxOver ?? 150_000;
  if (gap > 0) {
    const closes = cands.filter((c) => c.price >= gap && c.price <= gap + maxOver).sort((a, b) => b.score - a.score || a.price - b.price);
    const rest = cands.filter((c) => !closes.includes(c)).sort((a, b) => b.score - a.score);
    return { closesGap: closes.slice(0, limit).map((c) => c.id), others: rest.slice(0, Math.max(0, limit - closes.length)).map((c) => c.id) };
  }
  return { closesGap: [], others: [...cands].sort((a, b) => b.score - a.score).slice(0, limit).map((c) => c.id) };
}
