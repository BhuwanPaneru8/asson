"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { approveWholesaleOrder, cancelWholesaleOrder, dispatchWholesaleOrder, placeWholesaleOrder, searchDealerItems } from "@/actions/admin/dealers";
import { formatPrice } from "@/lib/utils";

const input = "h-10 w-full rounded-md border border-line bg-white px-2.5 text-[14px] outline-none focus:border-ink";
const primary = "h-10 rounded-md bg-ink px-5 text-[14px] font-medium text-white disabled:opacity-40";
type Item = Awaited<ReturnType<typeof searchDealerItems>>[number];

export function NewOrder({ dealerId, creditLimit, exposure }: { dealerId: string; creditLimit: number; exposure: number }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Item[] | null>(null);
  const [lines, setLines] = useState<(Item & { qty: string })[]>([]);
  const [note, setNote] = useState("");
  const [clientRef] = useState(() => crypto.randomUUID()); // the same order sent twice is saved once
  const [searching, search] = useTransition();
  const [saving, save] = useTransition();
  const router = useRouter();
  const total = lines.reduce((s, l) => s + l.price * Number(l.qty || 0), 0);
  const pieces = lines.reduce((s, l) => s + Number(l.qty || 0), 0);
  const after = exposure + total, over = after > creditLimit;

  const find = (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim()) search(async () => setFound(await searchDealerItems(dealerId, q)));
  };
  const setQty = (item: Item, qty: string) => {
    const clean = qty.replace(/\D/g, "").slice(0, 5);
    setLines((ls) => (ls.some((l) => l.variantId === item.variantId) ? ls.map((l) => (l.variantId === item.variantId ? { ...l, qty: clean } : l)) : [...ls, { ...item, qty: clean }]));
  };
  const place = () => save(async () => {
    const r = await placeWholesaleOrder({ clientRef, dealerId, note, expectedTotal: total, lines: lines.filter((l) => Number(l.qty) > 0).map((l) => ({ variantId: l.variantId, quantity: Number(l.qty) })) });
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.waiting ? `${r.number} saved: it waits for the owner's approval` : `${r.number} is ready to send`);
    router.push(`/admin/dealers/orders/${r.id}`);
  });

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-lg border border-line bg-white" aria-label="Find items">
        <form onSubmit={find} className="flex gap-2 border-b border-line p-4">
          <input className={input} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Product, colour, size or SKU" placeholder="Product, colour, size or SKU" autoFocus />
          <button disabled={searching} className={`${primary} flex items-center gap-2`}><Search className="h-4 w-4" aria-hidden />{searching ? "Finding…" : "Find"}</button>
        </form>
        {found && !found.length && <p className="p-4 text-[14px] text-muted">Nothing found. Only products on sale can be ordered.</p>}
        <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">{found?.map((v) => {
          const what = `${v.name} ${v.color} ${v.size}`;
          return (
            <li key={v.variantId} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{v.name}</span><span className="text-muted">{v.color} / {v.size} · {v.stock} in stock</span></span>
              <span className="text-right tabular-nums">{formatPrice(v.price)}{v.price < v.shopPrice && <s className="block text-[12px] text-muted">{formatPrice(v.shopPrice)}</s>}</span>
              <input value={lines.find((l) => l.variantId === v.variantId)?.qty ?? ""} onChange={(e) => setQty(v, e.target.value)} inputMode="numeric" placeholder="0" aria-label={`Quantity of ${what}`} className="h-9 w-16 rounded-md border border-line px-2 text-right outline-none focus:border-ink" />
            </li>
          );
        })}</ul>
        {found && found.length >= 40 && <p className="border-t border-line p-3 text-[12.5px] text-muted">Showing the first 40. Add a colour or size to narrow it down.</p>}
      </section>

      <section className="self-start rounded-lg border border-line bg-white" aria-label="This order">
        <h2 className="border-b border-line px-4 py-3.5 text-[14.5px] font-semibold">This order</h2>
        {!lines.length ? <p className="p-4 text-[14px] text-muted">Find items and type how many of each.</p> : (
          <ul className="divide-y divide-line">{lines.map((l) => (
            <li key={l.variantId} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.name}</span><span className="text-muted">{l.color} / {l.size} · {formatPrice(l.price)}</span>{Number(l.qty) > l.stock && <span className="block text-[12px] text-warn">Only {l.stock} in stock across all locations</span>}</span>
              <span className="tabular-nums">× {Number(l.qty || 0)}</span>
              <span className="w-24 text-right font-medium tabular-nums">{formatPrice(l.price * Number(l.qty || 0))}</span>
              <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.variantId !== l.variantId))} aria-label={`Remove ${l.name} ${l.color} ${l.size}`}><X className="h-4 w-4 text-muted hover:text-ink" /></button>
            </li>
          ))}</ul>
        )}
        <div className="space-y-3 border-t border-line p-4 text-[14px]">
          <p className="flex justify-between text-[16px] font-semibold"><span>Total incl. VAT · {pieces} pcs</span><span className="tabular-nums" data-testid="order-total">{formatPrice(total)}</span></p>
          <p className="flex justify-between text-muted"><span>They will owe / limit</span><span className="tabular-nums">{formatPrice(after)} / {formatPrice(creditLimit)}</span></p>
          {over && total > 0 && <p className="rounded-md bg-[#fbf1df] px-3 py-2 text-[13px] text-warn">Over the credit limit by {formatPrice(after - creditLimit)}: the owner has to approve this order before it can be sent.</p>}
          <label className="block text-[13px] font-medium text-ink-soft">Note<input className={`mt-1 ${input}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" maxLength={500} /></label>
          <button type="button" onClick={place} disabled={saving || !pieces} className={`${primary} w-full`}>{saving ? "Saving…" : "Save order"}</button>
        </div>
      </section>
    </div>
  );
}

export function OrderActions({ id, no, canApprove, needsApproval, canSend, locations }: { id: string; no: string; canApprove: boolean; needsApproval: boolean; canSend: boolean; locations: { id: string; name: string; short: number }[] }) {
  const [storeId, setStore] = useState(locations.find((l) => !l.short)?.id ?? "");
  const [pending, start] = useTransition();
  const approve = () => start(async () => { const r = await approveWholesaleOrder(id); if (r.ok) toast.success(`${no} approved`); else toast.error(r.error); });
  const cancel = () => {
    const reason = prompt(`Cancel ${no}? Reason:`);
    if (!reason) return;
    start(async () => { const r = await cancelWholesaleOrder(id, reason); if (r.ok) toast.success(`${no} cancelled`); else toast.error(r.error); });
  };
  const send = () => {
    const from = locations.find((l) => l.id === storeId);
    if (!from || !confirm(`Send ${no} from ${from.name}? This takes the stock and issues a tax invoice, which can't be undone.`)) return;
    start(async () => { const r = await dispatchWholesaleOrder(id, storeId); if (r.ok) toast.success(`Sent. Invoice ${r.invoice}`); else toast.error(r.error); });
  };
  return (
    <div className="space-y-4 p-4 text-[14px]">
      {needsApproval && (canApprove
        ? <button type="button" onClick={approve} disabled={pending} className={`${primary} w-full`}>Approve over the limit</button>
        : <p className="rounded-md bg-[#fbf1df] px-3 py-2 text-[13px] text-warn">Over the credit limit: the owner has to approve it before it can be sent.</p>)}
      {canSend && <>
        <label className="block text-[13px] font-medium text-ink-soft">Send from<select className={`mt-1 ${input}`} value={storeId} onChange={(e) => setStore(e.target.value)}><option value="">Choose…</option>{locations.map((l) => <option key={l.id} value={l.id} disabled={!!l.short}>{l.name}{l.short ? ` (${l.short} pcs short)` : ""}</option>)}</select></label>
        {!locations.some((l) => !l.short) && <p className="text-[13px] text-warn">No location you work at has the whole order. Transfer the missing pieces to one of them first.</p>}
        <button type="button" onClick={send} disabled={pending || !storeId} className={`${primary} w-full`}>{pending ? "Working…" : "Send and issue invoice"}</button>
      </>}
      <button type="button" onClick={cancel} disabled={pending} className="text-[13px] text-danger underline underline-offset-2 disabled:opacity-40">Cancel this order</button>
    </div>
  );
}
