import { getCurrentUser } from "@/lib/auth";
import { exportCustomer } from "@/lib/customer-data";
import { withinLimit } from "@/lib/rate-limit";

/** "Download my data": everything we hold about the signed-in customer, as one file. */
export async function GET() {
  const me = await getCurrentUser();
  if (!me) return new Response("Please sign in first.", { status: 401 });
  if (!(await withinLimit(`my-data:${me.id}`, 10, 60 * 60_000))) return new Response("Too many downloads. Please try again later.", { status: 429 });
  const data = await exportCustomer(me.id);
  if (!data) return new Response("Only customer accounts can be downloaded here.", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="asson-my-data.json"', "Cache-Control": "no-store" } });
}
