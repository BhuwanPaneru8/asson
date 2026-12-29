import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { attention } from "@/lib/attention";
import { scopeFor } from "@/lib/scope";
import { applyForJob } from "@/actions/careers";
import { decideVacancyAction, hireAction, rejectRemainingAction, requestVacancyAction } from "@/actions/admin/hiring";
import { addScore, apply, approveOffer, bookInterview, candidate, closeVacancy, hire, openVacancies, proposeOffer, reject, requestVacancy, shortlist, tidyRecruitment, toReferences, toTrial, vacancyDetail } from "@/lib/recruitment";
import { ktmDate } from "@/lib/pos";
import { actAs, makeLocation, makeUser, resetDb } from "../support/db";

type U = Awaited<ReturnType<typeof makeUser>>;
type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const tx = <T,>(f: (t: Tx) => Promise<T>) => db.$transaction(f);
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY);
const good = { honesty: 4, customer: 3, accuracy: 3, skills: 3, attitude: 4, notes: "Gave a clear example of owning a mistake.", independent: true };

describe("recruitment", () => {
  let owner: U, manager: U, second: U, elsewhere: U, ktm: string, pkr: string;
  beforeEach(async () => {
    await resetDb();
    ktm = (await makeLocation({ code: "KTM" })).id;
    pkr = (await makeLocation({ code: "PKR" })).id;
    owner = await makeUser("ADMIN");
    manager = await makeUser("MANAGER", { locations: [ktm] });
    second = await makeUser("MANAGER", { locations: [ktm] });
    elsewhere = await makeUser("MANAGER", { locations: [pkr] });
  });
  const role = (over = {}) => ({ title: "Sales associate", job: "cashier", storeId: ktm as string | null, openings: 1, hours: "FULL_TIME", payMin: 20_000_00, payMax: 25_000_00, description: "Help customers and run the till.", mustHaves: "Friendly", reason: "Festival rush", closesOn: ktmDate(inDays(14)), ...over });
  const person = (phone: string, over = {}) => ({ name: "Sita Rai", phone, email: "sita@example.test", district: "Kathmandu", experience: "Two years at a shop", why: "I like clothes", knowsStaff: null, source: "WEBSITE", ...over });
  const open = (over = {}) => tx((t) => requestVacancy(t, owner, role(over)));
  const applied = async (number: number, phone: string, over = {}) => (await tx((t) => apply(t, number, person(phone, over))))!;
  const todo = async (u: U) => (await attention(u, await scopeFor(u))).map((i) => i.text);
  /** Take someone all the way to an approved offer. */
  const toOffer = async (id: string) => {
    await tx((t) => shortlist(t, manager, id));
    await tx((t) => bookInterview(t, manager, id, { at: inDays(2), place: "KTM shop" }));
    await tx((t) => addScore(t, manager, id, good));
    await tx((t) => addScore(t, second, id, good));
    await tx((t) => toTrial(t, manager, id));
    await tx((t) => toReferences(t, manager, id, "Served three customers well"));
    await tx((t) => proposeOffer(t, manager, id, { references: "Both past managers recommend", idChecked: true, pay: 22_000_00, startOn: ktmDate(inDays(10)) }));
    await tx((t) => approveOffer(t, owner, id));
  };

  it("a manager's request is advertised only after the owner approves it", async () => {
    actAs(manager);
    const input = { ...role(), payMin: 20_000, payMax: 25_000 };
    const r = await requestVacancyAction(input);
    expect(r.ok).toBe(true);
    expect((await requestVacancyAction({ ...input, storeId: pkr })).ok).toBe(false); // not their shop
    expect((await requestVacancyAction({ ...input, storeId: null })).ok).toBe(false); // head office
    expect(await openVacancies()).toHaveLength(0);
    const v = await db.vacancy.findFirstOrThrow();
    expect(v).toMatchObject({ status: "REQUESTED", payMin: 20_000_00 });
    expect(await decideVacancyAction(v.id, true, "")).toMatchObject({ ok: false });
    expect((await todo(owner)).includes("1 new role to approve")).toBe(true);
    actAs(owner);
    expect((await decideVacancyAction(v.id, true, "")).ok).toBe(true);
    expect(await openVacancies()).toHaveLength(1);
    expect((await decideVacancyAction(v.id, false, "changed my mind")).ok).toBe(false); // decided once
  });

  it("applying: saved once per phone, bots and closed jobs store nothing", async () => {
    const v = await open();
    const form = { vacancy: v.number, name: "Hari Thapa", phone: "9812345678", email: "", district: "Kaski", experience: "Three years in a clothing shop", why: "I want to grow with Asson", knowsStaff: "", website: "" };
    expect(await applyForJob({ ...form, website: "http://spam" })).toEqual({ ok: true });
    expect(await db.application.count()).toBe(0);
    expect(await applyForJob(form)).toEqual({ ok: true });
    expect(await applyForJob(form)).toEqual({ ok: true }); // no hint that they've applied before
    expect(await db.application.count()).toBe(1);
    expect(await db.notification.count({ where: { template: "job.received" } })).toBe(1);
    expect(await applyForJob({ ...form, phone: "9812345679", experience: "short" })).toMatchObject({ ok: false, fieldErrors: { experience: expect.any(String) } });
    await tx((t) => closeVacancy(t, owner, v.id));
    expect(await applyForJob({ ...form, phone: "9812345670" })).toMatchObject({ ok: false });
  });

  it("every step needs the one before; the hire gets a staff account with the job's role and shop", async () => {
    const v = await open();
    const a = await applied(v.number, "9800000001");
    await expect(tx((t) => bookInterview(t, manager, a.id, { at: inDays(1), place: "Shop" }))).rejects.toThrow(/“Applied” now/);
    await tx((t) => shortlist(t, manager, a.id));
    await tx((t) => bookInterview(t, manager, a.id, { at: inDays(1), place: "KTM shop" }));
    await expect(tx((t) => addScore(t, manager, a.id, { ...good, independent: false }))).rejects.toThrow(/Family/);
    await tx((t) => addScore(t, manager, a.id, good));
    await expect(tx((t) => addScore(t, manager, a.id, good))).rejects.toThrow(/already scored/);
    await expect(tx((t) => toTrial(t, manager, a.id))).rejects.toThrow(/1 more scorecard/);
    // the second interviewer can't see the first one's scores until theirs is in
    expect(await candidate(second, a.number)).toMatchObject({ scores: [], scoresHidden: true, scoreCount: 1, verdict: null });
    await tx((t) => addScore(t, second, a.id, good));
    expect((await candidate(second, a.number))!.scores).toHaveLength(2);
    await tx((t) => toTrial(t, manager, a.id));
    await tx((t) => toReferences(t, manager, a.id, "Folded and served well"));
    const offer = { references: "Two managers recommend", idChecked: true, pay: 22_000_00, startOn: ktmDate(inDays(9)) };
    await expect(tx((t) => proposeOffer(t, manager, a.id, { ...offer, idChecked: false }))).rejects.toThrow(/identity/);
    await expect(tx((t) => proposeOffer(t, manager, a.id, { ...offer, pay: 40_000_00 }))).rejects.toThrow(/approved pay range/);
    await tx((t) => proposeOffer(t, manager, a.id, offer));
    await expect(tx((t) => approveOffer(t, manager, a.id))).rejects.toThrow(/owner/);
    await expect(tx((t) => hire(t, owner, a.id, ""))).rejects.toThrow(/Approve the offer/);
    await tx((t) => approveOffer(t, owner, a.id));
    actAs(owner);
    const r = await hireAction(a.id, "");
    expect(r).toMatchObject({ ok: true, link: expect.stringContaining("/invite/"), filled: true });
    const u = await db.user.findUniqueOrThrow({ where: { email: "sita@example.test" }, include: { locations: true } });
    expect(u).toMatchObject({ job: "cashier", role: "CASHIER", allLocations: false });
    expect(u.locations.map((l) => l.storeId)).toEqual([ktm]);
    expect(await db.vacancy.findUniqueOrThrow({ where: { id: v.id } })).toMatchObject({ status: "CLOSED" }); // filled
  });

  it("two people can't both get the last opening", async () => {
    const v = await open();
    const a = await applied(v.number, "9800000001"), b = await applied(v.number, "9800000002", { email: "b@example.test" });
    await toOffer(a.id);
    await toOffer(b.id);
    const r = await Promise.allSettled([tx((t) => hire(t, owner, a.id, "")), tx((t) => hire(t, owner, b.id, ""))]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.application.count({ where: { stage: "HIRED" } })).toBe(1);
  });

  it("other shops' managers can't see or move candidates", async () => {
    const v = await open();
    const a = await applied(v.number, "9800000001");
    expect(await vacancyDetail(elsewhere, v.number)).toBeNull();
    expect(await candidate(elsewhere, a.number)).toBeNull();
    await expect(tx((t) => shortlist(t, elsewhere, a.id))).rejects.toThrow(/not found/);
    const cashier = await makeUser("CASHIER", { locations: [ktm] });
    await expect(tx((t) => shortlist(t, cashier, a.id))).rejects.toThrow(/not found/);
  });

  it("tells everyone still waiting that the job is filled, however many, but not someone with an approved offer", async () => {
    const v = await open();
    const promised = await applied(v.number, "9700000000");
    await toOffer(promised.id);
    await db.application.createMany({ data: Array.from({ length: 70 }, (_, i) => ({ ...person(`98${String(i).padStart(8, "0")}`), vacancyId: v.id })) });
    await tx((t) => closeVacancy(t, owner, v.id));
    actAs(manager);
    expect(await rejectRemainingAction(v.id)).toEqual({ ok: true, told: 70 });
    expect(await db.notification.count({ where: { template: "job.unsuccessful" } })).toBe(70);
    expect(await db.application.findUniqueOrThrow({ where: { id: promised.id } })).toMatchObject({ stage: "OFFER" });
  });

  it("closes jobs past their date and erases unsuccessful candidates, leaving no name behind", async () => {
    const v = await open();
    const old = await applied(v.number, "9800000001"), recent = await applied(v.number, "9800000002", { name: "Recent Person" });
    await tx((t) => reject(t, manager, old.id, "Doesn't have the must-haves"));
    await tx((t) => reject(t, manager, recent.id, "Doesn't have the must-haves"));
    const long = inDays(-181);
    await db.application.update({ where: { id: old.id }, data: { stageAt: long } });
    await db.notification.updateMany({ where: { to: "9800000001" }, data: { createdAt: long } });
    await db.vacancy.update({ where: { id: v.id }, data: { closesOn: ktmDate(inDays(-1)) } });
    expect(await tidyRecruitment()).toEqual({ closed: 1, erased: 1 });
    expect(await db.application.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ name: "Details erased", email: null, experience: "", phone: `erased-${old.id}` });
    expect(await db.notification.count({ where: { to: "9800000001" } })).toBe(0);
    expect(await db.applicationEvent.count({ where: { applicationId: old.id } })).toBe(0);
    expect(await db.application.findUniqueOrThrow({ where: { id: recent.id } })).toMatchObject({ name: "Recent Person" });
    expect(JSON.stringify(await db.auditLog.findMany())).not.toMatch(/Sita|9800000001/);
    expect(await tidyRecruitment()).toEqual({ closed: 0, erased: 0 }); // safe to run twice
  });

  it("applications waiting too long show on Needs attention, only for that shop's managers", async () => {
    const v = await open();
    const a = await applied(v.number, "9800000001");
    await db.application.update({ where: { id: a.id }, data: { stageAt: inDays(-4) } });
    expect((await todo(manager)).some((x) => x.startsWith("1 job application"))).toBe(true);
    expect((await todo(elsewhere)).some((x) => x.includes("job application"))).toBe(false);
  });
});
