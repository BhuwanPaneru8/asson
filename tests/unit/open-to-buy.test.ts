import { describe, expect, it } from "vitest";
import { budgetCategory, isDate, noUsage, orderValue, remaining, yearBefore } from "@/lib/otb-core";

describe("open-to-buy arithmetic", () => {
  const parents = new Map<string, string | null>([["men", null], ["shirts", "men"], ["linen", "shirts"], ["women", null]]);

  it("counts a line against the closest budgeted category, and only that one", () => {
    expect(budgetCategory("linen", parents, new Set(["men", "shirts"]))).toBe("shirts");
    expect(budgetCategory("shirts", parents, new Set(["men"]))).toBe("men");
    expect(budgetCategory("women", parents, new Set(["men"]))).toBeNull();
  });

  it("survives a category loop instead of hanging", () => {
    expect(budgetCategory("a", new Map([["a", "b"], ["b", "a"]]), new Set(["z"]))).toBeNull();
  });

  it("values an order at landed cost; what's rejected at the door uses no budget", () => {
    // goods Rs 1,000 + Rs 100 freight → every unit costs 10% more
    const v = orderValue([
      { categoryId: "shirts", ordered: 10, received: 4, damaged: 1, unitCost: 5_000 },
      { categoryId: "women", ordered: 5, received: 0, damaged: 0, unitCost: 10_000 },
    ], 10_000);
    expect(v.get("shirts")).toEqual({ open: 5 * 5_500, total: 9 * 5_500 });
    expect(v.get("women")).toEqual({ open: 5 * 11_000, total: 5 * 11_000 });
  });

  it("adds up two lines in one category", () => {
    expect(orderValue([{ categoryId: "a", ordered: 1, received: 0, damaged: 0, unitCost: 100 }, { categoryId: "a", ordered: 2, received: 0, damaged: 0, unitCost: 50 }], 0).get("a")).toEqual({ open: 200, total: 200 });
  });

  it("leaves drafts out of what's spent, and goes negative when overspent", () => {
    expect(remaining(1_000, { draft: 900, committed: 300, received: 200 })).toBe(500);
    expect(remaining(100, { ...noUsage(), committed: 150 })).toBe(-50);
  });

  it("knows real dates and the same day last year", () => {
    expect(isDate("2027-02-28")).toBe(true);
    for (const d of ["2027-02-30", "2027-13-01", "27-01-01", "", "2027-1-1"]) expect(isDate(d), d).toBe(false);
    expect(yearBefore("2027-09-15")).toBe("2026-09-15");
    expect(yearBefore("2028-02-29")).toBe("2027-03-01");
  });
});
