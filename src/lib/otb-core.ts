import { landedUnitCost } from "./costing";

// Open-to-buy arithmetic, pure so it's unit-tested (tests/unit/open-to-buy.test.ts). All money in paisa.
//   remaining (open-to-buy) = budget − committed − received
// Committed is what's placed with suppliers and still to arrive; received is the good units counted in. Both at
// landed cost (freight and customs included), because that's what the stock costs us. Units rejected at the door
// use up no budget. Drafts are shown but not committed: nothing has been promised to a supplier yet.

/** The nearest category up the tree that has a budget (null = none), so a line counts against one budget only. */
export function budgetCategory(categoryId: string, parents: ReadonlyMap<string, string | null>, budgeted: { has(id: string): boolean }): string | null {
  const seen = new Set<string>();
  for (let id: string | null | undefined = categoryId; id && !seen.has(id); id = parents.get(id)) {
    if (budgeted.has(id)) return id;
    seen.add(id);
  }
  return null;
}

export type OrderLine = { categoryId: string; ordered: number; received: number; damaged: number; unitCost: number };

/** What one purchase order puts against each category: units still to arrive, and the order in full (less rejects). */
export function orderValue(lines: OrderLine[], landedCost: number) {
  const goods = lines.reduce((s, l) => s + l.unitCost * l.ordered, 0);
  const out = new Map<string, { open: number; total: number }>();
  for (const l of lines) {
    const each = landedUnitCost(l.unitCost, landedCost, goods);
    const v = out.get(l.categoryId) ?? { open: 0, total: 0 };
    v.open += Math.max(0, l.ordered - l.received - l.damaged) * each;
    v.total += Math.max(0, l.ordered - l.damaged) * each;
    out.set(l.categoryId, v);
  }
  return out;
}

export type Usage = { draft: number; committed: number; received: number };
export const noUsage = (): Usage => ({ draft: 0, committed: 0, received: 0 });
/** Open-to-buy left; negative when overspent. */
export const remaining = (budget: number, u: Usage) => budget - u.committed - u.received;

/** A real calendar date written YYYY-MM-DD (not 2027-02-30). */
export function isDate(d: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
}

/** The same day a year earlier (29 February → 1 March). */
export function yearBefore(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y - 1, m - 1, day)).toISOString().slice(0, 10);
}
