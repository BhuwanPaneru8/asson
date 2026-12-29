import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a gift card is sold at the till, spent there in part, checked on the website and finished at online checkout", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page, "owner", "/admin/pos");
  const opening = page.getByLabel("Opening cash (Rs.)");
  await expect(opening.or(page.getByLabel("Scan or search"))).toBeVisible();
  const opened = await opening.isVisible();
  if (opened) {
    await opening.fill("5000");
    await page.getByRole("button", { name: "Open shift" }).click();
  }

  // sell a Rs 3,000 card for cash
  await page.getByRole("button", { name: "Gift cards", exact: true }).click();
  await page.getByLabel("Value (Rs.)").fill("3000");
  await page.getByLabel("Cash received (Rs.)").fill("3500");
  await page.getByRole("button", { name: /^Sell gift card/ }).click();
  await expect(page.getByText("Give change: Rs. 500")).toBeVisible();
  const code = (await page.getByTestId("gift-code").textContent())!;
  expect(code).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  await expect(page.locator("#till-receipt")).toContainText(code);
  await expect(page.locator("#till-receipt")).toContainText("not a tax invoice");
  await page.getByRole("button", { name: "Done, it's printed" }).click();
  await expect(page.getByText(code)).toHaveCount(0); // never shown again

  // pay for a Rs 2,399 shirt with it
  await page.getByRole("button", { name: "Sale", exact: true }).click();
  const scan = page.getByLabel("Scan or search");
  await scan.fill("AS-01104");
  await scan.press("Enter");
  await expect(page.getByText("Oxford Button-Down Shirt")).toBeVisible();
  await page.getByRole("button", { name: "Gift card", exact: true }).click();
  await page.getByLabel("Gift card code").fill(code);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Rs. 3,000 on card")).toBeVisible();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText("Sale complete", { exact: false })).toBeVisible();

  // a guest checks the balance, then puts the rest toward an online order
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/gift-card");
  await guest.waitForLoadState("networkidle");
  await guest.getByLabel("Gift card code").fill(code);
  await guest.getByRole("button", { name: "Check balance" }).click();
  await expect(guest.getByRole("status")).toContainText("Rs. 601");
  expect(guest.url()).not.toContain(code); // the code never lands in a link

  await guest.goto("/p/oxford-button-down-shirt");
  await guest.waitForLoadState("networkidle");
  await guest.getByRole("button", { name: /^Size M/ }).click();
  await guest.getByRole("button", { name: /Add to bag/ }).first().click();
  await expect(guest.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
  await guest.goto("/checkout");
  await guest.getByLabel("Mobile number").fill("9841234567");
  await guest.getByLabel("Full name").fill("Gift Shopper");
  await guest.getByLabel("Phone", { exact: true }).fill("9841234567");
  await guest.getByLabel("District").selectOption("Chitwan");
  await guest.getByLabel("City / municipality").fill("Bharatpur");
  await guest.getByLabel("Tole / street, house no.").fill("Narayangadh-3, House 7");
  await guest.getByRole("button", { name: "Have a gift card?" }).click();
  await guest.getByLabel("Gift card code").fill(code);
  await guest.getByRole("button", { name: "Apply" }).last().click();
  await expect(guest.getByText(/Gift card GC-\d{6} .* applied/)).toBeVisible();
  await expect(guest.getByText("To pay").first()).toBeVisible();
  await guest.getByRole("button", { name: "Place order" }).click();
  await expect(guest.getByRole("heading", { name: /Thank you/ })).toBeVisible();
  await expect(guest.getByText("−Rs. 601").first()).toBeVisible();

  // the card is used up, and Finance shows what's owed on cards
  await page.goto("/admin/gift-cards?view=spent");
  await page.getByRole("link", { name: /^GC-/ }).first().click();
  await expect(page.getByRole("heading", { name: new RegExp(`••••${code.slice(-4)}`) })).toBeVisible();
  await expect(page.getByText("Used up")).toBeVisible();
  await page.goto("/admin/finance");
  await expect(page.getByText(/money we owe, not as a sale/)).toBeVisible();

  if (opened) { // leave the till as it was found
    await page.goto("/admin/pos");
    await page.getByRole("button", { name: "Close shift" }).click();
    await page.getByLabel("Cash counted (Rs.)").fill("8000"); // 5,000 float + 3,000 for the card
    await page.getByRole("button", { name: "Close shift" }).last().click();
    await expect(page.getByText("Shift closed")).toBeVisible();
  }
});
