import "server-only";
import type { Application, Prisma, Vacancy } from "@prisma/client";
import { db } from "./db";
import { audit, type AuditActor } from "./audit";
import { store as storeCfg } from "./config";
import { can, jobOf, type JobKey } from "./permissions";
import { ktmDate } from "./pos";
import { canActAt, scopeFor, type Scope } from "./scope";
import { addTeamMember } from "./team";
import { formatDate, formatDateTime, formatPrice } from "./utils";
import { ACTIVE_STAGES, isActive, SCORE_AREAS, STAGE_LABEL, verdict, type Score, type Stage } from "./recruitment-shared";

// Hiring, from the request for a role to the new person's staff account.
//   - managers (people) ask for a role at their location; the owner (team.manage) approves it, then it's advertised
//   - each candidate moves one stage at a time, and each step has what the Handbook asks for: an interview time,
//     two independent scorecards that pass, a trial, references and ID, an offer the owner approves
//   - hiring makes the staff account through lib/team.ts, with the vacancy's job and location
// Candidates are personal data: only people who hire at that location see them, the audit trail names them only by
// number (it can't be erased), and unsuccessful ones are erased after `store.hiring.keepDays`.

type Tx = Prisma.TransactionClient;
type Actor = NonNullable<AuditActor>;
export class HiringError extends Error {}

export const vacancyRef = (n: number) => `JOB-${n}`;
export const applicationRef = (n: number) => `APP-${n}`;
const DAY = 86_400_000;

/** Head-office vacancies (no location) are for people who work across the network. */
const inScope = (scope: Scope, storeId: string | null) => (storeId ? canActAt(scope, storeId) : scope.all);
const vacancyScope = (scope: Scope): Prisma.VacancyWhereInput => (scope.all ? {} : { storeId: { in: scope.storeIds } });

async function event(tx: Tx, applicationId: string, byName: string, message: string, stage?: Stage) {
  await tx.applicationEvent.create({ data: { applicationId, byName, message, stage: stage ?? null } });
}

async function text(tx: Tx, a: { phone: string }, template: string, body: string) {
  await tx.notification.create({ data: { channel: "SMS", template, to: a.phone, body } });
}

// ---------- vacancies ----------

export type VacancyInput = { title: string; job: string; storeId: string | null; openings: number; hours: string; payMin: number; payMax: number; description: string; mustHaves: string; reason: string; closesOn: string };

export async function requestVacancy(tx: Tx, me: Actor, d: VacancyInput, now = new Date()) {
  if (!inScope(await scopeFor(me, tx), d.storeId)) throw new HiringError("You can only ask for people at the locations you run.");
  const job = jobOf(d.job);
  if (!job || job.key === "owner") throw new HiringError("Choose a job.");
  if (d.payMin <= 0 || d.payMax < d.payMin) throw new HiringError("The pay range needs a lowest and a highest amount.");
  if (d.closesOn < ktmDate(now)) throw new HiringError("The closing date has already passed.");
  if (d.storeId && !(await tx.store.count({ where: { id: d.storeId, active: true } }))) throw new HiringError("That location isn't active.");
  const direct = can(me, "team.manage"); // the owner's own request needs nobody's approval
  const v = await tx.vacancy.create({ data: { ...d, createdById: me.id, createdByName: me.name, ...(direct ? { status: "OPEN", decidedById: me.id, decidedAt: now } : {}) } });
  await audit(tx, me, { action: "hiring.request", entity: ["Vacancy", v.id], summary: `${vacancyRef(v.number)} ${v.title}: ${direct ? "opened" : "requested"} (${v.openings} to hire, ${formatPrice(v.payMin)}–${formatPrice(v.payMax)} a month)` });
  return v;
}

export async function decideVacancy(tx: Tx, me: Actor, id: string, approve: boolean, note: string, now = new Date()) {
  if (!can(me, "team.manage")) throw new HiringError("The owner approves new roles.");
  if (!approve && note.trim().length < 3) throw new HiringError("Say why, so the manager knows.");
  const res = await tx.vacancy.updateMany({ where: { id, status: "REQUESTED" }, data: { status: approve ? "OPEN" : "DECLINED", decidedById: me.id, decidedAt: now, decisionNote: note.trim() || null } });
  if (!res.count) throw new HiringError("This request was already decided.");
  const v = await tx.vacancy.findUniqueOrThrow({ where: { id } });
  await audit(tx, me, { action: approve ? "hiring.approve" : "hiring.decline", entity: ["Vacancy", id], summary: `${vacancyRef(v.number)} ${v.title} ${approve ? "approved and advertised" : `declined: ${note.trim()}`}` });
}

export async function closeVacancy(tx: Tx, me: Actor, id: string, now = new Date()) {
  const v = await tx.vacancy.findUnique({ where: { id } });
  if (!v || !inScope(await scopeFor(me, tx), v.storeId)) throw new HiringError("Vacancy not found.");
  const res = await tx.vacancy.updateMany({ where: { id, status: "OPEN" }, data: { status: "CLOSED", closedAt: now } });
  if (!res.count) throw new HiringError("This vacancy isn't open.");
  await audit(tx, me, { action: "hiring.close", entity: ["Vacancy", id], summary: `${vacancyRef(v.number)} ${v.title} closed to new applications` });
}

// ---------- applying ----------

export type ApplicationInput = { name: string; phone: string; email: string | null; district: string | null; experience: string; why: string; knowsStaff: string | null; source: string };

/** Advertised now: approved, and the closing date hasn't passed. */
export const openNow = (now = new Date()): Prisma.VacancyWhereInput => ({ status: "OPEN", closesOn: { gte: ktmDate(now) } });

/**
 * A new application. The same phone applying twice for a job changes nothing and isn't told so: saying "you've
 * already applied" would let anyone check whether a person has.
 */
export async function apply(tx: Tx, vacancyNumber: number, d: ApplicationInput, by: Actor | null = null, now = new Date()) {
  const v = await tx.vacancy.findFirst({ where: { number: vacancyNumber, ...openNow(now) } });
  if (!v) throw new HiringError("This job is no longer open for applications.");
  if (by && !inScope(await scopeFor(by, tx), v.storeId)) throw new HiringError("This job isn't at your location.");
  const made = await tx.application.createMany({ data: [{ ...d, vacancyId: v.id, stageAt: now, createdAt: now }], skipDuplicates: true });
  if (!made.count) return null;
  const a = await tx.application.findUniqueOrThrow({ where: { vacancyId_phone: { vacancyId: v.id, phone: d.phone } } });
  await event(tx, a.id, by?.name ?? "Candidate", by ? "Application added by staff" : "Applied on the careers page", "APPLIED");
  await text(tx, a, "job.received", `${storeCfg.name}: thank you for applying for ${v.title}. We read every application and will reply by SMS either way.`);
  if (by) await audit(tx, by, { action: "hiring.application", entity: ["Application", a.id], summary: `${applicationRef(a.number)} added to ${vacancyRef(v.number)}` });
  return a;
}

// ---------- moving a candidate ----------

/** Lock the candidate's row so two managers can't move them at once, and check this person hires at that location. */
async function load(tx: Tx, me: Actor, id: string): Promise<Application & { vacancy: Vacancy }> {
  await tx.$queryRaw`SELECT "id" FROM "Application" WHERE "id" = ${id} FOR UPDATE`;
  const a = await tx.application.findUnique({ where: { id }, include: { vacancy: true } });
  if (!a || a.erasedAt || !can(me, "people") || !inScope(await scopeFor(me, tx), a.vacancy.storeId)) throw new HiringError("Candidate not found.");
  return a;
}

async function move(tx: Tx, me: Actor, a: Application & { vacancy: Vacancy }, to: Stage, message: string, data: Prisma.ApplicationUpdateInput = {}, now = new Date()) {
  await tx.application.update({ where: { id: a.id }, data: { ...data, stage: to, stageAt: now } });
  await event(tx, a.id, me.name, message, to);
  await audit(tx, me, { action: "hiring.stage", entity: ["Application", a.id], summary: `${applicationRef(a.number)} (${vacancyRef(a.vacancy.number)}): ${STAGE_LABEL[a.stage]} → ${STAGE_LABEL[to]}`, changes: { stage: [a.stage, to] } });
}

const need = (a: Application, stage: Stage) => {
  if (a.stage !== stage) throw new HiringError(`This candidate is at “${STAGE_LABEL[a.stage]}” now. Refresh and try again.`);
};

export async function shortlist(tx: Tx, me: Actor, id: string) {
  const a = await load(tx, me, id);
  need(a, "APPLIED");
  await move(tx, me, a, "SHORTLISTED", "Has the must-haves");
}

/** Book the interview, or move it to a new time. The candidate gets an SMS. */
export async function bookInterview(tx: Tx, me: Actor, id: string, d: { at: Date; place: string }, now = new Date()) {
  const a = await load(tx, me, id);
  if (a.stage !== "INTERVIEW") need(a, "SHORTLISTED");
  if (Number.isNaN(d.at.getTime()) || d.at <= now) throw new HiringError("Choose a time in the future.");
  const place = d.place.trim();
  if (place.length < 3) throw new HiringError("Say where the interview is.");
  const data = { interviewAt: d.at, interviewPlace: place };
  const when = formatDateTime(d.at);
  if (a.stage === "INTERVIEW") {
    await tx.application.update({ where: { id }, data });
    await event(tx, id, me.name, `Interview moved to ${when}, ${place}`);
  } else await move(tx, me, a, "INTERVIEW", `Interview on ${when}, ${place}`, data, now);
  await text(tx, a, "job.interview", `${storeCfg.name}: ${a.stage === "INTERVIEW" ? "your interview has moved" : "we'd like to meet you"} for ${a.vacancy.title}: ${when}, ${place}. Bring your ID and CV. Can't make it? Call ${storeCfg.supportPhone}.`);
}

export async function addScore(tx: Tx, me: Actor, id: string, s: Score & { notes: string; independent: boolean }) {
  const a = await load(tx, me, id);
  need(a, "INTERVIEW");
  if (!s.independent) throw new HiringError("Family and friends are interviewed by someone else.");
  if (SCORE_AREAS.some((x) => !Number.isInteger(s[x.key]) || s[x.key] < 1 || s[x.key] > 4)) throw new HiringError("Score every area from 1 to 4.");
  if (s.notes.trim().length < 10) throw new HiringError("Write down what they said that led to these scores.");
  const { independent: _ok, notes, ...areas } = s;
  void _ok;
  const made = await tx.interviewScore.createMany({ data: [{ ...areas, notes: notes.trim(), applicationId: id, byId: me.id, byName: me.name }], skipDuplicates: true });
  if (!made.count) throw new HiringError("You've already scored this candidate.");
  await event(tx, id, me.name, "Scorecard added");
}

export async function toTrial(tx: Tx, me: Actor, id: string) {
  const a = await load(tx, me, id);
  need(a, "INTERVIEW");
  const v = verdict(await tx.interviewScore.findMany({ where: { applicationId: id } }));
  if (!v.pass) throw new HiringError(`Can't go forward: ${v.problems.join("; ")}.`);
  await move(tx, me, a, "TRIAL", `Passed the interview (average ${v.average!.toFixed(1)})`);
}

export async function toReferences(tx: Tx, me: Actor, id: string, notes: string) {
  const a = await load(tx, me, id);
  need(a, "TRIAL");
  if (notes.trim().length < 10) throw new HiringError("Write how the practical trial went.");
  await move(tx, me, a, "REFERENCES", "Passed the practical trial", { trialNotes: notes.trim() });
}

/** References and ID done: propose an offer. The owner approves it before anyone promises anything. */
export async function proposeOffer(tx: Tx, me: Actor, id: string, d: { references: string; idChecked: boolean; pay: number; startOn: string }, now = new Date()) {
  const a = await load(tx, me, id);
  need(a, "REFERENCES");
  if (d.references.trim().length < 10) throw new HiringError("Write who you called and what they said (two references).");
  if (!d.idChecked) throw new HiringError("Check their identity documents first.");
  if (d.pay < a.vacancy.payMin || d.pay > a.vacancy.payMax) throw new HiringError(`The approved pay range is ${formatPrice(a.vacancy.payMin)} to ${formatPrice(a.vacancy.payMax)} a month.`);
  if (d.startOn < ktmDate(now)) throw new HiringError("The start date has already passed.");
  await move(tx, me, a, "OFFER", `Offer proposed: ${formatPrice(d.pay)} a month from ${formatDate(`${d.startOn}T12:00:00+05:45`)}`, { referenceNotes: d.references.trim(), idChecked: true, offerPay: d.pay, offerStartOn: d.startOn, offerById: me.id }, now);
}

export async function approveOffer(tx: Tx, me: Actor, id: string, now = new Date()) {
  if (!can(me, "team.manage")) throw new HiringError("The owner approves offers.");
  const a = await load(tx, me, id);
  need(a, "OFFER");
  if (a.offerOkAt) throw new HiringError("This offer is already approved.");
  await tx.application.update({ where: { id }, data: { offerOkAt: now, offerOkById: me.id } });
  await event(tx, id, me.name, "Offer approved: give them the written offer");
  await audit(tx, me, { action: "hiring.offer", entity: ["Application", id], summary: `Offer to ${applicationRef(a.number)} for ${vacancyRef(a.vacancy.number)} approved`, changes: { startOn: a.offerStartOn } });
}

/** They accepted: make their staff account (job and location from the vacancy) and return the sign-in link's token. */
export async function hire(tx: Tx, me: Actor, id: string, emailInput: string, now = new Date()) {
  if (!can(me, "team.manage")) throw new HiringError("The owner adds people to the team.");
  const a = await load(tx, me, id);
  need(a, "OFFER");
  if (!a.offerOkAt) throw new HiringError("Approve the offer first.");
  const email = emailInput.trim() || a.email;
  if (!email) throw new HiringError("They need an email address to sign in with.");
  // one hire at a time per vacancy, so two people can't both get the last opening
  await tx.$queryRaw`SELECT "id" FROM "Vacancy" WHERE "id" = ${a.vacancyId} FOR UPDATE`;
  const hired = await tx.application.count({ where: { vacancyId: a.vacancyId, stage: "HIRED" } });
  if (hired >= a.vacancy.openings) throw new HiringError("Every opening for this job is already filled.");
  const member = await addTeamMember(tx, me, { name: a.name, email, phone: a.phone, job: a.vacancy.job as JobKey, storeIds: a.vacancy.storeId ? [a.vacancy.storeId] : [], all: !a.vacancy.storeId });
  await move(tx, me, a, "HIRED", "Accepted the offer and joined the team", { hiredUserId: member.userId, email }, now);
  if (hired + 1 >= a.vacancy.openings) await tx.vacancy.updateMany({ where: { id: a.vacancyId, status: "OPEN" }, data: { status: "CLOSED", closedAt: now } });
  return { ...member, filled: hired + 1 >= a.vacancy.openings };
}

export async function reject(tx: Tx, me: Actor, id: string, reason: string, now = new Date()) {
  const a = await load(tx, me, id);
  if (!isActive(a.stage)) throw new HiringError("This application is already finished.");
  if (reason.trim().length < 3) throw new HiringError("Choose a reason.");
  await move(tx, me, a, "REJECTED", reason.trim(), { closeReason: reason.trim() }, now);
  await text(tx, a, "job.unsuccessful", `${storeCfg.name}: thank you for your interest in ${a.vacancy.title}. We won't be going further this time, and we wish you well. New jobs are always on our careers page.`);
}

export async function withdraw(tx: Tx, me: Actor, id: string, reason: string, now = new Date()) {
  const a = await load(tx, me, id);
  if (!isActive(a.stage)) throw new HiringError("This application is already finished.");
  await move(tx, me, a, "WITHDRAWN", reason.trim() || "The candidate withdrew", { closeReason: reason.trim() || null }, now);
}

/** Still waiting to hear, and not promised a job. */
const unanswered = (vacancyId: string): Prisma.ApplicationWhereInput => ({ vacancyId, stage: { in: [...ACTIVE_STAGES] }, erasedAt: null, offerOkAt: null });

/** The job is filled: reply to the next 50 people still waiting. The action repeats it until nobody is left. */
export async function rejectRemaining(tx: Tx, me: Actor, vacancyId: string) {
  const v = await tx.vacancy.findUnique({ where: { id: vacancyId } });
  if (!v || !inScope(await scopeFor(me, tx), v.storeId)) throw new HiringError("Vacancy not found.");
  if (v.status !== "CLOSED") throw new HiringError("Close the vacancy first.");
  const rest = await tx.application.findMany({ where: unanswered(vacancyId), select: { id: true }, orderBy: { id: "asc" }, take: 50 });
  for (const r of rest) await reject(tx, me, r.id, "The job was filled by someone else");
  return rest.length;
}

export async function addNote(tx: Tx, me: Actor, id: string, note: string) {
  await load(tx, me, id);
  if (note.trim().length < 2) throw new HiringError("Write something.");
  await event(tx, id, me.name, note.trim());
}

// ---------- reading ----------

export async function vacancyBoard(me: Actor, now = new Date()) {
  const scope = await scopeFor(me);
  const vacancies = await db.vacancy.findMany({ where: vacancyScope(scope), include: { store: { select: { name: true } } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 100 });
  const counts = await db.application.groupBy({ by: ["vacancyId", "stage"], where: { vacancyId: { in: vacancies.map((v) => v.id) } }, _count: { _all: true } });
  const today = ktmDate(now);
  return vacancies.map((v) => {
    const of = (stages: readonly Stage[]) => counts.filter((c) => c.vacancyId === v.id && stages.includes(c.stage)).reduce((s, c) => s + c._count._all, 0);
    return { ...v, expired: v.status === "OPEN" && v.closesOn < today, waiting: of(["APPLIED"]), active: of(ACTIVE_STAGES), hired: of(["HIRED"]) };
  });
}

export const PAGE = 50;
export async function vacancyDetail(me: Actor, number: number, f: { stage?: Stage; page?: number } = {}) {
  const scope = await scopeFor(me);
  const v = await db.vacancy.findFirst({ where: { number, ...vacancyScope(scope) }, include: { store: { select: { name: true } } } });
  if (!v) return null;
  const counts = Object.fromEntries((await db.application.groupBy({ by: ["stage"], where: { vacancyId: v.id }, _count: { _all: true } })).map((c) => [c.stage, c._count._all])) as Partial<Record<Stage, number>>;
  const rows = await db.application.findMany({
    where: { vacancyId: v.id, stage: f.stage ?? { in: [...ACTIVE_STAGES] } },
    // oldest first: whoever has waited longest is answered first
    orderBy: [{ stageAt: "asc" }], skip: ((f.page ?? 1) - 1) * PAGE, take: PAGE,
    select: { id: true, number: true, name: true, district: true, stage: true, stageAt: true, source: true, knowsStaff: true, interviewAt: true, offerOkAt: true, erasedAt: true },
  });
  const total = f.stage ? counts[f.stage] ?? 0 : ACTIVE_STAGES.reduce((s, x) => s + (counts[x] ?? 0), 0);
  return { vacancy: v, counts, rows, total, unanswered: await db.application.count({ where: unanswered(v.id) }), pages: Math.max(1, Math.ceil(total / PAGE)) };
}

/** One candidate. An interviewer sees the others' scores only after giving their own, so scores stay independent. */
export async function candidate(me: Actor, number: number) {
  const scope = await scopeFor(me);
  const a = await db.application.findFirst({ where: { number, vacancy: vacancyScope(scope) }, include: { vacancy: { include: { store: { select: { name: true, address: true } } } }, scores: { orderBy: { createdAt: "asc" } }, events: { orderBy: { createdAt: "desc" }, take: 100 } } });
  if (!a) return null;
  const mine = a.scores.some((s) => s.byId === me.id);
  const hidden = a.stage === "INTERVIEW" && !mine;
  return { ...a, scores: hidden ? [] : a.scores, scoreCount: a.scores.length, scoresHidden: hidden && a.scores.length > 0, iScored: mine, verdict: hidden ? null : verdict(a.scores) };
}

/** What's waiting on this person: for the dashboard's Needs attention. */
export async function hiringToDo(me: { id: string; role: string; permissions?: Actor["permissions"] }, scope: Scope, now = new Date()) {
  const owner = can(me, "team.manage");
  const [stale, requests, offers] = await Promise.all([
    db.application.count({ where: { stage: "APPLIED", stageAt: { lt: new Date(now.getTime() - storeCfg.hiring.replyDays * DAY) }, vacancy: vacancyScope(scope) } }),
    owner ? db.vacancy.count({ where: { status: "REQUESTED" } }) : 0,
    owner ? db.application.count({ where: { stage: "OFFER", offerOkAt: null } }) : 0,
  ]);
  return { stale, requests, offers };
}

// ---------- the careers page ----------

const publicFields = { number: true, title: true, openings: true, hours: true, payMin: true, payMax: true, description: true, mustHaves: true, closesOn: true, createdAt: true, store: { select: { name: true, address: true, district: true } } } satisfies Prisma.VacancySelect;
export const openVacancies = (now = new Date()) => db.vacancy.findMany({ where: openNow(now), select: publicFields, orderBy: { createdAt: "desc" }, take: 100 });
export const openVacancy = (number: number, now = new Date()) => db.vacancy.findFirst({ where: { number, ...openNow(now) }, select: publicFields });

// ---------- daily job ----------

/** Close vacancies past their closing date, and erase unsuccessful candidates' details once they've been kept long enough. */
export async function tidyRecruitment(now = new Date()) {
  const closed = await db.vacancy.updateMany({ where: { status: "OPEN", closesOn: { lt: ktmDate(now) } }, data: { status: "CLOSED", closedAt: now } });
  const before = new Date(now.getTime() - storeCfg.hiring.keepDays * DAY);
  const due = await db.application.findMany({
    where: {
      erasedAt: null,
      OR: [
        { stage: { in: ["REJECTED", "WITHDRAWN"] }, stageAt: { lt: before } },
        // nobody ever decided: the job has been closed that long, so the details go too
        { stage: { in: [...ACTIVE_STAGES] }, stageAt: { lt: before }, vacancy: { closedAt: { lt: before } } },
      ],
    },
    select: { id: true, phone: true }, take: 500,
  });
  for (const a of due) {
    await db.$transaction(async (tx) => {
      await tx.applicationEvent.deleteMany({ where: { applicationId: a.id } });
      await tx.interviewScore.deleteMany({ where: { applicationId: a.id } });
      await tx.notification.deleteMany({ where: { to: a.phone, template: { startsWith: "job." }, createdAt: { lt: before } } });
      await tx.application.update({
        where: { id: a.id },
        data: { erasedAt: now, name: "Details erased", phone: `erased-${a.id}`, email: null, district: null, experience: "", why: "", knowsStaff: null, interviewPlace: null, trialNotes: null, referenceNotes: null, closeReason: null, offerPay: null },
      });
    });
  }
  return { closed: closed.count, erased: due.length };
}
