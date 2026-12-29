"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { markPaid, refundOrder } from "@/actions/admin/orders";
import { PAID_WAYS, REFUND_WAYS, type RefundWay } from "@/lib/refunds-shared";
import { formatPrice } from "@/lib/utils";
import { Card } from "./ui";

const input = "h-10 w-full rounded-md border border-line bg-white px-3 text-[13.5px] outline-none focus:border-ink";
const lbl = "mb-1 block text-[13px] font-medium text-ink-soft";

/** Online payment that arrived without the provider confirming it. */
export function MarkPaid({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<RefundWay>(PAID_WAYS[0].id);
  const [reference, setReference] = useState("");
  const [pending, start] = useTransition();
  if (!open) return <button onClick={() => setOpen(true)} className="h-10 w-full rounded-md border border-line bg-white text-[14px] hover:border-ink">Mark payment received</button>;
  return (
    <form className="space-y-2 rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await markPaid({ orderId, method, reference }); if (r.ok) toast.success("Marked paid"); else toast.error(r.error); }); }}>
      <label className={lbl}>Paid by<select className={input} value={method} onChange={(e) => setMethod(e.target.value as RefundWay)}>{PAID_WAYS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
      <label className={lbl}>Transaction number<input className={input} value={reference} onChange={(e) => setReference(e.target.value)} required minLength={4} maxLength={60} /></label>
      <p className="text-[12.5px] text-muted">Check the money is in our account first.</p>
      <button disabled={pending || reference.trim().length < 4} className="h-10 w-full rounded-md bg-ink text-[14px] font-medium text-white disabled:opacity-50">Mark paid</button>
    </form>
  );
}

/** The money still owed on a cancelled or returned order. */
export function RefundForm({ orderId, amount, delivery, canApprove }: { orderId: string; amount: number; delivery: number; canApprove: boolean }) {
  const [method, setMethod] = useState<RefundWay>("ESEWA_QR");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [withDelivery, setWithDelivery] = useState(false);
  const [pin, setPin] = useState("");
  const [pending, start] = useTransition();
  const credit = method === "STORE_CREDIT";
  const total = amount + (withDelivery ? delivery : 0);
  return (
    <Card title={`Refund due: ${formatPrice(total)}`}>
      <form className="space-y-3 px-5 py-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await refundOrder({ orderId, method, reference: credit ? undefined : reference, note, withDelivery, approverPin: canApprove ? undefined : pin });
          if (r.ok) toast.success(r.message); else toast.error(r.error);
        });
      }}>
        <p className="text-[13px] text-muted">{credit ? "This makes a code for the customer to spend here. Send it to them." : "Send the money first, then record it here. The customer gets a text."}</p>
        <label className={lbl}>Sent back by<select className={input} value={method} onChange={(e) => setMethod(e.target.value as RefundWay)}>{REFUND_WAYS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
        {!credit && <label className={lbl}>Refund transaction number<input className={input} value={reference} onChange={(e) => setReference(e.target.value)} required minLength={4} maxLength={60} /></label>}
        {delivery > 0 && <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="h-4 w-4 accent-ink" checked={withDelivery} onChange={(e) => setWithDelivery(e.target.checked)} /> Our mistake: refund the {formatPrice(delivery)} delivery too</label>}
        <label className={lbl}>Note (optional)<input className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
        {!canApprove && <label className={lbl}>Manager&apos;s approval PIN<input className={input} type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} required maxLength={6} /></label>}
        <button disabled={pending || (!credit && reference.trim().length < 4)} className="h-10 w-full rounded-md bg-ink text-[14px] font-medium text-white disabled:opacity-50">{pending ? "Recording…" : `Record refund of ${formatPrice(total)}`}</button>
      </form>
    </Card>
  );
}
