import "server-only";
import type { AuditActor } from "./audit";
import { segmentOf } from "./customer-insights";
import { db } from "./db";
import { ktmDate } from "./pos";
import { REFUND_DUE } from "./refunds";
import { can } from "./permissions";
import { scopeFor } from "./scope";

// One customer on one page: what they bought, brought back, told us and agreed to. Read only.
// Guest orders and calls made with the same mobile number are the same person to a customer, so they're included.

type Viewer = NonNullable<AuditActor> & Parameters<typeof scopeFor>[0];
const TAKE = 25;

export async function customerProfile(id: string, me: Viewer) {
  const person = await db.user.findUnique({
    where: { id },
    select: {
      id: true, name: true, email: true, phone: true, role: true, createdAt: true, points: true, birthday: true, referredById: true, erasedAt: true,
      pointsEntries: { orderBy: { createdAt: "desc" }, take: 8, select: { id: true, delta: true, reason: true, createdAt: true } },
      customerNotes: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, body: true, byName: true, createdAt: true } },
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }], take: 5, select: { id: true, fullName: true, phone: true, line1: true, line2: true, city: true, district: true, isDefault: true } },
      reviews: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, rating: true, title: true, status: true, createdAt: true, product: { select: { name: true, slug: true } } } },
    },
  });
  if (!person) return null;
  // an order placed under another account stays with that account, even when the phone matches
  const theirs = { OR: [{ userId: id }, ...(person.phone ? [{ userId: null, phone: person.phone }] : [])] };
  const seesCare = can(me, "care");
  const scope = seesCare ? await scopeFor(me) : null;
  const [orders, byStatus, kept, returned, returns, refundDue, cases, consent, referred, referrer, refused, counted] = await Promise.all([
    db.order.findMany({ where: theirs, orderBy: { createdAt: "desc" }, take: TAKE, select: { id: true, number: true, status: true, total: true, createdAt: true, channel: true, userId: true, paymentMethod: true, _count: { select: { items: true } } } }),
    db.order.groupBy({ by: ["status"], where: theirs, _count: { _all: true } }),
    db.order.aggregate({ where: { ...theirs, soldAt: { not: null }, status: { notIn: ["RETURNED", "CANCELLED"] } }, _sum: { total: true }, _count: { _all: true }, _min: { soldAt: true }, _max: { soldAt: true } }),
    db.return.aggregate({ where: { order: { ...theirs, soldAt: { not: null }, status: { notIn: ["RETURNED", "CANCELLED"] } } }, _sum: { refundAmount: true } }),
    db.return.findMany({ where: { order: theirs }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, reason: true, refundAmount: true, createdAt: true, order: { select: { id: true, number: true } } } }),
    db.order.count({ where: { AND: [theirs, REFUND_DUE] } }),
    scope ? db.careCase.findMany({
      where: { AND: [{ OR: [{ userId: id }, ...(person.phone ? [{ userId: null, phone: person.phone }] : [])] }, scope.all ? {} : { OR: [{ storeId: null }, { storeId: { in: scope.storeIds } }] }] },
      orderBy: { createdAt: "desc" }, take: 10, select: { number: true, subject: true, status: true, createdAt: true, rating: true },
    }) : null,
    person.phone ? db.marketingConsent.findUnique({ where: { phone: person.phone }, select: { optedIn: true, updatedAt: true } }) : null,
    db.user.count({ where: { referredById: id } }),
    person.referredById ? db.user.findUnique({ where: { id: person.referredById }, select: { id: true, name: true } }) : null,
    db.returnToOrigin.count({ where: { order: theirs } }),
    db.order.aggregate({ where: { ...theirs, status: { notIn: ["RETURNED", "CANCELLED"] } }, _count: { _all: true }, _max: { createdAt: true } }),
  ]);
  const n = (...s: string[]) => byStatus.filter((b) => s.includes(b.status)).reduce((sum, b) => sum + b._count._all, 0);
  const latest = counted._max.createdAt;
  return {
    /** how often and how recently they buy, by the same rules as Insights */
    segment: latest ? segmentOf(counted._count._all, Math.floor((Date.now() - latest.getTime()) / 86_400_000)) : null,
    refused, person, orders, returns, cases, consent, referred, referrer, refundDue,
    totals: {
      orders: byStatus.reduce((s, b) => s + b._count._all, 0), kept: kept._count._all,
      spent: (kept._sum.total ?? 0) - (returned._sum.refundAmount ?? 0),
      open: n("PENDING", "CONFIRMED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY"), cancelled: n("CANCELLED"), returned: n("RETURNED"),
      first: kept._min.soldAt && ktmDate(kept._min.soldAt), last: kept._max.soldAt && ktmDate(kept._max.soldAt),
    },
  };
}
