"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { reportError } from "@/lib/errors";
import { AllocationError, draftAllocation } from "@/lib/allocation";
import { BuyingError, saveBuyingBudgets, saveSeason, suggestBuyingBudgets } from "@/lib/open-to-buy";
import { ScopeError } from "@/lib/scope";
import { TransferError } from "@/lib/transfers";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function run<T extends object>(where: string, fn: () => Promise<T>): Promise<R<T>> {
  try {
    const r = await fn();
    refresh();
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof BuyingError || e instanceof AllocationError || e instanceof TransferError || e instanceof ScopeError) return { ok: false, error: e.message };
    void reportError(where, e);
    return { ok: false, error: "Couldn't save that. Nothing changed — please try again." };
  }
}

const seasonSchema = z.object({ id: z.string().optional(), name: z.string().trim().min(2, "Give the season a name.").max(60), startsOn: z.string().max(10), endsOn: z.string().max(10) });

export async function saveSeasonAction(input: z.input<typeof seasonSchema>): Promise<R<{ id: string }>> {
  const me = await requirePermission("purchasing");
  const p = seasonSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return run("saveSeason", async () => ({ id: (await db.$transaction((tx) => saveSeason(tx, me, p.data))).id }));
}

const budgetSchema = z.object({ seasonId: z.string(), rows: z.array(z.object({ categoryId: z.string(), rupees: z.number().min(0).max(100_000_000_000).nullable() })).min(1).max(500) });

/** Amounts come in rupees as typed (null = no budget) and are stored as paisa. */
export async function saveBuyingBudgetsAction(input: z.input<typeof budgetSchema>): Promise<R<{ changed: number }>> {
  const me = await requirePermission("purchasing");
  const p = budgetSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the amounts." };
  return run("saveBuyingBudgets", async () => ({ changed: await db.$transaction((tx) => saveBuyingBudgets(tx, me, p.data.seasonId, p.data.rows.map((r) => ({ categoryId: r.categoryId, amount: r.rupees === null ? null : Math.round(r.rupees * 100) })))) }));
}

/** Last year's cost of sales in the same dates plus an uplift, in rupees. Nothing is saved. */
export async function suggestBuyingBudgetsAction(seasonId: string, upliftPercent: number): Promise<R<{ rows: { categoryId: string; rupees: number }[] }>> {
  await requirePermission("purchasing");
  const p = z.object({ seasonId: z.string(), up: z.number().min(-90).max(500) }).safeParse({ seasonId, up: upliftPercent });
  if (!p.success) return { ok: false, error: "The uplift is a percentage from −90 to 500." };
  const season = await db.buyingSeason.findUnique({ where: { id: p.data.seasonId } });
  if (!season) return { ok: false, error: "Season not found." };
  return { ok: true, rows: (await suggestBuyingBudgets(season, p.data.up)).map((r) => ({ categoryId: r.categoryId, rupees: r.amount / 100 })) };
}

const allocationSchema = z.object({
  productId: z.string(), warehouseId: z.string(), stamp: z.string().max(60),
  lines: z.array(z.object({ storeId: z.string(), variantId: z.string(), quantity: z.number().int().min(0).max(100_000) })).max(20_000),
});

/** Draft the transfers of a first allocation (checked again on the server against live stock). */
export async function draftAllocationAction(input: z.input<typeof allocationSchema>): Promise<R<{ drafted: string[]; units: number }>> {
  const me = await requirePermission("purchasing");
  if (!can(me, "transfers")) return { ok: false, error: "Drafting transfers needs the Transfers permission. Ask the owner to add it in Team & access." };
  const p = allocationSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Units must be whole numbers." };
  return run("draftAllocation", () => db.$transaction((tx) => draftAllocation(tx, me, p.data), { timeout: 30_000 }));
}
