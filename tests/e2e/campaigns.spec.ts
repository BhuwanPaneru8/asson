import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DB } from "../../playwright.config";
import { signIn } from "./helpers";

test("a shopper signs up for offers in the footer; the owner prepares a campaign for them; the stop link ends it", async ({ page, browser }, info) => {
  const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
  const tag = `${Date.now() % 100000}-${info.retry}`;
  const phone = `96${String(Date.now()).slice(-8)}`; // never "97…": 977 is stripped as the country code
  try {
    const shopper = await (await browser.newContext()).newPage();
    await shopper.goto("/about");
    await shopper.getByLabel("Phone for offers by SMS").fill(phone);
    await shopper.getByRole("button", { name: "Get offers" }).click();
    await expect(shopper.getByText("You're on the list.")).toBeVisible();

    await signIn(page, "owner", "/admin/campaigns");
    await page.getByLabel("Name (only staff see this)").fill(`Winter shirts ${tag}`);
    await page.getByRole("checkbox", { name: /No order yet/ }).check();
    await page.getByLabel("Message. {name} becomes their first name").fill("Hi {name}, the winter shirts are in our shops now");
    await expect(page.getByText(/Hi Sita, the winter shirts/)).toBeVisible();
    await page.getByRole("button", { name: "Count people" }).click();
    await expect(page.getByText(/(person|people) now, about/)).toBeVisible();
    await page.getByLabel("Send at (Nepal time)").fill(`${new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)}T11:00`);
    // this server has no SMS gateway: the campaign is kept, but can't be approved
    await page.getByRole("button", { name: "Save for later" }).click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/\d+$/);
    await expect(page.getByRole("heading", { name: `Winter shirts ${tag}` })).toBeVisible();
    await expect(page.getByText("Waiting for approval", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText(/No SMS gateway is connected yet/)).toBeVisible();
    await page.getByRole("button", { name: "Decline" }).click();
    await page.getByRole("button", { name: "Yes, stop it" }).click();
    await expect(page.getByText(/Stopped by/)).toBeVisible();

    // opening the link changes nothing (phones preview links); the button does
    const { token } = await db.marketingConsent.findUniqueOrThrow({ where: { phone } });
    await shopper.goto(`/stop/${token}`);
    await expect(shopper.getByRole("heading", { name: "Stop offers by SMS" })).toBeVisible();
    expect((await db.marketingConsent.findUniqueOrThrow({ where: { phone } })).optedIn).toBe(true);
    await shopper.getByRole("button", { name: "Stop offers" }).click();
    await expect(shopper.getByRole("heading", { name: "Done, no more offers" })).toBeVisible();
    expect((await db.marketingConsent.findUniqueOrThrow({ where: { phone } })).optedIn).toBe(false);
    await shopper.goto("/stop/not-a-real-link");
    await expect(shopper.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  } finally {
    await db.$disconnect();
  }
});
