import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { vacancyBoard, vacancyRef } from "@/lib/recruitment";
import { scopeFor, storeFilter } from "@/lib/scope";
import { formatDate, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { DecideVacancy, RequestVacancy } from "@/components/admin/hiring-forms";

export const metadata = { title: "Hiring" };

export default async function HiringPage() {
  const me = await requirePermission("people");
  const owner = can(me, "team.manage");
  const scope = await scopeFor(me);
  const [board, locations] = await Promise.all([
    vacancyBoard(me),
    db.store.findMany({ where: { active: true, ...storeFilter(scope) }, orderBy: [{ kind: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const requests = board.filter((v) => v.status === "REQUESTED");
  const rest = board.filter((v) => v.status !== "REQUESTED");
  return (
    <>
      <PageHeader title="Hiring" description="Ask for the people you need, then take each candidate from application to first day. Everyone is judged on the same scorecard, and everyone gets a reply." actions={<Link href="/admin/handbook/hiring-process" className="text-[13.5px] underline underline-offset-4">How we hire</Link>} />
      {requests.length > 0 && (
        <Card title={owner ? `Waiting for your approval (${requests.length})` : `Waiting for the owner (${requests.length})`} className="mb-4">
          <ul className="divide-y divide-line">{requests.map((v) => (
            <li key={v.id}>
              <div className="px-5 pt-4 text-[14px]">
                <p className="font-medium">{v.title} <span className="font-normal text-muted">· {v.store?.name ?? "Head office"} · {v.openings} {v.openings === 1 ? "person" : "people"}</span></p>
                <p className="text-[13px] text-muted">{formatPrice(v.payMin)} to {formatPrice(v.payMax)} a month · asked by {v.createdByName}, {formatDate(v.createdAt)}</p>
                <p className="mt-1 pb-3">{v.reason}</p>
              </div>
              {owner && <DecideVacancy id={v.id} />}
            </li>
          ))}</ul>
        </Card>
      )}
      <Card title="Jobs">
        {!rest.length ? <p className="p-8 text-center text-[14px] text-muted">No jobs yet. Ask for the first one below.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[14px]">
            <thead className="border-b border-line bg-cloud/40"><tr><Th>Job</Th><Th>Where</Th><Th>Status</Th><Th className="text-right">New</Th><Th className="text-right">In progress</Th><Th className="text-right">Hired</Th><Th>Apply by</Th></tr></thead>
            <tbody className="divide-y divide-line">{rest.map((v) => (
              <tr key={v.id}>
                <Td><Link href={`/admin/hiring/${v.number}`} className="font-medium underline-offset-4 hover:underline">{v.title}</Link> <span className="text-[12px] text-muted">{vacancyRef(v.number)}</span></Td>
                <Td>{v.store?.name ?? "Head office"}</Td>
                <Td>{v.status === "DECLINED" ? <Pill tone="danger">Declined</Pill> : v.status === "CLOSED" || v.expired ? <Pill>Closed</Pill> : <Pill tone="success">Open</Pill>}{v.status === "DECLINED" && v.decisionNote && <span className="ml-2 text-[12.5px] text-muted">{v.decisionNote}</span>}</Td>
                <Td className="text-right tabular-nums">{v.waiting > 0 ? <b>{v.waiting}</b> : 0}</Td>
                <Td className="text-right tabular-nums">{v.active}</Td>
                <Td className="text-right tabular-nums">{v.hired} of {v.openings}</Td>
                <Td className="whitespace-nowrap">{formatDate(`${v.closesOn}T12:00:00+05:45`)}</Td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
      {(locations.length > 0 || scope.all) && <Card title={owner ? "Open a job" : "Ask for a new person"} className="mt-4"><RequestVacancy locations={locations} headOffice={scope.all} owner={owner} /></Card>}
    </>
  );
}
