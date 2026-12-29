"use client";

import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { blockGiftCard, newGiftCardCode, type SoldCard } from "@/actions/gift-cards";
import { printOfflineReceipt } from "@/components/pos/offline-till";
import { CodeOnce, GiftCardSlip } from "@/components/pos/gift-card-slip";

/** A new code for a lost card, and blocking one reported stolen. */
export function GiftCardControls({ id, blocked, hasBalance }: { id: string; blocked: boolean; hasBalance: boolean }) {
  const [reason, setReason] = useState("");
  const [fresh, setFresh] = useState<(SoldCard & { at: string }) | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) => start(async () => {
    const r = await f().catch(() => null);
    if (!r?.ok) { toast.error(r?.error ?? "No connection. Please try again."); return; }
    toast.success(done);
    setReason("");
  });

  if (fresh) return (
    <div className="px-5 py-4" role="status">
      <p className="text-[14px]">The old code no longer works. This is the new one:</p>
      <CodeOnce card={fresh} />
      <div className="mt-4 flex gap-2">
        <button onClick={printOfflineReceipt} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md border border-line hover:border-ink"><Printer className="h-4 w-4" aria-hidden /> Print slip</button>
        <button onClick={() => setFresh(null)} className="h-10 flex-1 rounded-md bg-ink font-medium text-white">Done, it&apos;s printed</button>
      </div>
      <GiftCardSlip card={fresh} at={fresh.at} />
    </div>
  );
  const ready = reason.trim().length >= 3 && !pending;
  return (
    <div className="space-y-3 px-5 py-4 text-[13.5px]">
      <p className="text-muted">Lost card: ask for the sale slip or check the buyer&apos;s name and phone, then give it a new code. Everything here goes in the activity log with your name.</p>
      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Why, and what proof you saw" aria-label="Reason" className="h-10 w-full rounded-md border border-line px-3" />
      <div className="flex flex-wrap gap-2">
        {hasBalance && <button disabled={!ready} onClick={() => run(async () => { const r = await newGiftCardCode(id, reason); if (r.ok) setFresh({ ...r.card, at: new Date().toISOString() }); return r; }, "New code ready")} className="h-10 rounded-md bg-ink px-4 font-medium text-white disabled:opacity-40">Give it a new code</button>}
        <button disabled={!ready} onClick={() => run(() => blockGiftCard(id, !blocked, reason), blocked ? "Unblocked" : "Blocked")} className="h-10 rounded-md border border-line px-4 hover:border-ink disabled:opacity-40">{blocked ? "Unblock" : "Block"}</button>
      </div>
    </div>
  );
}
