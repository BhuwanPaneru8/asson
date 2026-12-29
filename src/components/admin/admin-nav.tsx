"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, Menu, Search, Store } from "lucide-react";
import { logout } from "@/actions/auth";
import { Sheet } from "@/components/ui/sheet";
import type { Subject } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { openJumpTo } from "./jump-to";
import { currentItem, GROUP_ICON, navFor, type Group, type NavItem } from "./nav-items";

type Badges = { orders: number; stock: number };
type Person = { name: string; job: string };

const row = "flex min-h-9 items-center gap-3 rounded-md px-3 py-1.5 text-[14px] transition-colors";
const tone = (active: boolean) => (active ? "bg-cloud font-medium text-ink" : "text-ink-soft hover:bg-cloud/60 hover:text-ink");
const icon = "h-[18px] w-[18px] shrink-0";

function Count({ n, of }: { n: number; of?: "orders" | "stock" }) {
  if (!n) return null;
  return <span className={cn("rounded-full px-1.5 text-[11.5px] font-medium tabular-nums", of === "stock" ? "bg-warn-soft text-warn" : "bg-ink text-white")}>{n > 999 ? "999+" : n}</span>;
}

/**
 * The staff menu: only what this person's job lets them use. Long menus fold into sections, with the section
 * you're in open; short ones (a cashier's) are a plain list, because there's nothing to fold away.
 */
function MenuLinks({ badges, who, onPick }: { badges: Badges; who: Subject; onPick?: () => void }) {
  const path = usePathname();
  const mine = navFor(who);
  const here = currentItem(path);
  const [toggled, setToggled] = useState<Partial<Record<Group, boolean>>>({});
  const plain = mine.length <= 12;
  const groups = [...new Set(mine.flatMap((n) => (n.group ? [n.group] : [])))];

  const link = (n: NavItem, nested: boolean) => (
    <Link key={n.href} href={n.href} onClick={onPick} aria-current={here?.href === n.href ? "page" : undefined} className={cn(row, tone(here?.href === n.href), nested && "pl-[42px]")}>
      {!nested && <n.icon className={icon} strokeWidth={1.6} aria-hidden />}
      <span className="flex-1">{n.label}</span>
      {n.badgeKey && <Count n={badges[n.badgeKey]} of={n.badgeKey} />}
    </Link>
  );

  return (
    <nav className="flex flex-col gap-0.5 px-3 pb-6" aria-label="Staff menu">
      {mine.filter((n) => plain || !n.group).map((n) => link(n, false))}
      {!plain && <div className="mx-3 my-2 border-t border-line" />}
      {!plain && groups.map((g) => {
        const items = mine.filter((n) => n.group === g);
        const open = toggled[g] ?? here?.group === g;
        const Icon = GROUP_ICON[g];
        const waiting = items.find((n) => n.badgeKey && badges[n.badgeKey]);
        return (
          <div key={g}>
            <button type="button" aria-expanded={open} onClick={() => setToggled({ ...toggled, [g]: !open })} className={cn(row, "w-full text-left", here?.group === g ? "font-medium text-ink" : "text-ink-soft hover:bg-cloud/60 hover:text-ink")}>
              <Icon className={icon} strokeWidth={1.6} aria-hidden />
              <span className="flex-1">{g}</span>
              {!open && waiting && <Count n={badges[waiting.badgeKey!]} of={waiting.badgeKey} />}
              <ChevronDown className={cn("h-4 w-4 text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} strokeWidth={1.6} aria-hidden />
            </button>
            {open && <div className="mb-1.5 mt-0.5 flex flex-col gap-0.5">{items.map((n) => link(n, true))}</div>}
          </div>
        );
      })}
    </nav>
  );
}

/** Who's signed in, the shop, and the way out. Always in sight, never at the end of a scroll. */
function Account({ person, onPick }: { person: Person; onPick?: () => void }) {
  const initials = person.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const action = "flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-cloud hover:text-ink";
  return (
    <div className="flex shrink-0 items-center gap-0.5 border-t border-line p-2.5">
      <Link href="/admin/me" onClick={onPick} aria-label="My account & security" title="My account & security" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1.5 hover:bg-cloud">
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cloud text-[12px] font-semibold text-ink-soft">{initials}</span>
        <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium leading-tight">{person.name}</span><span className="block truncate text-[12px] text-muted">{person.job}</span></span>
      </Link>
      <Link href="/" aria-label="View store" title="View store" className={action}><Store className={icon} strokeWidth={1.6} /></Link>
      <form action={logout}><button aria-label="Sign out" title="Sign out" className={action}><LogOut className={icon} strokeWidth={1.6} /></button></form>
    </div>
  );
}

const Wordmark = ({ className }: { className?: string }) => (
  <Link href="/admin" aria-label="Asson admin home" className={cn("font-display leading-none", className)}>asson<span className="text-accent">.</span></Link>
);

/** What people reach for on a phone, best first; the bar shows the first four this person may open. */
const PHONE_BAR = ["/admin/today", "/admin/orders", "/admin/pos", "/admin/inventory", "/admin/products", "/admin/finance", "/admin/care", "/admin/purchasing", "/admin/time"];
const SHORT: Record<string, string> = { "/admin/pos": "Till", "/admin/care": "Care", "/admin/purchasing": "Buying" };

export function AdminNav({ badges, who, person }: { badges: Badges; who: Subject; person: Person }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const mine = navFor(who);
  const bar = PHONE_BAR.flatMap((h) => mine.find((n) => n.href === h) ?? []).slice(0, 4);
  const here = currentItem(path);
  const cell = "relative flex flex-1 flex-col items-center justify-center gap-1 text-[11.5px]";
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <div className="flex h-16 shrink-0 items-center px-6"><Wordmark className="text-[23px]" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><MenuLinks badges={badges} who={who} /></div>
        <Account person={person} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white pl-4 pr-1.5 lg:hidden">
        <Wordmark className="text-[21px]" />
        <button type="button" onClick={openJumpTo} aria-label="Search and go to" className="flex h-11 w-11 items-center justify-center"><Search className="h-5 w-5" strokeWidth={1.6} /></button>
      </header>

      <nav aria-label="Quick menu" className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.75rem+env(safe-area-inset-bottom))] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {bar.map((n) => {
          const active = here?.href === n.href;
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "font-medium text-ink" : "text-muted")}>
              {active && <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 bg-ink" />}
              <n.icon className="h-5 w-5" strokeWidth={active ? 1.9 : 1.6} aria-hidden />
              {SHORT[n.href] ?? n.label}
              {n.badgeKey === "orders" && badges.orders > 0 && <span className="absolute left-1/2 top-1.5 ml-1.5 rounded-full bg-ink px-1 text-[10.5px] font-medium leading-4 text-white">{badges.orders > 99 ? "99+" : badges.orders}</span>}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className={cn(cell, "text-muted")}><Menu className="h-5 w-5" strokeWidth={1.6} aria-hidden />Menu</button>
      </nav>
      <Sheet open={open} onClose={close} side="left" title="Menu" className="bg-white" footer={<Account person={person} onPick={close} />}>
        <div className="pt-3"><MenuLinks badges={badges} who={who} onPick={close} /></div>
      </Sheet>
    </>
  );
}
