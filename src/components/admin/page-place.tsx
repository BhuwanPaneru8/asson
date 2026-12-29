"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import type { Subject } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { currentItem, tabAbove, tabsFor } from "./nav-items";

/** Where you are, in the top bar: section, page, and the tab above a single document. The page's own title says the rest. */
export function Breadcrumb() {
  const path = usePathname();
  const item = currentItem(path);
  if (!item) return <span />;
  const tab = tabAbove(path);
  const section = item.group === item.label ? undefined : item.group; // not "Orders > Orders"
  const trail = [{ href: item.href, label: item.label }, ...(tab ? [{ href: tab.href, label: tab.label }] : [])];
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 text-[13.5px]">
      <ol className="flex items-center gap-1.5 text-muted">
        {section && <li>{section}</li>}
        {trail.map((t, i) => (
          <li key={t.href} className="flex items-center gap-1.5">
            {(i > 0 || section) && <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden />}
            {t.href === path ? <span className="text-ink">{t.label}</span> : <Link href={t.href} className="hover:text-ink hover:underline">{t.label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The row of tabs over pages that belong together (Finance, Payroll…). On phones it slides, with the current tab in view. */
export function PageTabs({ who }: { who: Subject }) {
  const path = usePathname();
  const month = useSearchParams().get("month");
  const current = useRef<HTMLAnchorElement>(null);
  const tabs = tabsFor(path, who);
  useEffect(() => { const el = current.current, box = el?.parentElement; if (el && box) box.scrollLeft = el.offsetLeft - 16; }, [path]);
  if (!tabs.length) return null;
  return (
    <nav aria-label="Section pages" className="border-b border-line bg-white print:hidden">
      <div className="no-scrollbar relative flex gap-6 overflow-x-auto px-4 md:px-8">
        {tabs.map((t) => {
          const active = t.href === path;
          return <Link key={t.href} ref={active ? current : undefined} href={t.keep && month ? `${t.href}?${t.keep}=${encodeURIComponent(month)}` : t.href} aria-current={active ? "page" : undefined} className={cn("flex h-12 shrink-0 items-center border-b-2 text-[14px]", active ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink")}>{t.label}</Link>;
        })}
      </div>
    </nav>
  );
}
