import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const digits = (t: string) => Number(t.replace(/[^\d]/g, ""));

test("a service bill counts as a cost once; a courier's claim payment is recorded; Finance says VAT is still in", async ({ page }, info) => {
  const ref = `ADS-${Date.now() % 1000000}-${info.retry}`;
  await signIn(page, "owner", "/admin/finance");
  await expect(page.getByText(/still include the 13% VAT/)).toBeVisible();
  await expect(page.getByText(/^On the way: \d+ online orders? worth/)).toBeVisible();
  const auto = page.locator("li", { has: page.getByRole("link", { name: "Supplier bills for services" }) });
  const before = (await auto.count()) ? digits((await auto.innerText()).replace("Supplier bills for services", "")) : 0;

  await page.goto("/admin/payables");
  const form = page.locator("form", { has: page.getByLabel("What it's for") });
  await expect(form.getByLabel(/Purchase order/)).toBeVisible();
  await form.getByLabel("Supplier", { exact: false }).first().selectOption({ index: 1 });
  await form.getByLabel("What it's for").selectOption("MARKETING");
  await expect(form.getByLabel(/Purchase order/)).toHaveCount(0); // goods only
  await form.getByLabel("Cost of").selectOption({ label: "Asson Flagship" });
  await form.getByLabel(/invoice/i).first().fill(ref);
  await form.getByLabel(/^Total/).fill("2500");
  await form.getByRole("button", { name: /Record bill/ }).click();
  await expect(page.getByText(/^Bill recorded/)).toBeVisible(); // supplier credit may pay it at once, so it needn't be among the open bills

  await page.goto("/admin/finance");
  expect(digits((await auto.innerText()).replace("Supplier bills for services", ""))).toBe(before + 2500);

  // the demo year has parcels couriers lost and haven't paid for
  await page.goto("/admin/fulfilment/deliveries");
  const title = page.getByText(/^Claims couriers owe · \d+$/);
  const owed = digits(await title.innerText());
  const claim = page.locator("li", { has: page.getByText("Record what they paid") }).first();
  await claim.getByText("Record what they paid").click();
  await claim.getByLabel("Claim reference").fill(`NIC ${ref}`);
  await claim.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Claim payment recorded")).toBeVisible();
  if (owed > 1) await expect(title).toHaveText(`Claims couriers owe · ${owed - 1}`); else await expect(title).toHaveCount(0);
});
