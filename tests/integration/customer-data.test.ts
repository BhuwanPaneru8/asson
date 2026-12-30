import { beforeEach, describe, expect, it } from "vitest";
import { deleteMyAccount } from "@/actions/account";
import { eraseCustomerAccount, saveCustomerNote } from "@/actions/admin/customers";
import { GET as ownerDownload } from "@/app/admin/(staff)/customers/[id]/data/route";
import { GET as download } from "@/app/(shop)/account/data/route";
import { hashPassword } from "@/lib/auth";
import { setConsent } from "@/lib/consent";
import { customerProfile } from "@/lib/customer-profile";
import { db } from "@/lib/db";
import { actAs, makeProduct, makeUser, resetDb } from "../support/db";

type U = Awaited<ReturnType<typeof makeUser>>;
const PHONE = "9841234567";

describe("one customer: their page, their data, deleting the account", () => {
  let owner: U, manager: U, sita: U, other: U;
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN"); manager = await makeUser("MANAGER"); other = await makeUser("CUSTOMER", { name: "Hari Other" });
    sita = await makeUser("CUSTOMER", { name: "Sita Sharma" });
    await db.user.update({ where: { id: sita.id }, data: { phone: PHONE, points: 120, birthday: "04-12", passwordHash: await hashPassword("Correct1234") } });
    await db.pointsEntry.create({ data: { userId: sita.id, delta: 120, reason: "EARN" } });
    await db.address.create({ data: { userId: sita.id, fullName: "Sita Sharma", phone: PHONE, line1: "Secret Marg 7", city: "Kathmandu", state: "Bagmati", postalCode: "44600" } });
    await setConsent(db, PHONE, true, { source: "PROFILE", userId: sita.id });
  });

  async function order(o: { userId?: string | null; status?: "DELIVERED" | "SHIPPED" | "CANCELLED"; paid?: boolean } = {}) {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 5 } });
    return db.order.create({ data: {
      userId: o.userId === undefined ? sita.id : o.userId, email: sita.email, phone: PHONE, status: o.status ?? "DELIVERED", paymentStatus: o.paid === false ? "PENDING" : "PAID", paymentMethod: "ONLINE",
      subtotal: 100_000, shippingFee: 0, total: 100_000, shippingMethod: "standard", shippingAddress: { fullName: "Sita Sharma" },
      items: { create: [{ variantId: p.variants[0].id, productId: p.id, name: p.name, slug: p.slug, sku: p.variants[0].sku, color: "White", size: "M", image: "", unitPrice: 100_000, unitCost: 40_000, quantity: 1 }] },
    } });
  }

  it("shows spend, their orders, and purchases made without signing in with the same number", async () => {
    await order(); await order({ status: "CANCELLED", paid: false }); await order({ userId: null });
    const v = (await customerProfile(sita.id, manager))!;
    expect(v).toMatchObject({ segment: "loyal", refused: 0, consent: { optedIn: true } });
    expect(v.orders).toHaveLength(3);
    expect(v.orders.filter((o) => !o.userId)).toHaveLength(1);
    expect((await customerProfile(other.id, manager))!.orders).toHaveLength(0); // no number on the account: nothing to match
  });

  it("staff add notes that say who wrote them; only about customers", async () => {
    actAs(manager);
    expect((await saveCustomerNote({ id: sita.id, body: "Wears M in shirts" })).ok).toBe(true);
    expect((await customerProfile(sita.id, manager))!.person.customerNotes[0]).toMatchObject({ body: "Wears M in shirts", byName: manager.name });
    expect((await saveCustomerNote({ id: sita.id, body: " " })).ok).toBe(false);
    expect((await saveCustomerNote({ id: owner.id, body: "Not a customer" })).ok).toBe(false);
  });

  it("gives customers a copy of everything about them, without anyone else's data, costs or secrets", async () => {
    await order(); await order({ userId: other.id });
    actAs(sita);
    const text = await (await download()).text();
    const d = JSON.parse(text);
    expect(d).toMatchObject({ name: "Sita Sharma", phone: PHONE, points: 120, textOffers: true });
    expect(d.orders).toHaveLength(1);
    expect(d.addresses[0].line1).toBe("Secret Marg 7");
    expect(text).not.toMatch(/passwordHash|unitCost|totp|googleSub|Hari Other/);
    actAs(null);
    expect((await download()).status).toBe(401);
  });

  it("deletes the person but keeps the order, after the right password", async () => {
    const o = await order();
    await db.customerNote.create({ data: { userId: sita.id, body: "note", byId: owner.id, byName: "O" } });
    actAs(sita);
    expect(await deleteMyAccount("wrong")).toMatchObject({ ok: false, error: "Current password is incorrect." });
    expect(await deleteMyAccount("Correct1234")).toMatchObject({ ok: true });

    const u = await db.user.findUniqueOrThrow({ where: { id: sita.id }, include: { addresses: true, customerNotes: true, pointsEntries: true } });
    expect(u).toMatchObject({ name: "Former customer", phone: null, birthday: null, googleSub: null, points: 0, addresses: [], customerNotes: [] });
    expect(u.erasedAt).not.toBeNull();
    expect(u.email).not.toBe(sita.email);
    expect(u.tokenVersion).toBe(1); // signed out everywhere
    expect(u.pointsEntries.reduce((n, p) => n + p.delta, 0)).toBe(0); // the points book still adds up
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { items: true } })).toMatchObject({ total: 100_000, userId: sita.id, items: [{ quantity: 1 }] });
    expect(await db.marketingConsent.findUnique({ where: { phone: PHONE } })).toMatchObject({ optedIn: false, userId: null });
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "customer.erase" } });
    expect(JSON.stringify(log)).not.toMatch(/Sita|9841234567/); // the log can't be erased, so it must not name them
    // the email is free again
    await db.user.create({ data: { name: "Sita again", email: sita.email, passwordHash: "x" } });
  });

  it("waits for open orders, refunds and care requests", async () => {
    actAs(sita);
    const shipped = await order({ status: "SHIPPED" });
    expect((await deleteMyAccount("Correct1234")).error).toMatch(/on its way/);
    await db.order.update({ where: { id: shipped.id }, data: { status: "CANCELLED" } });
    expect((await deleteMyAccount("Correct1234")).error).toMatch(/refund/);
    await db.order.update({ where: { id: shipped.id }, data: { paymentStatus: "REFUNDED" } });
    const c = await db.careCase.create({ data: { token: "t1", channel: "WEB", category: "OTHER", subject: "Help", name: "Sita Sharma", phone: PHONE, userId: sita.id } });
    expect((await deleteMyAccount("Correct1234")).error).toMatch(/customer care/);
    await db.careCase.update({ where: { id: c.id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    expect((await deleteMyAccount("Correct1234")).ok).toBe(true);
    expect(await db.careCase.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ name: "Former customer", phone: null, email: `deleted-${sita.id}@deleted.invalid` });
  });

  it("only the owner can do it for them, and never to staff", async () => {
    const ask = { confirm: "DELETE", asked: "Called from the number on the account" };
    actAs(manager);
    await expect(eraseCustomerAccount({ id: sita.id, ...ask })).rejects.toThrow();
    await expect(ownerDownload(new Request("http://x"), { params: Promise.resolve({ id: sita.id }) })).rejects.toThrow();
    actAs(owner);
    expect((await ownerDownload(new Request("http://x"), { params: Promise.resolve({ id: sita.id }) })).status).toBe(200);
    expect(await db.auditLog.count({ where: { action: "customer.export" } })).toBe(1);
    expect((await eraseCustomerAccount({ id: sita.id, ...ask, confirm: "yes" })).ok).toBe(false);
    expect((await eraseCustomerAccount({ id: manager.id, ...ask })).ok).toBe(false);
    expect((await eraseCustomerAccount({ id: sita.id, ...ask })).ok).toBe(true);
    expect(await eraseCustomerAccount({ id: sita.id, ...ask })).toMatchObject({ ok: false, error: "This account was already deleted." });
    expect((await ownerDownload(new Request("http://x"), { params: Promise.resolve({ id: sita.id }) })).status).toBe(404);
  });

  it("an order with history can't be deleted", async () => {
    const o = await order();
    await expect(db.order.delete({ where: { id: o.id } })).rejects.toThrow();
  });
});
