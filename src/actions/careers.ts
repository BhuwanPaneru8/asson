"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/client-ip";
import { DISTRICTS } from "@/lib/config";
import { reportError, reportErrorSoon } from "@/lib/errors";
import { localiseResult } from "@/lib/i18n/server";
import { dispatchNotifications } from "@/lib/notifications";
import { withinLimit } from "@/lib/rate-limit";
import { apply, HiringError } from "@/lib/recruitment";
import { fieldErrors, phoneSchema } from "@/lib/validators";

// The careers page's form: no sign-in. Messages are English sentences from the dictionary (localiseResult).

type R = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const schema = z.object({
  vacancy: z.number().int().min(1).max(2_000_000_000),
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  phone: phoneSchema,
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(120)]),
  district: z.string().refine((d) => DISTRICTS.includes(d), "Choose your district."),
  experience: z.string().trim().min(20, "Tell us a little more about your experience (at least 20 characters).").max(3000),
  why: z.string().trim().min(10, "Tell us why you'd like to work here (at least 10 characters).").max(2000),
  knowsStaff: z.string().trim().max(200),
  website: z.string().max(500), // honeypot: people never see it, bots fill it
});

async function applyImpl(input: z.input<typeof schema>): Promise<R> {
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Couldn't send your application. Nothing was saved. Please try again.", fieldErrors: fieldErrors(p.error) };
  const { vacancy, website, email, knowsStaff, ...d } = p.data;
  if (website) return { ok: true }; // pretend it worked; store nothing
  const ip = clientIp(await headers());
  // a shared connection (a campus, a cyber café) may send several; a script may not
  if (!(await withinLimit(`jobs:ip:${ip}`, 10, 60 * 60_000)) || !(await withinLimit(`jobs:phone:${d.phone}`, 5, 60 * 60_000))) return { ok: false, error: "Too many applications from here. Please try again in an hour." };
  try {
    await db.$transaction((tx) => apply(tx, vacancy, { ...d, email: email || null, knowsStaff: knowsStaff || null, source: "WEBSITE" }));
  } catch (e) {
    if (e instanceof HiringError) return { ok: false, error: e.message };
    after(() => reportError("careers.apply", e));
    return { ok: false, error: "Couldn't send your application. Nothing was saved. Please try again." };
  }
  after(() => dispatchNotifications().catch(reportErrorSoon("dispatchNotifications")));
  return { ok: true };
}

export async function applyForJob(input: z.input<typeof schema>) { return localiseResult(await applyImpl(input)); }
