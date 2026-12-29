// Client-safe campaign rules: groups, message length, quiet hours.
import { store } from "./config";

export const AUDIENCES = [
  { key: "champion", label: "Champions", hint: "3+ orders, bought in the last 60 days" },
  { key: "loyal", label: "Loyal", hint: "2+ orders, bought in the last 4 months" },
  { key: "new", label: "New", hint: "first order in the last 60 days" },
  { key: "at_risk", label: "At risk", hint: "repeat buyers, quiet for 4 to 12 months" },
  { key: "one_time", label: "One-time, lapsed", hint: "one order, 2 to 12 months ago" },
  { key: "lost", label: "Lost", hint: "nothing for over a year" },
  { key: "none", label: "No order yet", hint: "signed up for offers, never bought" },
] as const;
export const audienceLabel = (key: string) => AUDIENCES.find((a) => a.key === key)?.label ?? key;

export const CAMPAIGN_STATUS: Record<string, string> = { PENDING: "Waiting for approval", SCHEDULED: "Scheduled", SENDING: "Sending", DONE: "Sent", CANCELLED: "Stopped" };

/** Offers go out in the Nepal daytime only. */
export function inSendWindow(at: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", hourCycle: "h23" }).format(at));
  return hour >= store.campaigns.fromHour && hour < store.campaigns.toHour;
}

export const TOKEN_LENGTH = 12;
export const stopSuffix = (site: string, token: string) => ` Stop: ${site}/stop/${token}`;

export function renderCampaign(body: string, p: { name?: string | null; code?: string | null }) {
  const first = (p.name ?? "").trim().split(/\s+/)[0];
  // function replacers: a "$" in a name or code is text, not a pattern
  return body.replace(/\{name\}/g, () => first || "there").replace(/\{code\}/g, () => p.code ?? "");
}

const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑܧ¿a-zäöñüà^{}\\[~\]|€]*$/;
const GSM_DOUBLE = /[\^{}\\[~\]|€]/g;
/** How many SMS one message costs: 160 characters fit in one (70 in Nepali script), less when it's split. */
export function smsParts(text: string) {
  const plain = GSM.test(text);
  const length = plain ? text.length + (text.match(GSM_DOUBLE)?.length ?? 0) : text.length;
  const [one, many] = plain ? [160, 153] : [70, 67];
  return { length, plain, parts: length <= one ? 1 : Math.ceil(length / many) };
}
