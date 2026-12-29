import Link from "next/link";
import { cn } from "@/lib/utils";

export function BuyingTabs({ active }: { active: "budgets" | "allocation" }) {
  return (
    <nav aria-label="Buying plan" className="mb-4 flex gap-5 border-b border-line text-[14px]">
      {([["budgets", "Open-to-buy", "/admin/buying"], ["allocation", "Allocation", "/admin/buying/allocation"]] as const).map(([key, label, href]) => (
        <Link key={key} href={href} aria-current={key === active ? "page" : undefined} className={cn("-mb-px border-b-2 pb-2.5", key === active ? "border-ink font-medium" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}
