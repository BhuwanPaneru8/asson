import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a new dealer's order waits for the owner, is sent with a tax invoice, and the payment clears the statement", async ({ browser }, info) => {
  test.setTimeout(120_000);
  const tag = `${Date.now() % 1_000_000}${info.retry}`.padStart(7, "0");
  const name = `Lakeside Style ${tag}`;

  // the manager adds the dealer and enters an order: no credit yet, so it waits
  const mgr = await (await browser.newContext()).newPage();
  mgr.on("dialog", (d) => d.accept());
  await signIn(mgr, "manager", "/admin/dealers");
  await mgr.getByLabel("Business name").fill(name);
  await mgr.getByLabel("PAN / VAT no.").fill(`60${tag}`.slice(0, 9).padEnd(9, "0"));
  await mgr.getByLabel("District").selectOption("Kaski");
  await mgr.getByLabel("Address").fill("Lakeside 6");
  await mgr.getByLabel("Contact person").fill("Maya Gurung");
  await mgr.getByLabel("Phone").fill("9800000001");
  await mgr.getByRole("button", { name: "Add dealer" }).click();
  await expect(mgr.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(mgr.getByRole("heading", { name: "Credit and prices" })).toHaveCount(0); // the owner's
  const dealerUrl = mgr.url();

  await mgr.getByRole("link", { name: "New order" }).click();
  await mgr.getByLabel("Product, colour, size or SKU").fill("oxford M");
  await mgr.getByRole("button", { name: "Find" }).click();
  await mgr.getByLabel(/^Quantity of /).first().fill("2");
  await expect(mgr.getByText(/Over the credit limit by/)).toBeVisible();
  const total = await mgr.getByTestId("order-total").innerText();
  await mgr.getByRole("button", { name: "Save order" }).click();
  await expect(mgr.getByRole("heading", { level: 1, name: /^Wholesale order W/ })).toBeVisible();
  await expect(mgr.getByText(/the owner has to approve it/)).toBeVisible();
  await expect(mgr.getByRole("button", { name: "Send and issue invoice" })).toHaveCount(0);
  const orderUrl = mgr.url();

  // the owner approves it from the dealers page
  const owner = await (await browser.newContext()).newPage();
  owner.on("dialog", (d) => d.accept());
  await signIn(owner, "owner", "/admin/dealers");
  await owner.getByRole("listitem").filter({ hasText: name }).getByRole("link").click();
  await owner.getByRole("button", { name: "Approve over the limit" }).click();
  await expect(owner.getByText("Ready to send")).toBeVisible();

  // the manager sends it: stock out, invoice in the dealers' series
  await mgr.goto(orderUrl);
  await mgr.getByRole("button", { name: "Send and issue invoice" }).click();
  await expect(mgr.getByRole("link", { name: /^DLR-/ })).toBeVisible();
  await expect(mgr.getByText("Still to pay")).toBeVisible();
  await mgr.getByRole("link", { name: /^DLR-/ }).click();
  await expect(mgr.getByText(name).first()).toBeVisible();

  // the owner records the payment and the balance is clear
  await owner.goto(dealerUrl);
  await expect(owner.getByTestId("balance")).toHaveText(total);
  await owner.getByLabel("Amount received (Rs.)").fill(total.replace(/[^\d]/g, ""));
  await owner.getByLabel(/^Reference/).fill(`TXN${tag}`);
  await owner.getByRole("button", { name: "Record payment" }).click();
  await expect(owner.getByTestId("balance")).toHaveText(/^Rs\.?\s*0$/);
  await expect(owner.getByText(/RCV-/).first()).toBeVisible();
});
