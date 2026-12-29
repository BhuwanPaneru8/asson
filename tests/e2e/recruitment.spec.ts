import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

/** YYYY-MM-DD, some days from now. */
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("from asking for a role to the new person's sign-in link", async ({ browser }, info) => {
  test.setTimeout(150_000);
  const n = `${Date.now() % 1_000_000}${info.retry}`.padStart(7, "0").slice(-7);
  const title = `Tailoring assistant ${n}`, name = `Maya Lama ${n}`;

  const manager = await (await browser.newContext()).newPage();
  await signIn(manager, "manager", "/admin/hiring");
  await manager.getByLabel("Role, as people will read it").fill(title);
  await manager.getByLabel("Lowest pay a month (Rs.)").fill("20000");
  await manager.getByLabel("Highest pay a month (Rs.)").fill("25000");
  await manager.getByLabel("What they'll do").fill("Alter trousers and shirts for customers.");
  await manager.getByLabel("Must-haves (one per line)").fill("Can sew neatly");
  await manager.getByLabel("Why it's needed").fill("Alterations take a week");
  await manager.getByLabel("Last day to apply").fill(day(10));
  await manager.getByRole("button", { name: "Ask the owner" }).click();
  await expect(manager.getByText("Waiting for the owner (1)")).toBeVisible();

  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, "owner", "/admin/hiring");
  await owner.getByRole("button", { name: "Approve and advertise" }).click();
  await expect(owner.getByRole("link", { name: title })).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/careers");
  await visitor.getByRole("link", { name: `See the job: ${title}` }).click();
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByText("Enter your full name.")).toBeVisible();
  await visitor.getByLabel("Your name").fill(name);
  await visitor.getByLabel("Mobile number").fill(`981${n}`);
  await visitor.getByLabel("Email (optional)").fill(`maya${n}@asson.test`);
  await visitor.getByLabel("Your district").selectOption("Kaski");
  await visitor.getByLabel("Your work experience").fill("Four years in a tailoring shop in Pokhara.");
  await visitor.getByLabel("Why Asson?").fill("I want to learn from good clothes.");
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByText("Thank you, we've got it")).toBeVisible();

  await owner.getByRole("link", { name: title }).click();
  await owner.getByRole("link", { name }).click();
  await expect(owner.getByRole("heading", { level: 1, name })).toBeVisible();
  const url = owner.url();
  await owner.getByRole("button", { name: "Shortlist" }).click();
  await owner.getByLabel("Date and time (Nepal)").fill(`${day(3)}T11:00`);
  await owner.getByLabel("Interview place").fill("Flagship, New Road");
  await owner.getByRole("button", { name: "Book the interview" }).click();

  for (const page of [owner, manager]) {
    if (page === manager) {
      await page.goto(url);
      await expect(page.getByText("Add your own scorecard to see the others")).toBeVisible();
    }
    for (const area of ["Honesty and integrity", "Customer focus", "Accuracy and care", "Role skills", "Learning and attitude"]) await page.getByRole("radio", { name: `${area}: 4` }).check({ force: true });
    await page.getByLabel("What they said that led to these scores").fill("Told us about a mistake and how they fixed it.");
    await page.getByLabel("I'm not a relative or friend of this person").check();
    await page.getByRole("button", { name: "Save scorecard" }).click();
    await expect(page.getByText("Your scorecard is in.")).toBeVisible();
  }
  await manager.getByRole("button", { name: "Go to the practical trial" }).click();
  await manager.getByLabel("How the practical trial went").fill("Hemmed two trousers neatly.");
  await manager.getByRole("button", { name: "Passed: check references" }).click();
  await manager.getByLabel(/Two references/).fill("Both past employers would hire her again.");
  await manager.getByLabel("I've seen their identity documents").check();
  await manager.getByLabel(/Pay a month/).fill("22000");
  await manager.getByLabel("First day").fill(day(12));
  await manager.getByRole("button", { name: "Propose the offer" }).click();
  await expect(manager.getByText("Waiting for the owner to approve the offer")).toBeVisible();

  await owner.goto(url);
  await owner.getByRole("button", { name: "Approve the offer" }).click();
  await owner.getByRole("button", { name: "They accepted: add to the team" }).click();
  await expect(owner.getByText(/\/invite\//)).toBeVisible();

  // filled: no longer advertised
  await visitor.goto("/careers");
  await expect(visitor.getByRole("link", { name: `See the job: ${title}` })).toHaveCount(0);
});
