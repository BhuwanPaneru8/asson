"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getCardsByIds, type ProductCardData } from "@/lib/catalog";
import { MAX_SAVED } from "@/lib/saved";

const ids = z.array(z.string().regex(/^[a-z0-9]{10,40}$/)).max(MAX_SAVED);

export async function toggleWishlist(productId: string): Promise<{ ok: boolean; saved?: boolean; needsLogin?: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, needsLogin: true };
  const key = { userId_productId: { userId: user.id, productId } };
  const existing = await db.wishlistItem.findUnique({ where: key });
  if (existing) await db.wishlistItem.delete({ where: key });
  else await db.wishlistItem.create({ data: { userId: user.id, productId } });
  refresh();
  return { ok: true, saved: !existing };
}

/** Hearts tapped on this phone before signing in join the account's wishlist (nothing already there changes). */
export async function mergeSaved(input: string[]): Promise<{ ok: boolean }> {
  const user = await getCurrentUser(), parsed = ids.safeParse(input);
  if (!user || !parsed.success) return { ok: false };
  const real = await db.product.findMany({ where: { id: { in: parsed.data } }, select: { id: true } });
  if (real.length) await db.wishlistItem.createMany({ data: real.map((p) => ({ userId: user.id, productId: p.id })), skipDuplicates: true });
  refresh();
  return { ok: true };
}

export async function getSavedProducts(input: string[]): Promise<ProductCardData[]> {
  const parsed = ids.safeParse(input);
  return parsed.success ? getCardsByIds(parsed.data) : [];
}
