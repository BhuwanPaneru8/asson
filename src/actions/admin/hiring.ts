"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { DISTRICTS } from "@/lib/config";
import { reportErrorSoon } from "@/lib/errors";
import { dispatchNotifications } from "@/lib/notifications";
import { HOURS_LABEL, SOURCES } from "@/lib/recruitment-shared";
import { addNote, addScore, apply, approveOffer, bookInterview, closeVacancy, decideVacancy, hire, HiringError, proposeOffer, reject, rejectRemaining, requestVacancy, shortlist, toReferences, toTrial, withdraw } from "@/lib/recruitment";
import { TeamError } from "@/lib/team";
import { fieldErrors, phoneSchema } from "@/lib/validators";

type Fail = { ok: false; error: string; fieldErrors?: Record<string, string> };
type R<T = object> = ({ ok: true } & T) | Fail;
type Me = Awaited<ReturnType<typeof requirePermission>>;

/** Check the person, validate, run in one transaction, and turn a broken hiring rule into a sentence. */
async function run<S extends z.ZodType, T extends object>(schema: S, input: unknown, work: (tx: Prisma.TransactionClient, me: Me, d: z.output<S>) => Promise<T | void>): Promise<R<T>> {
  const me = await requirePermission("people");
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details.", fieldErrors: fieldErrors(p.error) };
  let out: T | void;
  try {
    out = await db.$transaction((tx) => work(tx, me, p.data));
  } catch (e) {
    if (e instanceof HiringError || e instanceof TeamError) return { ok: false, error: e.message };
    throw e;
  }
  after(() => dispatchNotifications().catch(reportErrorSoon("dispatchNotifications")));
  refresh();
  return { ok: true, ...((out ?? {}) as T) };
}

const id = z.string().min(1).max(40);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").refine((d) => !Number.isNaN(Date.parse(d)), "Choose a date");
const rupees = z.number().int("Whole rupees only").min(1, "Enter the pay").max(10_000_000).transform((r) => r * 100);

const vacancySchema = z.object({
  title: z.string().trim().min(3, "Name the role").max(100),
  job: z.string().max(40),
  storeId: z.string().max(40).nullable(),
  openings: z.number().int().min(1, "At least one person").max(200),
  hours: z.string().refine((h) => h in HOURS_LABEL, "Choose the hours"),
  payMin: rupees, payMax: rupees,
  description: z.string().trim().min(20, "Say what they'll do (at least 20 characters)").max(4000),
  mustHaves: z.string().trim().min(5, "List the must-haves").max(2000),
  reason: z.string().trim().min(5, "Say why the role is needed").max(1000),
  closesOn: day,
});
export async function requestVacancyAction(input: z.input<typeof vacancySchema>) {
  return run(vacancySchema, input, async (tx, me, d) => ({ number: (await requestVacancy(tx, me, d)).number }));
}
export async function decideVacancyAction(vacancyId: string, approve: boolean, note: string) {
  return run(z.object({ vacancyId: id, approve: z.boolean(), note: z.string().max(500) }), { vacancyId, approve, note }, (tx, me, d) => decideVacancy(tx, me, d.vacancyId, d.approve, d.note));
}
export async function closeVacancyAction(vacancyId: string) { return run(id, vacancyId, (tx, me, d) => closeVacancy(tx, me, d)); }
/** In batches of 50, each its own transaction, so a job with hundreds of applicants never holds one long lock. */
export async function rejectRemainingAction(vacancyId: string): Promise<R<{ told: number }>> {
  let told = 0;
  for (;;) {
    const r = await run(id, vacancyId, async (tx, me, d) => ({ n: await rejectRemaining(tx, me, d) }));
    if (!r.ok) return r;
    told += r.n;
    if (r.n < 50) return { ok: true, told };
  }
}

const candidateSchema = z.object({
  vacancy: z.number().int().min(1), name: z.string().trim().min(2, "Enter their full name").max(80), phone: phoneSchema,
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Invalid email").max(120)]),
  district: z.union([z.literal(""), z.string().refine((d) => DISTRICTS.includes(d), "Choose the district")]),
  experience: z.string().trim().min(5, "Write their experience").max(3000), why: z.string().trim().max(2000), knowsStaff: z.string().trim().max(200), source: z.enum(SOURCES),
});
/** Someone who walked in, called or was referred. */
export async function addCandidateAction(input: z.input<typeof candidateSchema>) {
  return run(candidateSchema, input, async (tx, me, { vacancy, ...d }) => {
    const a = await apply(tx, vacancy, { ...d, email: d.email || null, district: d.district || null, knowsStaff: d.knowsStaff || null }, me);
    if (!a) throw new HiringError("Someone with this mobile number has already applied for this job.");
    return { number: a.number };
  });
}

export async function shortlistAction(appId: string) { return run(id, appId, (tx, me, d) => shortlist(tx, me, d)); }
export async function bookInterviewAction(input: { id: string; at: string; place: string }) {
  return run(z.object({ id, at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose the date and time"), place: z.string().max(200) }), input,
    (tx, me, d) => bookInterview(tx, me, d.id, { at: new Date(`${d.at}:00+05:45`), place: d.place })); // the form is Nepal time wherever it's opened
}
const mark = z.number().int().min(1, "Score every area from 1 to 4").max(4);
const scoreSchema = z.object({ id, honesty: mark, customer: mark, accuracy: mark, skills: mark, attitude: mark, notes: z.string().max(3000), independent: z.boolean() });
export async function addScoreAction(input: z.input<typeof scoreSchema>) { return run(scoreSchema, input, (tx, me, { id: appId, ...s }) => addScore(tx, me, appId, s)); }
export async function toTrialAction(appId: string) { return run(id, appId, (tx, me, d) => toTrial(tx, me, d)); }
export async function toReferencesAction(appId: string, notes: string) { return run(z.object({ id, notes: z.string().max(3000) }), { id: appId, notes }, (tx, me, d) => toReferences(tx, me, d.id, d.notes)); }
const offerSchema = z.object({ id, references: z.string().max(3000), idChecked: z.boolean(), pay: rupees, startOn: day });
export async function proposeOfferAction(input: z.input<typeof offerSchema>) { return run(offerSchema, input, (tx, me, { id: appId, ...d }) => proposeOffer(tx, me, appId, d)); }
export async function approveOfferAction(appId: string) { return run(id, appId, (tx, me, d) => approveOffer(tx, me, d)); }
export async function hireAction(appId: string, email: string) {
  return run(z.object({ id, email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")]) }), { id: appId, email }, async (tx, me, d) => {
    const r = await hire(tx, me, d.id, d.email);
    return { link: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/invite/${r.token}`, filled: r.filled };
  });
}
const reasonSchema = z.object({ id, reason: z.string().max(500) });
export async function rejectAction(appId: string, reason: string) { return run(reasonSchema, { id: appId, reason }, (tx, me, d) => reject(tx, me, d.id, d.reason)); }
export async function withdrawAction(appId: string, reason: string) { return run(reasonSchema, { id: appId, reason }, (tx, me, d) => withdraw(tx, me, d.id, d.reason)); }
export async function addNoteAction(appId: string, note: string) { return run(z.object({ id, note: z.string().max(2000) }), { id: appId, note }, (tx, me, d) => addNote(tx, me, d.id, d.note)); }
