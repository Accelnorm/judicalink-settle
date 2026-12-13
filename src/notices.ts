// spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"
// The dev notice transport at the outside-world boundary: no email is sent anywhere. Serving emits the spec's
// SendNotice effect; its receipt here is an entry in the localhost dev inbox (the ticket-05 dev-inbox pattern), and
// the machine's recordService then puts the proof of service in the audit log and starts the joining deadline.
// Methods beyond email are recorded as method metadata with a dev/manual completion path; a production sending
// domain and provider are blocked on the owner.
import { JOIN_DAYS } from "../gen/dispute.ts";
import type { StorageAdapter } from "./documents.ts";
import { NOTICE_TEXT } from "./uploads.ts";

/** The notice methods the contract's notice clause may name; email is the minimum this platform always supports. */
export const NOTICE_METHODS = ["email", "courier", "postal", "hand-delivery"] as const;

export type NoticeMethod = (typeof NOTICE_METHODS)[number];

/** The notice method a request names, or undefined where it names none of the methods a notice clause may use. */
export function parseNoticeMethod(raw: unknown): NoticeMethod | undefined {
  return typeof raw === "string" && (NOTICE_METHODS as readonly string[]).includes(raw) ? (raw as NoticeMethod) : undefined;
}

const ENTRY_PREFIX = "devNotice:";

/** One served notice as the local dev inbox keeps it: its content, its method metadata, and its delivery evidence. */
export interface DevNoticeEntry {
  readonly id: string;
  readonly disputeId: string;
  readonly method: NoticeMethod;
  readonly manualCompletion: boolean;
  readonly recipient: string;
  readonly respondentName: string;
  readonly rulesVersion: number;
  readonly servedDay: number;
  readonly joinDeadlineDay: number;
  readonly servedAtMs: number;
  readonly deliveryEvidence: string;
  readonly devOnly: true;
  readonly subject: string;
  readonly body: string;
}

/** What building one dev notice entry needs: the dispute, who it is served on and how, and the deadline the machine will start. */
export interface NoticeBuildInput {
  readonly disputeId: string;
  readonly respondentName: string;
  readonly recipient: string;
  readonly method: NoticeMethod;
  readonly rulesVersion: number;
  readonly servedDay: number;
  readonly respondentShare?: number;
  readonly clauseSettings?: string;
  readonly servedAtMs: number;
}

const randomHex = (bytes: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Builds the notice served on the respondent: the process, the joining deadline (servedDay + the spec's JOIN_DAYS,
 * the same value recordService starts), a link to the Platform Rules version pinned at filing, and the notice that
 * this platform does not represent the respondent. The delivery evidence is this dev inbox entry itself, labelled
 * dev-only: no email is sent anywhere in this build.
 */
export function buildDevNotice(input: NoticeBuildInput): DevNoticeEntry {
  const id = `dev-notice_${randomHex(12)}`;
  const joinDeadlineDay = input.servedDay + JOIN_DAYS;
  const servedAt = new Date(input.servedAtMs).toISOString();
  const manualCompletion = input.method !== "email";
  const lines = [
    "Notice of a Judicalink Settle dispute filed against you.",
    "",
    `Dispute ${input.disputeId} was filed against you, ${input.respondentName}. Judicalink Settle is a neutral platform that proposes a settlement both sides can sign; it does not decide in favour of either side.`,
    "",
    "How to take part:",
    "1. Sign up with this email address and verify your email, so this dispute appears on your dashboard.",
    `2. Acknowledge this notice: ${NOTICE_TEXT}`,
    input.respondentShare === undefined
      ? "3. Pay your allocated share of the fixed fee (shown on your dashboard), then join the dispute."
      : `3. Pay your allocated share of the fixed fee, $${input.respondentShare}, then join the dispute.`,
    ...(input.clauseSettings === undefined
      ? []
      : ["", `The clause settings declared at filing are: ${input.clauseSettings}. They are shown here so you can see the terms you would join under, including any cost penalty, fee allocation and named model.`]),
    "",
    `Deadline to join: day ${joinDeadlineDay} (${JOIN_DAYS} days from service on day ${input.servedDay}). Proof of service is recorded in the dispute's audit log before this deadline starts.`,
    "If the contract contains the Judicalink Settle clause and you do not join by this deadline, the dispute may go ahead without you and a proposal will still be built for your side from the contract and the record. If there is no clause, nothing proceeds until you agree to the process.",
    "",
    `The Platform Rules version pinned when this dispute was filed is v${input.rulesVersion}: /api/rules?version=${input.rulesVersion}. That version never changes for this dispute, and that version stays readable there.`,
    "",
    manualCompletion
      ? `Served by ${input.method} at the contract notice address: in this local dev build the delivery is completed manually, and this dev inbox entry is its record.`
      : "Served by email. In this local dev build no email was sent anywhere: this entry in the localhost dev inbox is the delivery evidence, and a production sending domain is blocked on the owner.",
  ];
  return {
    id,
    disputeId: input.disputeId,
    method: input.method,
    manualCompletion,
    recipient: input.recipient,
    respondentName: input.respondentName,
    rulesVersion: input.rulesVersion,
    servedDay: input.servedDay,
    joinDeadlineDay,
    servedAtMs: input.servedAtMs,
    deliveryEvidence: `dev-local-inbox entry ${id} at ${servedAt} (dev only; no email sent)`,
    devOnly: true,
    subject: "Notice of a Judicalink Settle dispute filed against you",
    body: lines.join("\n"),
  };
}

const entryKey = (disputeId: string, id: string): string => `${ENTRY_PREFIX}${disputeId}:${id}`;

/** Records one served notice in the store's dev inbox under its own key, beside the other notices of the same dispute: no shared index is read and rewritten, so concurrent records cannot drop an entry. */
export async function recordDevNotice(store: StorageAdapter, entry: DevNoticeEntry): Promise<void> {
  await store.put(entryKey(entry.disputeId, entry.id), JSON.stringify(entry));
}

/** The dev notices recorded for one dispute, oldest first: every per-entry key for the dispute, ordered by service time then id. */
export async function devNoticesFor(store: StorageAdapter, disputeId: string): Promise<DevNoticeEntry[]> {
  const entries: DevNoticeEntry[] = [];
  for (const key of await store.keysWithPrefix(entryKey(disputeId, ""))) {
    const raw = await store.get(key);
    if (raw !== undefined) {
      const entry = JSON.parse(raw) as DevNoticeEntry;
      if (entry.disputeId === disputeId) entries.push(entry);
    }
  }
  entries.sort((a, b) => a.servedAtMs - b.servedAtMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return entries;
}
