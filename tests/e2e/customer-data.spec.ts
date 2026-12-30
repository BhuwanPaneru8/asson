import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a customer downloads their data and deletes their account; staff see one customer in full", async ({ page, browser }) => {
  const email = `leaving${Date.now()}@test.local`;
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Mobile number or email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Leaving Tester");
  await page.getByLabel("Password", { exact: true }).fill("Firstpass2026");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(/\/account/);

  // the owner opens the customer from the list and leaves a note
  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, "owner", `/admin/customers?q=${email}`);
  await staff.getByRole("link", { name: "Leaving Tester" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Leaving Tester" })).toBeVisible();
  await staff.waitForLoadState("networkidle");
  await staff.getByLabel("New note").fill("Wears M in shirts");
  await staff.getByRole("button", { name: "Add note" }).click();
  await expect(staff.getByText("Wears M in shirts")).toBeVisible();

  await page.goto("/account/profile");
  await page.waitForLoadState("networkidle");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download my data" }).click()]);
  expect(JSON.parse(await readFile((await file.path())!, "utf8"))).toMatchObject({ name: "Leaving Tester", email });

  await page.getByRole("button", { name: "Delete my account…" }).click();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Delete for good" }) });
  await form.getByLabel("Current password").fill("not-my-password1");
  await form.getByRole("button", { name: "Delete for good" }).click();
  await expect(form.getByRole("alert")).toHaveText("Current password is incorrect.");
  await form.getByLabel("Current password").fill("Firstpass2026");
  await form.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login/);

  await staff.reload();
  await expect(staff.getByRole("heading", { level: 1, name: "Former customer" })).toBeVisible();
  await staff.context().close();
});
