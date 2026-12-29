import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { currentItem, destinations, NAV, tabAbove, TABS, tabsFor } from "@/components/admin/nav-items";

const page = (href: string) => `src/app/admin/(staff)${href.slice("/admin".length)}/page.tsx`;

describe("staff menu", () => {
  it("points only at pages that exist, each once, each with its own icon", () => {
    for (const { href } of [...NAV, ...TABS.flat()]) expect(existsSync(page(href)), href).toBe(true);
    expect(new Set(NAV.map((n) => n.href)).size).toBe(NAV.length);
    expect(new Set(NAV.map((n) => n.icon)).size).toBe(NAV.length);
  });
  it("starts every tab row with a page that's in the menu", () => {
    for (const set of TABS) expect(NAV.some((n) => n.href === set[0].href), set[0].href).toBe(true);
  });
  it("finds where a page sits", () => {
    expect(currentItem("/admin")?.label).toBe("Dashboard");
    expect(currentItem("/admin/orders/abc")?.label).toBe("Orders");
    expect(currentItem("/admin/finance/vat")?.label).toBe("Finance");
    expect(tabAbove("/admin/finance/vat")?.label).toBe("VAT");
    expect(tabAbove("/admin/finance")).toBeUndefined();
  });
  it("offers only what a person may open", () => {
    const cashier = { role: "CASHIER" as const, permissions: ["pos.sell", "self.time"] as const };
    const open = destinations({ ...cashier, permissions: [...cashier.permissions] }).map((d) => d.href);
    expect(open).toContain("/admin/pos");
    expect(open.some((h) => h.startsWith("/admin/finance") || h.startsWith("/admin/payroll"))).toBe(false);
    expect(tabsFor("/admin/finance", { ...cashier, permissions: [...cashier.permissions] })).toEqual([]);
  });
});
