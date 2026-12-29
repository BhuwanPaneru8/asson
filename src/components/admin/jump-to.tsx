"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CornerDownLeft, Package, Search, Shirt, Users } from "lucide-react";
import { can, type Subject } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { destinations } from "./nav-items";

const OPEN = "asson:jump-to";
export const openJumpTo = () => window.dispatchEvent(new Event(OPEN));

/** The search box in the top bar. It opens the panel below, as ⌘K / Ctrl K does from anywhere. */
export function JumpToButton() {
  return (
    <button type="button" onClick={openJumpTo} className="flex h-9 w-72 items-center gap-2.5 rounded-md border border-line bg-white px-3 text-[13.5px] text-muted hover:border-ink-soft">
      <Search className="h-4 w-4" strokeWidth={1.6} aria-hidden />
      <span className="flex-1 text-left">Go to a page, order or product</span>
      <kbd className="font-sans text-[12px]">⌘K</kbd>
    </button>
  );
}

/** Go anywhere by typing: a page by any name people use for it, or straight to a search of orders, products or customers. */
export function JumpTo({ who }: { who: Subject }) {
  const router = useRouter();
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);

  useEffect(() => {
    const show = () => { if (dialog.current?.open) return; setQ(""); setAt(0); dialog.current?.showModal(); };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (dialog.current?.open) dialog.current.close(); else show();
    };
    window.addEventListener(OPEN, show);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener(OPEN, show); window.removeEventListener("keydown", onKey); };
  }, []);

  const text = q.trim();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const pages = destinations(who)
    .filter((d) => { const hay = `${d.label} ${d.where} ${d.words}`.toLowerCase(); return words.every((w) => hay.includes(w)); })
    // the page actually called that comes before pages that only mention it
    .sort((a, b) => Number(b.label.toLowerCase().startsWith(text.toLowerCase())) - Number(a.label.toLowerCase().startsWith(text.toLowerCase())))
    .slice(0, 8)
    .map((d) => ({ href: d.href, label: d.label, where: d.where, icon: d.icon }));
  const find = encodeURIComponent(text);
  const searches = !text ? [] : [
    can(who, "orders") && { href: `/admin/orders?q=${find}`, label: `Orders matching “${text}”`, where: "Number, phone or email", icon: Package },
    can(who, "catalog.view") && { href: `/admin/products?q=${find}`, label: `Products matching “${text}”`, where: "Name, brand or SKU", icon: Shirt },
    can(who, "customers") && { href: `/admin/customers?q=${find}`, label: `Customers matching “${text}”`, where: "Name, phone or email", icon: Users },
  ].filter((x) => !!x);
  // an order number or a phone number is a search, not a page
  const rows = /\d{3}/.test(text) ? [...searches, ...pages] : [...pages, ...searches];
  const picked = Math.min(at, rows.length - 1);

  const go = (href: string) => { dialog.current?.close(); router.push(href); };
  const move = (by: number) => {
    const next = (picked + by + rows.length) % rows.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <dialog ref={dialog} aria-label="Go to" onClick={(e) => e.target === dialog.current && dialog.current.close()} className="mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] rounded-lg bg-white p-0 text-ink shadow-2xl backdrop:bg-black/35 max-sm:mt-4">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.6} aria-hidden />
        <input
          autoFocus value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder="Page, order number, product or customer"
          role="combobox" aria-label="Go to" aria-expanded aria-controls={listId} aria-activedescendant={rows.length ? `${listId}-${picked}` : undefined} autoComplete="off" spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) move(1); }
            else if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) move(-1); }
            else if (e.key === "Enter" && rows[picked]) { e.preventDefault(); go(rows[picked].href); }
          }}
          className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted focus-visible:outline-none"
        />
        <button type="button" onClick={() => dialog.current?.close()} className="py-2 text-[13px] text-muted hover:text-ink">Close</button>
      </div>
      <ul ref={list} id={listId} role="listbox" aria-label="Results" className="max-h-[min(26rem,60vh)] overflow-y-auto p-2">
        {rows.map((r, i) => (
          <li key={r.href} id={`${listId}-${i}`} role="option" aria-selected={i === picked} onMouseMove={() => i !== at && setAt(i)} onClick={() => go(r.href)} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-[14.5px]", i === picked && "bg-cloud")}>
            <r.icon className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.6} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <span className="shrink-0 text-[12.5px] text-muted max-sm:hidden">{r.where}</span>
            {i === picked && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.6} aria-hidden />}
          </li>
        ))}
      </ul>
      {!rows.length && <p className="px-5 pb-6 pt-2 text-[14px] text-muted">Nothing in your menu matches that.</p>}
    </dialog>
  );
}
