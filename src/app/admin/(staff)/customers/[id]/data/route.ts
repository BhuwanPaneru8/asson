import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { exportCustomer } from "@/lib/customer-data";
import { db } from "@/lib/db";

/** A customer asked for a copy of their data by phone or message: the owner downloads it for them. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await requirePermission("team.manage");
  const { id } = await params;
  const data = await exportCustomer(id);
  if (!data) return new Response("Customer not found.", { status: 404 });
  await audit(db, me, { action: "customer.export", entity: ["User", id], summary: "Downloaded a customer's data" });
  return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="asson-customer-${id}.json"`, "Cache-Control": "no-store" } });
}
