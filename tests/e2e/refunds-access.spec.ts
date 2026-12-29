import { expect, test, type Page } from "@playwright/test";
import { SignJWT, decodeJwt } from "jose";
import { PrismaClient } from "@prisma/client";
import { E2E_DB } from "../../playwright.config";
import { signIn } from "./helpers";

/** Watch for anything the content policy (next.config.ts) blocks. */
function watchPolicy(page: Page) {
  const blocked: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
  return blocked;
}

test("a refund that's due is found from the orders list, sent and recorded once", async ({ page }) => {
  // its own prepaid order, so it doesn't depend on what the demo data holds today
  if (!/asson_e2e/.test(E2E_DB)) throw new Error("E2E database only");
  const db = new PrismaClient({ datasourceUrl: E2E_DB });
  const o = await db.order.create({ data: { email: "", phone: "9841234567", status: "CONFIRMED", paymentStatus: "PAID", paymentMethod: "ONLINE", subtotal: 100_000, shippingFee: 10_000, total: 110_000, shippingMethod: "standard", shippingAddress: { fullName: "Refund Test", district: "Kathmandu" } } });
  await db.$disconnect();
  await signIn(page, "manager", `/admin/orders/${o.id}`);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /^Cancel/ }).first().click();
  await expect(page.getByRole("heading", { name: /^Refund due: Rs\. 1,100/ })).toBeVisible();
  await page.goto("/admin/orders?pay=REFUND_DUE");
  await page.locator(`a[href="/admin/orders/${o.id}"]`).first().click();
  await expect(page.getByRole("heading", { name: /^Refund due: Rs/ })).toBeVisible();
  await page.getByLabel("Refund transaction number").fill(`E2E-${Date.now()}`);
  await page.getByRole("button", { name: /^Record refund of Rs/ }).click();
  await expect(page.getByRole("heading", { name: /^Refunded Rs/ })).toBeVisible();
  await expect(page.getByText(/approved by/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Refund due/ })).toHaveCount(0);
});

test("marketing edits a product's words but not its price, and makes coupons within the limit", async ({ page }) => {
  await page.goto("/admin/login?next=/admin/products");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email or mobile number").fill("pooja.rai@asson.test");
  await page.getByLabel("Password", { exact: true }).fill("Demo@12345");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products/);
  await expect(page.getByRole("link", { name: "Add product" })).toHaveCount(0);
  await page.locator("tbody a[href^='/admin/products/']").first().click();
  await expect(page.getByLabel("Selling price (Rs)")).toBeDisabled();
  await page.getByLabel("Fabric").fill("100% cotton, washed");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Product saved")).toBeVisible();

  await page.goto("/admin/coupons");
  const code = `MKT${Date.now().toString(36).toUpperCase()}`;
  await page.getByLabel("Code").fill(code);
  await page.getByLabel(/^Percent/).fill("40");
  await page.getByRole("button", { name: "Create coupon" }).click();
  await expect(page.getByText(/Only the owner can offer more than 15% off/)).toBeVisible();
  await page.getByLabel(/^Percent/).fill("10");
  await page.getByRole("button", { name: "Create coupon" }).click();
  await expect(page.getByRole("cell", { name: code })).toBeVisible();
  await expect(page.getByText("Store credit")).toHaveCount(0);
});

test("signing out works even when the session was about to be renewed", async ({ page, baseURL }) => {
  await signIn(page, "cashier", "/admin/today");
  const cookie = (await page.context().cookies()).find((c) => c.name === "tl_session")!;
  const { iat, exp, ...claims } = decodeJwt(cookie.value);
  const key = new TextEncoder().encode("e2e-secret-e2e-secret-e2e-secret-0001"); // playwright.config.ts
  const old = await new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuedAt(iat! - 3600).setExpirationTime(exp! - 3600).sign(key);
  const setOld = () => page.context().addCookies([{ name: "tl_session", value: old, url: baseURL!, httpOnly: true, sameSite: "Lax" }]);
  await setOld();
  await page.goto("/admin/today");
  const renewed = (await page.context().cookies()).find((c) => c.name === "tl_session")!;
  expect(decodeJwt(renewed.value).iat!).toBeGreaterThan(iat! - 3600); // working staff stay signed in
  await setOld();
  await page.getByRole("button", { name: /sign out|log out/i }).first().click();
  await expect(page).not.toHaveURL(/\/admin\/today/);
  expect((await page.context().cookies()).find((c) => c.name === "tl_session")?.value || "").toBe("");
  await page.goto("/admin/today");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("on a phone the dashboard, finance, system and order pages don't scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "owner", "/admin");
  for (const path of ["/admin", "/admin/finance", "/admin/system", "/admin/coupons", "/admin/orders?pay=ONLINE"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
  await page.locator("tbody tr a[href^='/admin/orders/']").first().click();
  await expect(page.getByRole("heading", { name: "Fulfilment" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // System at laptop width: the job results stay inside their card
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin/system");
  const spill = await page.locator("table").first().evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth);
  expect(spill).toBeLessThanOrEqual(0);
});

test("the content policy is on, and blocks nothing the shop or the admin needs", async ({ page }) => {
  const blocked = watchPolicy(page);
  const csp = (await page.goto("/"))!.headers()["content-security-policy"];
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("form-action 'self' https://epay.esewa.com.np");
  await page.waitForLoadState("networkidle");
  await page.locator("a[href^='/p/']").first().click();
  await expect(page).toHaveURL(/\/p\//);
  await page.goto("/cart");
  await signIn(page, "owner", "/admin");
  for (const path of ["/admin/pos", "/admin/labels", "/admin/finance", "/admin/insights"]) { await page.goto(path); await page.waitForLoadState("networkidle"); }
  expect(blocked).toEqual([]);
});
