/** Two open jobs with people at the early stages, so the careers page and Admin → Hiring have something to show. */
import type { PrismaClient } from "@prisma/client";
import type { Person, Shop } from "./people";
import { DAY, NOW, TODAY, addDays } from "./shared";

export async function writeHiring(db: PrismaClient, people: Record<string, Person>, shops: Record<string, Shop>) {
  const { owner, manager } = people;
  const base = { createdById: manager.id, createdByName: manager.name, decidedById: owner.id, decidedAt: new Date(NOW.getTime() - 5 * DAY), createdAt: new Date(NOW.getTime() - 6 * DAY), status: "OPEN" as const };
  const sales = await db.vacancy.create({ data: {
    ...base, title: "Sales associate", job: "cashier", storeId: shops.FLAGSHIP.id, openings: 2, hours: "FULL_TIME", payMin: 19_500_00, payMax: 23_000_00, closesOn: addDays(TODAY, 21),
    description: "Welcome customers, help them find the right size and fit, and run the till.\nKeep the shop floor tidy, filled and correctly priced.",
    mustHaves: "Friendly and patient with customers\nCareful with cash\nCan work Saturdays and festival days", reason: "Festival season rosters are short by two people",
  } });
  await db.vacancy.create({ data: {
    ...base, title: "Warehouse associate", job: "warehouse", storeId: shops["WH-KTM"].id, openings: 1, hours: "PART_TIME", payMin: 14_000_00, payMax: 17_000_00, closesOn: addDays(TODAY, 14),
    description: "Pick, check and pack online orders, and count in deliveries from suppliers.", mustHaves: "Accurate and organised\nComfortable using a phone app", reason: "Online orders are growing",
  } });
  const person = (name: string, phone: string, stage: "APPLIED" | "SHORTLISTED", days: number, experience: string, extra = {}) => {
    const when = new Date(NOW.getTime() - days * DAY);
    return db.application.create({ data: {
      vacancyId: sales.id, name, phone, district: "Kathmandu", experience, why: "I like clothes and helping people choose well.", source: "WEBSITE", stage, stageAt: when, createdAt: when, ...extra,
      events: { create: { byName: stage === "APPLIED" ? "Candidate" : manager.name, stage, message: stage === "APPLIED" ? "Applied on the careers page" : "Has the must-haves", createdAt: when } },
    } });
  };
  await person("Nirmala Shrestha", "9801000901", "APPLIED", 1, "Two years at a shoe shop in New Road, on the floor and the till.");
  await person("Dipesh Karki", "9801000902", "APPLIED", 2, "Finished +2 this year. Helped in my family's shop.", { knowsStaff: "Kiran Tamang, cashier (school friend)" });
  await person("Asmita Rai", "9801000903", "SHORTLISTED", 1, "One year at a department store, women's section.", { source: "REFERRAL" });
}
