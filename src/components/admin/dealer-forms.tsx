"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { recordDealerPayment, saveDealerDetails, saveDealerPrice, saveDealerPriceList, saveDealerTerms, voidDealerPayment } from "@/actions/admin/dealers";
import { DISTRICTS } from "@/lib/config";
import { formatPrice } from "@/lib/utils";

const input = "mt-1 h-10 w-full rounded-md border border-line bg-white px-2.5 text-[14px] outline-none focus:border-ink";
const label = "text-[13px] font-medium text-ink-soft";
const primary = "h-10 rounded-md bg-ink px-5 text-[14px] font-medium text-white disabled:opacity-40";
const hint = "block text-[11.5px] font-normal text-muted";
const money = (s: string) => s.replace(/[^\d.]/g, "");

export type DealerDetails = { businessName: string; pan: string; district: string; address: string; contactName: string; phone: string; email: string; note: string };
const EMPTY: DealerDetails = { businessName: "", pan: "", district: "", address: "", contactName: "", phone: "", email: "", note: "" };

export function DealerForm({ id = null, initial = EMPTY }: { id?: string | null; initial?: DealerDetails }) {
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof DealerDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveDealerDetails(id, f);
      if (!r.ok) return void toast.error(r.error);
      toast.success(id ? "Saved" : "Dealer added");
      if (!id) router.push(`/admin/dealers/${r.id}`);
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-2">
      <label className={label}>Business name<input className={input} value={f.businessName} onChange={set("businessName")} required maxLength={120} /><span className={hint}>As registered: it&apos;s printed on their tax invoices</span></label>
      <label className={label}>PAN / VAT no.<input className={input} value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.replace(/\D/g, "").slice(0, 9) })} inputMode="numeric" required placeholder="9 digits" /></label>
      <label className={label}>District<select className={input} value={f.district} onChange={set("district")} required><option value="">Choose…</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className={label}>Address<input className={input} value={f.address} onChange={set("address")} required maxLength={200} /></label>
      <label className={label}>Contact person<input className={input} value={f.contactName} onChange={set("contactName")} required maxLength={80} /></label>
      <label className={label}>Phone<input type="tel" className={input} value={f.phone} onChange={set("phone")} required maxLength={20} /></label>
      <label className={label}>Email<input type="email" className={input} value={f.email} onChange={set("email")} placeholder="Optional" /></label>
      <label className={label}>Note<input className={input} value={f.note} onChange={set("note")} placeholder="Optional" maxLength={500} /></label>
      <div className="flex justify-end sm:col-span-2"><button disabled={pending} className={primary}>{pending ? "Saving…" : id ? "Save details" : "Add dealer"}</button></div>
    </form>
  );
}

export function TermsForm({ id, initial, lists }: { id: string; initial: { creditLimit: number; paymentTermsDays: number; priceListId: string; active: boolean }; lists: { id: string; name: string; discountPercent: number }[] }) {
  const [f, setF] = useState({ creditLimit: String(initial.creditLimit / 100), paymentTermsDays: String(initial.paymentTermsDays), priceListId: initial.priceListId, active: initial.active });
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveDealerTerms(id, f);
      if (r.ok) toast.success("Terms saved"); else toast.error(r.error);
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-2">
      <label className={label}>Credit limit (Rs.)<input className={input} value={f.creditLimit} onChange={(e) => setF({ ...f, creditLimit: money(e.target.value) })} inputMode="decimal" required /><span className={hint}>Orders over it wait for your approval</span></label>
      <label className={label}>Payment terms (days)<input className={input} value={f.paymentTermsDays} onChange={(e) => setF({ ...f, paymentTermsDays: e.target.value.replace(/\D/g, "") })} inputMode="numeric" required /><span className={hint}>Counted from dispatch, for new invoices</span></label>
      <label className={label}>Price list<select className={input} value={f.priceListId} onChange={(e) => setF({ ...f, priceListId: e.target.value })}><option value="">Shop prices</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.discountPercent}% off)</option>)}</select></label>
      <label className="flex items-center gap-2 self-center text-[14px]"><input type="checkbox" className="h-4 w-4 accent-ink" checked={!f.active} onChange={(e) => setF({ ...f, active: !e.target.checked })} /> On hold (no orders, nothing sent)</label>
      <div className="flex justify-end sm:col-span-2"><button disabled={pending} className={primary}>{pending ? "Saving…" : "Save terms"}</button></div>
    </form>
  );
}

const METHODS = [["BANK", "Bank transfer"], ["CHEQUE", "Cheque"], ["CASH", "Cash"], ["ESEWA", "eSewa"], ["KHALTI", "Khalti"], ["FONEPAY", "Fonepay"]] as const;

export function DealerPaymentForm({ dealerId, owed, today }: { dealerId: string; owed: number; today: string }) {
  const [f, setF] = useState({ amount: "", method: "BANK" as (typeof METHODS)[number][0], reference: "", receivedAt: today, note: "" });
  const [clientRef, setRef] = useState(() => crypto.randomUUID()); // the same payment sent twice is recorded once
  const [pending, start] = useTransition();
  const over = Math.round(Number(f.amount || 0) * 100) - owed;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (over > 0 && !confirm(`This is ${formatPrice(over)} more than they owe. Keep the extra as credit for their next invoice?`)) return;
    start(async () => {
      const r = await recordDealerPayment({ ...f, clientRef, dealerId });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Payment recorded${r.credit ? `; ${formatPrice(r.credit)} kept as credit` : ""}`);
      setF({ ...f, amount: "", reference: "", note: "" }); setRef(crypto.randomUUID());
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-2">
      <label className={label}>Amount received (Rs.)<input className={input} value={f.amount} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} inputMode="decimal" required /><span className={hint}>Unpaid invoices: {formatPrice(owed)}. The oldest due are settled first.</span></label>
      <label className={label}>Paid by<select className={input} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as typeof f.method })}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className={label}>Reference{f.method !== "CASH" && " *"}<input className={input} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} required={f.method !== "CASH"} maxLength={60} placeholder={f.method === "CHEQUE" ? "Cheque no." : "Transaction ID"} /></label>
      <label className={label}>Date received<input type="date" className={input} value={f.receivedAt} max={today} onChange={(e) => setF({ ...f, receivedAt: e.target.value })} required /></label>
      <label className={`${label} sm:col-span-2`}>Note<input className={input} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Optional" maxLength={500} /></label>
      <div className="flex justify-end sm:col-span-2"><button disabled={pending} className={primary}>{pending ? "Saving…" : "Record payment"}</button></div>
    </form>
  );
}

export function VoidPayment({ id, no }: { id: string; no: string }) {
  const [pending, start] = useTransition();
  const run = () => {
    const reason = prompt(`Void ${no}? The invoices it paid will be owed again. Reason:`);
    if (!reason) return;
    start(async () => { const r = await voidDealerPayment(id, reason); if (r.ok) toast.success("Payment voided"); else toast.error(r.error); });
  };
  return <button type="button" disabled={pending} onClick={run} aria-label={`Void ${no}`} className="text-[12.5px] text-danger underline underline-offset-2 disabled:opacity-40 print:hidden">Void</button>;
}

export function PriceListForm({ id = null, initial = { name: "", discountPercent: "" } }: { id?: string | null; initial?: { name: string; discountPercent: string } }) {
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveDealerPriceList(id, f);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Price list saved");
      if (!id) { setF(initial); router.push(`/admin/dealers/prices?list=${r.id}`); }
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 p-4">
      <label className={`${label} min-w-40 flex-1`}>Name<input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} placeholder="e.g. Standard dealer" /></label>
      <label className={`${label} w-32`}>% off shop price<input className={input} value={f.discountPercent} onChange={(e) => setF({ ...f, discountPercent: e.target.value.replace(/\D/g, "").slice(0, 2) })} inputMode="numeric" required /></label>
      <button disabled={pending} className={primary}>{pending ? "Saving…" : id ? "Save" : "Add list"}</button>
    </form>
  );
}

export function FixedPrice({ listId, productId, name, price }: { listId: string; productId: string; name: string; price: number | null }) {
  const saved = price == null ? "" : String(price / 100);
  const [v, setV] = useState(saved);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => { const r = await saveDealerPrice(listId, productId, v); if (r.ok) toast.success(v.trim() ? `${name}: fixed price saved` : `${name}: back to the percentage`); else toast.error(r.error); });
  };
  return (
    <form onSubmit={submit} className="flex items-center justify-end gap-2">
      <input value={v} onChange={(e) => setV(money(e.target.value))} inputMode="decimal" aria-label={`Fixed dealer price for ${name} (Rs.)`} placeholder="—" className="h-9 w-24 rounded-md border border-line bg-white px-2 text-right text-[13.5px] outline-none focus:border-ink" />
      <button disabled={pending || v === saved} className="h-9 rounded-md border border-line bg-white px-3 text-[13px] hover:border-ink disabled:opacity-40">Save</button>
    </form>
  );
}

export const OrderLink = ({ id, children }: { id: string; children: React.ReactNode }) => <Link href={`/admin/dealers/orders/${id}`} className="font-medium hover:underline">{children}</Link>;
