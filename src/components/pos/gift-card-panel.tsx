"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Gift, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { checkGiftCard, sellGiftCardAction, shiftGiftCards, voidGiftCardAction, type ShiftCard, type SoldCard } from "@/actions/gift-cards";
import { store } from "@/lib/config";
import { cn, formatDateTime, formatPrice } from "@/lib/utils";
import { printOfflineReceipt } from "./offline-till";
import { CodeOnce, GiftCardSlip } from "./gift-card-slip";

const METHODS = [["CASH", "Cash"], ["ESEWA_QR", "eSewa QR"], ["KHALTI_QR", "Khalti QR"], ["FONEPAY_QR", "Fonepay QR"], ["CARD", "Card"]] as const;
type Method = (typeof METHODS)[number][0];
const QUICK = [500, 1000, 2000, 5000];
const paisa = (s: string) => Math.round((Number(s.replace(/[^\d.]/g, "")) || 0) * 100);
const newRef = () => `gift-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const field = "mt-1.5 h-11 w-full rounded-md border border-line bg-white px-3 text-[15px] outline-none focus:border-ink";
const { minValue, maxValue } = store.giftCards;

/** Sell a gift card, check a balance, and undo a mistaken sale from this shift. */
export function GiftCardPanel({ shop, canApprove }: { shop: string; canApprove: boolean }) {
  const [value, setValue] = useState("");
  const [method, setMethod] = useState<Method>("CASH");
  const [given, setGiven] = useState("");
  const [reference, setReference] = useState("");
  const [buyer, setBuyer] = useState({ name: "", phone: "" });
  const [sold, setSold] = useState<(SoldCard & { at: string }) | null>(null);
  const [cards, setCards] = useState<ShiftCard[]>([]);
  const [undo, setUndo] = useState<{ id: string; reason: string; pin: string } | null>(null);
  const [code, setCode] = useState("");
  const [found, setFound] = useState<{ no: string; balance: number } | null>(null);
  const [selling, startSell] = useTransition();
  const [checking, startCheck] = useTransition();
  const [undoing, startUndo] = useTransition();
  const ref = useRef(newRef());

  const load = () => startUndo(async () => setCards(await shiftGiftCards().catch(() => [])));
  useEffect(() => { load(); }, []);

  const amount = paisa(value);
  const badValue = amount < minValue || amount > maxValue || amount % 100 !== 0;
  const received = given ? paisa(given) : amount;

  const sell = (e: React.FormEvent) => {
    e.preventDefault();
    startSell(async () => {
      const r = await sellGiftCardAction({
        clientRef: ref.current, value: amount, method, tendered: method === "CASH" ? received : undefined,
        reference: method === "CASH" ? undefined : reference || undefined, buyerName: buyer.name || undefined, buyerPhone: buyer.phone,
      }).catch(() => null);
      // same reference on the next try, so a sale that did go through isn't made twice
      if (!r) { toast.error("No answer from the server. Press Sell again: it won't be sold twice."); return; }
      if (!r.ok) { toast.error(r.error); return; }
      setSold({ ...r.card, at: new Date().toISOString() });
      ref.current = newRef();
      setValue(""); setGiven(""); setReference(""); setBuyer({ name: "", phone: "" });
      load();
    });
  };

  const check = (e: React.FormEvent) => {
    e.preventDefault();
    startCheck(async () => {
      const r = await checkGiftCard(code).catch(() => null);
      if (!r?.ok) { setFound(null); toast.error(r?.error ?? "No connection."); return; }
      setFound(r); setCode("");
    });
  };

  const doUndo = () => undo && startUndo(async () => {
    const r = await voidGiftCardAction(undo.id, undo.reason, canApprove ? undefined : undo.pin).catch(() => null);
    if (!r?.ok) { toast.error(r?.error ?? "No connection."); return; }
    toast.success(r.message, { duration: 10_000 });
    if (sold?.id === undo.id) setSold(null);
    setUndo(null);
    load();
  });

  return (
    <div className="mx-auto grid max-w-4xl gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-line bg-white p-5">
        <h1 className="flex items-center gap-2 text-[18px] font-semibold"><Gift className="h-5 w-5" aria-hidden /> Sell a gift card</h1>
        {sold ? (
          <div role="status">
            <p className="mt-3 text-[13px] uppercase tracking-wider text-success">Gift card sold</p>
            <CodeOnce card={sold} />
            {sold.change > 0 && <p className="mt-3 rounded-md bg-warn-soft p-3 text-[18px] font-semibold text-warn">Give change: {formatPrice(sold.change)}</p>}
            <div className="mt-4 flex gap-2">
              <button onClick={printOfflineReceipt} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line hover:border-ink"><Printer className="h-4 w-4" aria-hidden /> Print slip</button>
              <button onClick={() => setSold(null)} className="h-11 flex-1 rounded-md bg-ink font-medium text-white">Done, it&apos;s printed</button>
            </div>
            <GiftCardSlip card={sold} shop={shop} at={sold.at} />
          </div>
        ) : (
          <form onSubmit={sell} className="mt-4 space-y-3 text-[13px] font-medium text-ink-soft">
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK.map((q) => <button type="button" key={q} onClick={() => setValue(String(q))} className={cn("h-10 rounded-md border text-[13.5px] tabular-nums", amount === q * 100 ? "border-ink" : "border-line")}>{formatPrice(q * 100)}</button>)}
            </div>
            <label className="block">Value (Rs.)
              <input value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={cn(field, "text-[18px] tabular-nums")} />
            </label>
            <p className="text-[12.5px] font-normal text-muted">{formatPrice(minValue)} to {formatPrice(maxValue)}. No discounts or points on gift cards.</p>
            <label className="block">Paid by
              <select value={method} onChange={(e) => setMethod(e.target.value as Method)} className={field}>{METHODS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
            </label>
            {method === "CASH"
              ? <label className="block">Cash received (Rs.)<input value={given} onChange={(e) => setGiven(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={value || "0"} className={cn(field, "tabular-nums")} /></label>
              : <label className="block">Transaction ID (optional)<input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} className={field} /></label>}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">Buyer&apos;s name (optional)<input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} maxLength={80} className={field} /></label>
              <label className="block">Mobile (optional)<input value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} inputMode="numeric" className={field} /></label>
            </div>
            <button disabled={selling || badValue || (method === "CASH" && received < amount)} className="h-12 w-full rounded-md bg-ink text-[15px] font-semibold text-white disabled:opacity-40">{selling ? "Selling…" : `Sell gift card${amount ? ` · ${formatPrice(amount)}` : ""}`}</button>
          </form>
        )}
      </section>

      <div className="space-y-4">
        <section className="rounded-lg border border-line bg-white p-5">
          <h2 className="text-[16px] font-semibold">Check a balance</h2>
          <form onSubmit={check} className="mt-3 flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Scan or type the code" aria-label="Gift card code to check" autoComplete="off" className="h-11 min-w-0 flex-1 rounded-md border border-line px-3 font-mono text-[14px] outline-none focus:border-ink" />
            <button disabled={checking || !code.trim()} className="flex h-11 items-center gap-1.5 rounded-md border border-line px-4 text-[14px] hover:border-ink disabled:opacity-40"><Search className="h-4 w-4" aria-hidden /> Check</button>
          </form>
          {found && <p role="status" className="mt-3 text-[14px]">{found.no}: <b className="text-[18px] tabular-nums">{formatPrice(found.balance)}</b> left</p>}
          <p className="mt-3 text-[12.5px] text-muted">To spend it: Sale → add the items → pay with Gift card.</p>
        </section>

        <section className="rounded-lg border border-line bg-white">
          <h2 className="border-b border-line px-5 py-3 text-[14.5px] font-semibold">Sold on this shift</h2>
          {!cards.length && <p className="px-5 py-4 text-[13.5px] text-muted">None yet.</p>}
          <ul className="divide-y divide-line text-[13.5px]">
            {cards.map((c) => (
              <li key={c.id} className="px-5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className={cn(c.status === "VOID" && "text-muted line-through")}>{c.no}<span className="block text-[12.5px] text-muted">{formatDateTime(c.at)} · {METHODS.find(([id]) => id === c.method)?.[1]}</span></span>
                  <span className="flex items-center gap-3"><b className="font-medium tabular-nums">{formatPrice(c.value)}</b>
                    {c.canUndo && undo?.id !== c.id && <button onClick={() => setUndo({ id: c.id, reason: "", pin: "" })} className="text-[13px] underline underline-offset-4">Undo sale</button>}</span>
                </div>
                {undo?.id === c.id && (
                  <div className="mt-3 space-y-2 rounded-md bg-cloud/60 p-3">
                    <p className="text-[12.5px]">Only for a mistake: the card stops working and the money goes back to the customer.</p>
                    <input value={undo.reason} onChange={(e) => setUndo({ ...undo, reason: e.target.value })} placeholder="What went wrong?" aria-label="Reason for undoing the sale" className="h-10 w-full rounded-md border border-line bg-white px-3" />
                    {!canApprove && <input value={undo.pin} onChange={(e) => setUndo({ ...undo, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} type="password" inputMode="numeric" placeholder="Manager PIN" aria-label="Manager PIN" className="h-10 w-full rounded-md border border-line bg-white px-3" />}
                    <div className="flex gap-2">
                      <button onClick={doUndo} disabled={undoing || undo.reason.trim().length < 3 || (!canApprove && undo.pin.length < 4)} className="h-10 flex-1 rounded-md bg-danger font-medium text-white disabled:opacity-40">Undo and give back {formatPrice(c.value)}</button>
                      <button onClick={() => setUndo(null)} className="h-10 rounded-md border border-line bg-white px-3">Keep</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
