import { describe, expect, it } from "vitest";
import { gradeShops, planAllocation, shopCurve, sizeCurve, splitUnits } from "@/lib/allocation-core";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const cfg = { gradeA: 1.25, gradeC: 0.75, newShopDays: 28 };

describe("store grades", () => {
  it("compares each shop's daily sales with the average shop, best first", () => {
    const g = gradeShops([{ storeId: "small", units: 90, sellingDays: 180 }, { storeId: "mid", units: 180, sellingDays: 180 }, { storeId: "big", units: 360, sellingDays: 180 }], cfg);
    expect(g.map((s) => [s.storeId, s.grade])).toEqual([["big", "A"], ["mid", "B"], ["small", "C"]]);
  });
  it("judges a younger shop by the days it has been selling", () => {
    const g = gradeShops([{ storeId: "old", units: 180, sellingDays: 180 }, { storeId: "young", units: 60, sellingDays: 60 }], cfg);
    expect(g.map((s) => s.grade)).toEqual(["B", "B"]);
  });
  it("treats a shop with too little history as average, and keeps it out of the average", () => {
    const g = gradeShops([{ storeId: "a", units: 180, sellingDays: 180 }, { storeId: "new", units: 500, sellingDays: 5 }, { storeId: "never", units: 0, sellingDays: 0 }], cfg);
    expect(g.find((s) => s.storeId === "new")).toMatchObject({ grade: "B", isNew: true, index: null });
    expect(g.find((s) => s.storeId === "never")).toMatchObject({ grade: "B", isNew: true });
    expect(g.find((s) => s.storeId === "a")).toMatchObject({ grade: "B", index: 1 });
  });
});

describe("size curves", () => {
  it("uses the category, then the department, then an even split; shares add up to 1", () => {
    const cat = sizeCurve(["L", "S", "M"], { S: 10, M: 50, L: 40 }, {}, 30);
    expect(cat.basis).toBe("category");
    expect(Object.keys(cat.shares)).toEqual(["S", "M", "L"]);
    expect(cat.shares.M).toBeGreaterThan(cat.shares.L);
    expect(sum(Object.values(cat.shares))).toBeCloseTo(1);
    expect(sizeCurve(["S", "M"], { S: 5 }, { S: 10, M: 90 }, 30).basis).toBe("department");
    expect(sizeCurve(["S", "M"], { S: 5 }, { M: 2 }, 30)).toMatchObject({ basis: "even", shares: { S: 0.5, M: 0.5 } });
  });
  it("ignores sizes the product doesn't come in, and gives an unsold size a little", () => {
    const c = sizeCurve(["M", "XXL"], { M: 99, S: 500 }, {}, 30);
    expect(c.units).toBe(99);
    expect(c.shares.XXL).toBeGreaterThan(0);
  });
  it("a shop's curve leans on its own sales only as they grow", () => {
    const net = sizeCurve(["S", "L"], {}, {}, 30); // half and half
    expect(shopCurve(net, {}, 30)).toEqual({ S: 0.5, L: 0.5 });
    expect(shopCurve(net, { L: 30 }, 30).L).toBeCloseTo(0.75);
    expect(shopCurve(net, { L: 3000 }, 30).L).toBeGreaterThan(0.99);
  });
});

describe("splitting units", () => {
  it("always hands out exactly the supply, in whole units", () => {
    for (const supply of [0, 1, 2, 7, 10, 33, 100]) for (const wanted of [[3, 2, 1], [1, 1, 1], [0, 0, 5], [0, 0, 0], [0.2, 9, 0.7]]) for (const min of [0, 1, 3]) {
      const r = splitUnits(supply, wanted, min);
      expect(sum(r), `${supply} ${wanted} min ${min}`).toBe(supply);
      expect(r.every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
    }
  });
  it("shares by what's wanted, and the first in line get the minimum when it's short", () => {
    expect(splitUnits(12, [3, 2, 1], 1)).toEqual([6, 4, 2]);
    expect(splitUnits(2, [3, 2, 1], 1)).toEqual([1, 1, 0]);
  });
});

describe("first allocation", () => {
  const curve = { S: 0.2, M: 0.5, L: 0.3 };
  const shops = [{ id: "a", weight: 3, curve }, { id: "b", weight: 2, curve }, { id: "c", weight: 1, curve }];
  const variants = [{ id: "s", color: "Black", size: "S", pool: 40 }, { id: "m", color: "Black", size: "M", pool: 100 }, { id: "l", color: "Black", size: "L", pool: 60 }];

  it("gives better shops more, by the size curve", () => {
    const p = planAllocation(variants, shops, { sharePercent: 60, minPerSize: 1 });
    expect(p.get("m")).toEqual([30, 20, 10]); // 120 units × 3/6, 2/6, 1/6 × 50%
    expect(p.get("s")).toEqual([12, 8, 4]);
    expect(p.get("l")).toEqual([18, 12, 6]);
  });
  it("never sends more than the share of any one size, however well it sells", () => {
    const short = variants.map((v) => (v.id === "m" ? { ...v, pool: 10 } : v));
    const p = planAllocation(short, shops, { sharePercent: 60, minPerSize: 1 });
    expect(sum(p.get("m")!)).toBe(6);
    for (const v of short) expect(sum(p.get(v.id)!)).toBeLessThanOrEqual(Math.floor(v.pool * 0.6));
  });
  it("shows every shop a slow size if there's enough", () => {
    const p = planAllocation([{ id: "x", color: "Red", size: "XS", pool: 10 }, ...variants], shops.map((s) => ({ ...s, curve: { ...curve, XS: 0 } })), { sharePercent: 60, minPerSize: 1 });
    expect(p.get("x")).toEqual([1, 1, 1]);
  });
  it("copes with no stock, no shops and a share of 0", () => {
    expect(planAllocation([{ id: "z", color: "Red", size: "S", pool: 0 }], shops, { sharePercent: 60, minPerSize: 1 }).get("z")).toEqual([0, 0, 0]);
    expect(planAllocation(variants, [], { sharePercent: 60, minPerSize: 1 }).get("m")).toEqual([]);
    expect(planAllocation(variants, shops, { sharePercent: 0, minPerSize: 1 }).get("m")).toEqual([0, 0, 0]);
  });
});
