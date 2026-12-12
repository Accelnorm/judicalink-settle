// spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "A release is recorded in the log with its close date"; spec/dispute.md, "Release and settlement record the close date"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"
// The release notice at the outside-world boundary: when a dispute is released, a notice is issued to each party
// in this dispute's own store (the ticket-05 dev-inbox pattern; no email is sent anywhere in this build). The
// notice states only that the step required by the clause has been completed and the date the dispute closed;
// it carries no proposal terms, and each party reads only their own.
import type { Dispute } from "../gen/dispute.ts";
import type { StorageAdapter } from "./documents.ts";
import type { Party } from "./submissions.ts";

export type ReleaseReason = "deadline" | "failure-notice";

const ENTRY_PREFIX = "releaseNotice:";

/** One party's release notice as this dispute's store keeps it: who it was issued to, why, and the close date. */
export interface ReleaseNoticeEntry {
  readonly id: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly closedOn: number;
  readonly reason: ReleaseReason;
  readonly issuedAtMs: number;
  readonly devOnly: true;
  readonly subject: string;
  readonly body: string;
}

/** Why this released dispute was released: a party's written notice of failure is in its log, else the deadline passed. */
export function releaseReasonOf(state: Dispute): ReleaseReason {
  return state.log.some((entry) => entry.tag === "FailureNoticeEntry") ? "failure-notice" : "deadline";
}

const randomHex = (bytes: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Builds the two release notices, one for each party: the step required by the clause has been completed, the
 * dispute closed on its recorded close date, and each party is free to go to arbitration or court. The proposal
 * is confidential and inadmissible by default, and no proposal term is carried in either notice.
 */
export function buildReleaseNotices(input: {
  readonly disputeId: string;
  readonly closedOn: number;
  readonly reason: ReleaseReason;
  readonly issuedAtMs: number;
}): readonly [ReleaseNoticeEntry, ReleaseNoticeEntry] {
  const why =
    input.reason === "failure-notice"
      ? "A party gave written notice that the step had failed, and that notice released the dispute."
      : "The deadline for the rounds passed without every party signing the same version, and that released the dispute.";
  const bodyFor = (party: Party): string =>
    [
      `Release notice for ${party} in dispute ${input.disputeId}.`,
      "",
      "The step required by the clause has been completed: the Judicalink Settle step is over for this dispute.",
      why,
      `The dispute closed on day ${input.closedOn}, recorded in its audit log.`,
      "Each party is free to go to arbitration or court. Any proposal in this dispute is confidential and inadmissible by default.",
      "In this local dev build no email was sent anywhere: this entry in the dispute's own store is the release notice, and a production sending domain is blocked on the owner.",
    ].join("\n");
  const entryFor = (party: Party): ReleaseNoticeEntry => ({
    id: `dev-release_${randomHex(12)}`,
    disputeId: input.disputeId,
    party,
    closedOn: input.closedOn,
    reason: input.reason,
    issuedAtMs: input.issuedAtMs,
    devOnly: true,
    subject: "Judicalink Settle step completed: your dispute is released",
    body: bodyFor(party),
  });
  return [entryFor("Claimant"), entryFor("Respondent")];
}

const entryKey = (disputeId: string, party: Party): string => `${ENTRY_PREFIX}${disputeId}:${party}`;

/** A stored entry read back at the boundary: only this dispute's entry for this party, with its text and close date intact. */
const asEntry = (raw: string, disputeId: string, party: Party): ReleaseNoticeEntry | undefined => {
  try {
    const parsed = JSON.parse(raw) as ReleaseNoticeEntry;
    return parsed.disputeId === disputeId && parsed.party === party && typeof parsed.body === "string" && typeof parsed.closedOn === "number" ? parsed : undefined;
  } catch {
    return undefined;
  }
};

/** Records both parties' release notices for one dispute, keeping any already recorded: releasing a dispute once issues each notice once. */
export async function recordReleaseNotices(
  store: StorageAdapter,
  entries: readonly ReleaseNoticeEntry[],
): Promise<readonly ReleaseNoticeEntry[]> {
  const kept: ReleaseNoticeEntry[] = [];
  for (const entry of entries) {
    const existingRaw = await store.get(entryKey(entry.disputeId, entry.party));
    const existing = existingRaw === undefined ? undefined : asEntry(existingRaw, entry.disputeId, entry.party);
    if (existing !== undefined) {
      kept.push(existing);
    } else {
      await store.put(entryKey(entry.disputeId, entry.party), JSON.stringify(entry));
      kept.push(entry);
    }
  }
  return kept;
}

/** The release notice issued to one party of one dispute, or undefined where the dispute was not released to them. */
export async function releaseNoticeFor(
  store: StorageAdapter,
  disputeId: string,
  party: Party,
): Promise<ReleaseNoticeEntry | undefined> {
  const raw = await store.get(entryKey(disputeId, party));
  return raw === undefined ? undefined : asEntry(raw, disputeId, party);
}
