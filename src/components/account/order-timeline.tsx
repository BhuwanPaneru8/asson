import type { OrderStatus } from "@prisma/client";
import { Check } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { makeT, type MessageKey, type T } from "@/lib/i18n";
import { store } from "@/lib/config";

const DELIVERY_STEPS: { status: OrderStatus; label: MessageKey }[] = [
  { status: "PENDING", label: "status.placed" },
  { status: "CONFIRMED", label: "status.CONFIRMED" },
  { status: "PACKED", label: "status.PACKED" },
  { status: "SHIPPED", label: "status.SHIPPED" },
  { status: "OUT_FOR_DELIVERY", label: "status.OUT_FOR_DELIVERY" },
  { status: "DELIVERED", label: "status.DELIVERED" },
];

const PICKUP_STEPS: { status: OrderStatus; label: MessageKey }[] = [
  { status: "PENDING", label: "status.placed" },
  { status: "CONFIRMED", label: "status.CONFIRMED" },
  { status: "PACKED", label: "status.readyForPickup" },
  { status: "DELIVERED", label: "status.collected" },
];

export function OrderProgress({ status, events, pickup = false, paid = false, t = makeT("en") }: { status: OrderStatus; events: { status: OrderStatus | null; createdAt: Date | string }[]; pickup?: boolean; /** money was taken (so a cancellation means a refund) */ paid?: boolean; t?: T }) {
  const STEPS = pickup ? PICKUP_STEPS : DELIVERY_STEPS;
  if (status === "RETURNING") return <p className="bg-warn-soft p-4 text-[14.5px] text-warn">{t("ord.returningNote", { phone: store.supportPhone })}</p>;
  if (status === "CANCELLED") return <p className="bg-danger-soft p-4 text-[14.5px] text-danger">{t(paid ? "ord.cancelledNote" : "ord.cancelledNoCharge")}</p>;
  const idx = ["RETURN_REQUESTED", "RETURNED"].includes(status) ? STEPS.length - 1 : STEPS.findIndex((s) => s.status === status);
  // phones: down the page with the time of each step; wider screens: across
  return (
    <ol className={cn("grid md:gap-1", pickup ? "md:grid-cols-4" : "md:grid-cols-6")}>
      {STEPS.map((s, i) => {
        const done = i <= idx, last = i === STEPS.length - 1;
        const at = events.find((e) => e.status === s.status)?.createdAt;
        return (
          <li key={s.status} aria-current={i === idx ? "step" : undefined} className="flex gap-3 md:flex-col md:items-center md:gap-0 md:text-center">
            <div className="flex flex-col items-center md:w-full md:flex-row">
              <span className={cn("hidden h-0.5 flex-1 md:block", i === 0 ? "bg-transparent" : done ? "bg-ink" : "bg-line")} />
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2", done ? "border-ink bg-ink text-white" : "border-line bg-white")}>{done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
              <span className={cn("w-0.5 flex-1 md:h-0.5 md:w-auto", last ? "bg-transparent" : i < idx ? "bg-ink" : "bg-line")} />
            </div>
            <div className={cn("flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 pt-1 md:block md:pb-0 md:pt-2", !last && "pb-5")}>
              <p className={cn("text-[14px] leading-tight md:text-[13px]", done ? "font-medium" : "text-muted")}>{t(s.label)}</p>
              {at && <p className="text-[12.5px] text-muted md:mt-0.5 md:text-[11.5px]">{formatDateTime(at)}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
