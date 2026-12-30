"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { addCustomerNote, CustomerDataError, eraseCustomer } from "@/lib/customer-data";
import { db } from "@/lib/db";
import { reportError } from "@/lib/errors";

type R = { ok: true } | { ok: false; error: string };

async function run(where: string, f: () => Promise<void>): Promise<R> {
  try { await f(); } catch (e) {
    if (e instanceof CustomerDataError) return { ok: false, error: e.message };
    void reportError(where, e);
    return { ok: false, error: "Couldn't save that. Nothing changed — please try again." };
  }
  refresh();
  return { ok: true };
}

const note = z.object({ id: z.string().min(1).max(40), body: z.string().trim().min(3, "Write the note first.").max(500, "Keep it under 500 characters.") });
export async function saveCustomerNote(input: z.input<typeof note>): Promise<R> {
  const me = await requirePermission("customers");
  const p = note.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return run("saveCustomerNote", () => db.$transaction((tx) => addCustomerNote(tx, me, p.data.id, p.data.body)));
}

const erase = z.object({ id: z.string().min(1).max(40), confirm: z.literal("DELETE", { error: "Type DELETE to confirm." }), asked: z.string().trim().min(3, "Say how they asked, and how you checked it was them.").max(200) });
/** The customer asked us to delete their account. Owner only; can't be undone. */
export async function eraseCustomerAccount(input: { id: string; confirm: string; asked: string }): Promise<R> {
  const me = await requirePermission("team.manage");
  const p = erase.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return run("eraseCustomerAccount", () => db.$transaction((tx) => eraseCustomer(tx, me, p.data.id, `asked: ${p.data.asked}`)));
}
