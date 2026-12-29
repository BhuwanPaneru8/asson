import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { markPaid, refundOrder, updateOrderStatus } from "@/actions/admin/orders";
import { openShift } from "@/actions/pos";
import { processReturn } from "@/actions/returns";
import { attention } from "@/lib/attention";
import { profitAndLoss } from "@/lib/finance";
import { transitionOrder } from "@/lib/orders";
import { ktmDate } from "@/lib/pos";
import { actAs, makeProduct, makeUser, resetDb } from "../support/db";

type U = Awaited<ReturnType<typeof makeUser>>;
const withJob = async (role: "STAFF" | "MANAGER", job: string) => { const u = await makeUser(role); await db.user.update({ where: { id: u.id }, data: { job } }); return u; };

describe("refunds of online orders", () => {
  let owner: U, packer: U, manager: U;
  beforeEach(async () => {
    await resetDb();
    owner = await makeUser("ADMIN");
    manager = await makeUser("MANAGER", { pin: "2580", name: "Maya" });
    packer = await makeUser("STAFF");
  });

  /** Rs 1,000 × qty of goods + Rs 100 delivery */
  async function online(o: { status?: "CONFIRMED" | "DELIVERED" | "RETURN_REQUESTED" | "PENDING"; paid?: boolean; method?: "ONLINE" | "COD"; qty?: number } = {}) {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 10 } });
    const qty = o.qty ?? 1;
    return db.order.create({
      data: {
        email: "", phone: "9841234567", status: o.status ?? "CONFIRMED", paymentStatus: o.paid === false ? "PENDING" : "PAID", paymentMethod: o.method ?? "ONLINE",
        subtotal: 100_000 * qty, shippingFee: 10_000, total: 100_000 * qty + 10_000, shippingMethod: "standard", shippingAddress: {},
        items: { create: [{ variantId: p.variants[0].id, productId: p.id, name: p.name, slug: p.slug, sku: p.variants[0].sku, color: "White", size: "M", image: "", unitPrice: 100_000, unitCost: 40_000, quantity: qty }] },
      },
      include: { items: true },
    });
  }
  const get = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { refund: true } });

  it("cancelling a paid order leaves the refund due, until it's recorded with method, number, amount, person and approver", async () => {
    const o = await online();
    actAs(packer);
    expect((await updateOrderStatus({ orderId: o.id, to: "CANCELLED" })).ok).toBe(true);
    expect(await get(o.id)).toMatchObject({ status: "CANCELLED", paymentStatus: "PAID", refund: null }); // no money has moved
    expect((await attention(manager, { all: true })).find((a) => a.key === "refunds-due")).toMatchObject({ href: "/admin/orders?pay=REFUND_DUE" });

    // a packer needs a manager's PIN, and proof
    expect((await refundOrder({ orderId: o.id, method: "ESEWA_QR", reference: "TX-1234" })).error).toMatch(/manager must approve/);
    expect((await refundOrder({ orderId: o.id, method: "ESEWA_QR", reference: " ", approverPin: "2580" })).error).toMatch(/transaction/);
    expect((await get(o.id)).paymentStatus).toBe("PAID");
    expect((await refundOrder({ orderId: o.id, method: "ESEWA_QR", reference: "TX-1234", approverPin: "2580" })).ok).toBe(true);

    const done = await get(o.id);
    expect(done.paymentStatus).toBe("REFUNDED");
    expect(done.refund).toMatchObject({ amount: 110_000, method: "ESEWA_QR", reference: "TX-1234", recordedById: packer.id, approvedById: manager.id }); // all they paid
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "order.refund" } })).summary).toMatch(/Rs\. 1,100 by eSewa \(TX-1234\), approved by Maya/);
    expect(await db.notification.count({ where: { orderId: o.id, template: "refund" } })).toBe(1);
    // once only, and the record can't be rewritten
    expect((await refundOrder({ orderId: o.id, method: "BANK", reference: "TX-9999", approverPin: "2580" })).error).toMatch(/already recorded/);
    await expect(db.refund.update({ where: { orderId: o.id }, data: { amount: 1 } })).rejects.toThrow(/append-only/);
    await expect(db.refund.delete({ where: { orderId: o.id } })).rejects.toThrow(/append-only/);
  });

  it("a whole return refunds the goods; the delivery charge only when it was our mistake", async () => {
    actAs(manager);
    const a = await online({ status: "RETURN_REQUESTED" }), b = await online({ status: "RETURN_REQUESTED" });
    for (const o of [a, b]) await updateOrderStatus({ orderId: o.id, to: "RETURNED" });
    expect((await refundOrder({ orderId: a.id, method: "BANK", reference: "NIC 0001" })).ok).toBe(true);
    expect((await refundOrder({ orderId: b.id, method: "BANK", reference: "nic 0001" })).error).toMatch(/already on another refund/);
    expect((await refundOrder({ orderId: b.id, method: "BANK", reference: "NIC 0002", withDelivery: true })).ok).toBe(true);
    expect((await get(a.id)).refund).toMatchObject({ amount: 100_000, deliveryAmount: 0, approvedById: manager.id });
    expect((await get(b.id)).refund).toMatchObject({ amount: 110_000, deliveryAmount: 10_000 });
  });

  it("after a till already took part of it back, only the rest is owed", async () => {
    const o = await online({ status: "DELIVERED", qty: 3 });
    actAs(owner);
    await openShift(5000);
    expect((await processReturn({ clientRef: "till-ref-1", orderId: o.id, lines: [{ orderItemId: o.items[0].id, quantity: 1, condition: "RESELLABLE" }], reason: "Size", refundMethod: "CASH" })).ok).toBe(true);
    await transitionOrder({ orderId: o.id, to: "RETURN_REQUESTED", actor: "t" });
    await transitionOrder({ orderId: o.id, to: "RETURNED", actor: "t" });
    expect((await refundOrder({ orderId: o.id, method: "KHALTI_QR", reference: "KH-771" })).ok).toBe(true);
    expect((await get(o.id)).refund?.amount).toBe(200_000);
  });

  it("store credit makes a code worth the refund; cash and orders with nothing owed are refused", async () => {
    actAs(manager);
    const o = await online();
    expect((await refundOrder({ orderId: o.id, method: "STORE_CREDIT" })).error).toMatch(/Nothing is owed/); // not cancelled
    await updateOrderStatus({ orderId: o.id, to: "CANCELLED" });
    expect((await refundOrder({ orderId: o.id, method: "CASH" as never, reference: "drawer" })).ok).toBe(false);
    const r = await refundOrder({ orderId: o.id, method: "STORE_CREDIT" });
    expect(await db.coupon.findUniqueOrThrow({ where: { code: r.voucherCode! } })).toMatchObject({ isCredit: true, value: 110_000 });
    // cash on delivery that never arrived: nobody paid, nothing is owed
    const cod = await online({ method: "COD", paid: false });
    await updateOrderStatus({ orderId: cod.id, to: "CANCELLED" });
    expect((await refundOrder({ orderId: cod.id, method: "BANK", reference: "NIC 0003" })).error).toMatch(/Nothing is owed/);
    expect((await get(cod.id)).paymentStatus).toBe("PENDING");
  });

  it("two people recording the same refund at once: one record", async () => {
    actAs(manager);
    const o = await online();
    await updateOrderStatus({ orderId: o.id, to: "CANCELLED" });
    const rs = await Promise.all(["A-0001", "A-0002", "A-0003"].map((reference) => refundOrder({ orderId: o.id, method: "BANK", reference })));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.refund.count()).toBe(1);
  });

  it("recording the refund doesn't change the month's profit: the return was already counted", async () => {
    actAs(manager);
    const o = await online({ status: "RETURN_REQUESTED" });
    await updateOrderStatus({ orderId: o.id, to: "RETURNED" });
    const day = ktmDate(), H = 3_600_000;
    const pl = () => profitAndLoss(new Date(Date.now() - H), new Date(Date.now() + H), day, day);
    const before = await pl();
    await refundOrder({ orderId: o.id, method: "BANK", reference: "NIC 0009" });
    expect(await pl()).toEqual(before);
    expect(before.refunds).toBe(100_000);
  });

  it("only cash or finance people mark an online payment received, with how and a number that's used once", async () => {
    const o = await online({ status: "PENDING", paid: false }), other = await online({ status: "PENDING", paid: false });
    const care = await withJob("STAFF", "care");
    for (const u of [packer, care]) { actAs(u); expect((await markPaid({ orderId: o.id, method: "BANK", reference: "NIC 5555" })).error).toMatch(/cash or finance/); }
    actAs(await withJob("MANAGER", "shop-manager"));
    expect((await markPaid({ orderId: o.id, method: "BANK", reference: "" })).ok).toBe(false);
    expect((await markPaid({ orderId: o.id, method: "", reference: "NIC 5555" })).ok).toBe(false);
    expect((await get(o.id)).paymentStatus).toBe("PENDING");
    expect((await markPaid({ orderId: o.id, method: "BANK", reference: "NIC 5555" })).ok).toBe(true);
    expect(await get(o.id)).toMatchObject({ paymentStatus: "PAID", paymentRef: "NIC 5555" });
    expect((await markPaid({ orderId: other.id, method: "BANK", reference: "nic 5555" })).error).toMatch(/already on AS/);
    const cod = await online({ method: "COD", paid: false });
    expect((await markPaid({ orderId: cod.id, method: "BANK", reference: "NIC 7777" })).error).toMatch(/Only online/);
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "order.paid" } })).summary).toMatch(/by Bank transfer, ref NIC 5555/);
  });
});
