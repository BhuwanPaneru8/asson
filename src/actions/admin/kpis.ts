"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAnyPermission } from "@/lib/auth";
import { reportError } from "@/lib/errors";
import { KpiError, setKpiTarget } from "@/lib/kpis";
import { kpiByKey, parseTarget } from "@/lib/kpis-shared";

/** Owner only. The number comes as typed ("95" for 95%); null goes back to the standard target. */
export async function setKpiTargetAction(key: string, typed: number | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireAnyPermission("insights", "finance", "ops.manage");
  if (me.role !== "ADMIN") return { ok: false, error: "Only the owner can change a target." };
  const p = z.object({ key: z.string().max(40), typed: z.number().nullable() }).safeParse({ key, typed });
  const k = p.success ? kpiByKey(p.data.key) : undefined;
  if (!p.success || !k) return { ok: false, error: "Check the target." };
  const target = p.data.typed === null ? null : parseTarget(k, p.data.typed);
  if (p.data.typed !== null && target === null) return { ok: false, error: k.format === "rating" ? "A rating target is between 1 and 5." : k.format === "count" ? "Enter a whole number." : "Enter a percentage, for example 95." };
  try {
    await db.$transaction((tx) => setKpiTarget(tx, me, k.key, target));
  } catch (e) {
    if (e instanceof KpiError) return { ok: false, error: e.message };
    void reportError("setKpiTarget", e);
    return { ok: false, error: "Couldn't save that. Nothing changed — please try again." };
  }
  refresh();
  return { ok: true };
}
