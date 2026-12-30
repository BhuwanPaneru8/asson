import type { Permission } from "./permissions";
import { formatPrice } from "./utils";

// The company's KPIs: what each one means, its target, who owns it and what to do when it's off target.
// This list is the single source: the KPI pages, target setting and the Handbook page "The numbers that matter"
// (a test keeps it in step) all follow it. How each is worked out: lib/kpis.ts.
// Rules for the list: every KPI has one owner, a target and a first step. If nobody would act on it, it isn't one.

export type KpiArea = "growth" | "online" | "profit" | "stock" | "delivery" | "service" | "control" | "people";
export const AREAS: { key: KpiArea; label: string; question: string }[] = [
  { key: "growth", label: "Growth", question: "Are more people buying, and coming back?" },
  { key: "online", label: "Online shop", question: "Do visitors find what they want and order it?" },
  { key: "profit", label: "Profit", question: "Do we keep enough of what we sell?" },
  { key: "stock", label: "Stock", question: "Do we have the right things, and is the count right?" },
  { key: "delivery", label: "Delivery", question: "Do parcels arrive when we said, and stay sold?" },
  { key: "service", label: "Customer care", question: "Are customers looked after?" },
  { key: "control", label: "Shop control", question: "Is every rupee and every day accounted for?" },
  { key: "people", label: "People", question: "Is the team trained?" },
];

export const OWNERS = ["Owner", "Operations manager", "Shop managers", "Buyer", "Marketing", "Customer care"] as const;
export type KpiOwner = (typeof OWNERS)[number];

export type KpiDef = {
  key: string; area: KpiArea; label: string; owner: KpiOwner;
  /** one plain sentence: what the number tells you */
  means: string;
  /** exactly how it's worked out */
  how: string;
  /** the first things to do when it's off target */
  act: string;
  format: "pct" | "rating" | "count";
  goodWhen: "high" | "low";
  target: number;
  /** how far past the target is still "close" (same unit as the target) */
  near: number;
  /** our own starting point, not yet confirmed by the owner (the others are in the Handbook) */
  suggested?: true;
  /** fewer than this many (orders, cases…) and it isn't judged */
  min: number;
  /** what is counted: "38 of 40 orders" */
  noun: string;
  /** where the details are */
  href: string; hrefLabel: string;
  /** the two numbers are amounts in paisa */
  money?: true;
  /** can be split by shop */
  byShop?: true;
  /** worked out for whole months only */
  monthly?: true;
  /** judged on the last finished period: costs land unevenly inside a month */
  settled?: true;
  /** a photo of today, kept by a daily job: history starts when the job first ran */
  daily?: true;
  perm?: Permission;
};

export const KPIS: KpiDef[] = [
  {
    key: "sales_target", area: "growth", label: "Sales against target", owner: "Shop managers", byShop: true,
    means: "How much of the shops' sales target we have reached, for the days gone so far.",
    how: "Net sales of shops with a target, divided by their target for the same days. Net sales are goods delivered or handed over, less discounts and returns.",
    act: "Open the shops below 90% first. Check stock of best sellers, staffing at busy hours, and what the better shops do.",
    money: true, format: "pct", goodWhen: "high", target: 1, near: 0.1, min: 1, noun: "target so far", href: "/admin/finance/budgets", hrefLabel: "Budgets",
  },
  {
    key: "repeat", area: "growth", label: "Customers who come back", owner: "Marketing",
    means: "Of new customers, how many bought again within 6 months.",
    how: "Customers whose first order was 6 months before this period, and the share who ordered again within 182 days. Guests are followed by mobile number.",
    act: "Look at the first order: was it late, returned or complained about? Then send a second-order offer to customers who agreed to messages.",
    monthly: true, format: "pct", goodWhen: "high", target: 0.3, near: 0.05, min: 20, noun: "new customers", href: "/admin/insights?tab=customers", hrefLabel: "Insights: customers",
  },
  {
    key: "districts", area: "growth", label: "Districts reached", owner: "Operations manager",
    means: "In how many of Nepal's 77 districts we delivered in the last 12 months.",
    how: "Different districts with at least one online order delivered in the 12 months up to the end of the period.",
    act: "See which districts have no orders, check the delivery fee and days there, and aim ads at the biggest ones.",
    monthly: true, format: "count", goodWhen: "high", target: 50, near: 10, min: 1, noun: "districts", href: "/admin/delivery", hrefLabel: "Delivery rates",
  },
  {
    key: "mobile", area: "growth", label: "Till sales with a mobile number", owner: "Shop managers", byShop: true,
    means: "How often the cashier asks for the customer's mobile. Without it we can't thank them, help them or see them come back.",
    how: "Till sales with a 10-digit mobile number, divided by all till sales that weren't cancelled.",
    act: "Practise the sentence at the till: \"Shall I add your points? What's your mobile number?\"",
    format: "pct", goodWhen: "high", target: 0.7, near: 0.1, min: 20, noun: "till sales", href: "/admin/network", hrefLabel: "Network",
  },
  {
    key: "conversion", area: "online", label: "Product views that become orders", owner: "Marketing",
    means: "Of every 100 times a product page is opened, how many online orders we get.",
    how: "Online orders placed, divided by product page views.",
    act: "Open the funnel to see where shoppers stop. Fix photos, sizes and price on much-viewed products that rarely reach the bag.",
    format: "pct", goodWhen: "high", target: 0.02, near: 0.005, min: 200, noun: "product views", href: "/admin/insights?tab=funnel", hrefLabel: "Insights: funnel",
  },
  {
    key: "checkout", area: "online", label: "Checkouts that become orders", owner: "Marketing",
    means: "Of shoppers who start checkout, how many finish.",
    how: "Online orders placed, divided by visits to checkout.",
    act: "Place a test order on a phone. Check the delivery fee, the days shown and any error reported in System.",
    format: "pct", goodWhen: "high", target: 0.6, near: 0.1, min: 30, noun: "checkouts", href: "/admin/insights?tab=funnel", hrefLabel: "Insights: funnel",
  },
  {
    key: "search", area: "online", label: "Searches that find something", owner: "Marketing",
    means: "How often the shop's search shows at least one product.",
    how: "Searches with one or more results, divided by all searches.",
    act: "Read the searches that found nothing. Add the word to a product, or tell the buyer what people want.",
    format: "pct", goodWhen: "high", target: 0.95, near: 0.03, min: 30, noun: "searches", href: "/admin/insights?tab=search", hrefLabel: "Insights: searches",
  },
  {
    key: "margin", area: "profit", label: "Gross margin", owner: "Buyer", monthly: true, perm: "finance",
    means: "What is left of each sale after paying for the clothes.",
    how: "Net sales less the cost of the goods, divided by net sales. The same figure as Finance.",
    act: "Find the products and discounts pulling it down. Raise a price, stop a discount, or talk to the supplier.",
    money: true, format: "pct", goodWhen: "high", target: 0.45, near: 0.03, min: 1, noun: "net sales", href: "/admin/finance", hrefLabel: "Finance",
  },
  {
    key: "net_profit", area: "profit", label: "Profit after all costs", owner: "Owner", monthly: true, settled: true, perm: "finance",
    means: "What is left after goods, rent, salaries and everything else. Below zero, the month lost money.",
    how: "Total profit in Finance, divided by all sales (shops, online and dealers), for the last finished month.",
    act: "Compare each cost with last month in Finance, then open Profit by shop to see who is losing money.",
    money: true, format: "pct", goodWhen: "high", target: 0, near: 0, min: 1, noun: "sales", href: "/admin/finance", hrefLabel: "Finance",
  },
  {
    key: "accuracy", area: "stock", label: "Stock count accuracy", owner: "Operations manager", byShop: true,
    means: "How closely the shelf matches the system.",
    how: "In approved counts: units the system expected less every unit over or short, divided by units expected.",
    act: "Recount the sizes with the biggest gaps. Look for transfers not received, sales on the wrong size, and theft.",
    format: "pct", goodWhen: "high", target: 0.995, near: 0.01, min: 50, noun: "units expected", href: "/admin/counts", hrefLabel: "Stock counts",
  },
  {
    key: "in_stock", area: "stock", label: "Best sellers in stock", owner: "Buyer", daily: true, suggested: true,
    means: "Whether customers can buy what sells most.",
    how: "Of the 100 sizes that sold most in the last 90 days, the share we have in stock now.",
    act: "Open What to reorder and order the ones marked now. Move stock between shops while you wait.",
    format: "pct", goodWhen: "high", target: 0.95, near: 0.05, min: 10, noun: "best-selling sizes", href: "/admin/insights?tab=reorder", hrefLabel: "Insights: what to reorder",
  },
  {
    key: "dead_stock", area: "stock", label: "Stock that isn't selling", owner: "Buyer", daily: true, suggested: true, perm: "finance",
    means: "How much of our stock money is stuck in things nobody has bought for 90 days.",
    how: "Cost of sizes in stock for 90 days or more without a sale, divided by the cost of all stock.",
    act: "Move it to a shop where it sells, show it better, then mark it down. Buy less of that style next time.",
    money: true, format: "pct", goodWhen: "low", target: 0.1, near: 0.05, min: 1, noun: "stock at cost", href: "/admin/insights?tab=dead", hrefLabel: "Insights: dead stock",
  },
  {
    key: "on_time", area: "delivery", label: "Delivered on time", owner: "Operations manager",
    means: "Whether parcels arrive by the last day we promised.",
    how: "Online orders promised for this period that arrived by the promised day, divided by all of them. A parcel still on its way after its day counts as late.",
    act: "Split the late ones: packed late (our fault) or slow courier. Call the courier with the list of parcels.",
    format: "pct", goodWhen: "high", target: 0.95, near: 0.05, min: 10, noun: "orders", href: "/admin/fulfilment/deliveries", hrefLabel: "Deliveries",
  },
  {
    key: "refused", area: "delivery", label: "Cash on delivery sent back", owner: "Customer care",
    means: "Cash on delivery parcels that came back unsold. Each one costs two courier trips.",
    how: "Cash on delivery parcels the courier turned back, divided by those turned back plus those delivered.",
    act: "Call every order before packing, and ask for part payment from numbers that refused before.",
    format: "pct", goodWhen: "low", target: 0.05, near: 0.02, min: 10, noun: "parcels", href: "/admin/fulfilment/deliveries", hrefLabel: "Deliveries",
  },
  {
    key: "returns", area: "delivery", label: "Units returned", owner: "Buyer",
    means: "How much of what we sell comes back.",
    how: "Units returned in the period, divided by units sold in it (shops and online).",
    act: "Read the reasons for the product returned most. Fix its size chart, photos or quality before buying more.",
    format: "pct", goodWhen: "low", target: 0.08, near: 0.02, min: 30, noun: "units sold", href: "/admin/insights?tab=mix", hrefLabel: "Insights: sizes and colours",
  },
  {
    key: "care_time", area: "service", label: "Customers answered on time", owner: "Customer care", byShop: true,
    means: "Whether customers who write to us get a first answer before the deadline.",
    how: "Requests received in the period with a first reply before the deadline, divided by those answered or past it.",
    act: "Answer the overdue ones now. If it's the same question again and again, put the answer on the website.",
    format: "pct", goodWhen: "high", target: 0.95, near: 0.05, min: 5, noun: "requests", href: "/admin/care", hrefLabel: "Customer care",
  },
  {
    key: "csat", area: "service", label: "Customer rating", owner: "Customer care", byShop: true,
    means: "How customers rate our help, from 1 to 5.",
    how: "Average rating given to solved requests in the period.",
    act: "Read every rating of 3 or less and call the customer.",
    format: "rating", goodWhen: "high", target: 4.5, near: 0.3, min: 5, noun: "ratings", href: "/admin/care", hrefLabel: "Customer care",
  },
  {
    key: "cash", area: "control", label: "Shifts with a cash difference", owner: "Shop managers", byShop: true,
    means: "How often the money in the drawer didn't match.",
    how: "Closed till shifts where counted cash was over or short, divided by all closed shifts.",
    act: "Ask for the reason the same day. The same cashier or shop twice in a month: count together at every shift change.",
    format: "pct", goodWhen: "low", target: 0.02, near: 0.02, min: 10, noun: "shifts", href: "/admin/closing", hrefLabel: "Daily closing",
  },
  {
    key: "locked", area: "control", label: "Days locked on time", owner: "Shop managers", byShop: true,
    means: "Whether each shop checked and locked its day.",
    how: "Shop days with till sales that were locked by the end of the next day, divided by all such days.",
    act: "Call the shop the same morning. Make locking the last line of the closing checklist.",
    format: "pct", goodWhen: "high", target: 1, near: 0.05, min: 3, noun: "shop days", href: "/admin/closing", hrefLabel: "Daily closing",
  },
  {
    key: "trained", area: "people", label: "Team fully trained", owner: "Shop managers", daily: true,
    means: "Whether everyone past their first 30 days has finished learning their job.",
    how: "Staff who joined over 30 days ago and have read their whole Handbook path and signed their procedures, divided by all staff who joined over 30 days ago.",
    act: "Open Team onboarding, pick the people who are stuck, and give each 30 minutes this week.",
    format: "pct", goodWhen: "high", target: 1, near: 0.1, min: 1, noun: "people", href: "/admin/handbook/onboarding", hrefLabel: "Team onboarding",
  },
];
export const kpiByKey = (key: string) => KPIS.find((k) => k.key === key);

/** `warn`: why the figure can't be trusted (it's shown, but not judged). */
export type Point = { num: number; den: number; warn?: string };
export type KpiStatus = "good" | "near" | "off" | "none";
export const STATUS_WORD: Record<KpiStatus, string> = { good: "On target", near: "Close", off: "Off target", none: "Not enough data" };

/** A share or average; null when there's nothing to divide by. */
export const valueOf = (p: Point | null | undefined) => (p && p.den > 0 ? p.num / p.den : null);

/** On target, close, off target, or too little to say. Judged on the figure as shown, so 95.0% never misses 95%. */
export function judge(k: Pick<KpiDef, "goodWhen" | "near" | "min" | "format">, target: number, p: Point | null | undefined): KpiStatus {
  const v = valueOf(p);
  if (v === null || !p || p.warn || (k.format === "count" ? p.num : p.den) < k.min) return "none";
  const step = k.format === "pct" ? 1000 : 10;
  const gap = Math.round((k.goodWhen === "high" ? v - target : target - v) * step) / step;
  return gap >= 0 ? "good" : gap >= -k.near ? "near" : "off";
}

export function formatKpi(k: Pick<KpiDef, "format">, v: number | null) {
  if (v === null) return "—";
  if (k.format === "count") return Math.round(v).toLocaleString("en-IN");
  if (k.format === "rating") return `${v.toFixed(1)} / 5`;
  const s = (Math.abs(v) * 100).toFixed(1).replace(/\.0$/, "");
  return `${v < 0 && s !== "0" ? "−" : ""}${s}%`;
}
export const formatTarget = (k: Pick<KpiDef, "format" | "goodWhen">, target: number) => `${formatKpi(k, target)} or ${k.goodWhen === "high" ? "more" : "less"}`;

/** Which direction is it going? Better, worse, or about the same as the period before. */
export function trend(k: Pick<KpiDef, "goodWhen" | "format">, now: number | null, before: number | null): "better" | "worse" | "same" | null {
  if (now === null || before === null) return null;
  const d = k.goodWhen === "high" ? now - before : before - now;
  const same = k.format === "pct" ? 0.001 : k.format === "rating" ? 0.05 : 0.5;
  return Math.abs(d) < same ? "same" : d > 0 ? "better" : "worse";
}

/** Rounds what the owner typed ("95" for 95%) to the stored unit, or null when it can't be a target. */
export function parseTarget(k: Pick<KpiDef, "format">, typed: number): number | null {
  if (!Number.isFinite(typed)) return null;
  if (k.format === "pct") return typed >= -100 && typed <= 1000 ? Math.round(typed * 10) / 1000 : null;
  if (k.format === "rating") return typed >= 1 && typed <= 5 ? Math.round(typed * 10) / 10 : null;
  return Number.isInteger(typed) && typed >= 0 && typed <= 100_000 ? typed : null;
}
export const typedTarget = (k: Pick<KpiDef, "format">, target: number) => (k.format === "pct" ? Math.round(target * 1000) / 10 : target);

const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const rs = (v: number) => (v < 0 ? `−${formatPrice(-v)}` : formatPrice(v));
/** The numbers behind the figure: "38 of 40 orders". */
export function evidence(k: Pick<KpiDef, "key" | "format" | "noun" | "money">, p: Point | null | undefined) {
  if (!p || p.den <= 0) return "Nothing to measure yet";
  if (k.format === "count") return "of Nepal's 77 districts";
  if (k.format === "rating") return `average of ${n(p.den)} ${p.den === 1 ? k.noun.replace(/s$/, "") : k.noun}`;
  if (k.money) return `${rs(p.num)} of ${rs(p.den)} ${k.noun}`;
  return `${n(p.num)} of ${n(p.den)} ${k.noun}`;
}
