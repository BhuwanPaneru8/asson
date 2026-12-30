"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { OverBudgetError } from "@/lib/open-to-buy";
import { ApprovalError, decideRequest, requestPoApproval, saveRule, withdrawRequest } from "@/lib/two-person";
import { RULE_KINDS } from "@/lib/two-person-shared";

type R = { ok: true } | { ok: false; error: string; overBudget?: boolean };

async function run(fn: () => Promise<unknown>): Promise<R> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof OverBudgetError) return { ok: false, error: e.message, overBudget: true };
    if (e instanceof ApprovalError) return { ok: false, error: e.message };
    throw e;
  }
  refresh();
  return { ok: true };
}

const noteSchema = z.string().trim().max(300).optional();

export async function askPurchaseApproval(poId: string, input: { note?: string; acceptOverBudget?: boolean } = {}): Promise<R> {
  const me = await requirePermission("purchasing");
  const id = z.string().min(1).max(60).safeParse(poId), note = noteSchema.safeParse(input.note);
  if (!id.success || !note.success) return { ok: false, error: "Keep the note under 300 characters." };
  return run(() => db.$transaction((tx) => requestPoApproval(tx, me, id.data, { note: note.data, acceptOverBudget: input.acceptOverBudget === true })));
}

export async function decideApproval(requestId: string, approve: boolean, note?: string): Promise<R> {
  const me = await requirePermission("approve.spend");
  const p = z.object({ requestId: z.string().min(1).max(60), approve: z.boolean(), note: noteSchema }).safeParse({ requestId, approve, note });
  if (!p.success) return { ok: false, error: "Keep the note under 300 characters." };
  return run(() => db.$transaction((tx) => decideRequest(tx, me, p.data.requestId, p.data.approve, p.data.note)));
}

export async function withdrawApproval(requestId: string): Promise<R> {
  const me = await requirePermission("purchasing");
  return run(() => db.$transaction((tx) => withdrawRequest(tx, me, String(requestId))));
}

const ruleSchema = z.object({ kind: z.enum(RULE_KINDS as [string, ...string[]]), enabled: z.boolean(), limit: z.number().int().min(0).max(100_000_000_000) }); // paisa, up to Rs 100 crore
export async function saveApprovalRule(input: { kind: string; enabled: boolean; limit: number }): Promise<R> {
  const me = await requirePermission("team.manage"); // the owner only
  const p = ruleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Enter the limit in rupees." };
  return run(() => db.$transaction((tx) => saveRule(tx, me, p.data.kind as (typeof RULE_KINDS)[number], p.data)));
}
