import type { ApprovalKind, ApprovalStatus } from "@prisma/client";

/** The owner's two-person rules, in the words the Approvals page uses. `limit` = the rule has an amount. */
export const RULE_INFO: Record<ApprovalKind, { label: string; help: string; limit?: string }> = {
  PURCHASE_ORDER: { label: "Purchase orders", help: "An order above the limit goes to someone who may approve spending; approving it places the order. Orders the same person placed with the same supplier in the last 7 days count together.", limit: "Needs approval above (Rs)" },
  STOCK_COUNT: { label: "Stock counts", help: "When a count changes stock by more than the limit (gains and losses at cost, added up), the person who submitted it can't also approve it.", limit: "Second person above (Rs)" },
  PAYROLL: { label: "Payroll", help: "The person who last built or changed a month's payroll can't also approve it." },
};
export const RULE_KINDS = Object.keys(RULE_INFO) as ApprovalKind[];
export const APPROVAL_LABEL: Record<ApprovalStatus, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Refused", CANCELLED: "Withdrawn" };
export const approvalNo = (n: number) => `APR-${String(n).padStart(4, "0")}`;
