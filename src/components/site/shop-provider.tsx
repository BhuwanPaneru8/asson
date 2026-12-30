"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { mergeSaved, toggleWishlist } from "@/actions/wishlist";
import type { CartView } from "@/lib/cart";
import { readSaved, SAVED_KEY, toggleIn } from "@/lib/saved";

type User = { id: string; name: string; email: string; role: string; /** from their default (or latest) saved address, for delivery estimates */ district?: string } | null;

type Ctx = {
  cart: CartView;
  user: User;
  wishlist: string[];
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
};

const ShopContext = createContext<Ctx | null>(null);

// ---------- hearts kept on this phone ----------
// A store the hearts subscribe to, not state in ShopProvider: the page streams in after the layout, and any update
// in the provider before it has arrived makes React throw the server's HTML away and render the page a second time.
const NONE: string[] = [];
let onPhone: string[] | null = null; // null: not read yet
const listeners = new Set<() => void>();
const getSaved = () => {
  if (!onPhone) { try { const ids = readSaved(localStorage.getItem(SAVED_KEY)); onPhone = ids.length ? ids : NONE; } catch { onPhone = NONE; } }
  return onPhone;
};
const setSaved = (ids: string[]) => {
  onPhone = ids.length ? ids : NONE;
  try { if (ids.length) localStorage.setItem(SAVED_KEY, JSON.stringify(ids)); else localStorage.removeItem(SAVED_KEY); } catch { /* storage unavailable: kept until the page closes */ }
  listeners.forEach((l) => l());
};
const subscribe = (listener: () => void) => {
  const otherTab = (e: StorageEvent) => { if (e.key === SAVED_KEY) { onPhone = null; listener(); } };
  listeners.add(listener);
  window.addEventListener("storage", otherTab);
  return () => { listeners.delete(listener); window.removeEventListener("storage", otherTab); };
};

export function ShopProvider({ cart, user, wishlist, children }: { cart: CartView; user: User; wishlist: string[]; children: React.ReactNode }) {
  const [cartOpen, setCartOpen] = useState(false);
  const openCart = useCallback(() => setCartOpen(true), []);
  const closeCart = useCallback(() => setCartOpen(false), []);
  const userId = user?.id;

  useEffect(() => { // just signed in: what was saved before moves to the account, then leaves the phone
    const ids = userId ? getSaved() : NONE;
    if (ids.length) mergeSaved(ids).then((r) => { if (r.ok) setSaved([]); }).catch(() => { /* tried again on the next page load */ });
  }, [userId]);

  const value = useMemo(() => ({ cart, user, wishlist, cartOpen, openCart, closeCart }), [cart, user, wishlist, cartOpen, openCart, closeCart]);
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside ShopProvider");
  const saved = useSyncExternalStore(subscribe, getSaved, () => NONE);
  const signedIn = !!ctx.user;
  const ids = signedIn ? ctx.wishlist : saved;
  const wishlist = useMemo(() => new Set(ids), [ids]);
  /** heart on or off: the account's wishlist, or this phone's when nobody is signed in */
  const toggleSaved = useCallback(async (productId: string): Promise<{ ok: boolean; saved?: boolean; onPhone?: boolean }> => {
    if (signedIn) return toggleWishlist(productId);
    const next = toggleIn(getSaved(), productId);
    setSaved(next);
    return { ok: true, saved: next.includes(productId), onPhone: true };
  }, [signedIn]);
  return { ...ctx, wishlist, toggleSaved };
}

/** False on the server and while hydrating, so "nothing saved" isn't shown before this phone has been asked. */
export const useSavedReady = () => useSyncExternalStore(subscribe, () => true, () => false);
