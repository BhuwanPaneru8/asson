import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { applicationRef, candidate } from "@/lib/recruitment";
import { isActive, SCORE_AREAS, SOURCE_LABEL, STAGE_LABEL } from "@/lib/recruitment-shared";
import { formatDate, formatDateTime, formatPrice } from "@/lib/utils";
import { Card, PageHeader, Pill } from "@/components/admin/ui";
import { FinishOrNote, NextStep } from "@/components/admin/hiring-forms";

type P = { params: Promise<{ number: string }> };
export async function generateMetadata({ params }: P) { return { title: `APP-${(await params).number}` }; }

export default async function CandidatePage({ params }: P) {
  const me = await requirePermission("people");
  const raw = (await params).number;
  if (!/^\d{1,9}$/.test(raw)) notFound();
  const a = await candidate(me, Number(raw));
  if (!a) notFound();
  const v = a.vacancy;
  const facts: [string, React.ReactNode][] = [
    ["Mobile", <a key="p" href={`tel:${a.phone}`} className="underline underline-offset-4">{a.phone}</a>], ["Email", a.email ?? "—"], ["District", a.district ?? "—"], ["Came through", SOURCE_LABEL[a.source] ?? a.source], ["Applied", formatDateTime(a.createdAt)],
    ...(a.interviewAt ? [["Interview", `${formatDateTime(a.interviewAt)}, ${a.interviewPlace ?? ""}`] as [string, React.ReactNode]] : []),
    ...(a.offerPay ? [["Offer", `${formatPrice(a.offerPay)} a month from ${formatDate(`${a.offerStartOn}T12:00:00+05:45`)}`] as [string, React.ReactNode]] : []),
  ];
  const written: [string, string | null][] = [["Experience", a.experience], ["Why Asson", a.why], ["Practical trial", a.trialNotes], ["References", a.referenceNotes]];
  return (
    <>
      <PageHeader title={a.name} description={`${applicationRef(a.number)} · ${v.title}, ${v.store?.name ?? "Head office"}`} actions={<Link href={`/admin/hiring/${v.number}`} className="text-[13.5px] underline underline-offset-4">All candidates</Link>} />
      {a.erasedAt ? <p className="rounded-lg border border-line bg-white p-8 text-center text-muted">This person&apos;s details were erased on {formatDate(a.erasedAt)}, as our privacy policy promises.</p> : (
        <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
          <div className="min-w-0 space-y-4">
            <Card>
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap gap-1.5"><Pill tone={a.stage === "HIRED" ? "success" : a.stage === "REJECTED" ? "danger" : "neutral"}>{STAGE_LABEL[a.stage]}</Pill>{a.closeReason && <Pill>{a.closeReason}</Pill>}</div>
                {a.knowsStaff && <p className="rounded-md bg-[#fbf1df] px-3 py-2 text-[13.5px] text-warn">Knows someone here: {a.knowsStaff}. They can&apos;t interview this person or be their manager.</p>}
                <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">{facts.map(([k, x]) => <div key={k}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="break-words">{x}</dd></div>)}</dl>
                {written.filter(([, x]) => x).map(([k, x]) => <div key={k}><h2 className="text-[13.5px] font-semibold">{k}</h2><p className="mt-0.5 whitespace-pre-line break-words text-[14.5px]">{x}</p></div>)}
              </div>
            </Card>
            {a.scoreCount > 0 && (
              <Card title={`Scorecards (${a.scoreCount})`}>
                {a.scoresHidden ? <p className="p-5 text-[14px] text-muted">Add your own scorecard to see the others, so one opinion doesn&apos;t shape the next.</p> : (
                  <div className="p-5">
                    {a.verdict && <p className={a.verdict.pass ? "mb-3 text-[14px] text-success" : "mb-3 text-[14px] text-warn"}>{a.verdict.pass ? "Passes" : `Not yet: ${a.verdict.problems.join("; ")}`}{a.verdict.average != null ? ` · average ${a.verdict.average.toFixed(1)}` : ""}</p>}
                    <div className="overflow-x-auto"><table className="w-full text-[14px]">
                      <thead><tr className="text-left text-[12.5px] text-muted"><th className="py-1.5 pr-3 font-medium">Area</th>{a.scores.map((s) => <th key={s.id} className="px-3 text-right font-medium">{s.byName}</th>)}</tr></thead>
                      <tbody className="divide-y divide-line">{SCORE_AREAS.map((x) => <tr key={x.key}><td className="py-1.5 pr-3">{x.label}</td>{a.scores.map((s) => <td key={s.id} className="px-3 text-right tabular-nums">{s[x.key]}</td>)}</tr>)}</tbody>
                    </table></div>
                    {a.scores.map((s) => <p key={s.id} className="mt-3 whitespace-pre-line text-[13.5px]"><b>{s.byName}:</b> {s.notes}</p>)}
                  </div>
                )}
              </Card>
            )}
            <Card title="History"><ol className="divide-y divide-line">{a.events.map((e) => <li key={e.id} className="px-5 py-3"><p className="text-[12.5px] text-muted">{e.byName} · {formatDateTime(e.createdAt)}{e.stage ? ` · ${STAGE_LABEL[e.stage]}` : ""}</p><p className="whitespace-pre-line text-[14px]">{e.message}</p></li>)}</ol></Card>
          </div>
          <div className="space-y-4">
            <Card title="Next step"><NextStep id={a.id} name={a.name} phone={a.phone} stage={a.stage} owner={can(me, "team.manage")} iScored={a.iScored} canPass={!!a.verdict?.pass} offerOk={!!a.offerOkAt} email={a.email ?? ""} place={a.interviewPlace ?? v.store?.address ?? ""} pay={a.offerPay ?? 0} payMin={v.payMin} payMax={v.payMax} /></Card>
            <Card><FinishOrNote id={a.id} active={isActive(a.stage)} /></Card>
          </div>
        </div>
      )}
    </>
  );
}
