import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT, decodeJwt } from "jose";
import { db } from "@/lib/db";
import { addToCart } from "@/actions/cart";
import { quoteCheckout } from "@/actions/checkout";
import { limitReached, pruneRateLimits, withinLimit } from "@/lib/rate-limit";
import { SESSION_COOKIE, signSession, STAFF_IDLE_SECONDS, STAFF_RENEW_SECONDS, verifySession } from "@/lib/session-token";
import { proxy } from "@/proxy";
import { makeProduct, resetDb } from "../support/db";

vi.mock("@/lib/client-ip", () => ({ clientIp: () => "203.0.113.9" })); // one shopper, one network

describe("stored limits", () => {
  beforeEach(resetDb);

  it("counts tries in the database, exactly, however many arrive at once, and starts again after the window", async () => {
    const rs = await Promise.all(Array.from({ length: 12 }, () => withinLimit("login:9841234567", 5, 60_000)));
    expect(rs.filter(Boolean)).toHaveLength(5);
    expect(await limitReached("login:9841234567", 5)).toBe(true);
    const row = await db.rateLimit.findFirstOrThrow();
    expect(row.count).toBe(12);
    expect(row.key).not.toContain("9841234567"); // no phone numbers at rest
    await db.rateLimit.updateMany({ data: { resetAt: new Date(Date.now() - 1000) } });
    expect(await limitReached("login:9841234567", 5)).toBe(false);
    expect(await withinLimit("login:9841234567", 5, 60_000)).toBe(true);
    await db.rateLimit.updateMany({ data: { resetAt: new Date(Date.now() - 1000) } });
    expect(await pruneRateLimits()).toBe(1);
  });

  it("stops someone guessing store-credit codes, without counting real coupons", async () => {
    const p = await makeProduct({ price: 1000, stock: { M: 5 } });
    await db.coupon.create({ data: { code: "CR-REAL", type: "FIXED", value: 50_000, isCredit: true } });
    await db.coupon.create({ data: { code: "BIGBAG", type: "PERCENT", value: 10, minSubtotal: 900_000 } });
    await addToCart({ variantId: p.variants[0].id });
    const q = (couponCode: string) => quoteCheckout({ couponCode, shippingMethod: "standard", district: "Kathmandu" });
    for (let i = 0; i < 20; i++) expect((await q("BIGBAG")).ok).toBe(false); // a real code, bag too small
    expect((await q("CR-REAL")).ok).toBe(true);
    for (let i = 0; i < 15; i++) await q(`CR-${i}`);
    expect(await q("CR-REAL")).toMatchObject({ ok: false, error: expect.stringMatching(/Too many attempts/) });
    expect((await quoteCheckout({ shippingMethod: "standard", district: "Kathmandu" })).ok).toBe(true); // checkout itself still works
  });
});

describe("staff sessions", () => {
  const key = new TextEncoder().encode(process.env.AUTH_SECRET);
  const now = () => Math.floor(Date.now() / 1000);
  const aged = (seconds: number, role = "MANAGER", extra = {}) => new SignJWT({ sub: "u1", role, v: 0, m: 1, ...extra }).setProtectedHeader({ alg: "HS256" }).setIssuedAt(now() - seconds).setExpirationTime(now() - seconds + 30 * 86_400).sign(key);
  const visit = async (token: string) => proxy(new NextRequest("http://localhost/admin/orders", { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));

  it("end after 12 idle hours for staff, not for shoppers", async () => {
    expect(await verifySession(await aged(STAFF_IDLE_SECONDS - 60))).toMatchObject({ sub: "u1" });
    expect(await verifySession(await aged(STAFF_IDLE_SECONDS + 60))).toBeNull();
    expect(await verifySession(await aged(20 * 86_400, "CUSTOMER"))).toMatchObject({ role: "CUSTOMER" });
    expect((await visit(await aged(STAFF_IDLE_SECONDS + 60))).headers.get("location")).toContain("/admin/login");
  });

  it("carry on while someone is working, but never past 30 days from the real sign-in", async () => {
    expect((await visit(await signSession({ sub: "u1", role: "MANAGER", v: 0 }))).cookies.get(SESSION_COOKIE)).toBeUndefined(); // fresh: left alone
    const old = await aged(STAFF_RENEW_SECONDS + 60);
    const c = (await visit(old)).cookies.get(SESSION_COOKIE)!;
    const [a, b] = [decodeJwt(old), decodeJwt(c.value)];
    expect(b.iat! - a.iat!).toBeGreaterThan(STAFF_RENEW_SECONDS);
    expect(b.exp).toBe(a.exp); // the 30 days didn't move
    expect(b).toMatchObject({ sub: "u1", role: "MANAGER", v: 0, m: 1 });
    expect(c).toMatchObject({ httpOnly: true, sameSite: "lax" });
    // "remember me" off stays a browser-session cookie
    expect((await visit(await aged(STAFF_RENEW_SECONDS + 60, "MANAGER", { p: 0 }))).cookies.get(SESSION_COOKIE)!.maxAge).toBeUndefined();
  });
});
