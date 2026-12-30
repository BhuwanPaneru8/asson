import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { askPurchaseApproval, decideApproval, saveApprovalRule, withdrawApproval } from "@/actions/admin/approvals";
import { savePurchaseOrder, setPurchaseOrderStatus } from "@/actions/admin/purchasing";
import { attention } from "@/lib/attention";
import { cashPosition } from "@/lib/cash";
import { approveCount } from "@/lib/counts";
import { customerProfile } from "@/lib/customer-profile";
import { adjustSlip, approveRun, buildRun, confirmTaxYear, saveEmployment, saveTaxYear } from "@/lib/payroll";
import { TEMPLATE_2082 } from "@/lib/payroll-rules";
import { effectivePermissions } from "@/lib/permissions";
import { listRequests } from "@/lib/two-person";
import { actAs, makeLocation, makeProduct, makeUser, resetDb } from "../support/db";
import { RedirectError } from "../support/next-mocks";

const rs = (n: number) => n * 100;
type U = Awaited<ReturnType<typeof makeUser>>;
/** The owner adds "approve purchase orders over the limit" to someone's access. */
async function grant(u: U): Promise<U> {
  await db.user.update({ where: { id: u.id }, data: { permAdd: ["approve.spend"] } });
  return { ...u, permissions: effectivePermissions(u.role, null, ["approve.spend"]) };
}

describe("two-person rules", () => {
  let owner: U, buyer: U, approver: U, supplierId: string, variantId: string;
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN", { name: "Owner" });
    buyer = await makeUser("MANAGER", { name: "Bina" });
    approver = await makeUser("MANAGER", { name: "Arjun" });
    approver = await grant(approver);
    supplierId = (await db.supplier.create({ data: { name: "Tank Road" } })).id;
    variantId = (await makeProduct({ cost: 1000 })).variants[0].id;
  });

  /** A draft worth `rupees` (one unit), plus freight. */
  async function draft(rupees: number, freight = 0) {
    return db.purchaseOrder.create({ data: { supplierId, createdById: buyer.id, landedCost: rs(freight), items: { create: { variantId, quantityOrdered: 1, unitCost: rs(rupees) } } } });
  }
  const limit = async (rupees: number, enabled = true) => { actAs(owner); expect(await saveApprovalRule({ kind: "PURCHASE_ORDER", enabled, limit: rs(rupees) })).toEqual({ ok: true }); };
  const status = async (id: string) => (await db.purchaseOrder.findUniqueOrThrow({ where: { id } })).status;
  const openRequest = () => db.approvalRequest.findFirstOrThrow({ where: { status: "PENDING" } });

  it("changes nothing until the owner switches a rule on", async () => {
    const po = await draft(5_000_000);
    actAs(buyer);
    expect(await setPurchaseOrderStatus(po.id, "ORDERED")).toEqual({ ok: true });
    expect(await db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).toMatchObject({ status: "ORDERED", orderedById: buyer.id });
  });

  it("only the owner sets the rules, and the change is recorded", async () => {
    actAs(buyer);
    await expect(saveApprovalRule({ kind: "PURCHASE_ORDER", enabled: true, limit: 1 })).rejects.toBeInstanceOf(RedirectError);
    await limit(50_000);
    expect(await db.auditLog.findFirstOrThrow({ where: { action: "approval.rule" } })).toMatchObject({ actorId: owner.id, summary: expect.stringMatching(/off → on above/) });
    actAs(owner);
    expect(await saveApprovalRule({ kind: "PURCHASE_ORDER", enabled: true, limit: -5 })).toMatchObject({ ok: false });
  });

  it("over the limit (freight included) the order waits; someone else's yes places it for the buyer", async () => {
    await limit(50_000);
    const small = await draft(20_000), big = await draft(49_000, 2_000);
    actAs(buyer);
    expect(await askPurchaseApproval(small.id)).toMatchObject({ ok: false, error: expect.stringMatching(/within your limit/) });
    expect(await setPurchaseOrderStatus(big.id, "ORDERED")).toMatchObject({ ok: false, needsApproval: true });
    expect(await status(big.id)).toBe("DRAFT");
    expect(await askPurchaseApproval(big.id, { note: "Dashain stock" })).toEqual({ ok: true });
    expect(await askPurchaseApproval(big.id)).toMatchObject({ ok: false, error: expect.stringMatching(/already waiting/) });
    const r = await openRequest();
    expect(Number(r.amount)).toBe(rs(51_000));

    // a buyer without the permission can't decide, and nobody decides their own
    await expect(decideApproval(r.id, true)).rejects.toBeInstanceOf(RedirectError);
    actAs(await grant(buyer));
    expect(await decideApproval(r.id, true)).toMatchObject({ ok: false, error: expect.stringMatching(/someone else/) });

    actAs(approver);
    expect((await attention(approver, { all: true })).find((a) => a.key === "spend")?.text).toMatch(/1 purchase order/);
    expect(await decideApproval(r.id, true)).toEqual({ ok: true });
    expect(await db.purchaseOrder.findUniqueOrThrow({ where: { id: big.id } })).toMatchObject({ status: "ORDERED", orderedById: buyer.id });
    expect(await db.auditLog.findFirstOrThrow({ where: { action: "po.order" } })).toMatchObject({ actorId: approver.id, summary: expect.stringMatching(/on approval APR-/) });
    expect(await decideApproval(r.id, true)).toMatchObject({ ok: false }); // once only
  });

  it("two people deciding at once: one answer counts", async () => {
    await limit(1_000);
    const po = await draft(9_000);
    actAs(buyer);
    await askPurchaseApproval(po.id);
    const r = await openRequest();
    actAs(approver);
    const res = await Promise.all([decideApproval(r.id, true), decideApproval(r.id, false, "too much"), decideApproval(r.id, true)]);
    expect(res.filter((x) => x.ok)).toHaveLength(1);
    const after = await db.approvalRequest.findUniqueOrThrow({ where: { id: r.id } });
    expect(await status(po.id)).toBe(after.status === "APPROVED" ? "ORDERED" : "DRAFT");
  });

  it("refusing needs a reason and leaves the draft; the buyer can withdraw and ask again", async () => {
    await limit(1_000);
    const po = await draft(9_000);
    actAs(buyer);
    await askPurchaseApproval(po.id);
    const r = await openRequest();
    actAs(approver);
    expect(await decideApproval(r.id, false)).toMatchObject({ ok: false, error: expect.stringMatching(/why/) });
    expect(await withdrawApproval(r.id)).toMatchObject({ ok: false });
    expect(await decideApproval(r.id, false, "Wait for March")).toEqual({ ok: true });
    expect(await status(po.id)).toBe("DRAFT");
    actAs(buyer);
    expect(await askPurchaseApproval(po.id)).toEqual({ ok: true });
    expect(await withdrawApproval((await openRequest()).id)).toEqual({ ok: true });
    expect((await listRequests(buyer)).decided.map((x) => x.status).sort()).toEqual(["CANCELLED", "REJECTED"]);
  });

  it("changing what was asked for withdraws the request; a new note or date doesn't", async () => {
    await limit(1_000);
    const po = await draft(9_000);
    actAs(buyer);
    await askPurchaseApproval(po.id);
    const same = { poId: po.id, landedCost: 0, items: [{ variantId, quantityOrdered: 1, unitCost: rs(9_000) }] };
    await savePurchaseOrder({ ...same, notes: "call first", expectedAt: "2027-02-01" });
    const r = await openRequest();
    await savePurchaseOrder({ ...same, items: [{ variantId, quantityOrdered: 50, unitCost: rs(9_000) }] });
    expect(await db.approvalRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "CANCELLED", openKey: null });
    actAs(approver);
    expect(await decideApproval(r.id, true)).toMatchObject({ ok: false });
    expect(await status(po.id)).toBe("DRAFT");
  });

  it("a request can't approve an order that was changed behind its back", async () => {
    await limit(1_000);
    const po = await draft(9_000);
    actAs(buyer);
    await askPurchaseApproval(po.id);
    await db.purchaseOrderItem.updateMany({ where: { purchaseOrderId: po.id }, data: { quantityOrdered: 100 } });
    actAs(approver);
    const r = await openRequest();
    expect(await decideApproval(r.id, true)).toMatchObject({ ok: false, error: expect.stringMatching(/changed after/) });
    expect(await status(po.id)).toBe("DRAFT");
    expect((await db.approvalRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("PENDING"); // the refusal rolled back whole
  });

  it("splitting a big order into small ones doesn't get round the limit, even at the same moment", async () => {
    await limit(10_000);
    const a = await draft(6_000), b = await draft(6_000);
    actAs(buyer);
    const both = await Promise.all([setPurchaseOrderStatus(a.id, "ORDERED"), setPurchaseOrderStatus(b.id, "ORDERED")]);
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(both.find((x) => !x.ok)).toMatchObject({ needsApproval: true, error: expect.stringMatching(/in the last 7 days/) });
    // another supplier starts at zero, and so does another buyer
    const other = await db.supplier.create({ data: { name: "Baima" } });
    const c = await draft(6_000);
    await db.purchaseOrder.update({ where: { id: c.id }, data: { supplierId: other.id } });
    expect(await setPurchaseOrderStatus(c.id, "ORDERED")).toEqual({ ok: true });
  });

  it("an approved order doesn't use up the buyer's own limit", async () => {
    await limit(10_000);
    const big = await draft(90_000), small = await draft(6_000);
    actAs(buyer);
    await askPurchaseApproval(big.id);
    actAs(approver);
    await decideApproval((await openRequest()).id, true);
    actAs(buyer);
    expect(await setPurchaseOrderStatus(small.id, "ORDERED")).toEqual({ ok: true });
  });

  it("an order already placed can't be raised over the limit; making it smaller is fine", async () => {
    await limit(10_000);
    const po = await draft(6_000);
    actAs(buyer);
    await setPurchaseOrderStatus(po.id, "ORDERED");
    const to = (rupees: number) => savePurchaseOrder({ poId: po.id, landedCost: 0, items: [{ variantId, quantityOrdered: 1, unitCost: rs(rupees) }] });
    expect(await to(12_000)).toMatchObject({ ok: false, error: expect.stringMatching(/already placed/) });
    expect((await db.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: po.id } })).unitCost).toBe(rs(6_000));
    expect(await to(9_000)).toEqual({ ok: true });
    actAs(owner);
    expect(await to(12_000)).toEqual({ ok: true });
  });

  it("the owner isn't blocked, and placing it closes the open request; cancelling does too", async () => {
    await limit(1_000);
    const po = await draft(9_000), gone = await draft(8_000);
    actAs(buyer);
    await askPurchaseApproval(po.id);
    await askPurchaseApproval(gone.id);
    expect(await setPurchaseOrderStatus(gone.id, "CANCELLED")).toEqual({ ok: true });
    actAs(owner);
    expect(await setPurchaseOrderStatus(po.id, "ORDERED")).toEqual({ ok: true });
    expect(await db.approvalRequest.count({ where: { status: "PENDING" } })).toBe(0);
  });

  it("the database refuses a self-approval, a second decision and a deletion", async () => {
    const base = { kind: "PURCHASE_ORDER" as const, entityId: "x", amount: BigInt(1), fingerprint: "f", summary: "s", requestedById: buyer.id };
    await expect(db.approvalRequest.create({ data: { ...base, status: "APPROVED", decidedById: buyer.id, decidedAt: new Date() } })).rejects.toThrow(/two_people/);
    const r = await db.approvalRequest.create({ data: { ...base, status: "REJECTED", decidedById: owner.id, decidedAt: new Date() } });
    await expect(db.approvalRequest.update({ where: { id: r.id }, data: { status: "APPROVED" } })).rejects.toThrow(/already decided/);
    await expect(db.approvalRequest.delete({ where: { id: r.id } })).rejects.toThrow(/history/);
  });

  it("stock counts: over the limit the submitter can't approve; gains don't hide losses", async () => {
    const shop = await makeLocation({ code: "SHOP" });
    const p = await makeProduct({ cost: 1000, stock: { S: 10, M: 10 }, at: shop.id });
    actAs(owner);
    await saveApprovalRule({ kind: "STOCK_COUNT", enabled: true, limit: rs(3_000) });
    const count = (s: number, m: number) => db.stockCount.create({ data: { storeId: shop.id, scopeLabel: "All", status: "SUBMITTED", createdById: buyer.id, submittedById: buyer.id, submittedAt: new Date(), lines: { create: [{ variantId: p.variants[0].id, counted: s, systemAt: 10 }, { variantId: p.variants[1].id, counted: m, systemAt: 10 }] } } });
    const approve = (who: U, id: string) => db.$transaction((tx) => approveCount(tx, who, id));
    const swapped = await count(8, 12); // −2 and +2: net zero, Rs 4,000 of change
    await expect(approve(buyer, swapped.id)).rejects.toThrow(/someone else/);
    await approve(approver, swapped.id);
    const little = await count(7, 12); // −1 and 0 against the shelf now; Rs 5,000 as counted
    await expect(approve(buyer, little.id)).rejects.toThrow(/someone else/);
    await db.stockCount.update({ where: { id: little.id }, data: { status: "CANCELLED" } });
    const exact = await count(9, 8); // Rs 3,000: at the limit, not over
    await approve(buyer, exact.id);
    // without a cost its value is unknown, so it needs the second person
    await db.variant.update({ where: { id: p.variants[0].id }, data: { costPrice: null } });
    await expect(approve(buyer, (await count(9, 10)).id)).rejects.toThrow(/someone else/);
  });

  it("payroll: whoever built or last changed the draft can't approve it", async () => {
    await db.$transaction((tx) => saveEmployment(tx, owner, buyer.id, { basic: rs(40_000), allowance: 0, inSsf: false, married: false, active: true }));
    await db.$transaction((tx) => saveTaxYear(tx, owner, "2083/84", TEMPLATE_2082));
    await db.$transaction((tx) => confirmTaxYear(tx, owner, "2083/84"));
    actAs(owner);
    await saveApprovalRule({ kind: "PAYROLL", enabled: true, limit: 0 });
    await db.$transaction((tx) => buildRun(tx, buyer, "2026-11", "2026-11-30"));
    await expect(db.$transaction((tx) => approveRun(tx, buyer, "2026-11"))).rejects.toThrow(/someone else/);
    const slip = await db.payslip.findFirstOrThrow();
    await db.$transaction((tx) => adjustSlip(tx, approver, slip.id, { bonus: rs(500), extraUnpaidDays: 0 }));
    await expect(db.$transaction((tx) => approveRun(tx, approver, "2026-11"))).rejects.toThrow(/someone else/);
    await db.$transaction((tx) => approveRun(tx, buyer, "2026-11"));
  });
});

describe("records that must last, and totals that must fit", () => {
  beforeEach(resetDb);

  const sale = (d: { userId?: string; phone: string; total: number; status?: "DELIVERED" | "RETURNED" | "CANCELLED" | "PENDING" }) =>
    db.order.create({ data: { email: "m@test.local", phone: d.phone, userId: d.userId, status: d.status ?? "DELIVERED", paymentStatus: "PAID", paymentMethod: "COD", subtotal: d.total, total: d.total, shippingMethod: "standard", shippingAddress: {}, soldAt: d.status === "PENDING" || d.status === "CANCELLED" ? null : new Date() } });

  it("an order can't be deleted, even by SQL", async () => {
    const o = await sale({ phone: "9841000001", total: rs(500) });
    await expect(db.order.delete({ where: { id: o.id } })).rejects.toThrow(/can't be deleted/);
    await expect(db.$executeRaw`DELETE FROM "Order"`).rejects.toThrow(/can't be deleted/);
    expect(await db.order.count()).toBe(1);
  });

  it("a location's cash past Rs 2.147 crore still adds up", async () => {
    const shop = await makeLocation({ code: "BIG" });
    const owner = await makeUser("ADMIN");
    for (let i = 0; i < 2; i++) await db.cashEntry.create({ data: { storeId: shop.id, kind: "OPENING", amount: 2_000_000_000, byId: owner.id, byName: owner.name } });
    expect((await cashPosition({ all: true })).find((r) => r.storeId === shop.id)?.balance).toBe(4_000_000_000);
  });

  it("the customer page adds up their own and guest orders, net of returns, and hides care from people without it", async () => {
    const staff = await makeUser("MANAGER"), c = await makeUser("CUSTOMER"), other = await makeUser("CUSTOMER");
    const phone = "9841000002";
    await db.user.update({ where: { id: c.id }, data: { phone } });
    const kept = await sale({ userId: c.id, phone, total: rs(3_000) });
    await sale({ phone, total: rs(1_000) }); // a guest order from the same mobile
    await sale({ userId: other.id, phone, total: rs(9_000) }); // someone else's account: not theirs
    await sale({ userId: c.id, phone, total: rs(700), status: "RETURNED" });
    await sale({ userId: c.id, phone, total: rs(800), status: "CANCELLED" });
    await sale({ userId: c.id, phone, total: rs(900), status: "PENDING" });
    await db.return.create({ data: { orderId: kept.id, processedById: staff.id, reason: "Too small", refundMethod: "CASH", refundAmount: rs(1_200) } });
    await db.careCase.create({ data: { token: "t1", channel: "PHONE", category: "ORDER", subject: "Where is it", name: "M", phone, userId: c.id } });
    const p = (await customerProfile(c.id, staff))!;
    expect(p.totals).toMatchObject({ orders: 5, kept: 2, spent: rs(2_800), open: 1, cancelled: 1, returned: 1 });
    expect(p.refundDue).toBe(2); // the cancelled and the returned order were paid
    expect(p.cases).toHaveLength(1);
    expect((await customerProfile(c.id, { ...staff, permissions: ["customers"] }))!.cases).toBeNull();
    expect(await customerProfile("nobody", staff)).toBeNull();
  });
});
