import "server-only";
import { createHash } from "node:crypto";
import type { ApprovalKind, Prisma } from "@prisma/client";
import { audit, type AuditActor } from "./audit";
import { db } from "./db";
import { guardBudget, overBudgetText, type OrderForCheck } from "./open-to-buy";
import { can } from "./permissions";
import { approvalNo, RULE_INFO } from "./two-person-shared";
import { formatPrice } from "./utils";

// Two-person rules: nobody completes a whole money process alone. The owner switches each rule on and sets its
// amount (Admin → Approvals); all are off until then. The owner is never blocked: it's their money, and a company
// with one owner would stop. What the owner does alone is in the activity log like everything else.
//  - Purchase orders: over the limit, the order waits as an ApprovalRequest; approving it places it, in one transaction.
//  - Stock counts and payroll: no request, the approve button simply refuses the person who prepared it.
// (The till's PIN approvals are separate: lib/approvals.ts.)

type Tx = Prisma.TransactionClient;
type Reader = Tx | typeof db;
type Actor = NonNullable<AuditActor>;

/** Shown to the person as it is. */
export class ApprovalError extends Error {}
/** Over the limit: nothing was saved. The person can ask for approval instead. */
export class NeedsApprovalError extends ApprovalError {}

const isOwner = (a: Actor) => a.role === "ADMIN";

export async function ruleFor(reader: Reader, kind: ApprovalKind) {
  const r = await reader.approvalRule.findUnique({ where: { kind } });
  return { enabled: r?.enabled ?? false, limit: Number(r?.limit ?? 0) };
}

export async function saveRule(tx: Tx, owner: Actor, kind: ApprovalKind, d: { enabled: boolean; limit: number }) {
  if (!isOwner(owner)) throw new ApprovalError("Only the owner can change these rules.");
  const before = await ruleFor(tx, kind);
  if (before.enabled === d.enabled && before.limit === d.limit) return;
  const data = { enabled: d.enabled, limit: BigInt(d.limit), updatedById: owner.id };
  await tx.approvalRule.upsert({ where: { kind }, create: { kind, ...data }, update: data });
  const words = (r: { enabled: boolean; limit: number }) => (!r.enabled ? "off" : RULE_INFO[kind].limit ? `on above ${formatPrice(r.limit)}` : "on");
  await audit(tx, owner, { action: "approval.rule", entity: ["ApprovalRule", kind], summary: `${RULE_INFO[kind].label}: ${words(before)} → ${words(d)}`, changes: { enabled: [before.enabled, d.enabled], limit: [before.limit, d.limit] } });
}

/** For work that is prepared by one person and approved by another. `amount` null = its value isn't fully known, so the rule applies. */
export async function requireSecondPerson(tx: Tx, actor: Actor, kind: "STOCK_COUNT" | "PAYROLL", preparedById: string | null, amount: number | null) {
  if (isOwner(actor) || preparedById !== actor.id) return;
  const rule = await ruleFor(tx, kind);
  if (!rule.enabled || (kind === "STOCK_COUNT" && amount !== null && amount <= rule.limit)) return;
  throw new ApprovalError(kind === "PAYROLL" ? "You prepared this payroll, so someone else has to approve it." : "You submitted this count, and its differences are over the limit, so someone else has to approve it.");
}

// ---------- purchase orders ----------

const poInclude = {
  supplier: { select: { name: true } },
  items: { select: { variantId: true, quantityOrdered: true, quantityReceived: true, quantityDamaged: true, unitCost: true, variant: { select: { product: { select: { categoryId: true } } } } } },
} as const;
export type Po = Prisma.PurchaseOrderGetPayload<{ include: typeof poInclude }>;
type Valued = { landedCost: number; items: { quantityOrdered: number; unitCost: number }[] };

export const poNo = (n: number) => `PO-${String(n).padStart(5, "0")}`;
/** What we commit to by placing it: goods plus freight, customs and transport. */
export const poValue = (po: Valued) => po.items.reduce((s, i) => s + i.quantityOrdered * i.unitCost, po.landedCost);

/** An order as the open-to-buy check wants it. */
export const forBudget = (po: Po): OrderForCheck => ({
  id: po.id, expectedAt: po.expectedAt, orderedAt: po.orderedAt, landedCost: po.landedCost,
  lines: po.items.map((i) => ({ categoryId: i.variant.product.categoryId, ordered: i.quantityOrdered, received: i.quantityReceived, damaged: i.quantityDamaged, unitCost: i.unitCost })),
});

/** The order, with its row locked: placing, editing and approving the same order queue up behind each other. */
export async function lockPo(tx: Tx, id: string): Promise<Po | null> {
  await tx.$queryRaw`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${id} FOR UPDATE`;
  return tx.purchaseOrder.findUnique({ where: { id }, include: poInclude });
}

export function poFingerprint(po: Po) {
  const lines = po.items.map((i) => `${i.variantId}:${i.quantityOrdered}:${i.unitCost}`).sort();
  return createHash("sha256").update([po.supplierId, po.landedCost, ...lines].join("|")).digest("hex");
}

const DAYS = 7;
/**
 * Throws when this person may not commit to this order alone. Their other orders with the same supplier in the last
 * 7 days count too (unless those were approved), so a big order can't be split into small ones.
 */
export async function guardPoLimit(tx: Tx, actor: Actor, po: Po) {
  if (isOwner(actor)) return;
  const rule = await ruleFor(tx, "PURCHASE_ORDER");
  if (!rule.enabled) return;
  // two orders placed at the same moment can't each miss the other
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`po-limit:${po.supplierId}:${actor.id}`}, 0))`;
  const recent = await tx.purchaseOrder.findMany({
    where: { id: { not: po.id }, supplierId: po.supplierId, orderedById: actor.id, orderedAt: { gte: new Date(Date.now() - DAYS * 86_400_000) }, status: { not: "CANCELLED" } },
    select: { id: true, landedCost: true, items: { select: { quantityOrdered: true, unitCost: true } } },
  });
  const approved = new Set((await tx.approvalRequest.findMany({ where: { kind: "PURCHASE_ORDER", status: "APPROVED", entityId: { in: recent.map((r) => r.id) } }, select: { entityId: true } })).map((r) => r.entityId));
  const others = recent.filter((r) => !approved.has(r.id)).reduce((s, r) => s + poValue(r), 0);
  const value = poValue(po);
  if (value + others <= rule.limit) return;
  throw new NeedsApprovalError(`${poNo(po.number)} is ${formatPrice(value)}${others ? `, and you placed ${formatPrice(others)} with ${po.supplier.name} in the last ${DAYS} days` : ""}. Above ${formatPrice(rule.limit)} someone else has to approve it.`);
}

/** Close the open request of a record that changed, was cancelled, or no longer needs it. */
export async function closeOpenRequest(tx: Tx, actor: Actor, kind: ApprovalKind, entityId: string, why: string) {
  const r = await tx.approvalRequest.findUnique({ where: { openKey: `${kind}:${entityId}` }, select: { id: true, number: true, summary: true } });
  if (!r) return;
  const done = await tx.approvalRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "CANCELLED", openKey: null, decidedById: actor.id, decidedAt: new Date(), decisionNote: why } });
  if (done.count) await audit(tx, actor, { action: "approval.cancel", entity: ["ApprovalRequest", r.id], summary: `${approvalNo(r.number)} (${r.summary}) withdrawn: ${why}` });
}

function requirePlaceable(po: Po | null): asserts po is Po {
  if (!po) throw new ApprovalError("Purchase order not found.");
  if (po.status !== "DRAFT") throw new ApprovalError("Only drafts can be placed.");
  if (!po.items.length) throw new ApprovalError("Add at least one item.");
  if (po.items.some((i) => i.unitCost <= 0)) throw new ApprovalError("Every line needs a unit cost before ordering.");
}

/** Place a locked draft. `buyer` is who commits to it: the person who asked, when someone else approved. */
async function place(tx: Tx, actor: Actor, po: Po, buyerId: string, acceptOverBudget: boolean, approval?: string) {
  const orderedAt = new Date();
  await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "ORDERED", orderedAt, orderedById: buyerId } });
  const budget = await guardBudget(tx, forBudget({ ...po, orderedAt }), { accept: acceptOverBudget });
  const over = budget.over.length ? ` over budget. ${overBudgetText(budget)}` : "";
  await audit(tx, actor, { action: "po.order", entity: ["PurchaseOrder", po.id], summary: `${poNo(po.number)} (${po.supplier.name}, ${formatPrice(poValue(po))}) placed${approval ? ` on approval ${approval}` : ""}${over}` });
}

export async function placePurchaseOrder(tx: Tx, actor: Actor, poId: string, opts: { acceptOverBudget: boolean }) {
  const po = await lockPo(tx, poId);
  requirePlaceable(po);
  await guardPoLimit(tx, actor, po);
  await place(tx, actor, po, actor.id, opts.acceptOverBudget);
  await closeOpenRequest(tx, actor, "PURCHASE_ORDER", po.id, `${actor.name} placed the order`);
}

export async function requestPoApproval(tx: Tx, actor: Actor, poId: string, opts: { note?: string; acceptOverBudget: boolean }) {
  const po = await lockPo(tx, poId);
  requirePlaceable(po);
  const needed = await guardPoLimit(tx, actor, po).then(() => false, (e) => { if (e instanceof NeedsApprovalError) return true; throw e; });
  if (!needed) throw new ApprovalError("This order is within your limit: place it yourself.");
  const openKey = `PURCHASE_ORDER:${po.id}`;
  if (await tx.approvalRequest.findUnique({ where: { openKey }, select: { id: true } })) throw new ApprovalError("This order is already waiting for approval.");
  // the buyer sees the budget warning now; the approver sees it on the order
  const budget = await guardBudget(tx, forBudget({ ...po, orderedAt: new Date() }), { accept: opts.acceptOverBudget });
  const value = poValue(po), summary = `${poNo(po.number)}, ${po.supplier.name}${budget.over.length ? ", over budget" : ""}`;
  const r = await tx.approvalRequest.create({ data: { kind: "PURCHASE_ORDER", entityId: po.id, openKey, amount: BigInt(value), fingerprint: poFingerprint(po), summary, note: opts.note?.trim() || null, requestedById: actor.id } });
  await audit(tx, actor, { action: "approval.request", entity: ["ApprovalRequest", r.id], summary: `${approvalNo(r.number)}: asked to place ${summary} (${formatPrice(value)})` });
  return r.number;
}

/** Yes or no, by someone who may approve spending and didn't ask for it. Yes places the order in the same transaction. */
export async function decideRequest(tx: Tx, actor: Actor, requestId: string, approve: boolean, note?: string) {
  if (!can(actor, "approve.spend")) throw new ApprovalError("You can't approve spending.");
  const r = await tx.approvalRequest.findUnique({ where: { id: requestId } });
  if (!r) throw new ApprovalError("Request not found.");
  if (r.requestedById === actor.id) throw new ApprovalError("You asked for this, so someone else has to decide.");
  if (!approve && !note?.trim()) throw new ApprovalError("Say why, so the buyer knows what to change.");
  const po = await lockPo(tx, r.entityId); // before the request, in the same order as placing and editing
  const done = await tx.approvalRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", openKey: null, decidedById: actor.id, decidedAt: new Date(), decisionNote: note?.trim() || null } });
  if (!done.count) throw new ApprovalError("This request was just decided or withdrawn. Refresh the page.");
  const no = approvalNo(r.number);
  await audit(tx, actor, { action: approve ? "approval.approve" : "approval.reject", entity: ["ApprovalRequest", r.id], summary: `${no} (${r.summary}, ${formatPrice(Number(r.amount))}) ${approve ? "approved" : "refused"}${note?.trim() ? `: ${note.trim()}` : ""}` });
  if (!approve) return;
  requirePlaceable(po);
  if (poFingerprint(po) !== r.fingerprint) throw new ApprovalError("The order changed after this was asked. The buyer has to ask again.");
  await place(tx, actor, po, r.requestedById, true, no);
}

export async function withdrawRequest(tx: Tx, actor: Actor, requestId: string) {
  const r = await tx.approvalRequest.findUnique({ where: { id: requestId }, select: { requestedById: true, kind: true, entityId: true, status: true } });
  if (!r || r.requestedById !== actor.id) throw new ApprovalError("Only the person who asked can withdraw it.");
  if (r.status !== "PENDING") throw new ApprovalError("This request is already decided.");
  await closeOpenRequest(tx, actor, r.kind, r.entityId, "withdrawn by the person who asked");
}

/** Requests for the Approvals page: everyone's for people who decide, their own for the rest. */
export async function listRequests(me: Actor) {
  const mine = can(me, "approve.spend") ? {} : { requestedById: me.id };
  const [open, decided] = await Promise.all([
    db.approvalRequest.findMany({ where: { ...mine, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 100 }),
    db.approvalRequest.findMany({ where: { ...mine, status: { not: "PENDING" } }, orderBy: { decidedAt: "desc" }, take: 30 }),
  ]);
  const ids = [...new Set([...open, ...decided].flatMap((r) => [r.requestedById, r.decidedById]).filter((x): x is string => !!x))];
  const people = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const row = (r: (typeof open)[number]) => ({ id: r.id, number: r.number, entityId: r.entityId, summary: r.summary, note: r.note, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, decisionNote: r.decisionNote, requestedById: r.requestedById, amount: Number(r.amount), requestedBy: people.get(r.requestedById) ?? "—", decidedBy: r.decidedById ? people.get(r.decidedById) ?? "—" : null });
  return { open: open.map(row), decided: decided.map(row) };
}
