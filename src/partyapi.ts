// spec/dispute.md, "A binding act comes from a verified person, never from an API token"; spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "Story: Mode D award"; spec/submissions.md, "Story: Private limits"
// The party API's pure readings of a dispute: which actions the spec's own can guards allow this party next, which
// binding acts wait for a person as human steps, and the merged cursor stream of dispute audit-log entries and token
// actions. No second ruleset: every allowed action below is a generated can function read on the channel it arrived by.
import {
  canAcknowledge,
  canAdopt,
  canAgree,
  canAskCrossCheck,
  canAskExtension,
  canAskReviewOff,
  canChooseModel,
  canFlag,
  canGiveFailureNotice,
  canJoin,
  canPay,
  canRespond,
  canSign,
  canStartRun,
  canWithdrawCrossCheck,
  isClosed,
  tokenMay,
  type Dispute,
  type Entry,
} from "../gen/dispute.ts";
import type { Actor } from "../gen/submissions.ts";

export type Party = Extract<Actor, "Claimant" | "Respondent">;

export const BINDING_API_ACTIONS: ReadonlySet<string> = new Set(["acknowledge", "agree", "pay", "sign", "adopt", "setPrivateLimit", "consentModeD"]);

export const isTier3Limit = (tier: unknown): boolean =>
  tier === "Tier3PrivateLimit" || tier === "PrivateLimit" || tier === "tier3" || tier === "Tier3";

export function isBindingApiAction(action: string, body?: Record<string, unknown> | null): boolean {
  if (action === "submit") return body !== null && body !== undefined && isTier3Limit(body.tier);
  if (action === "setPrivateLimit") return true;
  return tokenMay(action === "consentModeD" ? "consentModeD" : action, "ApiToken") === false;
}

export function allowedActionsFor(state: Dispute, party: Party): string[] {
  const actions: string[] = [];
  if (canRespond(state, party)) actions.push("respond");
  if (state.deadline >= 0 && canAskExtension(state, party, state.deadline + 1)) actions.push("askExtension");
  if (canGiveFailureNotice(state, party)) actions.push("giveFailureNotice");
  if (canFlag(state, party)) actions.push("flag");
  if (canAskReviewOff(state, party)) actions.push("askReviewOff");
  if (canChooseModel(state, party, state.model)) actions.push("chooseModel");
  if (canAskCrossCheck(state, party)) actions.push("askCrossCheck");
  if (canWithdrawCrossCheck(state, party)) actions.push("withdrawCrossCheck");
  if (canJoin(state, party)) actions.push("join");
  if (canStartRun(state, "Platform")) actions.push("startLiveRun");
  if (!state.demo && state.phase !== "Draft" && !isClosed(state.phase)) actions.push("submit");
  return actions;
}

export interface HumanStep {
  readonly kind: "acknowledge-notice" | "pay-fee" | "agree-process" | "set-private-limit" | "sign" | "consent-mode-d" | "file-dispute";
  readonly needed: string;
  readonly party: Party | "Neutral";
  readonly deadline: number | null;
  readonly demoCompleted?: boolean;
}

export function humanStepsFor(
  state: Dispute,
  party: Party,
  opts?: { readonly ownLimitGiven?: boolean; readonly pendingFiling?: boolean },
): HumanStep[] {
  const steps: HumanStep[] = [];
  const deadlineOf = (): number | null => (state.deadline >= 0 ? state.deadline : state.joinBy >= 0 ? state.joinBy : null);
  if (opts?.pendingFiling === true && party === "Claimant") {
    steps.push({ kind: "acknowledge-notice", needed: "Acknowledge the notice \"This platform does not represent you or give you legal advice\" and file the dispute.", party: "Claimant", deadline: null, ...(state.demo ? { demoCompleted: true } : {}) });
    steps.push({ kind: "file-dispute", needed: "File the dispute in the web app.", party: "Claimant", deadline: null, ...(state.demo ? { demoCompleted: true } : {}) });
    return steps;
  }
  if (canPay(state, party, "PersonSession")) {
    steps.push({ kind: "pay-fee", needed: "Pay this party's share of the filing fee.", party, deadline: deadlineOf(), ...(state.demo ? { demoCompleted: true } : {}) });
  }
  if (party === "Respondent" && canAcknowledge(state, party, "PersonSession") && !state.noticeAcknowledged.includes("Respondent")) {
    steps.push({ kind: "acknowledge-notice", needed: "Acknowledge the notice \"This platform does not represent you or give you legal advice\".", party, deadline: deadlineOf(), ...(state.demo ? { demoCompleted: true } : {}) });
  }
  if (party === "Respondent" && canAgree(state, party, "PersonSession")) {
    steps.push({ kind: "agree-process", needed: "Agree to the settlement process (this filing has no clause).", party, deadline: deadlineOf() });
  }
  if (canSign(state, party, true, "PersonSession")) {
    steps.push({ kind: "sign", needed: "Sign the delivered proposal, stating authority to bind the company.", party, deadline: deadlineOf(), ...(state.demo ? { demoCompleted: true } : {}) });
  }
  if (state.terms.mode === "ModeD" && canAdopt(state, "Neutral", "PersonSession")) {
    steps.push({ kind: "consent-mode-d", needed: "The assigned arbitrator adopts the Mode D award.", party: "Neutral", deadline: deadlineOf() });
  }
  if (!state.demo && opts?.ownLimitGiven !== true && (state.phase === "Open" || state.phase === "Drafting" || state.phase === "Proposed")) {
    steps.push({ kind: "set-private-limit", needed: "Set or change this party's private limit (optional, tier 3).", party, deadline: deadlineOf() });
  }
  if (state.demo) {
    const demoApplicable = steps.filter((step) => step.kind === "sign");
    const extra: HumanStep[] =
      state.phase === "Delivered" && demoApplicable.length === 0
        ? [{ kind: "sign", needed: "Sign the delivered demo proposal (demo completes its fake human steps itself; a demo can never bind).", party, deadline: deadlineOf(), demoCompleted: true }]
        : demoApplicable.map((step) => step.kind === "sign" ? { ...step, demoCompleted: true, needed: "Sign the delivered demo proposal (demo completes its fake human steps itself; a demo can never bind)." } : step);
    return extra;
  }
  return steps;
}

export interface TokenAuditEntry {
  readonly tokenId: string;
  readonly personId: string;
  readonly personEmail: string;
  readonly party: string;
  readonly action: string;
  readonly channel: "ApiToken";
  readonly accepted: boolean;
  readonly beforeLogLength: number;
  readonly afterLogLength: number;
  readonly atMs: number;
}

export interface ApiEvent {
  readonly seq: number;
  readonly source: "dispute" | "token";
  readonly type: string;
  readonly channel: "PersonSession" | "ApiToken";
  readonly entry?: Entry;
  readonly tokenId?: string;
  readonly personId?: string;
  readonly personEmail?: string;
  readonly party?: string;
  readonly action?: string;
  readonly accepted?: boolean;
  readonly atMs?: number;
}

export function mergeEvents(
  log: readonly Entry[],
  tokenAudit: readonly TokenAuditEntry[],
  cursor: number,
): { readonly events: ApiEvent[]; readonly nextCursor: number } {
  const tokenCaused = new Set<number>();
  for (const entry of tokenAudit) {
    for (let i = entry.beforeLogLength; i < entry.afterLogLength && i < log.length; i++) tokenCaused.add(i);
  }
  const byAnchor = new Map<number, TokenAuditEntry[]>();
  for (const entry of tokenAudit) {
    const list = byAnchor.get(entry.afterLogLength) ?? [];
    list.push(entry);
    byAnchor.set(entry.afterLogLength, list);
  }
  const merged: Omit<ApiEvent, "seq">[] = [];
  const emitToken = (anchor: number): void => {
    for (const entry of byAnchor.get(anchor) ?? []) {
      merged.push({
        source: "token",
        type: "token-action",
        channel: "ApiToken",
        tokenId: entry.tokenId,
        personId: entry.personId,
        personEmail: entry.personEmail,
        party: entry.party,
        action: entry.action,
        accepted: entry.accepted,
        atMs: entry.atMs,
      });
    }
  };
  emitToken(0);
  log.forEach((entry, index) => {
    merged.push({ source: "dispute", type: entry.tag, channel: tokenCaused.has(index) ? "ApiToken" : "PersonSession", entry });
    emitToken(index + 1);
  });
  for (const [anchor, entries] of byAnchor) {
    if (anchor > log.length) {
      for (const entry of entries) {
        if (!merged.some((item) => item.source === "token" && item.tokenId === entry.tokenId && item.atMs === entry.atMs && item.action === entry.action)) {
          merged.push({ source: "token", type: "token-action", channel: "ApiToken", tokenId: entry.tokenId, personId: entry.personId, personEmail: entry.personEmail, party: entry.party, action: entry.action, accepted: entry.accepted, atMs: entry.atMs });
        }
      }
    }
  }
  const from = Math.max(0, Math.min(cursor, merged.length));
  const events = merged.slice(from).map((event, i) => ({ ...event, seq: from + i + 1 }));
  return { events, nextCursor: merged.length };
}

export const apiErrorBody = (code: string, message: string, rule?: string): unknown => ({
  error: { code, message, ...(rule === undefined ? {} : { rule }) },
});

export const BINDING_RULE_NAME = "A binding act comes from a verified person, never from an API token";
