// Hearts tapped before signing in, kept on this phone only (client-safe). They move into the account's wishlist at
// the next sign-in (components/site/shop-provider.tsx).
export const SAVED_KEY = "asson_saved";
export const MAX_SAVED = 60;

/** Only things that look like product ids, once each, newest first. Storage can hold anything. */
export function readSaved(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && /^[a-z0-9]{10,40}$/.test(x)))].slice(0, MAX_SAVED) : [];
  } catch { return []; }
}

export const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, MAX_SAVED));
