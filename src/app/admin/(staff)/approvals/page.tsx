import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { attention, DECISIONS } from "@/lib/attention";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { scopeFor } from "@/lib/scope";
import { db } from "@/lib/db";
import { listRequests, ruleFor } from "@/lib/two-person";
import { APPROVAL_LABEL, approvalNo, RULE_INFO, RULE_KINDS } from "@/lib/two-person-shared";
import { formatDateTime, formatPrice } from "@/lib/utils";
import { ApprovalRuleForm, DecideButtons } from "@/components/admin/approval-forms";
import { Card, PageHeader, Pill } from "@/components/admin/ui";

export const metadata = { title: "Approvals" };

/** One place for every yes or no: spending requests are decided here, the rest open where they belong. */
export default async function ApprovalsPage() {
  const me = await requirePermission("dashboard");
  const decides = can(me, "approve.spend"), owner = can(me, "team.manage");
  const [{ open, decided }, waiting, rules] = await Promise.all([
    listRequests(me),
    scopeFor(me).then((scope) => attention(me, scope)),
    owner ? Promise.all(RULE_KINDS.map(async (kind) => ({ kind, ...(await ruleFor(db, kind)) }))) : [],
  ]);
  const elsewhere = waiting.filter((a) => a.key !== "spend" && DECISIONS.includes(a.key));
  return (
    <>
      <PageHeader title="Approvals" description={decides ? "Everything waiting for a yes or no. Nobody can approve what they asked for themselves." : "Your requests, and the decisions waiting for you."} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card title={decides ? "Purchase orders over the limit" : "Your purchase order requests"} className="xl:col-span-2">
          {!open.length ? <p className="px-5 py-6 text-[14px] text-muted">Nothing is waiting.</p> : (
            <ul className="divide-y divide-line">{open.map((r) => (
              <li key={r.id} className="space-y-3 px-5 py-4 text-[14px]">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <Link href={`/admin/purchasing/${r.entityId}`} className="font-medium underline-offset-4 hover:underline">{r.summary}</Link>
                    <p className="text-[13px] text-muted">{approvalNo(r.number)} · {r.requestedBy} · {formatDateTime(r.createdAt)}</p>
                    {r.note && <p className="mt-1 break-words">“{r.note}”</p>}
                  </div>
                  <span className="text-[16px] font-semibold tabular-nums">{formatPrice(r.amount)}</span>
                </div>
                {decides && r.requestedById !== me.id && <DecideButtons id={r.id} what={r.summary} />}
              </li>
            ))}</ul>
          )}
        </Card>
        <Card title="Decide on their own pages">
          {!elsewhere.length ? <p className="px-5 py-6 text-[14px] text-muted">Nothing else needs a decision.</p> : (
            <ul className="divide-y divide-line">{elsewhere.map((a) => (
              <li key={a.key}><Link href={a.href} className="flex min-h-11 items-center gap-3 px-5 py-2.5 text-[14px] hover:bg-cloud/50"><span className="flex-1">{a.text}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} aria-hidden /></Link></li>
            ))}</ul>
          )}
        </Card>
      </div>

      {owner && (
        <Card title="Two-person rules" className="mt-4">
          <p className="border-b border-line px-5 py-3 text-[13.5px] text-muted">These stop one person completing a whole money process alone. The owner is never blocked, and every change here is in the activity log. To let someone else approve spending, add it to their access in Team.</p>
          <ul className="divide-y divide-line">{rules.map((r) => <li key={r.kind}><ApprovalRuleForm kind={r.kind} enabled={r.enabled} limit={r.limit} info={RULE_INFO[r.kind]} /></li>)}</ul>
        </Card>
      )}

      {decided.length > 0 && (
        <Card title="Decided" className="mt-4">
          <ul className="divide-y divide-line">{decided.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5 text-[14px]">
              <span className="min-w-0"><Link href={`/admin/purchasing/${r.entityId}`} className="hover:underline">{r.summary}</Link> <span className="text-muted">· {r.requestedBy} · {r.decidedBy}, {formatDateTime(r.decidedAt!)}{r.decisionNote ? ` · ${r.decisionNote}` : ""}</span></span>
              <span className="flex items-center gap-3"><span className="tabular-nums">{formatPrice(r.amount)}</span><Pill tone={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "danger" : "neutral"}>{APPROVAL_LABEL[r.status]}</Pill></span>
            </li>
          ))}</ul>
        </Card>
      )}
    </>
  );
}
