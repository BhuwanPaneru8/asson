import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { store, sortSizes } from "./config";
import { audit, type AuditActor } from "./audit";
import { gradeShops, planAllocation, shopCurve, sizeCurve, type UnitsBySize } from "./allocation-core";
import { categoryTree } from "./open-to-buy";
import { warehouseSpare } from "./rollout";
import { createTransfer, transferNo } from "./transfers";

// Getting a new product into the shops: store grades and size curves from the sales ledger, and a first-allocation
// plan the buyer can change before it becomes one draft transfer per shop (the maths is in allocation-core.ts).
// "Sales" are SALE rows at a location, the same measure replenishment uses, which takes over once the product sells.

type Tx = Prisma.TransactionClient;
type Reader = Tx | typeof db;
const DAY = 86_400_000;
export class AllocationError extends Error {}

type SaleRow = { storeId: string | null; categoryId: string; size: string; units: number; first: Date };

/** Units sold per location, category and size over the history window. */
async function sales(reader: Reader, now: Date): Promise<SaleRow[]> {
  const since = new Date(now.getTime() - store.allocation.historyDays * DAY);
  return reader.$queryRaw<SaleRow[]>`
    SELECT l."storeId", p."categoryId", v."size", (-SUM(l."delta"))::int AS "units", MIN(l."createdAt") AS "first"
    FROM "InventoryLog" l JOIN "Variant" v ON v."id" = l."variantId" JOIN "Product" p ON p."id" = v."productId"
    WHERE l."reason" = 'SALE' AND l."createdAt" >= (${since}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY 1, 2, 3`;
}

const addTo = (m: Record<string, number>, size: string, n: number) => { m[size] = (m[size] ?? 0) + n; };

/** Grades and curves for one department (a top category and everything under it), or for all sales. */
export async function salesProfile(reader: Reader = db, now = new Date()) {
  const [rows, shops, tree] = await Promise.all([
    sales(reader, now),
    reader.store.findMany({ where: { active: true, kind: "SHOP" }, select: { id: true, name: true, district: true }, orderBy: [{ priority: "asc" }, { name: "asc" }] }),
    categoryTree(reader),
  ]);
  const root = (id: string) => { let at = id; for (let i = 0; i < 10; i++) { const p = tree.parents.get(at); if (!p) break; at = p; } return at; };
  const cfg = store.allocation;
  const isShop = new Set(shops.map((s) => s.id));

  /** Shops best first. `departmentId` narrows it to one department when that has enough shop sales to judge by. */
  function grades(departmentId?: string) {
    const inDept = departmentId ? rows.filter((r) => r.storeId && isShop.has(r.storeId) && root(r.categoryId) === departmentId) : [];
    const narrow = inDept.reduce((s, r) => s + r.units, 0) >= cfg.minGradeUnits;
    const units = new Map<string, number>(), first = new Map<string, number>();
    for (const r of narrow ? inDept : rows) if (r.storeId) units.set(r.storeId, (units.get(r.storeId) ?? 0) + r.units);
    // how long a shop has been selling is judged on everything it sells
    for (const r of rows) if (r.storeId) first.set(r.storeId, Math.min(first.get(r.storeId) ?? Infinity, r.first.getTime()));
    const graded = gradeShops(shops.map((s) => ({ storeId: s.id, units: units.get(s.id) ?? 0, sellingDays: first.has(s.id) ? (now.getTime() - first.get(s.id)!) / DAY : 0 })), cfg);
    const info = new Map(shops.map((s) => [s.id, s]));
    return { basis: narrow ? ("department" as const) : ("all" as const), shops: graded.map((g) => ({ ...g, name: info.get(g.storeId)!.name, district: info.get(g.storeId)!.district })) };
  }

  /** The network's size curve for a product in this category, and each shop's own version of it. */
  function curves(categoryId: string, sizes: string[]) {
    const dept = root(categoryId);
    const cat: Record<string, number> = {}, all: Record<string, number> = {}, catAt = new Map<string, Record<string, number>>(), allAt = new Map<string, Record<string, number>>();
    const at = (m: typeof catAt, id: string) => { let u = m.get(id); if (!u) m.set(id, (u = {})); return u; };
    for (const r of rows) {
      if (root(r.categoryId) !== dept) continue;
      addTo(all, r.size, r.units);
      if (r.storeId) addTo(at(allAt, r.storeId), r.size, r.units);
      if (r.categoryId !== categoryId) continue;
      addTo(cat, r.size, r.units);
      if (r.storeId) addTo(at(catAt, r.storeId), r.size, r.units);
    }
    const network = sizeCurve(sizes, cat, all, cfg.minCurveUnits);
    const own = (storeId: string): UnitsBySize => (network.basis === "even" ? {} : ((network.basis === "category" ? catAt : allAt).get(storeId) ?? {}));
    return { network, forShop: (storeId: string) => shopCurve(network, own(storeId), cfg.minCurveUnits) };
  }

  /** Size curves of every category with enough sales, for the overview. */
  function categoryCurves() {
    const by = new Map<string, Record<string, number>>();
    for (const r of rows) { let u = by.get(r.categoryId); if (!u) by.set(r.categoryId, (u = {})); addTo(u, r.size, r.units); }
    return tree.list.flatMap((c) => {
      const u = by.get(c.id), units = u ? Object.values(u).reduce((a, b) => a + b, 0) : 0;
      return u && units >= cfg.minCurveUnits ? [{ categoryId: c.id, label: c.label, units, sizes: sortSizes(Object.keys(u)).map((size) => ({ size, percent: Math.round((u[size] / units) * 100) })) }] : [];
    });
  }
  return { grades, curves, categoryCurves, root, label: tree.label };
}

/** Products a warehouse holds that no shop has ever had: the ones waiting for a first allocation. */
export async function productsToAllocate(take = 50) {
  const rows = await db.product.findMany({
    where: {
      status: { not: "ARCHIVED" },
      variants: { some: { storeStock: { some: { quantity: { gt: 0 }, store: { kind: "WAREHOUSE", active: true } } } }, none: { OR: [{ inventoryLogs: { some: { store: { kind: "SHOP" } } } }, { storeStock: { some: { quantity: { gt: 0 }, store: { kind: "SHOP" } } } }] } },
    },
    orderBy: { createdAt: "desc" }, take,
    select: {
      id: true, name: true, status: true, categoryId: true,
      variants: { select: { storeStock: { where: { store: { kind: "WAREHOUSE", active: true } }, select: { quantity: true } }, transferItems: { where: { transfer: { status: { in: ["DRAFT", "SENT"] }, to: { kind: "SHOP" } } }, select: { quantity: true } } } },
    },
  });
  const sum = (a: { quantity: number }[]) => a.reduce((s, x) => s + x.quantity, 0);
  return rows.map(({ variants, ...p }) => ({ ...p, atWarehouse: variants.reduce((s, v) => s + sum(v.storeStock), 0), planned: variants.reduce((s, v) => s + sum(v.transferItems), 0) }));
}

/** Units per shop and variant that are on the shelf, or drafted or sent to it. */
async function atShops(reader: Reader, variantIds: string[], shopIds: string[]) {
  const [stock, coming] = await Promise.all([
    reader.storeStock.findMany({ where: { variantId: { in: variantIds }, storeId: { in: shopIds }, quantity: { gt: 0 } }, select: { storeId: true, variantId: true, quantity: true } }),
    reader.stockTransferItem.findMany({ where: { variantId: { in: variantIds }, transfer: { toId: { in: shopIds }, status: { in: ["DRAFT", "SENT"] } } }, select: { variantId: true, quantity: true, transfer: { select: { toId: true } } } }),
  ]);
  const have = new Map<string, number>();
  const add = (storeId: string, variantId: string, q: number) => have.set(`${storeId}|${variantId}`, (have.get(`${storeId}|${variantId}`) ?? 0) + q);
  for (const s of stock) add(s.storeId, s.variantId, s.quantity);
  for (const c of coming) add(c.transfer.toId, c.variantId, c.quantity);
  return have;
}

/** A mark of the stock a plan was made from: if it differs when drafting, someone moved stock or drafted already. */
const stamp = (variantIds: string[], spare: Map<string, number>, have: Map<string, number>) =>
  `${variantIds.reduce((s, id) => s + (spare.get(id) ?? 0), 0)}/${[...have.values()].reduce((a, b) => a + b, 0)}`;

const productSelect = { id: true, name: true, status: true, categoryId: true, variants: { select: { id: true, sku: true, color: true, size: true }, orderBy: { position: "asc" as const } } };

/**
 * The first-allocation plan for a product from one warehouse (default: the one holding most of it). What shops
 * already have or have coming counts towards their target, so planning again after drafting suggests nothing more.
 */
export async function allocationPlan(productId: string, opts: { warehouseId?: string; sharePercent?: number } = {}) {
  const product = await db.product.findUnique({ where: { id: productId }, select: productSelect });
  if (!product) return null;
  const ids = product.variants.map((v) => v.id);
  const [profile, held] = await Promise.all([
    salesProfile(),
    db.store.findMany({ where: { active: true, kind: "WAREHOUSE" }, orderBy: [{ priority: "asc" }, { name: "asc" }], select: { id: true, name: true, stock: { where: { variantId: { in: ids } }, select: { quantity: true } } } }),
  ]);
  const warehouses = held.map((w) => ({ id: w.id, name: w.name, units: w.stock.reduce((s, x) => s + x.quantity, 0) }));
  const warehouse = warehouses.find((w) => w.id === opts.warehouseId) ?? [...warehouses].sort((a, b) => b.units - a.units)[0] ?? null;
  const sharePercent = Math.min(100, Math.max(0, Math.round(opts.sharePercent ?? store.allocation.shopSharePercent)));
  const { basis: gradeBasis, shops } = profile.grades(profile.root(product.categoryId));
  const curve = profile.curves(product.categoryId, product.variants.map((v) => v.size));
  const [spare, have] = warehouse ? await Promise.all([warehouseSpare(db, warehouse.id, ids), atShops(db, ids, shops.map((s) => s.storeId))]) : [new Map<string, number>(), new Map<string, number>()];
  const has = (shopId: string, variantId: string) => have.get(`${shopId}|${variantId}`) ?? 0;
  const targets = planAllocation(
    product.variants.map((v) => ({ id: v.id, color: v.color, size: v.size, pool: (spare.get(v.id) ?? 0) + shops.reduce((s, x) => s + has(x.storeId, v.id), 0) })),
    shops.map((s) => ({ id: s.storeId, weight: store.allocation.weights[s.grade], curve: curve.forShop(s.storeId) })),
    { sharePercent, minPerSize: store.allocation.minPerSize },
  );
  const lines = product.variants.map((v) => {
    let left = spare.get(v.id) ?? 0;
    const cells = shops.map((s, i) => { const send = Math.min(left, Math.max(0, targets.get(v.id)![i] - has(s.storeId, v.id))); left -= send; return { have: has(s.storeId, v.id), send }; });
    return { ...v, spare: spare.get(v.id) ?? 0, cells };
  });
  return {
    product: { id: product.id, name: product.name, status: product.status, category: profile.label(product.categoryId) },
    warehouses, warehouse, sharePercent, gradeBasis, shops, lines,
    curve: { basis: curve.network.basis, units: curve.network.units, sizes: Object.entries(curve.network.shares).map(([size, share]) => ({ size, percent: Math.round(share * 100), stockPercent: percentOf(lines, size) })) },
    stamp: stamp(ids, spare, have),
  };
}
const percentOf = (lines: { size: string; spare: number }[], size: string) => { const all = lines.reduce((s, l) => s + l.spare, 0); return all ? Math.round((lines.filter((l) => l.size === size).reduce((s, l) => s + l.spare, 0) / all) * 100) : 0; };
export type AllocationPlan = NonNullable<Awaited<ReturnType<typeof allocationPlan>>>;

/** Turn a (possibly edited) plan into one draft transfer per shop. All or nothing; stock moves only when they're sent. */
export async function draftAllocation(tx: Tx, actor: NonNullable<AuditActor>, d: { productId: string; warehouseId: string; stamp: string; lines: { storeId: string; variantId: string; quantity: number }[] }) {
  await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${d.productId} FOR NO KEY UPDATE`; // one allocation of a product at a time
  const product = await tx.product.findUnique({ where: { id: d.productId }, select: productSelect });
  if (!product) throw new AllocationError("Product not found.");
  const [warehouse, shops] = await Promise.all([
    tx.store.findFirst({ where: { id: d.warehouseId, kind: "WAREHOUSE", active: true }, select: { id: true, name: true } }),
    tx.store.findMany({ where: { kind: "SHOP", active: true }, select: { id: true, name: true } }),
  ]);
  if (!warehouse) throw new AllocationError("Choose an active warehouse.");
  const ids = product.variants.map((v) => v.id), sku = new Map(product.variants.map((v) => [v.id, `${v.color} ${v.size}`])), shopIds = new Set(shops.map((s) => s.id));
  const lines = d.lines.filter((l) => l.quantity > 0);
  if (!lines.length) throw new AllocationError("Give at least one shop some units.");
  if (new Set(d.lines.map((l) => `${l.storeId}|${l.variantId}`)).size !== d.lines.length) throw new AllocationError("Each shop and size once.");
  for (const l of lines) if (!sku.has(l.variantId) || !shopIds.has(l.storeId) || !Number.isInteger(l.quantity)) throw new AllocationError("A shop or size in this plan is no longer available. Refresh and check it.");
  const [spare, have] = await Promise.all([warehouseSpare(tx, warehouse.id, ids), atShops(tx, ids, [...shopIds])]);
  if (stamp(ids, spare, have) !== d.stamp) throw new AllocationError("Stock moved, or someone drafted this, since you opened the plan. Refresh to see the latest.");
  for (const id of ids) {
    const want = lines.filter((l) => l.variantId === id).reduce((s, l) => s + l.quantity, 0);
    if (want > (spare.get(id) ?? 0)) throw new AllocationError(`${sku.get(id)}: ${want} planned, but ${warehouse.name} can spare ${spare.get(id) ?? 0}.`);
  }
  const drafted: string[] = [];
  for (const shop of shops) {
    const items = lines.filter((l) => l.storeId === shop.id).map((l) => ({ variantId: l.variantId, quantity: l.quantity }));
    if (!items.length) continue;
    const t = await createTransfer(tx, actor, { fromId: warehouse.id, toId: shop.id, note: `First allocation: ${product.name}`, items });
    drafted.push(transferNo(t.number));
  }
  const units = lines.reduce((s, l) => s + l.quantity, 0);
  await audit(tx, actor, { action: "allocation.draft", entity: ["Product", product.id], summary: `First allocation of ${product.name}: ${units} unit${units === 1 ? "" : "s"} from ${warehouse.name} to ${drafted.length} shop${drafted.length === 1 ? "" : "s"} (${drafted.join(", ")})` });
  return { drafted, units };
}
