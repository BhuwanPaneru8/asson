"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { eraseCustomerAccount, saveCustomerNote } from "@/actions/admin/customers";

const input = "h-10 w-full rounded-md border border-line bg-white px-3 text-[14px] outline-none focus:border-ink";

export function CustomerNoteForm({ id }: { id: string }) {
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="space-y-2 p-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveCustomerNote({ id, body }); if (r.ok) setBody(""); else toast.error(r.error); }); }}>
      <textarea className={`${input} h-20 py-2`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} aria-label="New note" placeholder="Sizes they wear, a promise made…" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-muted">Stick to facts: they can ask to read it.</p>
        <button className="h-10 rounded-md bg-ink px-4 text-[14px] font-medium text-white disabled:opacity-40" disabled={pending || body.trim().length < 3}>Add note</button>
      </div>
    </form>
  );
}

export function EraseCustomer({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!open) return <button className="text-[13.5px] font-medium text-danger underline underline-offset-4" onClick={() => setOpen(true)}>Delete this account…</button>;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(""); start(async () => { const r = await eraseCustomerAccount({ id, asked, confirm }); if (r.ok) toast.success("Account deleted"); else setError(r.error); }); }}>
      <p className="text-[13.5px] text-ink-soft">Only when the customer asked. Their name, contact details, addresses, points and notes go for good. Orders and invoices stay.</p>
      {error && <p role="alert" className="text-[13.5px] text-danger">{error}</p>}
      <label className="block text-[13px] font-medium">How they asked, and how you checked it was them<input className={`${input} mt-1`} value={asked} onChange={(e) => setAsked(e.target.value)} maxLength={200} placeholder="Called from the number on the account" /></label>
      <label className="block text-[13px] font-medium">Type DELETE to confirm<input className={`${input} mt-1`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
      <div className="flex gap-2">
        <button className="h-10 rounded-md bg-danger px-4 text-[14px] font-medium text-white disabled:opacity-40" disabled={pending || confirm !== "DELETE" || asked.trim().length < 3}>Delete for good</button>
        <button type="button" className="h-10 rounded-md border border-line px-4 text-[14px]" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
