import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("spending limit: the buyer asks, the owner approves, the order is placed", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage(), buyer = await (await browser.newContext()).newPage();
  await signIn(owner, "owner", "/admin/approvals");
  await owner.waitForLoadState("networkidle");
  const rule = owner.getByRole("form", { name: "Purchase orders" });
  await rule.getByRole("checkbox", { name: "Purchase orders" }).check();
  await rule.getByLabel("Needs approval above (Rs)").fill("10000");
  await rule.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText("Saved", { exact: true })).toBeVisible();

  await signIn(buyer, "manager", "/admin/purchasing");
  await buyer.waitForLoadState("networkidle");
  await buyer.getByRole("button", { name: "Create empty draft" }).click();
  await expect(buyer).toHaveURL(/\/admin\/purchasing\/[^/]+$/);
  await buyer.waitForLoadState("networkidle");
  await buyer.getByLabel("Add product").fill("Field Jacket");
  await buyer.getByRole("button", { name: "Find" }).click();
  await buyer.getByRole("button", { name: "Field Jacket · Olive M", exact: true }).click();
  await buyer.getByLabel(/^Ordered AS-/).fill("20");
  await buyer.getByLabel(/^Unit cost AS-/).fill("1000");
  buyer.on("dialog", (d) => void d.accept()); // a buying budget, if one covers it
  await buyer.getByRole("button", { name: "Place order" }).click();
  await expect(buyer.getByText(/Above Rs\. 10,000 someone else has to approve it/)).toBeVisible();
  await buyer.getByLabel("Why it's needed").fill("Winter restock");
  await buyer.getByRole("button", { name: "Ask for approval" }).click();
  await expect(buyer.getByText(/Waiting for approval \(APR-/)).toBeVisible();
  await expect(buyer.getByRole("button", { name: "Place order" })).toHaveCount(0);

  await owner.setViewportSize({ width: 375, height: 812 });
  await owner.goto("/admin/approvals");
  await owner.waitForLoadState("networkidle");
  await expect(owner.getByText("“Winter restock”")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Refuse" })).toBeDisabled(); // needs a reason
  await fits(owner);
  await owner.getByRole("button", { name: "Approve and place" }).click();
  await expect(owner.getByText("Approved and placed")).toBeVisible();
  await buyer.reload();
  await expect(buyer.getByText(/Waiting for approval/)).toHaveCount(0);
  await expect(buyer.getByRole("button", { name: "Place order" })).toHaveCount(0); // it's ordered now

  // leave the rule off for the other tests
  await owner.reload();
  await owner.waitForLoadState("networkidle");
  await rule.getByRole("checkbox", { name: "Purchase orders" }).uncheck();
  await rule.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText("Saved", { exact: true })).toBeVisible();
});

test("customer page: opens from the list and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "manager", "/admin/customers");
  await page.waitForLoadState("networkidle");
  const first = page.locator('a[href^="/admin/customers/"]').first();
  const name = (await first.innerText()).trim();
  await first.click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByText("Spent, after returns")).toBeVisible();
  await fits(page);
});
