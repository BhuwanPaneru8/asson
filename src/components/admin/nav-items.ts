import {
  ArrowLeftRight, BadgePercent, Banknote, BookImage, BookOpen, Boxes, CalendarDays, ChartLine, CircleCheckBig, ClipboardCheck, ClipboardList, Clock,
  Building2, Factory, Footprints, Frame, Gauge, Goal, Gift, GraduationCap, HandCoins, Handshake, Headset, History, KeyRound, Languages, LayoutDashboard, LayoutGrid,
  ListChecks, Lock, MapPin, Megaphone, MessageSquareText, Network, Package, PackageCheck, PackageOpen, PackageX, Receipt, RefreshCw,
  ScanBarcode, Send, ServerCog, Settings, Shirt, Star, Store, Target, TicketPercent, Truck, UserCog, UserPlus, Users, UsersRound, Vault, Wallet, Wrench, type LucideIcon,
} from "lucide-react";
import { can, type Permission, type Subject } from "@/lib/permissions";

// The staff menu, in one place: the sidebar, the phone bar, the page tabs, the breadcrumb and "Go to" all read this.
// A new page is one line in NAV (or a tab in TABS when it belongs to a page that's already in the menu).

export type Group = "Sell" | "Orders" | "Products" | "Stock" | "Buying" | "Shops" | "Team" | "Money" | "Grow" | "Settings" | "Learn";
export type NavItem = { href: string; label: string; icon: LucideIcon; perm: Permission; /** also shown to people with this one */ or?: Permission | Permission[]; badgeKey?: "orders" | "stock"; group?: Group; words?: string };

export const GROUP_ICON: Record<Group, LucideIcon> = {
  Sell: ScanBarcode, Orders: Package, Products: Shirt, Stock: Boxes, Buying: ClipboardList, Shops: Store, Team: UsersRound, Money: Wallet, Grow: ChartLine, Settings, Learn: BookOpen,
};

/** `words`: other things people call the page, so "Go to" finds it. Items of a group must sit together. */
export const NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard", words: "home overview" },
  { href: "/admin/today", label: "Today", icon: ListChecks, perm: "self.time", words: "checklist announcements shifts" },
  { href: "/admin/time", label: "My time", icon: Clock, perm: "self.time", words: "clock in out leave holiday payslip" },
  { href: "/admin/approvals", label: "Approvals", icon: CircleCheckBig, perm: "dashboard", words: "approve decide limit request sign off" },
  { href: "/admin/pos", label: "Point of sale", icon: ScanBarcode, perm: "pos.sell", group: "Sell", words: "till pos cashier shift return pickup" },
  { href: "/admin/closing", label: "Daily closing", icon: Lock, perm: "closing", group: "Sell", words: "close day lock" },
  { href: "/admin/cash", label: "Cash", icon: Vault, perm: "closing", group: "Sell", words: "safe deposit petty" },
  { href: "/admin/cod", label: "COD remittance", icon: Banknote, perm: "closing", group: "Sell", words: "cash on delivery courier money" },
  { href: "/admin/gift-cards", label: "Gift cards", icon: Gift, perm: "giftcards", group: "Sell", words: "voucher balance code" },
  { href: "/admin/dealers", label: "Dealers", icon: Building2, perm: "dealers", or: "finance", group: "Sell", words: "wholesale credit limit statement" },
  { href: "/admin/orders", label: "Orders", icon: Package, perm: "orders", badgeKey: "orders", group: "Orders", words: "online call confirm" },
  { href: "/admin/fulfilment", label: "Fulfilment", icon: PackageOpen, perm: "orders", group: "Orders", words: "pack wave manifest hand over" },
  { href: "/admin/picking", label: "Pick lists", icon: PackageCheck, perm: "orders", group: "Orders" },
  { href: "/admin/care", label: "Customer care", icon: Headset, perm: "care", group: "Orders", words: "complaint support case reply" },
  { href: "/admin/notifications", label: "Notifications", icon: MessageSquareText, perm: "orders", group: "Orders", words: "sms texts messages outbox" },
  { href: "/admin/products", label: "Products", icon: Shirt, perm: "catalog.view", group: "Products", words: "catalogue price photos" },
  { href: "/admin/markdowns", label: "Markdowns", icon: BadgePercent, perm: "catalog.price", group: "Products", words: "sale discount price event" },
  { href: "/admin/lookbook", label: "Lookbook", icon: BookImage, perm: "catalog.edit", group: "Products", words: "outfit looks" },
  { href: "/admin/reviews", label: "Reviews", icon: Star, perm: "reviews", group: "Products", words: "ratings" },
  { href: "/admin/nepali", label: "Nepali names", icon: Languages, perm: "catalog.edit", group: "Products", words: "translation" },
  { href: "/admin/inventory", label: "Inventory", icon: Boxes, perm: "catalog.view", badgeKey: "stock", group: "Stock", words: "stock level low sku" },
  { href: "/admin/transfers", label: "Transfers", icon: ArrowLeftRight, perm: "transfers", group: "Stock", words: "move send receive" },
  { href: "/admin/replenishment", label: "Replenishment", icon: RefreshCw, perm: "transfers", group: "Stock", words: "refill shops" },
  { href: "/admin/counts", label: "Stock counts", icon: ClipboardCheck, perm: "stock.count", group: "Stock", words: "stocktake audit" },
  { href: "/admin/bins", label: "Bins", icon: LayoutGrid, perm: "stock.count", group: "Stock", words: "shelf put away" },
  { href: "/admin/damaged", label: "Damaged stock", icon: PackageX, perm: "inventory.adjust", group: "Stock", words: "write off" },
  { href: "/admin/purchasing", label: "Purchasing", icon: ClipboardList, perm: "purchasing", group: "Buying", words: "purchase order po receive reorder" },
  { href: "/admin/buying", label: "Buying plan", icon: Target, perm: "purchasing", group: "Buying", words: "open to buy budget season allocation" },
  { href: "/admin/suppliers", label: "Suppliers", icon: Handshake, perm: "purchasing", group: "Buying", words: "vendor" },
  { href: "/admin/production", label: "Production", icon: Factory, perm: "production", group: "Buying", words: "workshop fabric make" },
  { href: "/admin/network", label: "Network", icon: Network, perm: "insights", group: "Shops", words: "all shops compare" },
  { href: "/admin/scorecard", label: "Shop scorecard", icon: Gauge, perm: "ops.manage", group: "Shops", words: "performance" },
  { href: "/admin/ops", label: "Shop operations", icon: Megaphone, perm: "ops.manage", group: "Shops", words: "announcement checklist" },
  { href: "/admin/visits", label: "Store visits", icon: Footprints, perm: "self.time", group: "Shops", words: "inspection audit" },
  { href: "/admin/vm", label: "Visual merchandising", icon: Frame, perm: "self.time", group: "Shops", words: "display window brief" },
  { href: "/admin/issues", label: "Issues", icon: Wrench, perm: "self.time", group: "Shops", words: "broken repair report" },
  { href: "/admin/people", label: "People", icon: UsersRound, perm: "people", group: "Team", words: "attendance leave staff" },
  { href: "/admin/hiring", label: "Hiring", icon: UserPlus, perm: "people", group: "Team", words: "recruitment job candidate interview apply" },
  { href: "/admin/rosters", label: "Rosters", icon: CalendarDays, perm: "people", group: "Team", words: "shift schedule" },
  { href: "/admin/payroll", label: "Payroll", icon: HandCoins, perm: "payroll", group: "Team", words: "salary payslip" },
  { href: "/admin/finance", label: "Finance", icon: Wallet, perm: "finance", group: "Money", words: "profit loss expense" },
  { href: "/admin/payables", label: "Payables", icon: Receipt, perm: "purchasing", group: "Money", words: "supplier bill pay owe" },
  { href: "/admin/kpis", label: "KPIs", icon: Goal, perm: "insights", or: ["finance", "ops.manage"], group: "Grow", words: "targets goals performance measures scoreboard" },
  { href: "/admin/insights", label: "Insights", icon: ChartLine, perm: "insights", group: "Grow", words: "report forecast kpi search demand" },
  { href: "/admin/customers", label: "Customers", icon: Users, perm: "customers", group: "Grow", words: "accounts" },
  { href: "/admin/coupons", label: "Coupons", icon: TicketPercent, perm: "coupons", group: "Grow", words: "promo code" },
  { href: "/admin/campaigns", label: "Campaigns", icon: Send, perm: "coupons", group: "Grow", words: "sms marketing message offers" },
  { href: "/admin/team", label: "Team & access", icon: UserCog, perm: "team.manage", group: "Settings", words: "permission role invite" },
  { href: "/admin/locations", label: "Locations", icon: MapPin, perm: "locations", group: "Settings", words: "shop warehouse open" },
  { href: "/admin/delivery", label: "Delivery rates", icon: Truck, perm: "delivery", group: "Settings", words: "district shipping fee" },
  { href: "/admin/activity", label: "Activity log", icon: History, perm: "audit", group: "Settings", words: "audit who changed" },
  { href: "/admin/system", label: "System", icon: ServerCog, perm: "system", group: "Settings", words: "health jobs errors backup" },
  { href: "/admin/handbook", label: "Handbook", icon: BookOpen, perm: "self.time", group: "Learn", words: "help guide how to" },
  { href: "/admin/training", label: "Training", icon: GraduationCap, perm: "self.time", group: "Learn", words: "procedure sop sign" },
];

/** On nobody's list, but worth finding: every staff member has it (bottom of the sidebar). */
export const ACCOUNT: NavItem = { href: "/admin/me", label: "My account & security", icon: KeyRound, perm: "self.time", words: "password pin two-step" };

export type Tab = { href: string; label: string; perm: Permission; keep?: "month" };
/** Pages that belong together share a row of tabs. The first tab is the page in the menu. `keep` carries the month over. */
export const TABS: Tab[][] = [
  [
    { href: "/admin/finance", label: "Overview", perm: "finance", keep: "month" },
    { href: "/admin/finance/shops", label: "Profit by shop", perm: "finance", keep: "month" },
    { href: "/admin/finance/budgets", label: "Budgets", perm: "finance", keep: "month" },
    { href: "/admin/finance/bank", label: "Bank statements", perm: "finance" },
    { href: "/admin/finance/invoices", label: "Tax invoices", perm: "finance" },
    { href: "/admin/finance/vat", label: "VAT", perm: "finance" },
    { href: "/admin/finance/close", label: "Month-end close", perm: "finance", keep: "month" },
    { href: "/admin/finance/year", label: "Fiscal year", perm: "finance" },
    { href: "/admin/finance/export", label: "Accounting export", perm: "finance" },
  ],
  [
    { href: "/admin/payroll", label: "Payrolls", perm: "payroll" },
    { href: "/admin/payroll/staff", label: "Pay terms", perm: "payroll" },
    { href: "/admin/payroll/commissions", label: "Sales commission", perm: "payroll" },
    { href: "/admin/payroll/statutory", label: "TDS and SSF deposits", perm: "payroll" },
    { href: "/admin/payroll/tax", label: "Tax bands", perm: "payroll" },
  ],
  [
    { href: "/admin/fulfilment", label: "Packing", perm: "orders" },
    { href: "/admin/fulfilment/deliveries", label: "Deliveries", perm: "orders" },
    { href: "/admin/fulfilment/exchanges", label: "Exchanges", perm: "orders" },
  ],
  [
    { href: "/admin/people", label: "Attendance and leave", perm: "people" },
    { href: "/admin/people/absences", label: "Missed shifts", perm: "people" },
  ],
  [
    { href: "/admin/buying", label: "Open-to-buy", perm: "purchasing" },
    { href: "/admin/buying/allocation", label: "Allocation", perm: "purchasing" },
  ],
  [
    { href: "/admin/production", label: "Production orders", perm: "production" },
    { href: "/admin/production/materials", label: "Fabric & trims", perm: "production" },
    { href: "/admin/production/products", label: "Products & bills of materials", perm: "production" },
  ],
];

const within = (path: string, href: string) => path === href || (href !== "/admin" && path.startsWith(`${href}/`));
/** Of several matches the longest address wins: /admin/finance/vat is VAT, not Finance. */
const closest = <T extends { href: string }>(path: string, list: T[]) => list.filter((x) => within(path, x.href)).sort((a, b) => b.href.length - a.href.length)[0];

export const navFor = (who: Subject) => NAV.filter((n) => can(who, n.perm) || [n.or ?? []].flat().some((p) => can(who, p)));
export const currentItem = (path: string) => (path === ACCOUNT.href ? ACCOUNT : closest(path, NAV));

/** The tab row for a page, and which tab it is. Nothing on a single document inside a section (one payslip, one invoice). */
export function tabsFor(path: string, who: Subject) {
  const set = TABS.find((s) => s.some((t) => t.href === path));
  const tabs = set?.filter((t) => can(who, t.perm)) ?? [];
  return tabs.length > 1 ? tabs : [];
}
/** The tab a page sits under, for the breadcrumb (undefined on the section's own first page). */
export const tabAbove = (path: string) => { const set = TABS.find((s) => within(path, s[0].href)); const t = set && closest(path, set); return t && t !== set[0] ? t : undefined; };

/** Everything "Go to" can open for this person: menu pages, then the pages behind tabs. */
export function destinations(who: Subject) {
  const deeper = TABS.flatMap((set) => {
    const home = NAV.find((n) => n.href === set[0].href)!;
    return set.slice(1).filter((t) => can(who, t.perm)).map((t) => ({ href: t.href, label: t.label, icon: home.icon, where: home.label, words: "" }));
  });
  return [...[...navFor(who), ACCOUNT].map((n) => ({ href: n.href, label: n.label, icon: n.icon, where: n.group ?? "", words: n.words ?? "" })), ...deeper];
}
