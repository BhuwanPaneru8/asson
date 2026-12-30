import { expect, test } from "@playwright/test";

const PAGES = ["/", "/c/women", "/p/floral-midi-wrap-dress", "/cart", "/help", "/login", "/size-guide", "/lookbook"];

for (const lang of ["en", "ne"]) {
  for (const path of PAGES) {
    test(`no horizontal scroll on ${path}${lang === "ne" ? " (नेपाली)" : ""}`, async ({ page, context, baseURL }) => {
      // Nepali words run longer than English; the layout must still fit a phone
      if (lang === "ne") await context.addCookies([{ name: "asson_lang", value: "ne", url: baseURL! }]);
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}

test("the phone menu opens full height (not trapped inside the sticky header)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("link", { name: "Track an order" })).toBeVisible();
  expect((await panel.boundingBox())!.height).toBeGreaterThan(500);
});

for (const path of ["/saved", "/shop?q=blue%20shirt", "/track", "/stores"]) {
  test(`no horizontal scroll on ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("a product can be bought from the first screen: the bar opens the sizes, and nothing is chosen for you", async ({ page }) => {
  await page.goto("/p/oxford-button-down-shirt");
  const open = page.getByRole("button", { name: "Select size" }).last();
  await expect(open).toBeInViewport();
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Select size" });
  await expect(sheet.getByRole("button", { name: "Add to bag" })).toBeDisabled();
  await expect(sheet.locator("button[aria-pressed=true]")).toHaveCount(0);
  await sheet.locator("button[aria-pressed]:enabled").first().click();
  await sheet.getByRole("button", { name: "Add to bag" }).click();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
});

test("the bag's suggestions choose a size without leaving the bag", async ({ page }) => {
  await page.goto("/p/oxford-button-down-shirt");
  await page.getByRole("button", { name: "Select size" }).last().click();
  const sheet = page.getByRole("dialog", { name: "Select size" });
  await sheet.locator("button[aria-pressed]:enabled").first().click();
  await sheet.getByRole("button", { name: "Add to bag" }).click();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
  await page.goto("/cart");
  await page.waitForLoadState("networkidle"); // a tap before the page's JavaScript is ready does nothing
  await page.getByRole("button", { name: /^Choose size: / }).first().click();
  await page.getByRole("group", { name: /^Choose a size for/ }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: /Your bag/ })).toContainText("(2)");
  expect(new URL(page.url()).pathname).toBe("/cart");
});

test("hearts work without an account, stay on the phone, and join the account at sign-in", async ({ page }) => {
  await page.goto("/p/oxford-button-down-shirt");
  await page.locator("main").getByRole("button", { name: /^(Save|Add to wishlist)/ }).first().click();
  await expect(page.getByText("Saved on this phone", { exact: true })).toBeVisible();
  await page.goto("/saved");
  await expect(page.locator("main").getByRole("link", { name: /Oxford Button-Down Shirt/ }).first()).toBeVisible();
  await page.goto("/login?next=%2Faccount%2Fwishlist");
  await page.getByRole("textbox").first().fill("customer@asson.test");
  await page.getByRole("button", { name: /Continue/ }).first().click();
  await page.locator("input[type=password]").first().fill("Customer@12345");
  await page.getByRole("button", { name: /^Sign in/ }).last().click();
  await expect(page.locator("main").getByRole("link", { name: /Oxford Button-Down Shirt/ }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("asson_saved"))).toBeNull();
});

test("phones don't download the second photo that only shows on hover", async ({ page }) => {
  await page.goto("/shop");
  expect(await page.locator("main img.md\\:block").evaluateAll((els) => els.some((e) => getComputedStyle(e).display !== "none"))).toBe(false);
});

test("the page is rendered once: nothing in the shop's frame changes while it is still arriving", async ({ page }) => {
  // an update in ShopProvider before the streamed page lands makes React render it a second time next to the first
  await page.addInitScript(() => {
    const w = window as unknown as { most: number };
    w.most = 0;
    new MutationObserver(() => { w.most = Math.max(w.most, document.querySelectorAll("h1").length); }).observe(document, { childList: true, subtree: true });
  });
  for (let i = 0; i < 10; i++) {
    await page.goto(i % 2 ? "/track" : "/p/oxford-button-down-shirt");
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => (window as unknown as { most: number }).most)).toBe(1);
  }
});
