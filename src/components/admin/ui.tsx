import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { OrderStatus } from "@prisma/client";
import { STATUS_LABEL } from "@/lib/order-status";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div className="min-w-0 max-w-3xl"><h1 className="text-[22px] font-semibold leading-tight tracking-tight md:text-[26px]">{title}</h1>{description && <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The look of a "pick one" link or button (a location, a status, a period). */
export const choice = (on: boolean) => cn("inline-flex h-9 items-center rounded-md border px-3 text-[13.5px] transition-colors", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft hover:border-ink-soft hover:text-ink");

/** The look of a link that acts as a button in a page's header. One `solid` per page at most. */
export const headerLink = (solid = false) => cn("inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border px-4 text-[14px]", solid ? "border-ink bg-ink font-medium text-white hover:bg-ink-soft" : "border-line bg-white hover:border-ink");

/** One step back or on: the previous month, the next week. Older on the left, newer on the right. */
export function Step({ href, to, children }: { href: string; to: "prev" | "next"; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-md border border-line bg-white px-2.5 text-[13.5px] text-ink-soft hover:border-ink hover:text-ink">
      {to === "prev" && <ChevronLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden />}{children}{to === "next" && <ChevronRight className="h-4 w-4" strokeWidth={1.6} aria-hidden />}
    </Link>
  );
}

/** Up or down against the period before. The arrow and the word carry it, not only the colour. */
export function Change({ percent, versus }: { percent: number; versus?: string }) {
  const Icon = percent >= 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cn("inline-flex items-center gap-0.5 tabular-nums", percent >= 0 ? "text-success" : "text-danger")}><Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden /><span className="sr-only">{percent >= 0 ? "up" : "down"} </span>{Math.abs(percent)}%{versus && <span className="ml-1 text-muted">{versus}</span>}</span>;
}

export function Card({ children, className, title, action }: { children: React.ReactNode; className?: string; title?: string; action?: React.ReactNode }) {
  return (
    <div className={cn("min-w-0 rounded-lg border border-line bg-white", className)}>
      {title && <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5"><h2 className="text-[15px] font-semibold">{title}</h2>{action}</div>}
      {children}
    </div>
  );
}

const STATUS_TONE: Record<OrderStatus, string> = {
  PENDING: "bg-warn-soft text-warn",
  CONFIRMED: "bg-info-soft text-info",
  PACKED: "bg-info-soft text-info",
  SHIPPED: "bg-info-soft text-info",
  OUT_FOR_DELIVERY: "bg-info-soft text-info",
  RETURNING: "bg-warn-soft text-warn",
  DELIVERED: "bg-success-soft text-success",
  CANCELLED: "bg-cloud text-muted",
  RETURN_REQUESTED: "bg-danger-soft text-danger",
  RETURNED: "bg-cloud text-ink-soft",
};

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "success" | "warn" | "danger" }) {
  const t = { neutral: "bg-cloud text-ink-soft", success: "bg-success-soft text-success", warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger" }[tone];
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", t)}>{children}</span>;
}

export function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn("whitespace-nowrap px-4 py-2.5 text-left text-[12px] font-semibold uppercase tracking-wider text-muted", className)}>{children}</th>;
}
export function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cn("px-4 py-3 align-middle", className)}>{children}</td>;
}

export function AdminPager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[13.5px]">
      <span className="text-muted">Page {page} of {pages}</span>
      <div className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className="rounded-md border border-line px-3 py-1.5 hover:border-ink">Previous</Link>}
        {page < pages && <Link href={href(page + 1)} className="rounded-md border border-line px-3 py-1.5 hover:border-ink">Next</Link>}
      </div>
    </div>
  );
}
