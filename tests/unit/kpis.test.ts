import { describe, expect, it } from "vitest";
import { AREAS, evidence, formatKpi, formatTarget, judge, kpiByKey, KPIS, OWNERS, parseTarget, trend, typedTarget } from "@/lib/kpis-shared";
import { pageBySlug } from "@/handbook";
import { navFor } from "@/components/admin/nav-items";

const on = kpiByKey("on_time")!, cash = kpiByKey("cash")!;

describe("KPI list", () => {
  it("every KPI is complete, unique and in the Handbook with its target", () => {
    expect(new Set(KPIS.map((k) => k.key)).size).toBe(KPIS.length);
    const body = pageBySlug("owner-kpis")!.body;
    for (const k of KPIS) {
      expect(OWNERS).toContain(k.owner);
      expect(AREAS.some((a) => a.key === k.area)).toBe(true);
      for (const text of [k.means, k.how, k.act]) expect(text, k.key).toMatch(/[.?"]$/);
      expect(body).toContain(`${k.label} | ${formatTarget(k, k.target)} | ${k.owner}`);
    }
  });
  it("is in the menu for those who run a shop, the money or the numbers, not for a cashier", () => {
    const sees = (permissions: string[]) => navFor({ role: "STAFF", permissions } as never).some((n) => n.href === "/admin/kpis");
    expect([["insights"], ["finance"], ["ops.manage"], ["pos.sell"]].map(sees)).toEqual([true, true, true, false]);
  });
});

describe("judging", () => {
  it("compares the figure as shown, both ways round", () => {
    expect(judge(on, 0.95, { num: 9496, den: 10000 })).toBe("good"); // shows 95%
    expect(judge(on, 0.95, { num: 90, den: 100 })).toBe("near");
    expect(judge(on, 0.95, { num: 89, den: 100 })).toBe("off");
    expect(judge(cash, 0.02, { num: 2, den: 100 })).toBe("good");
    expect(judge(cash, 0.02, { num: 5, den: 100 })).toBe("off");
  });
  it("doesn't judge too little, nothing, or a figure it can't trust", () => {
    expect(judge(on, 0.95, { num: 0, den: 9 })).toBe("none");
    expect(judge(on, 0.95, null)).toBe("none");
    expect(judge(on, 0.95, { num: 100, den: 100, warn: "x" })).toBe("none");
  });
  it("knows better from worse, and reads and writes targets as people type them", () => {
    expect([trend(cash, 0.02, 0.05), trend(on, 0.5, 0.9), trend(on, 0.5, 0.5004), trend(on, null, 1)]).toEqual(["better", "worse", "same", null]);
    expect([parseTarget(on, 99.5), parseTarget(kpiByKey("csat")!, 6), parseTarget(kpiByKey("districts")!, 1.5), parseTarget(on, NaN)]).toEqual([0.995, null, null, null]);
    expect(typedTarget(on, 0.995)).toBe(99.5);
    expect([formatKpi(on, -0.081), formatKpi(on, 0.95), formatKpi(on, null)]).toEqual(["−8.1%", "95%", "—"]);
    expect(evidence(on, { num: 38, den: 1040 })).toBe("38 of 1,040 orders");
  });
});
