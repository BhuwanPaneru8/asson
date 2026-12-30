import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { bagSuggestions, buildRecommendations, buyAgainItems, frequentlyBoughtTogether, recommendedFor, usualSizeFor } from "@/lib/recommend";
import { getProductRail, listProducts, searchProducts } from "@/lib/catalog";
import { makeProduct, makeUser, resetDb } from "../support/db";

type P = Awaited<ReturnType<typeof makeProduct>>;
const DAY = 86_400_000;

async function order(products: P[], opts: { userId?: string; daysAgo?: number; status?: "DELIVERED" | "CANCELLED" } = {}) {
  const items = products.map((p) => ({ variantId: p.variants[0].id, productId: p.id, name: p.name, slug: p.slug, sku: p.variants[0].sku, color: "White", size: p.variants[0].size, image: "", unitPrice: p.price, quantity: 1 }));
  const subtotal = items.reduce((s, i) => s + i.unitPrice, 0);
  await db.order.create({ data: { email: "x@test.local", phone: "9841234567", userId: opts.userId, status: opts.status ?? "DELIVERED", paymentMethod: "COD", subtotal, total: subtotal, shippingMethod: "standard", shippingAddress: {}, createdAt: new Date(Date.now() - (opts.daysAgo ?? 1) * DAY), items: { create: items } } });
}
async function inCategory(p: P, slug: string) {
  const c = await db.category.upsert({ where: { slug }, update: {}, create: { name: slug, slug } });
  await db.product.update({ where: { id: p.id }, data: { categoryId: c.id } });
}

describe("recommendations", () => {
  let shirt: P, shirt2: P, chinos: P, belt: P, socks: P;
  beforeEach(async () => {
    await resetDb();
    shirt = await makeProduct({ name: "Oxford Shirt", price: 2400 });
    shirt2 = await makeProduct({ name: "Linen Shirt", price: 2600 });
    chinos = await makeProduct({ name: "Chinos", price: 2900 });
    belt = await makeProduct({ name: "Belt", price: 900 });
    socks = await makeProduct({ name: "Socks", price: 300 });
    await inCategory(chinos, "trousers");
    await inCategory(belt, "accessories");
    await inCategory(socks, "accessories");
    for (let i = 0; i < 3; i++) await order([shirt, chinos]);
    for (let i = 0; i < 2; i++) await order([shirt, belt]);
    await order([shirt, shirt2]);
    await order([shirt, socks], { status: "CANCELLED" }); // cancelled orders teach nothing
    await order([shirt, socks], { daysAgo: 400 }); // older than a year
  });

  it("the nightly build learns pairs from real orders (not cancelled, not older than a year) and similar products", async () => {
    const r = await buildRecommendations();
    expect(r).toMatchObject({ orders: 6, products: 5 }); // 8 placed: one cancelled, one too old
    const links = await db.productLink.findMany({ where: { productId: shirt.id, kind: "BOUGHT_WITH" }, orderBy: { score: "desc" } });
    expect(links.map((l) => l.otherId)).toEqual([chinos.id, belt.id]); // shirt2 once, socks never counted
    expect(await db.productLink.count({ where: { productId: shirt.id, otherId: shirt2.id, kind: "SIMILAR" } })).toBe(1);
    await buildRecommendations(); // running again replaces, never duplicates
    expect(await db.productLink.count({ where: { productId: shirt.id, kind: "BOUGHT_WITH" } })).toBe(2);
  });

  it("product page: bought together comes from other categories, best first", async () => {
    await buildRecommendations();
    expect((await frequentlyBoughtTogether(shirt.id)).map((c) => c.name)).toEqual(["Chinos", "Belt"]);
  });

  it("for you: neighbours of what you bought and viewed, never what you already own", async () => {
    await buildRecommendations();
    const me = await makeUser("CUSTOMER");
    await order([chinos], { userId: me.id });
    const picks = (await recommendedFor({ userId: me.id, recentIds: [] })).map((c) => c.name);
    expect(picks[0]).toBe("Oxford Shirt"); // chinos buyers take the shirt
    expect(picks).not.toContain("Chinos");
    expect(await recommendedFor({ userId: null, recentIds: [] })).toEqual([]); // no history, no guesses
  });

  it("bag: says what's left for free delivery and leads with what goes with the bag and closes the gap", async () => {
    await buildRecommendations();
    const s = await bagSuggestions([{ productId: shirt.id, unitPrice: shirt.price, quantity: 1 }]);
    expect(s.gap).toBe(2_500_00 - 2_400_00);
    expect(s.closesGap.map((c) => c.name)).toEqual(["Belt"]); // closes the Rs 100 gap without a big jump
    expect(s.others.map((c) => c.name)).toContain("Chinos"); // still suggested, just not as the gap filler
    expect([...s.closesGap, ...s.others].map((c) => c.name)).not.toContain("Linen Shirt"); // another shirt isn't a pairing
  });

  const sellOut = (p: P, size?: string) => db.storeStock.updateMany({ where: { variant: { productId: p.id, ...(size ? { size } : {}) } }, data: { quantity: 0 } });

  it("product page: same audience only, and a sold-out partner gives its place to the next one", async () => {
    await db.product.update({ where: { id: chinos.id }, data: { gender: "WOMEN" } });
    for (let i = 0; i < 2; i++) await order([shirt, socks]);
    await buildRecommendations();
    expect((await frequentlyBoughtTogether(shirt.id, 2)).map((c) => c.name).sort()).toEqual(["Belt", "Socks"]);
    const cap = await makeProduct({ name: "Cap", price: 500 });
    await inCategory(cap, "accessories");
    for (let i = 0; i < 2; i++) await order([shirt, cap]);
    await sellOut(belt);
    await buildRecommendations();
    expect((await frequentlyBoughtTogether(shirt.id, 2)).map((c) => c.name).sort()).toEqual(["Cap", "Socks"]);
  });

  it("for you: in stock only, and what's sold out in your usual size moves down", async () => {
    const tee = await makeProduct({ name: "Tee", price: 900, stock: { M: 5, L: 5 } });
    await inCategory(tee, "tees");
    const polo = await makeProduct({ name: "Polo", price: 950, stock: { M: 5, L: 5 } });
    await inCategory(polo, "polos");
    for (let i = 0; i < 6; i++) await order([shirt, tee]);
    for (let i = 0; i < 4; i++) await order([shirt, polo]);
    const me = await makeUser("CUSTOMER");
    await order([shirt], { userId: me.id }); // bought in M
    await sellOut(chinos);
    await buildRecommendations();
    const names = async () => (await recommendedFor({ userId: me.id })).map((c) => c.name);
    const before = await names();
    expect(before.indexOf("Tee")).toBeLessThan(before.indexOf("Polo"));
    expect(before).not.toContain("Chinos"); // sold out
    await sellOut(tee, "M");
    const after = await names();
    expect(after.indexOf("Polo")).toBeLessThan(after.indexOf("Tee")); // still there in L, but further down
  });

  it("knows the usual size, and offers to buy again only what's in stock", async () => {
    const me = await makeUser("CUSTOMER");
    await order([shirt], { userId: me.id });
    await order([belt], { userId: me.id });
    expect(await usualSizeFor(me.id, { gender: "MEN", sizes: ["S", "M", "L"] })).toBe("M");
    expect(await usualSizeFor(me.id, { gender: "WOMEN", sizes: ["S", "M", "L"] })).toBeNull();
    await sellOut(belt);
    expect((await buyAgainItems(me.id)).map((i) => [i.name, i.size, i.price])).toEqual([["Oxford Shirt", "M", 2_400_00]]);
  });

  it("popular now: recent demand beats old sales; lists and search put sold-out last whatever the sort", async () => {
    await db.product.update({ where: { id: socks.id }, data: { soldCount: 500 } }); // sold a lot, long ago
    await db.product.update({ where: { id: shirt.id }, data: { soldCount: 3 } });
    const edited = (await db.product.findUniqueOrThrow({ where: { id: shirt.id } })).updatedAt;
    await buildRecommendations();
    expect((await db.product.findUniqueOrThrow({ where: { id: shirt.id } })).updatedAt).toEqual(edited); // a score isn't an edit
    expect((await getProductRail("trending", 8))[0].name).toBe("Oxford Shirt");
    expect((await getProductRail("best", 8))[0].name).toBe("Socks");
    // "Popular right now" must be true: pieces nobody has bought stay out, however new
    expect((await getProductRail("trending", 8)).map((c) => c.name).sort()).toEqual(["Oxford Shirt", "Socks"]);
    await sellOut(socks);
    expect((await getProductRail("best", 8)).map((c) => c.name)).not.toContain("Socks");
    for (const sort of ["featured", "best", "price-asc"] as const) {
      const r = await listProducts({ sort });
      expect(r.total).toBe(5);
      expect(r.products.at(-1)!.name).toBe("Socks");
    }
  });

  it("paging across the in-stock / sold-out line shows every product exactly once", async () => {
    for (let i = 0; i < 25; i++) await makeProduct({ name: `Extra ${i}`, price: 100 + i, stock: { M: i < 15 ? 3 : 0 } });
    const [a, b] = [await listProducts({ sort: "price-asc" }), await listProducts({ sort: "price-asc", page: 2 })];
    expect([a.products.length, b.products.length, a.total]).toEqual([24, 6, 30]);
    expect(new Set([...a.products, ...b.products].map((p) => p.id)).size).toBe(30);
    expect([...a.products, ...b.products].map((p) => p.inStock)).toEqual([...Array(20).fill(true), ...Array(10).fill(false)]);
  });

  it("search: a colour and a size mean the same piece, and that colour in stock comes first", async () => {
    const at = (await db.store.findFirstOrThrow()).id;
    const add = async (p: P, color: string, size: string, quantity: number) => {
      const v = await db.variant.create({ data: { productId: p.id, sku: `${p.id}-${color}-${size}`, color, colorHex: "#00f", size } });
      if (quantity) await db.storeStock.create({ data: { storeId: at, variantId: v.id, quantity } });
    };
    await add(shirt, "Blue", "L", 4); // blue only in L (it has a white M)
    await add(shirt2, "Blue", "M", 4);
    expect((await searchProducts("blue shirt size m")).ids).toEqual([shirt2.id]);
    await db.product.update({ where: { id: shirt.id }, data: { soldCount: 900 } });
    await db.storeStock.updateMany({ where: { variant: { productId: shirt.id, color: "Blue" } }, data: { quantity: 0 } });
    expect((await searchProducts("blue shirt")).ids).toEqual([shirt2.id, shirt.id]);
  });
});
