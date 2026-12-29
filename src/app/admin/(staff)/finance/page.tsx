import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_LABEL, monthBounds, onTheWay, stockValuation } from "@/lib/finance";
import { ktmDate } from "@/lib/pos";
import { formatDate, formatPrice } from "@/lib/utils";
import { Card, PageHeader } from "@/components/admin/ui";
import { ExpenseForm, RecurringForm } from "@/components/admin/expense-form";
import { giftCardPosition } from "@/lib/gift-cards";
import { isMonthClosed, monthPl } from "@/lib/month-close";
import { marginPercent } from "@/lib/costing";
import { VatNote } from "@/components/admin/vat-note";

export const metadata = { title: "Finance" };
const money = (v: number) => (v < 0 ? `−${formatPrice(-v)}` : formatPrice(v));

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requirePermission("finance");
  const thisMonth = ktmDate().slice(0, 7);
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const { start, end, next } = monthBounds(month);
  const [books, stock, expenses, locations, recurring, way, gift] = await Promise.all([
    monthPl(month),
    stockValuation(),
    db.expense.findMany({ where: { date: { gte: `${month}-01`, lt: `${next}-01` } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { store: { select: { name: true } } } }),
    db.store.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.recurringCost.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }], include: { store: { select: { name: true } } } }),
    onTheWay(),
    giftCardPosition(start, end),
  ]);
  const closed = await isMonthClosed(month);
  const label = new Date(`${month}-15T12:00:00+05:45`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  // closed before today's profit rules: show what was saved then, never a new figure for a closed month
  const { old } = books;
  const pl = old ? { ...books.pl, ...old, grossMargin: marginPercent(old.netSales, old.cogs), stockLosses: 0 } : books.pl;
  const row = (l: string, v: number, opts: { bold?: boolean; neg?: boolean; muted?: boolean } = {}) => (
    <div className={`flex justify-between px-5 py-2 ${opts.bold ? "border-t border-line font-semibold" : ""} ${opts.muted ? "text-muted" : ""}`}>
      <span>{l}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(opts.neg ? -v : v)}</span>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Finance"
        description={`Profit & loss for ${label}. A sale counts on the day it's delivered or collected (till sales at once), a return on the day it comes in, and goods at the cost recorded when they sold.`}
        actions={<form className="flex flex-wrap gap-2"><input type="month" name="month" defaultValue={month} max={thisMonth} aria-label="Month" className="h-10 rounded-md border border-line bg-white px-3 text-[14px]" /><button className="h-10 rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Go</button><Link href={`/admin/finance/shops?month=${month}`} className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Profit by shop</Link><Link href={`/admin/finance/budgets?month=${month}`} className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Budgets</Link><Link href="/admin/finance/bank" className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Bank statements</Link><Link href={`/admin/finance/close?month=${month}`} className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Month-end close</Link><Link href="/admin/finance/invoices" className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Tax invoices</Link><Link href="/admin/finance/vat" className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">VAT</Link><Link href="/admin/finance/year" className="flex h-10 items-center rounded-md border border-line bg-white px-3 text-[14px] hover:border-ink">Fiscal year</Link><Link href="/admin/finance/export" className="flex h-10 items-center rounded-md bg-ink px-3 text-[14px] text-white">Accounting export</Link></form>}
      />
      <VatNote />
      {month === thisMonth && way.orders > 0 && <p className="mb-4 rounded-md bg-cloud px-4 py-3 text-[14px]">On the way: {way.orders} online order{way.orders === 1 ? "" : "s"} worth {formatPrice(way.total)}. They count as sales when they&apos;re delivered or collected.</p>}
      {closed && <p className="mb-4 rounded-md bg-cloud px-4 py-3 text-[14px]">{month} is closed: its expenses, bills and payments are locked. These are the figures saved when it was closed{old ? <>, under the <b>old rules</b> (sales counted when ordered, with VAT)</> : ""}. <Link href={`/admin/finance/close?month=${month}`} className="underline">Month-end close</Link></p>}
      {(pl.unitsWithoutCost > 0 || (!old && pl.lostWithoutCost > 0) || stock.skusWithoutCost > 0) && (
        <p className="mb-4 flex gap-2 rounded-md bg-[#fbf1df] px-4 py-3 text-[14px] text-warn"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {pl.unitsWithoutCost > 0 && `${pl.unitsWithoutCost} units sold this month had no purchase cost, so profit is overstated. `}
          {!old && pl.lostWithoutCost > 0 && `${pl.lostWithoutCost} lost unit${pl.lostWithoutCost === 1 ? "" : "s"} had no purchase cost, so that loss isn't counted. `}
          {stock.skusWithoutCost > 0 && `${stock.skusWithoutCost} SKUs in stock have no cost — set it in the product editor or receive them through a purchase order.`}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Net sales", formatPrice(pl.netSales), old ? `${pl.orders} orders placed` : `${pl.orders} orders delivered or sold`],
          ["Gross profit", formatPrice(pl.grossProfit), `${pl.grossMargin}% margin`],
          ["Net profit", formatPrice(pl.netProfit), `after ${formatPrice(pl.totalExpenses + pl.stockLosses)} expenses${pl.stockLosses ? " and lost stock" : ""}`],
          ["Stock value (cost)", formatPrice(stock.atCost), `${stock.units.toLocaleString("en-IN")} units · retail ${formatPrice(stock.atRetail)}`],
        ].map(([l, v, s]) => <Card key={l} className="p-5"><p className="text-[13px] text-muted">{l}</p><p className="mt-1 text-[18px] font-semibold tabular-nums sm:whitespace-nowrap sm:text-[22px]">{v}</p><p className="text-[12.5px] text-muted">{s}</p></Card>)}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title={`Profit & loss · ${label}`}>
          <div className="py-2 text-[14px]">
            {!old && row("Gross sales", pl.gross)}
            {!old && row("Discounts", pl.discounts, { neg: true, muted: true })}
            {!old && row("Returns & refunds", pl.refunds, { neg: true, muted: true })}
            {row("Net sales", pl.netSales, { bold: true })}
            {!old && pl.vatCollected !== null && <p className="-mt-1 px-5 pb-1 text-[12px] text-muted">VAT collected on top: {formatPrice(pl.vatCollected)}. It belongs to the government and isn&apos;t in these figures.</p>}
            {row("Cost of goods sold", pl.cogs, { neg: true, muted: true })}
            {!old && pl.supplierCredits > 0 && <p className="-mt-1 pb-1 pl-1 text-[12px] text-muted">after {formatPrice(pl.supplierCredits)} of supplier credits for damaged goods sent back</p>}
            {row("Gross profit", pl.grossProfit, { bold: true })}
            {row("Delivery charged to customers", pl.deliveryIncome, { muted: true })}
            {!old && (pl.stockLost !== 0 || pl.courierClaims !== 0) && row("Lost stock (missing, damaged, lost by couriers)", pl.stockLost, { neg: true, muted: true })}
            {!old && pl.courierClaims > 0 && row("Paid by couriers for lost parcels", pl.courierClaims, { muted: true })}
            {old && row("Expenses", pl.totalExpenses, { neg: true, muted: true })}
            {!old && pl.expenses.map((e) => <div key={e.category}>{row(e.label, e.amount, { neg: true, muted: true })}</div>)}
            {row("Net profit", pl.netProfit, { bold: true })}
            {pl.wholesale.orders > 0 && <>
              <p className="mt-2 border-t border-line px-5 pb-1 pt-3 text-[12px] text-muted">Wholesale to dealers, by dispatch date. The figures above are the shops and online only. <Link href="/admin/dealers" className="underline">Dealers</Link></p>
              {row(`Wholesale sales (${pl.wholesale.orders})`, pl.wholesale.sales)}
              {row("Cost of wholesale goods", pl.wholesale.cogs, { neg: true, muted: true })}
              {row("Wholesale gross profit", pl.wholesale.grossProfit, { muted: true })}
              {row("Profit with wholesale", pl.totalProfit, { bold: true })}
              {pl.wholesale.unitsWithoutCost > 0 && <p className="px-5 text-[12px] text-warn">{pl.wholesale.unitsWithoutCost} wholesale units had no purchase cost, so this profit is overstated.</p>}
            </>}
          </div>
        </Card>
        {!old && <Card title="Most profitable products">
          <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
            <thead><tr className="text-left text-[11.5px] uppercase tracking-wider text-muted"><th className="px-5 py-2">Product</th><th className="text-right">Units</th><th className="text-right">Revenue</th><th className="text-right">Profit</th><th className="px-5 text-right">Margin</th></tr></thead>
            <tbody className="divide-y divide-line">
              {pl.products.slice(0, 12).map((p) => (
                <tr key={p.id}><td className="px-5 py-2"><Link href={`/admin/products/${p.id}`} className="hover:underline">{p.name}</Link></td><td className="text-right tabular-nums">{p.units}</td><td className="text-right tabular-nums">{formatPrice(p.revenue)}</td><td className="text-right font-medium tabular-nums">{formatPrice(p.profit)}</td><td className={`px-5 text-right tabular-nums ${p.margin < 30 ? "text-warn" : ""}`}>{p.margin}%</td></tr>
              ))}
            </tbody>
          </table></div>
          {!pl.products.length && <p className="p-5 text-muted">No sales this month.</p>}
        </Card>}
      </div>

      {(gift.opening > 0 || gift.sold > 0 || gift.outstandingNow > 0) && (
        <Card title={`Gift cards · ${label}`} className="mt-4">
          <div className="py-2 text-[14px]">
            {row("Owed at the start of the month", gift.opening, { muted: true })}
            {row("Sold", gift.sold, { muted: true })}
            {gift.voided > 0 && row("Sales undone", gift.voided, { neg: true, muted: true })}
            {row("Spent (now in sales)", gift.spent, { neg: true, muted: true })}
            {gift.returned > 0 && row("Put back by returns and cancellations", gift.returned, { muted: true })}
            {row(month === thisMonth ? "Owed to customers now (liability)" : "Owed at the end of the month (liability)", gift.closing, { bold: true })}
          </div>
          <p className="border-t border-line px-5 py-3 text-[12.5px] text-warn">Your accountant should confirm this treatment: a sold card is counted as money we owe, not as a sale. Sales and VAT are recorded when it&apos;s spent. It isn&apos;t in the profit above. The movements are in <Link href="/admin/finance/export" className="underline">Accounting export</Link>.</p>
        </Card>
      )}

      <Card title="Expenses" className="mt-4">
        <ExpenseForm defaultDate={month === thisMonth ? ktmDate() : `${month}-01`} locations={locations} />
        <div className="overflow-x-auto"><table className="w-full text-[13.5px]">
          <tbody className="divide-y divide-line">
            {expenses.map((e) => (
              <tr key={e.id}><td className="px-5 py-2 text-muted">{formatDate(`${e.date}T12:00:00+05:45`)}</td><td>{EXPENSE_LABEL[e.category]}</td><td>{e.description}{e.paidVia ? <span className="text-muted"> · {e.paidVia}</span> : null}</td><td className="text-[12.5px] text-muted">{e.store?.name ?? "HQ"}</td><td className={`px-5 text-right tabular-nums ${e.amount < 0 ? "text-success" : ""}`}>{formatPrice(e.amount)}</td></tr>
            ))}
          </tbody>
        </table></div>
        {!expenses.length && <p className="px-5 pb-5 text-muted">No expenses recorded for this month.</p>}
      </Card>

      {!old && pl.autoCosts.length > 0 && (
        <Card title="Counted by themselves" className="mt-4">
          <ul className="divide-y divide-line text-[13.5px]">{pl.autoCosts.map((a) => (
            <li key={a.key} className="flex justify-between gap-3 px-5 py-2.5"><Link href={a.href} className="hover:underline">{a.label}</Link><span className="tabular-nums">{money(a.amount)}</span></li>
          ))}</ul>
          <p className="border-t border-line px-5 py-3 text-[12.5px] text-muted">These are already in the profit above. Don&apos;t type them again as expenses: if a courier&apos;s bill includes return fees recorded with the parcels, leave that part out.</p>
        </Card>
      )}

      <Card title="Monthly costs (posted automatically on the 1st)" className="mt-4">
        <ul className="divide-y divide-line">{recurring.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[13.5px]">
            <span className={c.active ? "" : "text-muted line-through"}>{c.store?.name ?? "HQ"} · {EXPENSE_LABEL[c.category]} · {c.description}<span className="text-muted"> · from {c.startMonth}{c.endMonth ? ` to ${c.endMonth}` : ""}</span></span>
            <span className="flex items-center gap-3"><span className="font-medium tabular-nums">{formatPrice(c.amount)}</span><RecurringForm locations={locations} thisMonth={thisMonth} initial={c} /></span>
          </li>
        ))}</ul>
        <div className="border-t border-line"><RecurringForm locations={locations} thisMonth={thisMonth} /></div>
      </Card>
    </>
  );
}
