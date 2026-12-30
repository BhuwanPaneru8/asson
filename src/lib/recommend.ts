import "server-only";
import { unstable_cache } from "next/cache";
import { db } from "./db";
import { store } from "./config";
import { cardSelect, getLook, getRelated, toCard, type ProductCardData } from "./catalog";
import { bagAddOns, boughtTogether, demand, linkWeight, personalPicks, sameAudience, similarItems, sizeFit, trendScores, usualSizeAmong, usualSizes, type Interest, type Link } from "./recommend-core";

// Recommendations (the maths is in recommend-core.ts). A nightly job turns a year of orders (online and shop
// sales) and the catalogue into ProductLink rows; pages only read those rows. With few orders (a new shop) the
// owner's "Complete the look" pairs and similar products fill in, so nothing is ever empty.

const DAY = 86_400_000;
const YEAR = 365 * DAY;
const STAT_DAYS = 60; // views and adds older than this have faded to almost nothing
const BAD = ["CANCELLED", "RETURNED"] as const;
/** Part of the cache keys below: bump it when the rules change, so old picks aren't served. */
const RANKING = "2";

/** Job: rebuild every product's BOUGHT_WITH and SIMILAR links and its trendScore. Idempotent (replaces them in one go). */
export async function buildRecommendations(now = new Date()) {
  const [orders, products, stats] = await Promise.all([
    db.order.findMany({ where: { createdAt: { gte: new Date(now.getTime() - YEAR) }, status: { notIn: [...BAD] } }, select: { createdAt: true, items: { select: { productId: true } } } }),
    db.product.findMany({ where: { status: "ACTIVE" }, select: { id: true, categoryId: true, gender: true, tags: true, price: true, createdAt: true, category: { select: { parentId: true } }, variants: { select: { color: true, stock: true } } } }),
    db.productStat.findMany({ where: { day: { gte: new Date(now.getTime() - STAT_DAYS * DAY).toISOString().slice(0, 10) } }, select: { day: true, productId: true, views: true, adds: true } }),
  ]);
  const daysSince = (d: Date) => (now.getTime() - d.getTime()) / DAY;
  const ordered = new Map<string, number[]>(), looked = new Map<string, { daysAgo: number; views: number; adds: number }[]>();
  for (const o of orders) for (const id of new Set(o.items.map((i) => i.productId))) ordered.set(id, [...(ordered.get(id) ?? []), daysSince(o.createdAt)]);
  for (const s of stats) looked.set(s.productId, [...(looked.get(s.productId) ?? []), { daysAgo: daysSince(new Date(`${s.day}T00:00:00Z`)), views: s.views, adds: s.adds }]);
  const trend = [...trendScores(products.map((p) => {
    const sizesInStock = p.variants.length ? p.variants.filter((v) => v.stock > 0).length / p.variants.length : 0;
    return { id: p.id, ageDays: daysSince(p.createdAt), sizesInStock, demand: demand({ orders: ordered.get(p.id) ?? [], stats: looked.get(p.id) ?? [], sizesInStock }) };
  }))];
  const live = new Set(products.map((p) => p.id));
  const bought = boughtTogether(orders.map((o) => o.items.map((i) => i.productId).filter((id) => live.has(id))));
  const similar = similarItems(products.map((p) => ({ id: p.id, categoryId: p.categoryId, parentId: p.category.parentId, gender: p.gender, tags: p.tags, price: p.price, colors: [...new Set(p.variants.map((v) => v.color))] })));
  const rows = [
    ...[...bought.values()].flat().map((l) => ({ ...l, kind: "BOUGHT_WITH" as const })),
    ...[...similar.values()].flat().map((l) => ({ ...l, kind: "SIMILAR" as const })),
  ].map((l) => ({ productId: l.productId, otherId: l.otherId, kind: l.kind, score: l.score, support: l.support, updatedAt: now }));
  await db.$transaction(async (tx) => {
    await tx.productLink.deleteMany({});
    for (let i = 0; i < rows.length; i += 5000) await tx.productLink.createMany({ data: rows.slice(i, i + 5000) });
    // raw: a nightly score isn't an edit, so updatedAt (sitemap, editor) stays as it was
    if (trend.length) await tx.$executeRaw`UPDATE "Product" p SET "trendScore" = t.score FROM unnest(${trend.map(([id]) => id)}::text[], ${trend.map(([, v]) => v)}::float8[]) AS t(id, score) WHERE p.id = t.id AND p."trendScore" IS DISTINCT FROM t.score`;
  }, { timeout: 120_000 });
  return { orders: orders.length, products: products.length, boughtWith: rows.filter((r) => r.kind === "BOUGHT_WITH").length, similar: rows.filter((r) => r.kind === "SIMILAR").length };
}

const linksOf = (ids: string[], kind?: "BOUGHT_WITH" | "SIMILAR") =>
  db.productLink.findMany({ where: { productId: { in: ids }, ...(kind ? { kind } : {}) }, orderBy: { score: "desc" } });

/** Active, in-stock cards for these ids, in the given order. */
async function cards(ids: string[]): Promise<ProductCardData[]> {
  if (!ids.length) return [];
  const rows = await db.product.findMany({ where: { id: { in: ids }, status: "ACTIVE", variants: { some: { stock: { gt: 0 } } } }, select: cardSelect });
  const at = new Map(ids.map((id, i) => [id, i]));
  return rows.sort((a, b) => at.get(a.id)! - at.get(b.id)!).map(toCard);
}

/**
 * Product page, "Frequently bought together": what this product's buyers also took, from other categories
 * (two shirts are alternatives, not a pair) and for the same audience: households buy for everyone in one order,
 * but someone looking at a men's shirt isn't shopping for a dress. Falls back to the owner's "Complete the look".
 */
export const frequentlyBoughtTogether = unstable_cache(
  async (productId: string, limit = 4): Promise<ProductCardData[]> => {
    const me = await db.product.findUnique({ where: { id: productId }, select: { categoryId: true, gender: true } });
    if (!me) return [];
    const links = await linksOf([productId], "BOUGHT_WITH");
    const others = links.length ? await db.product.findMany({ where: { id: { in: links.map((l) => l.otherId) } }, select: { id: true, categoryId: true, gender: true } }) : [];
    const fits = new Set(others.filter((o) => o.categoryId !== me.categoryId && sameAudience(me.gender, o.gender)).map((o) => o.id));
    // stock is checked before cutting to `limit`, so a sold-out partner gives its place to the next one
    const fromOrders = (await cards(links.filter((l) => fits.has(l.otherId)).map((l) => l.otherId))).slice(0, limit);
    if (fromOrders.length >= 2) return fromOrders;
    const look = (await getLook(productId)).filter((c) => c.inStock);
    return [...new Map([...fromOrders, ...look].map((c) => [c.id, c])).values()].slice(0, limit);
  },
  ["fbt", RANKING],
  { tags: ["products", "recommendations"], revalidate: 3600 },
);

/** Product page, "You may also like": similar products, nudged by what was bought alongside. Falls back to
 * the category/audience list. */
export const alsoLike = unstable_cache(
  async (productId: string, categoryId: string, gender: Parameters<typeof getRelated>[2], limit = 8): Promise<ProductCardData[]> => {
    const all = await linksOf([productId]);
    // same audience only (similar links already are; what was bought alongside may not be)
    const suits = new Set((await db.product.findMany({ where: { id: { in: all.map((l) => l.otherId) } }, select: { id: true, gender: true } })).filter((p) => sameAudience(gender, p.gender)).map((p) => p.id));
    const links = all.filter((l) => suits.has(l.otherId));
    const score = new Map<string, number>();
    const maxBought = Math.max(0.0001, ...links.filter((l) => l.kind === "BOUGHT_WITH").map((l) => l.score));
    for (const l of links) score.set(l.otherId, (score.get(l.otherId) ?? 0) + (l.kind === "SIMILAR" ? 0.6 * l.score : 0.4 * (l.score / maxBought)));
    const picked = await cards([...score].sort((a, b) => b[1] - a[1]).map(([id]) => id));
    if (picked.length >= 4) return picked.slice(0, limit);
    const related = await getRelated(productId, categoryId, gender);
    return [...new Map([...picked, ...related].map((c) => [c.id, c])).values()].slice(0, limit);
  },
  ["also-like", RANKING],
  { tags: ["products", "recommendations"], revalidate: 3600 },
);

const boughtBy = (userId: string, take = 40) =>
  db.orderItem.findMany({ where: { order: { userId, status: { notIn: [...BAD] } } }, orderBy: [{ order: { createdAt: "desc" } }, { id: "asc" }], select: { productId: true, size: true, variant: { select: { product: { select: { gender: true } } } } }, take });
const sizesOf = (bought: Awaited<ReturnType<typeof boughtBy>>) => usualSizes(bought.flatMap((b) => (b.variant ? [{ size: b.size, gender: b.variant.product.gender }] : [])));

/** Product page: the size this person usually buys in things like this, or null. A hint; it's never chosen for them. */
export async function usualSizeFor(userId: string, product: { gender: string; sizes: string[] }) {
  return usualSizeAmong(sizesOf(await boughtBy(userId)), product.gender, product.sizes);
}

/**
 * "Recommended for you": from what this person bought (strongest), saved and recently viewed (on this device),
 * newest first in each. What they bought leads to what goes with it; what they viewed leads to alternatives. In
 * stock only, and what's sold out in their usual size moves down. Already-bought products are left out; at most 3
 * per category so the row is varied. A short history is topped up with what's wanted now for the same audience.
 */
export async function recommendedFor(input: { userId?: string | null; recentIds?: string[] }, limit = 8): Promise<ProductCardData[]> {
  const [orders, wished] = input.userId ? await Promise.all([
    boughtBy(input.userId),
    db.wishlistItem.findMany({ where: { userId: input.userId }, orderBy: { createdAt: "desc" }, select: { productId: true }, take: 20 }),
  ]) : [[], []];
  const list = (ids: string[], interest: Interest, weight: number) => [...new Set(ids)].map((productId, rank) => ({ productId, interest, weight, rank }));
  const history = [
    ...list((input.recentIds ?? []).slice(0, 12), "viewed", 1),
    ...list(wished.map((w) => w.productId), "saved", 2),
    ...list(orders.map((o) => o.productId), "bought", 3),
  ];
  if (!history.length) return [];
  const links = await linksOf([...new Set(history.map((h) => h.productId))]);
  const by = new Map<string, typeof links>(), bestBought = new Map<string, number>();
  for (const l of links) {
    const own = by.get(l.productId);
    if (own) own.push(l); else by.set(l.productId, [l]);
    if (l.kind === "BOUGHT_WITH") bestBought.set(l.productId, Math.max(bestBought.get(l.productId) ?? 0, l.score));
  }
  const sellable = { status: "ACTIVE" as const, variants: { some: { stock: { gt: 0 } } } };
  const candidates = links.length ? await db.product.findMany({ where: { ...sellable, id: { in: [...new Set(links.map((l) => l.otherId))] } }, select: { id: true, categoryId: true, gender: true, trendScore: true, variants: { select: { size: true, stock: true } } } }) : [];
  const meta = new Map(candidates.map((c) => [c.id, c]));
  const usual = sizesOf(orders);
  const topTrend = Math.max(1, ...candidates.map((c) => c.trendScore));
  const exclude = new Set([...orders.map((o) => o.productId), ...(input.recentIds ?? []).slice(0, 2)]);
  const picks = personalPicks(
    history,
    (id, from) => (by.get(id) ?? []).filter((l) => meta.has(l.otherId)).map((l): Link => ({ ...l, score: linkWeight(from.interest, l.kind, l.score, bestBought.get(id) ?? 0) })),
    { exclude, categoryOf: (id) => meta.get(id)?.categoryId, boost: (id) => { const p = meta.get(id)!; return sizeFit(usual, p) * (1 + 0.25 * (p.trendScore / topTrend)); }, limit },
  );
  if (picks.length < limit) {
    const seen = await db.product.findMany({ where: { id: { in: history.map((h) => h.productId) } }, select: { gender: true }, distinct: ["gender"] });
    const more = await db.product.findMany({ where: { ...sellable, gender: { in: seen.map((p) => p.gender) }, id: { notIn: [...exclude, ...picks] } }, orderBy: [{ trendScore: "desc" }, { soldCount: "desc" }, { id: "asc" }], select: { id: true }, take: limit - picks.length });
    picks.push(...more.map((m) => m.id));
  }
  return cards(picks);
}

export type BuyAgainItem = { variantId: string; slug: string; name: string; nameNe: string | null; color: string; size: string; price: number; image: string | null };

/** Account page, "Buy it again": what they received before that's in stock now, same colour and size, at today's price. */
export async function buyAgainItems(userId: string, limit = 6): Promise<BuyAgainItem[]> {
  const items = await db.orderItem.findMany({
    where: { order: { userId, status: "DELIVERED" }, variant: { stock: { gt: 0 }, product: { status: "ACTIVE" } } },
    orderBy: [{ order: { createdAt: "desc" } }, { id: "asc" }], take: 40,
    select: { productId: true, variant: { select: { id: true, color: true, size: true, product: { select: { slug: true, name: true, nameNe: true, price: true, images: { orderBy: { position: "asc" }, select: { url: true, color: true } } } } } } },
  });
  const out = new Map<string, BuyAgainItem>();
  for (const { productId, variant: v } of items) {
    if (!v || out.has(productId)) continue;
    const p = v.product;
    out.set(productId, { variantId: v.id, slug: p.slug, name: p.name, nameNe: p.nameNe, color: v.color, size: v.size, price: p.price, image: (p.images.find((i) => i.color === v.color) ?? p.images[0])?.url ?? null });
    if (out.size >= limit) break;
  }
  return [...out.values()];
}

/**
 * Bag, "Complete your order": what goes with what's in the bag. Short of free delivery, the items that close the
 * gap come first (spending a little to save the fee is a good deal for the shopper).
 */
export async function bagSuggestions(lines: { productId: string; unitPrice: number; quantity: number; size?: string }[], limit = 4) {
  if (!lines.length) return { gap: 0, closesGap: [] as ProductCardData[], others: [] as ProductCardData[] };
  const inBag = new Set(lines.map((l) => l.productId));
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const gap = Math.max(0, store.shipping.freeThreshold - subtotal);
  const links = await linksOf([...inBag]);
  // the bag wants what goes WITH it, not more of the same: a similar product from a category already in the
  // bag (another tee next to a tee) is left out; one from another category (chinos with a tee) counts
  const cats = await db.product.findMany({ where: { id: { in: [...new Set([...inBag, ...links.map((l) => l.otherId)])] } }, select: { id: true, categoryId: true, gender: true } });
  const catOf = new Map(cats.map((c) => [c.id, c.categoryId]));
  const bagCats = new Set([...inBag].map((id) => catOf.get(id)));
  // stay with who the bag is for: a bag of men's shirts never suggests a women's jacket (unisex goes with any)
  const genderOf = new Map(cats.map((c) => [c.id, c.gender]));
  const bagGenders = new Set([...inBag].map((id) => genderOf.get(id)));
  const score = new Map<string, number>();
  for (const l of links) {
    if (inBag.has(l.otherId)) continue;
    const g = genderOf.get(l.otherId);
    if (g && g !== "UNISEX" && !bagGenders.has(g) && !bagGenders.has("UNISEX")) continue;
    if (l.kind === "SIMILAR" && bagCats.has(catOf.get(l.otherId))) continue; // an alternative, not a pairing
    const w = l.kind === "BOUGHT_WITH" ? 1 : 0.35;
    score.set(l.otherId, (score.get(l.otherId) ?? 0) + w * l.score);
  }
  // a new shop: the owner's "Complete the look" pairs of what's in the bag
  if (score.size < limit) for (const id of inBag) for (const c of await getLook(id)) if (!inBag.has(c.id)) score.set(c.id, (score.get(c.id) ?? 0) + 0.5);
  const list = await cards([...score].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 24));
  // someone with an M shirt in the bag needs an M: pieces sold out in the bag's size move down
  const usual = usualSizes(lines.flatMap((l) => (l.size ? [{ size: l.size, gender: genderOf.get(l.productId) ?? "UNISEX" }] : [])));
  for (const c of list) score.set(c.id, (score.get(c.id) ?? 0) * sizeFit(usual, { gender: genderOf.get(c.id) ?? "UNISEX", variants: c.variants }));
  const picked = bagAddOns(list.map((c) => ({ id: c.id, price: c.price, score: score.get(c.id) ?? 0 })), gap, { limit });
  const byId = new Map(list.map((c) => [c.id, c]));
  return { gap, closesGap: picked.closesGap.map((id) => byId.get(id)!), others: picked.others.map((id) => byId.get(id)!) };
}
