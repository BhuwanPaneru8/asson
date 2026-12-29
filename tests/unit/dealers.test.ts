import { describe, expect, it } from "vitest";
import { ageInvoices, creditPositionOf, daysLate, dealerPrice, withinLimit } from "@/lib/dealer-shared";
import { can, JOBS, OWNER_ONLY } from "@/lib/permissions";

describe("dealer prices", () => {
  it("takes the percentage off the shop price, discount rounded down to whole rupees", () => {
    expect(dealerPrice(239_900, 30)).toBe(168_000); // 30% = Rs. 719.70 → Rs. 719 off
    expect(dealerPrice(239_900, 0)).toBe(239_900);
    expect(dealerPrice(100_000, 25)).toBe(75_000);
  });
  it("a fixed price wins over the percentage", () => {
    expect(dealerPrice(239_900, 30, 150_000)).toBe(150_000);
    expect(dealerPrice(239_900, 30, null)).toBe(168_000);
  });
});

describe("credit", () => {
  it("counts unpaid invoices and confirmed orders, less money held in credit; exactly the limit is fine", () => {
    const p = creditPositionOf({ owed: 50_000, committed: 30_000, credit: 10_000 });
    expect(p.exposure).toBe(70_000);
    expect(withinLimit(70_000, 70_000)).toBe(true);
    expect(withinLimit(70_001, 70_000)).toBe(false);
  });
});

describe("ageing", () => {
  it("counts whole Nepal days, across a month end", () => {
    expect(daysLate("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysLate("2027-01-01", "2026-12-31")).toBe(-1);
  });
  it("puts each invoice in one bucket at its edges, and the buckets add up", () => {
    const due = ["2027-01-31", "2027-01-30", "2027-01-01", "2026-12-31", "2026-12-02", "2026-12-01", "2026-11-02", "2026-11-01"]; // 0, 1, 30, 31, 60, 61, 90, 91 days late
    const a = ageInvoices(due.map((d, i) => ({ due: d, outstanding: 10 ** i })), "2027-01-31");
    expect(a.buckets).toEqual({ current: 1, d30: 110, d60: 11_000, d90: 1_100_000, d90plus: 10_000_000 });
    expect(Object.values(a.buckets).reduce((s, n) => s + n, 0)).toBe(a.total);
    expect(a.overdue).toBe(a.total - 1);
  });
});

describe("who may do what", () => {
  it("managers run dealers, only the owner decides credit and prices", () => {
    expect(can("MANAGER", "dealers")).toBe(true);
    expect(can("MANAGER", "dealers.credit")).toBe(false);
    expect(can("ADMIN", "dealers.credit")).toBe(true);
    for (const r of ["CASHIER", "STAFF"] as const) expect(can(r, "dealers")).toBe(false);
    expect(OWNER_ONLY).toContain("dealers.credit");
    expect(JOBS.filter((j) => j.permissions.includes("dealers.credit")).map((j) => j.key)).toEqual(["owner"]);
  });
});
