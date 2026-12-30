import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { audit, type AuditActor } from "./audit";
import { hashPassword } from "./auth";
import { profileConsent, setConsent } from "./consent";
import { db } from "./db";
import { REFUND_DUE } from "./refunds";

// The copy of their data a customer may ask for, and deleting an account (the staff page: lib/customer-profile.ts). The privacy policy (lib/policies.ts) promises the last two.
//
// Deleting: the person's name, contact and sign-in details, addresses, birthday, wishlist, bag, alerts and staff
// notes go at once and for good. Orders, invoices and refunds stay as they are: tax law requires them for years.

type Tx = Prisma.TransactionClient;
export class CustomerDataError extends Error {}
export const FORMER = "Former customer";
const GONE = ["CANCELLED", "RETURNED"] as const;
const FINISHED = ["DELIVERED", ...GONE] as const;

/** Everything we hold about this account, for the person themself. Never another person's details or our secrets. */
export async function exportCustomer(id: string) {
  const u = await db.user.findUnique({
    where: { id },
    select: {
      name: true, email: true, phone: true, birthday: true, points: true, createdAt: true, erasedAt: true, role: true,
      addresses: { select: { fullName: true, phone: true, line1: true, line2: true, city: true, district: true, state: true, postalCode: true, isDefault: true } },
      orders: {
        orderBy: { createdAt: "desc" },
        select: {
          number: true, createdAt: true, status: true, channel: true, email: true, phone: true, shippingAddress: true, paymentMethod: true, paymentStatus: true, customerNote: true,
          subtotal: true, discount: true, shippingFee: true, total: true, items: { select: { name: true, sku: true, color: true, size: true, quantity: true, unitPrice: true } },
        },
      },
      pointsEntries: { orderBy: { createdAt: "desc" }, select: { delta: true, createdAt: true } },
      reviews: { select: { rating: true, title: true, body: true, fit: true, createdAt: true, product: { select: { name: true } } } },
      wishlist: { select: { product: { select: { name: true } } } },
      stockAlerts: { select: { phone: true, createdAt: true, variant: { select: { sku: true } } } },
      careCases: { select: { number: true, subject: true, status: true, name: true, phone: true, email: true, createdAt: true, messages: { where: { kind: { not: "NOTE" } }, orderBy: { createdAt: "asc" }, select: { kind: true, body: true, createdAt: true } } } },
      customerNotes: { select: { body: true, createdAt: true } },
    },
  });
  if (!u || u.erasedAt || u.role !== "CUSTOMER") return null;
  const { role: _role, erasedAt: _erased, ...data } = u;
  return { about: "Amounts are in paisa (Rs 1 = 100). Times are UTC.", exportedAt: new Date().toISOString(), textOffers: await profileConsent(db, id, u.phone), ...data };
}

/** Why this account can't be deleted yet, or null. */
async function blocker(tx: Tx, id: string) {
  if (await tx.order.count({ where: { userId: id, status: { notIn: [...FINISHED] } } })) return "There's an order still on its way. Delete the account once it's delivered or cancelled.";
  if (await tx.order.count({ where: { userId: id, ...REFUND_DUE } })) return "There's a refund still to be paid. Delete the account once it has arrived.";
  if (await tx.careCase.count({ where: { userId: id, status: { not: "RESOLVED" } } })) return "There's an open request with customer care. Delete the account once it's answered.";
  return null;
}

export async function eraseCustomer(tx: Tx, actor: AuditActor, id: string, how: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;
  const u = await tx.user.findUnique({ where: { id }, select: { role: true, phone: true, points: true, erasedAt: true } });
  if (!u || u.role !== "CUSTOMER") throw new CustomerDataError("Only customer accounts can be deleted here.");
  if (u.erasedAt) throw new CustomerDataError("This account was already deleted.");
  const why = await blocker(tx, id);
  if (why) throw new CustomerDataError(why);

  const nobody = `deleted-${id}@deleted.invalid`; // .invalid can never receive mail
  // their own agreement to offers ends; the bare number stays on the "don't text" list
  if (await profileConsent(tx, id, u.phone)) await setConsent(tx, u.phone!, false, { source: "PROFILE", userId: id });
  await tx.marketingConsent.updateMany({ where: { userId: id }, data: { userId: null } });
  // the points book stays whole (it adds up to the balance); its last line takes the balance to nothing
  if (u.points) await tx.pointsEntry.create({ data: { userId: id, delta: -u.points, reason: "ADJUST", note: "Account deleted" } });
  await tx.address.deleteMany({ where: { userId: id } });
  await tx.wishlistItem.deleteMany({ where: { userId: id } });
  await tx.stockAlert.deleteMany({ where: { userId: id } });
  await tx.customerNote.deleteMany({ where: { userId: id } });
  await tx.cart.deleteMany({ where: { userId: id } });
  await tx.careCase.updateMany({ where: { userId: id }, data: { name: FORMER, phone: null, email: nobody } }); // a case must keep a contact
  await tx.user.update({
    where: { id },
    data: {
      name: FORMER, email: nobody, phone: null, birthday: null, googleSub: null, referralCode: null, points: 0,
      passwordHash: await hashPassword(randomBytes(32).toString("hex")), tokenVersion: { increment: 1 }, erasedAt: new Date(),
    },
  });
  await audit(tx, actor, { action: "customer.erase", entity: ["User", id], summary: `Customer account deleted (${how}). Orders and invoices kept.` });
}

export async function addCustomerNote(tx: Tx, me: NonNullable<AuditActor>, id: string, body: string) {
  const u = await tx.user.findUnique({ where: { id }, select: { role: true, erasedAt: true } });
  if (!u || u.role !== "CUSTOMER" || u.erasedAt) throw new CustomerDataError("Customer not found.");
  await tx.customerNote.create({ data: { userId: id, body, byId: me.id, byName: me.name } });
  await audit(tx, me, { action: "customer.note", entity: ["User", id], summary: "Note added to a customer" });
}
