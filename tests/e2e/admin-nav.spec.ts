import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the staff menu folds into sections, with the one you're in open", async ({ page }) => {
  await signIn(page, "owner", "/admin");
  const menu = page.getByRole("navigation", { name: "Staff menu" }).first();
  await expect(menu.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", { name: "Payables" })).toHaveCount(0);
  await menu.getByRole("button", { name: "Money" }).click();
  await menu.getByRole("link", { name: "Finance" }).click();
  await expect(page).toHaveURL(/\/admin\/finance$/);
  await expect(menu.getByRole("link", { name: "Finance" })).toHaveAttribute("aria-current", "page");
  // pages that belong together are tabs, and the month comes along
  await page.goto("/admin/finance?month=2026-01");
  const tabs = page.getByRole("navigation", { name: "Section pages" });
  await tabs.getByRole("link", { name: "Budgets" }).click();
  await expect(page).toHaveURL(/\/admin\/finance\/budgets\?month=2026-01/);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Budgets");
});

test("Go to: the keyboard opens any page, or searches orders", async ({ page }) => {
  await signIn(page, "owner", "/admin");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("ControlOrMeta+k");
  const box = page.getByRole("combobox", { name: "Go to" });
  await box.fill("salary"); // not its name, but what people call it
  await expect(page.getByRole("option", { selected: true })).toContainText("Payroll");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/admin\/payroll$/);
  await page.getByRole("button", { name: /Go to a page/ }).click();
  await box.fill("9800000001");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/admin\/orders\?q=9800000001/);
  await expect(page.getByRole("heading", { name: "Orders", exact: true })).toBeVisible(); // a mobile number is not an order number
  await page.keyboard.press("ControlOrMeta+k");
  await expect(box).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
});

test("on a phone: a bar at the bottom, and the full menu behind it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "owner", "/admin");
  await page.getByRole("navigation", { name: "Quick menu" }).getByRole("link", { name: /Orders/ }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await page.getByRole("button", { name: "Open menu" }).click();
  const panel = page.getByRole("dialog", { name: "Menu" });
  await panel.getByRole("button", { name: "Team" }).click();
  await panel.getByRole("link", { name: "Rosters" }).click();
  await expect(page).toHaveURL(/\/admin\/rosters/);
  await expect(panel).toBeHidden();
});
