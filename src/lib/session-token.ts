// Edge-safe JWT helpers (used by both proxy.ts and server code).
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "tl_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** Staff are signed out after this long without opening or doing anything in the admin (proxy.ts keeps it going). */
export const STAFF_IDLE_SECONDS = 60 * 60 * 12;
/** How old a staff token gets before proxy.ts issues a fresh one, so it isn't re-signed on every request. */
export const STAFF_RENEW_SECONDS = 60 * 15;

/** m: this sign-in passed two-step verification (a code, a backup code or a trusted device). */
export type SessionPayload = { sub: string; role: "CUSTOMER" | "CASHIER" | "STAFF" | "MANAGER" | "ADMIN"; v: number; m?: 1; /** 0: gone when the browser closes ("remember me" off) */ p?: 0 };
type Dated = SessionPayload & { iat: number; exp: number };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars)");
  return s;
}
const key = () => new TextEncoder().encode(secret());
// two-step tokens use their own key, so one can never pass as a session (or the other way round)
const twoFactorKey = () => new TextEncoder().encode(`two-factor:${secret()}`);

export async function signSession(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key());
}

/**
 * The same staff session with its idle clock restarted. The 30 days since the real sign-in still end it, and a
 * token too old or not yet due for renewal returns null.
 */
export async function renewStaffSession(s: SessionPayload, now = Date.now()): Promise<{ token: string; maxAge: number | undefined } | null> {
  const { iat, exp, ...payload } = s as Dated;
  const t = Math.floor(now / 1000);
  if (s.role === "CUSTOMER" || !exp || t - iat < STAFF_RENEW_SECONDS || exp <= t) return null;
  const token = await new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt(t).setExpirationTime(exp).sign(key());
  return { token, maxAge: s.p === 0 ? undefined : exp - t };
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (payload.aud !== undefined || typeof payload.sub !== "string" || typeof payload.v !== "number") return null;
    if (payload.role !== "CUSTOMER" && Date.now() / 1000 - (payload.iat ?? 0) > STAFF_IDLE_SECONDS) return null;
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

// ---------- two-step sign-in (lib/two-factor.ts) ----------

/** Between the password and the code: who, which step, for 10 minutes. Not a session. */
export const PENDING_COOKIE = "tl_2fa";
export const PENDING_MAX_AGE = 10 * 60;
export type PendingPayload = { sub: string; v: number; stage: "verify" | "setup"; remember: boolean; next: string };

/** "Trust this device for 30 days": one cookie per person, tied to their tokenVersion. */
export const TRUST_MAX_AGE = 60 * 60 * 24 * 30;
export type TrustPayload = { sub: string; v: number };

const AUD = { pending: "asson:2fa-pending", trust: "asson:2fa-trust" } as const;

async function signTwoFactor(aud: string, payload: Record<string, unknown>, maxAge: number) {
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setAudience(aud).setIssuedAt().setExpirationTime(`${maxAge}s`).sign(twoFactorKey());
}
async function verifyTwoFactor(aud: string, token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, twoFactorKey(), { algorithms: ["HS256"], audience: aud });
    return typeof payload.sub === "string" && typeof payload.v === "number" ? payload : null;
  } catch {
    return null;
  }
}

export const signPending = (p: PendingPayload) => signTwoFactor(AUD.pending, p, PENDING_MAX_AGE);
export async function verifyPending(token: string | undefined): Promise<PendingPayload | null> {
  const p = await verifyTwoFactor(AUD.pending, token);
  if (!p || (p.stage !== "verify" && p.stage !== "setup") || typeof p.next !== "string") return null;
  return { sub: p.sub as string, v: p.v as number, stage: p.stage, remember: p.remember !== false, next: p.next };
}

export const signTrust = (p: TrustPayload) => signTwoFactor(AUD.trust, p, TRUST_MAX_AGE);
export async function verifyTrust(token: string | undefined): Promise<TrustPayload | null> {
  const p = await verifyTwoFactor(AUD.trust, token);
  return p ? { sub: p.sub as string, v: p.v as number } : null;
}
