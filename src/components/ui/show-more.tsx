"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Phones: a list's first three items, then a button for the rest. Larger screens show the whole list. */
export function ShowMore({ count, label, children }: { count: number; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={cn(!open && "max-md:[&>ul>li:nth-child(n+4)]:hidden")}>{children}</div>
      {!open && count > 3 && <button type="button" onClick={() => setOpen(true)} className="mt-2 h-11 w-full border border-ink text-[14px] font-medium md:hidden">{label}</button>}
    </>
  );
}
