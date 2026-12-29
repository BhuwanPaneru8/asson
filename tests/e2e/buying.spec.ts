import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("buying plan: a season's budget, an order that goes over it, then the new product shared out to the shops", async ({ page }) => {
  await signIn(page, "owner", "/admin");
  await page.getByRole("button", { name: "Buying", exact: true }).click(); // the menu folds its sections
  await page.getByRole("link", { name: "Buying plan" }).click();
  await expect(page.getByRole("heading", { name: "Buying plan", level: 1 })).toBeVisible();

  // a season well after the demo data's orders, with Rs 50,000 for men's jackets
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add season" }) });
  await add.getByLabel("Season name").fill("Test season");
  await add.getByLabel("Goods due from").fill(day(400));
  await add.getByLabel("Goods due until").fill(day(460));
  await add.getByRole("button", { name: "Add season" }).click();
  await expect(page).toHaveURL(/\/admin\/buying\?season=/);
  const seasonUrl = page.url();
  await page.getByLabel("Men › Jackets & Coats budget", { exact: true }).fill("50000");
  await page.getByRole("button", { name: "Save budgets" }).click();
  await expect(page.getByText("Saved 1 budget")).toBeVisible();

  // 60 Field Jackets (still a draft product no shop has had) at Rs 1,000: Rs 10,000 over
  await page.goto("/admin/purchasing");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Create empty draft" }).click();
  await expect(page).toHaveURL(/\/admin\/purchasing\/[^/]+$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Add product").fill("Field Jacket");
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("button", { name: "Field Jacket · Olive M", exact: true }).click();
  await page.getByLabel(/^Ordered AS-/).fill("60");
  await page.getByLabel(/^Unit cost AS-/).fill("1000");
  await page.getByLabel("Expected delivery").fill(day(430));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Placing this order goes over the buying budget for Men › Jackets & Coats.")).toBeVisible();

  // say no: it stays a draft; say yes: it's placed
  let asked = "";
  page.once("dialog", (d) => { asked = d.message(); void d.dismiss(); });
  await page.getByRole("button", { name: "Place order" }).click();
  await expect.poll(() => asked).toContain("Rs. 10,000 over the Test season buying budget");
  await expect(page.getByRole("button", { name: "Place order" })).toBeEnabled();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("Order placed with supplier")).toBeVisible();
  const orderUrl = page.url();
  await page.goto(seasonUrl);
  const row = page.getByRole("row", { name: /^Men › Jackets & Coats/ });
  await expect(row).toContainText("Rs. 60,000");
  await expect(row).toContainText("−Rs. 10,000");

  // it arrives, and the first allocation shares it out by grade
  await page.goto(orderUrl);
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Good units AS-/).fill("60");
  await page.getByRole("button", { name: "Record goods received" }).click();
  await expect(page.getByText(/GRN-\d+ recorded/)).toBeVisible();
  await page.goto("/admin/buying/allocation");
  await expect(page.getByRole("heading", { name: "Store grades" })).toBeVisible();
  await page.getByRole("link", { name: "Plan Field Jacket" }).click();
  await expect(page.getByRole("heading", { name: "First allocation · Field Jacket" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const units = page.getByLabel(/^Olive M for /);
  await expect(units).toHaveCount(3);
  const planned = async () => (await units.evaluateAll((els) => els.map((e) => Number((e as HTMLInputElement).value)))).reduce((a, b) => a + b, 0);
  expect(await planned()).toBeGreaterThan(0);
  expect(await planned()).toBeLessThanOrEqual(36); // at most 60% of 60 leaves the warehouse
  await page.getByLabel("Olive M for Asson Pokhara").fill("61");
  await expect(page.getByText("More than Main warehouse can spare: Olive M.")).toBeVisible();
  for (const [shop, n] of [["Asson Flagship", "12"], ["Asson Pokhara", "8"], ["Asson Labim", "5"]]) await page.getByLabel(`Olive M for ${shop}`).fill(n);
  await page.getByRole("button", { name: "Draft 3 transfers · 25 units" }).click();
  await expect(page.getByText(/Drafted TR-\d+, TR-\d+, TR-\d+: 25 units/)).toBeVisible();
  await expect(page.getByText("12 there")).toBeVisible(); // drafted units count as on their way
  // on a phone the tables scroll inside their cards, never the page
  await page.setViewportSize({ width: 375, height: 812 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/admin/buying/allocation");
  await expect(page.getByRole("heading", { name: "Store grades" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/admin/transfers?status=DRAFT");
  await expect(page.getByText(/Asson Pokhara/).first()).toBeVisible();
});
