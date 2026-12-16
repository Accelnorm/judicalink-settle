// spec/dispute.md, "Story: Human review before delivery"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"; spec/dispute.md, "Turning review off takes both parties or the clause"; spec/dispute.md, "Every delivered proposal says whether a person reviewed it"; spec/dispute.md, "A neutral from the roster is assigned to the dispute"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"
// The human-review gate at the outside-world boundary: the server-side sample draw for disputes under $50k (the spec's
// `sample` event takes the drawn outcome as its input), when a proposal is waiting in the reviewer queue, and parsing
// a reviewer's edits. The draw uses WebCrypto randomness server-side; the byte itself is never stored or shown.
import { REVIEW_FLOOR, reviewRequired, reviewTurnedOff, type Dispute } from "../gen/dispute.ts";

/** About 1 in 10: a drawn byte whose remainder on this number is 0 samples the proposal. */
export const SAMPLE_EVERY = 10;

/** The sample outcome for one drawn byte: sampled exactly when the byte is a multiple of {@link SAMPLE_EVERY}. */
export function sampledFromByte(byte: number): boolean {
  return byte % SAMPLE_EVERY === 0;
}

/** Draws one sample outcome with WebCrypto randomness; the byte is discarded here and never exposed. */
export function drawSampleOutcome(): boolean {
  return sampledFromByte(crypto.getRandomValues(new Uint8Array(1))[0] ?? 0);
}

/** Whether this proposal is drawn for the random sample: below $50k only, after drafting, before any approval, and never where both parties or the clause turned review off. */
export function shouldDrawSample(state: Dispute): boolean {
  return !state.demo && state.phase === "Proposed" && !state.approved && state.amount < REVIEW_FLOOR && !reviewTurnedOff(state);
}

/** Whether this Mode D draft waits for the assigned arbitrator to adopt it as their own award. Approval never clears it: in Mode D only adoption does. */
export function awaitingAdoption(state: Dispute): boolean {
  return state.terms.mode === "ModeD" && state.phase === "Proposed" && !state.demo;
}

/** Why a proposal waits for a reviewer, in the spec's own terms, or undefined when no review is required. */
export function reviewReason(state: Dispute): string | undefined {
  if (state.demo) return undefined;
  if (awaitingAdoption(state)) return "Arbitrator award: awaiting the arbitrator's adoption";
  if (state.current.escalated) return "cross-check escalated";
  if (state.flagged) return "flagged by a party";
  if (state.sampled) return "random sample";
  if (state.terms.review === "ReviewAlways") return "the clause requires review";
  if (state.amount >= REVIEW_FLOOR && !reviewTurnedOff(state)) return "amount is $50k or more";
  return undefined;
}

/** The review status a party may see: a status and the label only, never queue internals. */
export type ReviewStatus = "in-progress" | "not-required" | "awaiting-review" | "approved" | "delivered-reviewed" | "delivered-unreviewed" | "held-for-reviewer" | "sent-back";

/** The status of a dispute's review gate from its machine state and run stage. */
export function reviewStatusOf(state: Dispute, stage: string | undefined, sentBack: boolean): ReviewStatus {
  if (stage === "held-for-reviewer") return "held-for-reviewer";
  if (state.phase === "Awarded") return "approved";
  if (state.phase === "Delivered") return state.approved ? "delivered-reviewed" : "delivered-unreviewed";
  if (state.phase === "Proposed" && awaitingAdoption(state)) return "awaiting-review";
  if (state.phase === "Proposed" && state.approved) return "approved";
  if (state.phase === "Proposed" && reviewRequired(state)) return "awaiting-review";
  if (sentBack && state.phase === "Drafting") return "sent-back";
  if (state.phase === "Proposed") return "not-required";
  return "in-progress";
}

/** One proposal waiting in the reviewer queue: a leak-held run waits too, at the drafting phase, with no draft yet. */
export interface ReviewQueueEntry {
  readonly disputeId: string;
  readonly version: number;
  readonly amount: number;
  readonly phase: string;
  readonly reason: string;
  readonly heldForReviewer: boolean;
  readonly neutral: number;
  readonly neutralName: string | null;
  readonly neutralEmail: string | null;
  readonly assignedVia: string | null;
  readonly sampleDrawn: boolean;
  readonly sampled: boolean;
  readonly flagged: boolean;
}

/** The queue entry for one dispute, or undefined when nothing waits for a reviewer. The neutral identity is the roster assignment's where one exists. */
export function reviewQueueEntry(args: {
  readonly disputeId: string;
  readonly state: Dispute;
  readonly stage: string | undefined;
  readonly sampleDrawn: boolean;
  readonly neutralName?: string | null;
  readonly neutralEmail?: string | null;
  readonly assignedVia?: string | null;
}): ReviewQueueEntry | undefined {
  const { state, stage } = args;
  const identity = {
    neutralName: args.neutralName ?? null,
    neutralEmail: args.neutralEmail ?? null,
    assignedVia: args.assignedVia ?? null,
  };
  if (stage === "held-for-reviewer") {
    return {
      disputeId: args.disputeId,
      version: state.current.version,
      amount: state.amount,
      phase: state.phase,
      reason: "leak check held the candidate",
      heldForReviewer: true,
      neutral: state.neutral,
      ...identity,
      sampleDrawn: args.sampleDrawn,
      sampled: state.sampled,
      flagged: state.flagged,
    };
  }
  if (state.phase !== "Proposed" || (state.approved && !awaitingAdoption(state)) || (!reviewRequired(state) && !awaitingAdoption(state))) return undefined;
  return {
    disputeId: args.disputeId,
    version: state.current.version,
    amount: state.amount,
    phase: state.phase,
    reason: reviewReason(state) ?? "review required",
    heldForReviewer: false,
    neutral: state.neutral,
    ...identity,
    sampleDrawn: args.sampleDrawn,
    sampled: state.sampled,
    flagged: state.flagged,
  };
}

/** A reviewer's edit, parsed at the boundary: edited deal terms and reasoning, each optional but bounded. */
export interface ReviewEdit {
  readonly dealTerms?: string;
  readonly reasoning?: string;
}

const EDIT_MAX = 8192;

/** Reads a reviewer action body into an edit, or the reason it cannot be applied. */
export function parseReviewEdit(raw: unknown): { ok: true; edit: ReviewEdit } | { ok: false; message: string } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, edit: {} };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "A review action is a JSON object; nothing was changed." };
  const body = raw as Record<string, unknown>;
  const read = (value: unknown, field: string): string | undefined | { error: string } => {
    if (value === undefined) return undefined;
    if (typeof value !== "string" || value.length > EDIT_MAX) return { error: `The edited ${field} must be text of at most ${EDIT_MAX} characters; nothing was changed.` };
    return value;
  };
  const deal = read(body.editedDealTerms, "deal terms");
  if (typeof deal === "object") return { ok: false, message: deal.error };
  const reasoning = read(body.editedReasoning, "reasoning");
  if (typeof reasoning === "object") return { ok: false, message: reasoning.error };
  return {
    ok: true,
    edit: {
      ...(deal !== undefined && deal.trim() !== "" ? { dealTerms: deal } : {}),
      ...(reasoning !== undefined && reasoning.trim() !== "" ? { reasoning } : {}),
    },
  };
}
