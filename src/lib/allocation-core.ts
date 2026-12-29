import { sortSizes } from "./config";

// Store grades, size curves and the first allocation of a new product, pure so they're unit-tested
// (tests/unit/allocation.test.ts).
//   Grade:  a shop's daily sales against the average shop (A well above, C well below, B in between).
//   Curve:  how a category's sales split across sizes, leaning towards the shop's own mix as it sells more.
//   Plan:   shops share `sharePercent` of what the warehouse holds, by grade; each shop's part is spread over
//           sizes by its curve. No size gives up more than that share, so online never loses a whole size.

export type Grade = "A" | "B" | "C";
export type GradedShop = { storeId: string; units: number; perDay: number; index: number | null; grade: Grade; isNew: boolean };

/** `sellingDays`: days since the shop's first sale in the window. A shop with too few days counts as average (B). */
export function gradeShops(shops: { storeId: string; units: number; sellingDays: number }[], cfg: { gradeA: number; gradeC: number; newShopDays: number }): GradedShop[] {
  const rows = shops.map((s) => ({ ...s, isNew: s.sellingDays < cfg.newShopDays, perDay: s.units / Math.max(1, s.sellingDays) }));
  const proven = rows.filter((r) => !r.isNew);
  const average = proven.length ? proven.reduce((a, r) => a + r.perDay, 0) / proven.length : 0;
  return rows
    .map(({ storeId, units, perDay, isNew }) => {
      const index = isNew || !average ? null : perDay / average;
      const grade: Grade = index === null ? "B" : index >= cfg.gradeA ? "A" : index < cfg.gradeC ? "C" : "B";
      return { storeId, units, perDay, index, grade, isNew };
    })
    .sort((a, b) => a.grade.localeCompare(b.grade) || b.perDay - a.perDay);
}

export type UnitsBySize = Readonly<Record<string, number>>;
export type Curve = { shares: Record<string, number>; basis: "category" | "department" | "even"; units: number };
const total = (u: UnitsBySize, sizes: string[]) => sizes.reduce((s, z) => s + (u[z] ?? 0), 0);

/**
 * Share per size for a product that comes in `sizes`: the category's sales if there are enough of them, else the
 * department's, else even. One unit is added to every size so a size that hasn't sold yet still gets a little.
 */
export function sizeCurve(sizes: string[], category: UnitsBySize, department: UnitsBySize, minUnits: number): Curve {
  const all = sortSizes([...new Set(sizes)]);
  const basis = total(category, all) >= minUnits ? "category" : total(department, all) >= minUnits ? "department" : "even";
  const from = basis === "category" ? category : basis === "department" ? department : {};
  const units = total(from, all);
  return { basis, units, shares: Object.fromEntries(all.map((z) => [z, ((from[z] ?? 0) + 1) / (units + all.length)])) };
}

/** A shop's own curve: its sales blended with the network's, which counts as `steady` units of evidence. */
export function shopCurve(network: Curve, own: UnitsBySize, steady: number): Record<string, number> {
  const sizes = Object.keys(network.shares), n = total(own, sizes);
  return Object.fromEntries(sizes.map((z) => [z, ((own[z] ?? 0) + steady * network.shares[z]) / (n + steady)]));
}

/** Split `supply` whole units towards `wanted` (any scale), giving the first in line `min` each before the rest. Uses it all. */
export function splitUnits(supply: number, wanted: number[], min: number): number[] {
  const give = wanted.map(() => 0);
  let left = supply;
  for (let i = 0; i < give.length && left > 0; i++) { give[i] = Math.min(min, left); left -= give[i]; }
  if (!left || !give.length) return give;
  const sum = wanted.reduce((a, b) => a + b, 0);
  const gap = wanted.map((w, i) => Math.max(0, (sum ? (supply * w) / sum : supply / wanted.length) - give[i]));
  const gaps = gap.reduce((a, b) => a + b, 0);
  const part = gap.map((g) => (gaps ? (left * g) / gaps : left / gap.length));
  // whole units first, then one each to the largest remainders (ties go to the earlier shop)
  part.forEach((p, i) => { give[i] += Math.floor(p + 1e-9); });
  left = supply - give.reduce((a, b) => a + b, 0);
  const order = part.map((p, i) => ({ i, rest: p - Math.floor(p + 1e-9) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0; k < left; k++) give[order[k % order.length].i]++;
  return give;
}

export type PoolVariant = { id: string; color: string; size: string; /** units to plan with: spare at the warehouse + already at or on the way to these shops */ pool: number };
export type PlanShop = { id: string; weight: number; curve: Record<string, number> };

/** Target units per variant and shop: `result.get(variantId)[i]` is for `shops[i]`. Shops come best first. */
export function planAllocation(variants: PoolVariant[], shops: PlanShop[], opts: { sharePercent: number; minPerSize: number }): Map<string, number[]> {
  const pool = variants.reduce((s, v) => s + v.pool, 0), weights = shops.reduce((s, x) => s + x.weight, 0);
  const byColor = new Map<string, number>();
  for (const v of variants) byColor.set(v.color, (byColor.get(v.color) ?? 0) + v.pool);
  const forShops = (pool * opts.sharePercent) / 100;
  return new Map(variants.map((v) => {
    if (!v.pool || !weights) return [v.id, shops.map(() => 0)];
    const wanted = shops.map((s) => ((forShops * s.weight) / weights) * (s.curve[v.size] ?? 0) * (byColor.get(v.color)! / pool));
    const most = Math.floor((v.pool * opts.sharePercent) / 100);
    const supply = Math.min(most, Math.max(Math.round(wanted.reduce((a, b) => a + b, 0)), opts.minPerSize * shops.length));
    return [v.id, splitUnits(supply, wanted, opts.minPerSize)];
  }));
}
