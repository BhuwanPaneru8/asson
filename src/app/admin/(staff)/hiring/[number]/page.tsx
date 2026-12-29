import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { applicationRef, vacancyDetail, vacancyRef } from "@/lib/recruitment";
import { HOURS_LABEL, SOURCE_LABEL, STAGE_LABEL, STAGES, type Stage } from "@/lib/recruitment-shared";
import { cn, formatDate, formatDateTime, formatPrice, sp } from "@/lib/utils";
import { AdminPager, Card, PageHeader, Pill, Td, Th } from "@/components/admin/ui";
import { AddCandidate, CloseVacancy, TellTheRest } from "@/components/admin/hiring-forms";

type P = { params: Promise<{ number: string }>; searchParams: Promise<{ stage?: string; page?: string }> };
export async function generateMetadata({ params }: P) { return { title: `JOB-${(await params).number}` }; }

const TABS: Stage[] = [...STAGES, "REJECTED", "WITHDRAWN"];

export default async function VacancyPage({ params, searchParams }: P) {
  const me = await requirePermission("people");
  const raw = (await params).number;
  if (!/^\d{1,9}$/.test(raw)) notFound();
  const q = await searchParams;
  const stage = TABS.find((t) => t === sp(q.stage));
  const page = Math.max(1, Math.min(10_000, Number(sp(q.page)) || 1));
  const d = await vacancyDetail(me, Number(raw), { stage, page });
  if (!d) notFound();
  const v = d.vacancy;
  const base = `/admin/hiring/${v.number}`;
  const active = (["APPLIED", "SHORTLISTED", "INTERVIEW", "TRIAL", "REFERENCES", "OFFER"] as const).reduce((s, k) => s + (d.counts[k] ?? 0), 0);
  const tab = (key: Stage | undefined, label: string, n: number) => (
    <Link key={label} href={key ? `${base}?stage=${key}` : base} aria-current={stage === key ? "page" : undefined} className={cn("whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px]", stage === key ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}>{label} ({n})</Link>
  );
  return (
    <>
      <PageHeader title={v.title} description={`${vacancyRef(v.number)} · ${v.store?.name ?? "Head office"} · ${HOURS_LABEL[v.hours] ?? v.hours} · ${formatPrice(v.payMin)} to ${formatPrice(v.payMax)} a month · apply by ${formatDate(`${v.closesOn}T12:00:00+05:45`)}`}
        actions={<>{v.status === "OPEN" && <CloseVacancy id={v.id} />}{v.status === "CLOSED" && d.unanswered > 0 && (d.counts.HIRED ?? 0) >= v.openings && <TellTheRest id={v.id} count={d.unanswered} />}<Link href="/admin/hiring" className="self-center text-[13.5px] underline underline-offset-4">All jobs</Link></>} />
      <nav aria-label="Stages" className="mb-4 flex gap-2 overflow-x-auto pb-1">{tab(undefined, "In progress", active)}{TABS.map((t) => tab(t, STAGE_LABEL[t], d.counts[t] ?? 0))}</nav>
      <Card>
        {!d.rows.length ? <p className="p-8 text-center text-[14px] text-muted">Nobody here{stage ? " at this stage" : " yet"}.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[14px]">
            <thead className="border-b border-line bg-cloud/40"><tr><Th>Candidate</Th><Th>From</Th><Th>Stage</Th><Th>Since</Th><Th>Came through</Th></tr></thead>
            <tbody className="divide-y divide-line">{d.rows.map((a) => (
              <tr key={a.id}>
                <Td>{a.erasedAt ? <span className="text-muted">{a.name}</span> : <Link href={`/admin/hiring/candidate/${a.number}`} className="font-medium underline-offset-4 hover:underline">{a.name}</Link>} <span className="text-[12px] text-muted">{applicationRef(a.number)}</span>{a.knowsStaff && <span className="ml-2"><Pill tone="warn">Knows someone here</Pill></span>}</Td>
                <Td>{a.district ?? "—"}</Td>
                <Td>{STAGE_LABEL[a.stage]}{a.stage === "INTERVIEW" && a.interviewAt && <span className="block text-[12.5px] text-muted">{formatDateTime(a.interviewAt)}</span>}{a.stage === "OFFER" && <span className="block text-[12.5px] text-muted">{a.offerOkAt ? "approved" : "waiting for the owner"}</span>}</Td>
                <Td className="whitespace-nowrap">{formatDate(a.stageAt)}</Td>
                <Td>{SOURCE_LABEL[a.source] ?? a.source}</Td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <AdminPager page={page} pages={d.pages} href={(p) => `${base}?${stage ? `stage=${stage}&` : ""}page=${p}`} />
      </Card>
      {v.status === "OPEN" && <Card className="mt-4"><AddCandidate vacancy={v.number} /></Card>}
    </>
  );
}
