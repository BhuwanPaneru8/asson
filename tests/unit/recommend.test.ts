import { describe, expect, it } from "vitest";
import { bagAddOns, boughtTogether, capPerGroup, demand, linkWeight, personalPicks, sameAudience, similarItems, similarity, sizeFit, trendScores, usualSizeAmong, usualSizes, type Item } from "@/lib/recommend-core";

describe("bought together (association rules)", () => {
  it("links products bought in the same orders, strongest first, and ignores one-off coincidences", () => {
    const baskets = [
      ["shirt", "chinos"], ["shirt", "chinos"], ["shirt", "chinos"], ["shirt", "chinos", "belt"], ["shirt", "belt"], ["shirt", "belt"],
      ["shirt", "socks"], // once: below the minimum support
      ["jeans"], ["jeans"], ["tee"], ["tee", "jeans"],
    ];
    const r = boughtTogether(baskets);
    expect(r.get("shirt")!.map((l) => l.otherId)).toEqual(["chinos", "belt"]);
    expect(r.get("shirt")!.find((l) => l.otherId === "socks")).toBeUndefined();
    expect(r.get("chinos")![0]).toMatchObject({ otherId: "shirt", support: 4 });
    expect(r.has("tee")).toBe(false); // bought together once only
  });

  it("prefers a specific partner over one that's in every basket anyway (lift)", () => {
    // bags go with everything; the tie only with the shirt
    const baskets = [...Array(10)].map((_, i) => (i < 3 ? ["shirt", "tie", "bag"] : i < 6 ? ["shirt", "bag"] : ["jeans", "bag"]));
    const links = boughtTogether(baskets).get("tie")!;
    expect(links[0].otherId).toBe("shirt");
  });
});

const item = (id: string, o: Partial<Item> = {}): Item => ({ id, categoryId: "shirts", parentId: "men", gender: "MEN", tags: ["cotton"], price: 2_500_00, colors: ["Blue"], ...o });

describe("similar products", () => {
  it("scores what a product is: category, audience, tags, price, colour", () => {
    const a = item("a");
    expect(similarity(a, item("b"))).toBe(1); // the same in every way
    expect(similarity(a, item("c", { categoryId: "trousers" }))).toBeLessThan(similarity(a, item("d")));
    expect(similarity(a, item("e", { price: 10_000_00 }))).toBeLessThan(similarity(a, item("f", { price: 3_000_00 })));
    expect(similarity(a, a)).toBe(0);
  });

  it("never mixes men's and women's (unisex goes with both)", () => {
    const m = similarItems([item("m1"), item("w1", { gender: "WOMEN" }), item("u1", { gender: "UNISEX" }), item("m2")]);
    expect(m.get("m1")!.map((l) => l.otherId)).toEqual(["m2", "u1"]);
    expect(m.get("w1")!.map((l) => l.otherId)).toEqual(["u1"]);
  });
});

describe("personal picks", () => {
  const n: Record<string, { otherId: string; score: number }[]> = {
    shirt: [{ otherId: "chinos", score: 0.9 }, { otherId: "belt", score: 0.5 }, { otherId: "shirt2", score: 0.4 }],
    jeans: [{ otherId: "tee", score: 0.8 }, { otherId: "belt", score: 0.6 }],
  };
  const nb = (id: string) => (n[id] ?? []).map((x) => ({ productId: id, support: 0, ...x }));
  const cat = (id: string) => ({ chinos: "trousers", belt: "acc", shirt2: "shirts", tee: "tops" })[id];

  it("adds up neighbours of what you bought and viewed, newest counting most, never what you already have", () => {
    const picks = personalPicks([{ productId: "jeans", weight: 1 }, { productId: "shirt", weight: 1 }], nb, { exclude: new Set(["shirt", "jeans", "chinos"]), categoryOf: cat });
    expect(picks).toEqual(["belt", "tee", "shirt2"]); // belt is next to both; chinos already bought
  });

  it("keeps the row varied", () => {
    const picks = personalPicks([{ productId: "shirt", weight: 1 }], () => ["a", "b", "c", "d"].map((otherId, i) => ({ productId: "shirt", otherId, score: 1 - i / 10, support: 0 })), { exclude: new Set(), categoryOf: () => "same", maxPerCategory: 2 });
    expect(picks).toEqual(["a", "b"]);
  });
});

describe("bag add-ons", () => {
  const c = [{ id: "socks", price: 300_00, score: 0.9 }, { id: "belt", price: 900_00, score: 0.6 }, { id: "tee", price: 1_200_00, score: 0.5 }, { id: "jacket", price: 6_000_00, score: 0.8 }];
  it("short of free delivery: what closes the gap first, not wildly beyond it", () => {
    expect(bagAddOns(c, 800_00)).toEqual({ closesGap: ["belt", "tee"], others: ["socks", "jacket"] });
  });
  it("already free: best matches", () => {
    expect(bagAddOns(c, 0, { limit: 2 })).toEqual({ closesGap: [], others: ["socks", "jacket"] });
  });
});

describe("what someone did decides what to show next", () => {
  it("viewed → alternatives first; bought → what goes with it first", () => {
    const alt = (i: "viewed" | "bought") => linkWeight(i, "SIMILAR", 0.8, 0.5), pair = (i: "viewed" | "bought") => linkWeight(i, "BOUGHT_WITH", 0.5, 0.5);
    expect(alt("viewed")).toBeGreaterThan(pair("viewed"));
    expect(pair("bought")).toBeGreaterThan(alt("bought"));
    expect(linkWeight("viewed", "BOUGHT_WITH", 0, 0)).toBe(0); // no orders yet: no division by zero
  });

  it("the latest purchase isn't stale because of everything looked at since", () => {
    const history = [...[...Array(12)].map((_, rank) => ({ productId: `v${rank}`, weight: 1, rank })), { productId: "bought", weight: 3, rank: 0 }];
    const picks = personalPicks(history, (id) => [{ productId: id, otherId: `${id}-next`, score: 1, support: 0 }], { exclude: new Set(), categoryOf: (id) => id });
    expect(picks[0]).toBe("bought-next");
  });

  it("boost moves what suits the person up", () => {
    const nb = () => [{ productId: "x", otherId: "a", score: 1, support: 0 }, { productId: "x", otherId: "b", score: 0.6, support: 0 }];
    expect(personalPicks([{ productId: "x", weight: 1 }], nb, { exclude: new Set(), categoryOf: (id) => id, boost: (id) => (id === "a" ? 0.3 : 1) })).toEqual(["b", "a"]);
  });

  it("caps each group and keeps the order", () => {
    expect(capPerGroup(["a1", "a2", "a3", "b1"], (x) => x[0], 2)).toEqual(["a1", "a2", "b1"]);
  });
});

describe("wanted now", () => {
  const full = { stats: [], sizesInStock: 1 };
  it("recent orders beat old ones, orders beat adds, adds beat views, and broken sizes count against", () => {
    expect(demand({ ...full, orders: [1, 2] })).toBeGreaterThan(demand({ ...full, orders: [90, 91, 92, 93, 94, 95] }));
    const one = (views: number, adds: number) => demand({ orders: [], stats: [{ daysAgo: 0, views, adds }], sizesInStock: 1 });
    expect(demand({ ...full, orders: [0] })).toBeGreaterThan(one(0, 1));
    expect(one(0, 1)).toBeGreaterThan(one(1, 0));
    expect(demand({ orders: [0], stats: [], sizesInStock: 0.2 })).toBeLessThan(demand({ ...full, orders: [0] }));
  });
  it("a new product starts mid-table, not last; an old one nobody wants stays last", () => {
    const s = trendScores([{ id: "hit", demand: 9, ageDays: 200, sizesInStock: 1 }, { id: "mid", demand: 4, ageDays: 200, sizesInStock: 1 }, { id: "low", demand: 1, ageDays: 200, sizesInStock: 1 }, { id: "new", demand: 0, ageDays: 0, sizesInStock: 1 }, { id: "old", demand: 0, ageDays: 200, sizesInStock: 1 }]);
    expect(s.get("new")!).toBeGreaterThan(s.get("low")!);
    expect(s.get("new")!).toBeLessThan(s.get("hit")!);
    expect(s.get("old")).toBe(0);
    expect(trendScores([{ id: "x", demand: 0, ageDays: 0, sizesInStock: 1 }]).get("x")).toBe(0); // an empty shop
  });
});

describe("audience and size", () => {
  it("men's with men's, unisex with adults, kids with kids", () => {
    expect([sameAudience("MEN", "MEN"), sameAudience("MEN", "UNISEX"), sameAudience("MEN", "WOMEN"), sameAudience("KIDS", "UNISEX")]).toEqual([true, true, false, false]);
  });
  const usual = usualSizes([{ size: "L", gender: "MEN" }, { size: "M", gender: "MEN" }, { size: "M", gender: "MEN" }, { size: "32", gender: "MEN" }, { size: "S", gender: "WOMEN" }, { size: "4-5Y", gender: "KIDS" }]);
  it("learns the usual size per audience and kind, never for children", () => {
    expect(usualSizeAmong(usual, "MEN", ["S", "M", "L"])).toBe("M");
    expect(usualSizeAmong(usual, "MEN", ["30", "32"])).toBe("32");
    expect(usualSizeAmong(usual, "WOMEN", ["S", "M"])).toBe("S");
    expect(usualSizeAmong(usual, "WOMEN", ["28", "30"])).toBeNull(); // a gift for him says nothing about her waist
    expect(usualSizeAmong(usual, "KIDS", ["4-5Y"])).toBeNull();
    expect(usualSizeAmong(usual, "MEN", ["Free Size"])).toBeNull();
  });
  it("sold out in their size counts against; an unknown size doesn't", () => {
    const p = { gender: "MEN", variants: [{ size: "M", stock: 0 }, { size: "L", stock: 5 }] };
    expect(sizeFit(usual, p)).toBeLessThan(1);
    expect(sizeFit(new Map(), p)).toBe(1);
  });
});

describe("newest interest first", () => {
  const near = (id: string) => [{ productId: id, otherId: `${id}-like`, score: 1, support: 0 }];
  const opts = { exclude: new Set<string>(), categoryOf: (id: string) => id };
  it("puts what follows from the latest look ahead of an older one", () => {
    expect(personalPicks([{ productId: "z", weight: 1 }, { productId: "a", weight: 1 }], near, opts)).toEqual(["z-like", "a-like"]);
  });
  it("ages each item within its own list: a last purchase isn't stale after many looks", () => {
    const looks = [...Array(6)].map((_, i) => ({ productId: `look${i}`, weight: 1, rank: i }));
    expect(personalPicks([...looks, { productId: "bought", weight: 1.5, rank: 0 }], near, opts)[0]).toBe("bought-like");
  });
});
