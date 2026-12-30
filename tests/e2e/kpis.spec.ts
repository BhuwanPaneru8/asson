import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the owner reads the KPIs, opens one, changes its target and puts it back", async ({ page }) => {
  await signIn(page, "owner", "/admin/kpis");
  await expect(page.getByRole("heading", { name: "KPIs · Company" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start here" })).toBeVisible();
  await page.getByRole("link", { name: "Weeks" }).click();
  await expect(page).toHaveURL(/period=week/);
  await expect(page.getByRole("link", { name: "Gross margin" })).toHaveCount(0); // months only
  await page.getByRole("link", { name: "Months" }).click();
  await expect(page.getByRole("link", { name: "Gross margin" }).first()).toBeVisible();

  await page.goto("/admin/kpis/cash");
  await expect(page.getByRole("heading", { name: "Shifts with a cash difference" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  const target = page.locator("dl");
  await page.getByLabel("Target for Shifts with a cash difference").fill("60");
  await page.getByRole("button", { name: "Save target" }).click();
  await expect(target).toContainText("60% or less");
  await expect(target).toContainText("set by");
  await page.getByRole("button", { name: "Back to 2%" }).click();
  await expect(target).toContainText("2% or less");
  await expect(target).not.toContainText("set by");

  // one shop: only what a shop can change
  await page.goto("/admin/kpis");
  await page.getByLabel("Show").selectOption({ label: "Asson Flagship" });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByRole("heading", { name: "KPIs · Asson Flagship" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Districts reached" })).toHaveCount(0);
});

test("a manager sees no profit figures and can't set targets", async ({ page }) => {
  await signIn(page, "manager", "/admin/kpis");
  await expect(page.getByRole("heading", { name: /^KPIs · / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gross margin" })).toHaveCount(0);
  const r = await page.goto("/admin/kpis/margin"); // the page streams, so "not found" comes with a 200
  expect(await r!.text()).not.toContain("of Rs.");
  await expect(page.getByText(/404|not found|can.t find/i).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gross margin" })).toHaveCount(0);
  await page.goto("/admin/kpis/cash");
  await expect(page.getByRole("heading", { name: "Shifts with a cash difference" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save target" })).toHaveCount(0);
});

test("a cashier has no KPIs", async ({ page }) => {
  await signIn(page, "cashier", "/admin/today");
  await page.waitForLoadState("networkidle");
  await page.goto("/admin/kpis");
  await expect(page).not.toHaveURL(/\/admin\/kpis/); // sent to their own first page
  await expect(page.getByRole("heading", { name: /^KPIs/ })).toHaveCount(0);
});
