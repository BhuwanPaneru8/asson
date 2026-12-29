import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createCoupon, saveProduct, setCouponOnHome, setProductStatus, toggleCoupon } from "@/actions/admin/catalog";
import { runImport } from "@/actions/admin/import";
import { createEventAction } from "@/actions/admin/markdowns";
import { RedirectError } from "../support/next-mocks";
import { actAs, makeProduct, makeUser, resetDb } from "../support/db";

const person = async (role: "STAFF" | "MANAGER", job: string) => { const u = await makeUser(role); await db.user.update({ where: { id: u.id }, data: { job } }); return u; };
type P = Awaited<ReturnType<typeof makeProduct>>;
const form = (p: P, over: Record<string, unknown> = {}) => ({
  name: p.name, slug: p.slug, brand: p.brand, description: p.description, details: [], gender: "MEN", status: p.status, categoryId: p.categoryId, price: String(p.price / 100), compareAtPrice: "",
  tags: [], featured: false, collectionIds: [], images: [], variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, color: v.color, colorHex: v.colorHex, size: v.size, stock: v.stock })), ...over,
}) as unknown as Parameters<typeof saveProduct>[0];
const coupon = (over: Record<string, unknown> = {}) => ({ code: "SAVE10", type: "PERCENT", value: "10", minSubtotal: "0", maxDiscount: "", usageLimit: "", ...over });

describe("what the Buyer and Marketing jobs can do", () => {
  beforeEach(resetDb);

  it("the buyer sets prices, adds products and sizes and publishes, but can't conjure stock or set costs", async () => {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 5 } });
    actAs(await person("MANAGER", "buyer"));
    const size = { sku: "NEW-L", color: "White", colorHex: "#FFFFFF", size: "L", stock: 0 };
    const f = form(p);
    expect((await saveProduct({ ...f, price: "1200", variants: [{ ...f.variants[0], costPrice: 1 }, size] }, p.id)).ok).toBe(true);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ price: 120_000 });
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).costPrice).toBe(40_000); // unchanged
    expect((await saveProduct({ ...f, name: "Brand new", slug: "brand-new", variants: [{ ...size, sku: "NEW-1" }] })).ok).toBe(true);
    expect((await saveProduct({ ...f, name: "Another", slug: "another", variants: [{ ...size, sku: "NEW-2", stock: 50 }] })).error).toMatch(/start at 0/);
    expect((await saveProduct({ ...f, variants: [size] }, p.id)).ok).toBe(false); // M still has 5
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(5);
    expect((await setProductStatus(p.id, "ARCHIVED")).ok).toBe(true);
    expect((await createEventAction({ name: "Dashain", startsAt: "2030-01-01T10:00", endsAt: "" } as never)).ok).toBe(true);
    await expect(createCoupon(coupon())).rejects.toBeInstanceOf(RedirectError);
  });

  it("the buyer's spreadsheet follows the same rules: no costs, no opening stock", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 5 } });
    actAs(await person("MANAGER", "buyer"));
    const r = await runImport(`handle,name,color,color_hex,size,sku,cost\n${p.slug},${p.name},White,#FFFFFF,M,${p.variants[0].sku},1\n`);
    expect(r.ok).toBe(false);
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).costPrice).toBeNull();
  });

  it("marketing changes words and photos only: whatever the form sends, price, status, category and sizes stay", async () => {
    const p = await makeProduct({ price: 1000, cost: 400, stock: { M: 5, L: 2 } });
    actAs(await person("STAFF", "marketing"));
    const r = await saveProduct(form(p, { name: "Better name", description: "Much better words here.", tags: ["linen"], price: "1", status: "ARCHIVED", slug: "moved", variants: [{ ...form(p).variants[0], sku: "HACK", costPrice: 1 }] }), p.id);
    expect(r.ok).toBe(true);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id }, include: { variants: { orderBy: { position: "asc" } } } })).toMatchObject({
      name: "Better name", description: "Much better words here.", tags: ["linen"], price: 100_000, status: "ACTIVE", slug: p.slug,
      variants: [{ sku: p.variants[0].sku, stock: 5, costPrice: 40_000 }, { sku: p.variants[1].sku, stock: 2 }],
    });
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "product.update" } })).summary).not.toMatch(/Price|Status/);
    await expect(saveProduct(form(p, { slug: "x-new" }))).rejects.toBeInstanceOf(RedirectError); // no new products
    await expect(setProductStatus(p.id, "DRAFT")).rejects.toBeInstanceOf(RedirectError);
    await expect(createEventAction({ name: "Sale", startsAt: "2030-01-01T10:00", endsAt: "" } as never)).rejects.toBeInstanceOf(RedirectError);
    await expect(runImport("handle\nx")).rejects.toBeInstanceOf(RedirectError);
  });

  it("marketing makes coupons up to 15% off; more needs the owner; store credit is out of reach", async () => {
    const owner = await makeUser("ADMIN"), mkt = await person("STAFF", "marketing");
    actAs(mkt);
    expect((await createCoupon(coupon({ value: "15" }))).ok).toBe(true);
    expect((await createCoupon(coupon({ code: "BIG", value: "16" }))).fieldErrors?.value).toMatch(/Only the owner/);
    expect((await createCoupon(coupon({ code: "FLAT", type: "FIXED", value: "300" }))).fieldErrors?.value).toMatch(/minimum order of at least Rs 2,000/);
    expect((await createCoupon(coupon({ code: "FLAT", type: "FIXED", value: "300", minSubtotal: "2000" }))).ok).toBe(true);
    expect((await createCoupon(coupon({ code: "SHIP", type: "FREE_SHIPPING", value: "0" }))).ok).toBe(true);
    actAs(owner);
    expect((await createCoupon(coupon({ code: "HALF", value: "50" }))).ok).toBe(true);
    const half = await db.coupon.findUniqueOrThrow({ where: { code: "HALF" } });
    const credit = await db.coupon.create({ data: { code: "CR-TEST", type: "FIXED", value: 100_000, isCredit: true } });
    actAs(mkt);
    expect((await toggleCoupon(half.id)).ok).toBe(true); // stopping one is always fine
    expect((await toggleCoupon(half.id)).error).toMatch(/Only the owner/); // starting it again isn't
    expect((await toggleCoupon(credit.id)).ok).toBe(false);
    expect((await setCouponOnHome(credit.id, true)).ok).toBe(false);
  });
});
