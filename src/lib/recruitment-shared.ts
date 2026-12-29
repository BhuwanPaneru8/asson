// Client-safe hiring rules: stages, the scorecard and its pass mark. The process is the Handbook's
// "Hiring: the process, step by step" and "Interview guide and scorecard"; lib/recruitment.ts enforces it.

export const STAGES = ["APPLIED", "SHORTLISTED", "INTERVIEW", "TRIAL", "REFERENCES", "OFFER", "HIRED"] as const;
export type Stage = (typeof STAGES)[number] | "REJECTED" | "WITHDRAWN";
export const STAGE_LABEL: Record<Stage, string> = {
  APPLIED: "Applied", SHORTLISTED: "Shortlisted", INTERVIEW: "Interview", TRIAL: "Practical trial", REFERENCES: "References",
  OFFER: "Offer", HIRED: "Hired", REJECTED: "Not successful", WITHDRAWN: "Withdrew",
};
export const ACTIVE_STAGES = ["APPLIED", "SHORTLISTED", "INTERVIEW", "TRIAL", "REFERENCES", "OFFER"] as const satisfies readonly Stage[];
export const isActive = (s: Stage) => (ACTIVE_STAGES as readonly Stage[]).includes(s);

export const HOURS_LABEL: Record<string, string> = { FULL_TIME: "Full time", PART_TIME: "Part time", TRAINEE: "Trainee" };
export const SOURCES = ["WEBSITE", "WALK_IN", "REFERRAL", "SOCIAL", "JOB_SITE"] as const;
export const SOURCE_LABEL: Record<string, string> = { WEBSITE: "Careers page", WALK_IN: "Walked in", REFERRAL: "Referred by the team", SOCIAL: "Social media", JOB_SITE: "Job site" };

export const REJECT_REASONS = ["Doesn't have the must-haves", "Interview score too low", "Practical trial not good enough", "References or ID didn't check out", "The job was filled by someone else", "Other"] as const;

export const SCORE_AREAS = [
  { key: "honesty", label: "Honesty and integrity", low: "Blames others, vague", high: "Owns mistakes, specific" },
  { key: "customer", label: "Customer focus", low: "Talks about rules", high: "Talks about the customer's problem" },
  { key: "accuracy", label: "Accuracy and care", low: "Careless answers", high: "Explains how they avoid errors" },
  { key: "skills", label: "Role skills", low: "Can't answer the role questions", high: "Clear, practical, experienced" },
  { key: "attitude", label: "Learning and attitude", low: "Fixed, defensive", high: "Curious, wants to grow" },
] as const;
export type Score = Record<(typeof SCORE_AREAS)[number]["key"], number>;

export const MIN_INTERVIEWERS = 2;
export const PASS_AVERAGE = 3;

/** Can this person go forward? Every rule from the interview guide, with what's missing in words. */
export function verdict(scores: Score[]): { pass: boolean; average: number | null; problems: string[] } {
  const problems: string[] = [];
  if (scores.length < MIN_INTERVIEWERS) problems.push(`${MIN_INTERVIEWERS - scores.length} more scorecard${MIN_INTERVIEWERS - scores.length === 1 ? "" : "s"} needed (at least ${MIN_INTERVIEWERS} interviewers)`);
  if (!scores.length) return { pass: false, average: null, problems };
  const all = scores.flatMap((s) => SCORE_AREAS.map((a) => s[a.key]));
  const average = all.reduce((a, b) => a + b, 0) / all.length;
  if (all.some((n) => n <= 1)) problems.push("someone scored a 1");
  if (average < PASS_AVERAGE) problems.push(`average ${average.toFixed(1)} is below ${PASS_AVERAGE}`);
  if (scores.some((s) => s.honesty < 3)) problems.push("honesty is below 3");
  return { pass: !problems.length, average, problems };
}
