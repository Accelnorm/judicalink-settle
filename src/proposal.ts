// spec/submissions.md, "The merits run takes only tier 1 and advocate output built from tier 1"; spec/submissions.md, "Every piece of evidence the merits number cites is on the shared record"; spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"; spec/dispute.md, "Deal terms can't change the merits number"; spec/dispute.md, "Both parties receive the same proposal"; spec/citations.md, "A proposal presents its citations as established only when every one was verified"; spec/models.md, "Story: A second model checks large disputes"; spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"
// The live Mode B proposal at the outside-world boundary: the start gate for a real run, the leak check that runs
// before delivery, the deal-terms resolution that regenerates tier-2-free or holds for a human reviewer, and the
// one canonical proposal bytes both parties receive. The leak check is a test, not a proof: it compares normalised
// token passages and cannot catch every paraphrase or partial short phrase (spec/submissions.md).
import { canStartRun, feesPaid, type Dispute } from "../gen/dispute.ts";
import { crossCheckApplies, gapEscalates, modelVersion, otherProvider, type Provider } from "../gen/models.ts";
import { citesOnlySharedRecord, type Signal } from "../gen/submissions.ts";
import type { CitationCheck } from "./citations.ts";
import type { DocumentView } from "./documents.ts";
import { buildDealTermsPrompt, type AdvocateOutput, type ModelClient, type NeutralOutput } from "./model.ts";
import { advocateRequest, docsOf, meritsRequest, type Party } from "./submissions.ts";

/** The start gate's answer for a real (non-demo) run: allowed, or the reason it is refused with nothing started. */
export type LiveRunGate =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly message: string };

/**
 * Whether a real run may start on this dispute: the dispute is open (both parties joined, or it proceeds without
 * an absent respondent), every required fee share is paid, the machine's own start guard allows it, the shared
 * record is not empty, and each side has submitted something (a document or a private limit) unless absent.
 * A dispute whose chosen model is Gemini may start only where the operator has switched Gemini on for real
 * disputes through the providers machine (`geminiRealAllowed`); switched off, it is refused here and no run
 * starts, whatever was chosen or named.
 */
export function liveRunStartGate(
  state: Dispute,
  documents: readonly DocumentView[],
  limitOwners: readonly Party[],
  options?: { readonly geminiRealAllowed?: boolean },
): LiveRunGate {
  if (state.demo) {
    return { ok: false, reason: "demo", message: "A demo dispute runs through the demo run, not a live run. Nothing was started." };
  }
  if (state.phase !== "Open" || !(state.joined || state.respondentAbsent)) {
    return {
      ok: false,
      reason: "not-open",
      message: `A live run starts only once this dispute is open: both parties have joined (or it proceeds without an absent respondent) and the required fee shares are paid. This dispute is at phase ${state.phase}. Nothing was started.`,
    };
  }
  if (!feesPaid(state)) {
    return { ok: false, reason: "unpaid", message: "A live run starts only after the fee shares the rules require are paid. Nothing was started." };
  }
  if (!canStartRun(state, "Platform")) {
    return { ok: false, reason: "machine-refuses", message: "The dispute rules do not allow a run to start now. Nothing was started." };
  }
  const providerGate = providerRunGate(state, options?.geminiRealAllowed === true);
  if (!providerGate.ok) return providerGate;
  const crossCheckGate = crossCheckRunGate(state, options?.geminiRealAllowed === true);
  if (!crossCheckGate.ok) return crossCheckGate;
  if (!documents.some((doc) => doc.tier === "Shared")) {
    return { ok: false, reason: "no-shared-record", message: "A live run needs at least one tier 1 document on the shared record for the merits number to cite. Nothing was started." };
  }
  const claimantSubmitted = documents.some((doc) => doc.owner === "Claimant") || limitOwners.includes("Claimant");
  const respondentSubmitted = documents.some((doc) => doc.owner === "Respondent") || limitOwners.includes("Respondent");
  if (!claimantSubmitted || (!state.respondentAbsent && !respondentSubmitted)) {
    return {
      ok: false,
      reason: "not-both-submitted",
      message: "A live run starts once both sides have submitted. One side has submitted nothing yet (no tier 1 or tier 2 document and no private limit). Nothing was started.",
    };
  }
  return { ok: true };
}

/**
 * The one provider gate for a real dispute's run, at start and at every model-call step: a dispute whose chosen
 * model is Gemini may run only where the operator has switched Gemini on for real disputes through the providers
 * machine. Claude, the default, is not gated here in this build (its recorded fake runs locally and its live
 * switch is ticket 28's, as providers.md notes); when that lands it joins through this same gate.
 */
export function providerRunGate(state: Dispute, geminiRealAllowed: boolean): LiveRunGate {
  if (state.model === "Gemini" && !geminiRealAllowed) {
    return {
      ok: false,
      reason: "provider-off",
      message:
        "Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on (ticket 28). This dispute chooses Gemini, so nothing ran.",
    };
  }
  return { ok: true };
}

/** Whether the cross-check applies to this dispute, by the generated definition: above $1M, not a demo, and the clause or any party's ask still in place turned it on. */
export function crossCheckAppliesTo(state: Dispute): boolean {
  return !state.demo && crossCheckApplies(state.amount, state.terms.crossCheck || state.crossCheckAsks.length > 0);
}

/**
 * The cross-check's provider gate, at start and before the second run: the second model is the other provider, and
 * where that provider is Gemini switched off for real disputes nothing runs until the operator switches it on, or a
 * party withdraws the cross-check ask before the first run. Claude as the second provider is not gated here, for the
 * same reason the first model is not (its live switch is ticket 28's).
 */
export function crossCheckRunGate(state: Dispute, geminiRealAllowed: boolean): LiveRunGate {
  if (!crossCheckAppliesTo(state)) return { ok: true };
  const second = otherProvider(state.model);
  if (second === "Gemini" && !geminiRealAllowed) {
    return {
      ok: false,
      reason: "cross-check-provider-off",
      message: state.terms.crossCheck
        ? "The cross-check needs Gemini as the second model, and Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on (ticket 28). Nothing ran. The clause turned the cross-check on, so it runs once Gemini is switched on."
        : "The cross-check needs Gemini as the second model, and Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on (ticket 28). Nothing ran. The party who asked may withdraw the cross-check ask before the first run so this dispute can run on its first model alone.",
    };
  }
  return { ok: true };
}

/** One completed cross-check run, for the reviewer only: the second provider, its version, both cases and its neutral answer. */
export interface CrossCheckRun {
  readonly provider: Provider;
  readonly model: string;
  readonly merits: number;
  readonly escalated: boolean;
  readonly neutral: NeutralOutput;
  readonly claimantCase: AdvocateOutput;
  readonly respondentCase: AdvocateOutput;
}

/** The cross-check run's answer: the run, or the reason nothing was drafted. */
export type CrossCheckOutcome = { readonly ok: true; readonly run: CrossCheckRun } | { readonly ok: false; readonly message: string };

/**
 * Runs the second model's full merits run, symmetric within that model: both advocates through the one builder with
 * the parties swapped, then the neutral step, all over tier 1 alone, exactly as the first model's run is built. The
 * client must be the second provider's; a neutral answer citing evidence off the shared record, or none, refuses the
 * run and nothing is drafted. The gap against the first merits number escalates by the generated definition.
 */
export async function runCrossCheck(args: {
  readonly documents: readonly DocumentView[];
  readonly model: ModelClient;
  readonly provider: Provider;
  readonly firstMerits: number;
  readonly amount: number;
}): Promise<CrossCheckOutcome> {
  if (args.model.config.provider !== args.provider) {
    return { ok: false, message: "the cross-check client is not the second provider's client, so nothing was drafted" };
  }
  const claimantBuilt = advocateRequest(args.documents, "Claimant", "Merits");
  const respondentBuilt = advocateRequest(args.documents, "Respondent", "Merits");
  const claimantCase = await args.model.advocate({ input: claimantBuilt.input, prompt: claimantBuilt.prompt, evidence: claimantBuilt.evidence });
  const respondentCase = await args.model.advocate({ input: respondentBuilt.input, prompt: respondentBuilt.prompt, evidence: respondentBuilt.evidence });
  const built = meritsRequest(args.documents, claimantCase, respondentCase);
  const neutral = await args.model.neutral({
    input: built.input,
    claimantCase,
    respondentCase,
    prompt: `${built.prompt}\nAmount in dispute: $${args.amount.toLocaleString("en-US")}`,
    amountInDispute: args.amount,
    realSubmission: true,
  });
  if (neutral.evidence.length === 0 || !meritsEvidenceOnSharedRecord(args.documents, neutral.evidence)) {
    return { ok: false, message: "the cross-check neutral step cited evidence outside the shared record, so nothing was drafted" };
  }
  return {
    ok: true,
    run: {
      provider: args.provider,
      model: modelVersion(args.provider),
      merits: neutral.merits,
      escalated: gapEscalates(args.firstMerits, neutral.merits),
      neutral,
      claimantCase,
      respondentCase,
    },
  };
}

/** Whether every evidence id the merits number cites is on the shared record, by the generated definition. */
export function meritsEvidenceOnSharedRecord(documents: readonly DocumentView[], evidence: readonly number[]): boolean {
  return citesOnlySharedRecord(docsOf(documents), [...evidence]);
}

/** Normalised tokens for the leak check: lower-case, punctuation and symbols dropped, whitespace split. */
export function leakTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((token) => token !== "");
}

const shinglesOf = (texts: readonly string[], size: number): Set<string> => {
  const shingles = new Set<string>();
  for (const text of texts) {
    const tokens = leakTokens(text);
    for (let index = 0; index + size <= tokens.length; index++) {
      shingles.add(tokens.slice(index, index + size).join(" "));
    }
  }
  return shingles;
};

/** Verbatim passage length for the leak check, in normalised tokens: any shared 5-token passage flags. */
export const LEAK_VERBATIM_TOKENS = 5;

/** Near-verbatim passage length for the leak check, in normalised tokens. */
export const LEAK_NEAR_TOKENS = 3;

/** Near-verbatim threshold: at least 30% of a tier 2 text's normalised 3-token passages appearing in the shared output flags. */
export const LEAK_NEAR_RATIO = 0.3;

/** The leak check's answer for one candidate: flagged verbatim, flagged near-verbatim, or clean at these thresholds. */
export interface LeakResult {
  readonly flagged: boolean;
  readonly verbatim: boolean;
  readonly nearVerbatim: boolean;
}

const containsTokenSequence = (tokens: readonly string[], sequence: readonly string[]): boolean => {
  if (sequence.length === 0 || sequence.length > tokens.length) return false;
  for (let index = 0; index + sequence.length <= tokens.length; index++) {
    if (sequence.every((token, offset) => tokens[index + offset] === token)) return true;
  }
  return false;
};

/**
 * Compares shared output (proposal text and reasoning) with each tier 2 text. Normalised 5-token passages from a
 * tier 2 text that also appear in the shared output flag verbatim; a tier 2 text whose normalised 3-token passages
 * are at least 30% present in the shared output flags near-verbatim; and a tier 2 text shorter than 5 tokens flags
 * verbatim when its whole normalised token sequence appears in the shared output, so a short secret copied word
 * for word cannot slip under the passage thresholds. Passages and whole short texts already on the shared record
 * are excluded, since quoting tier 1 is permitted. The short-text rule alone also excludes sequences in
 * `shortRuleExemptTexts` (the merits reasoning, produced by the tier-1-only merits run, so a short generic word
 * there cannot be a tier 2 leak and must not hold a run no reviewer edit could clear); the passage rules still
 * apply to those texts. This is a check, not a proof: paraphrases that change enough words and partial passages
 * shorter than a tier 2 text's whole sequence pass it.
 */
export function leakCheck(
  sharedTexts: readonly string[],
  confidentialTexts: readonly string[],
  sharedRecordTexts: readonly string[] = [],
  shortRuleExemptTexts: readonly string[] = [],
): LeakResult {
  const sharedVerbatim = shinglesOf(sharedTexts, LEAK_VERBATIM_TOKENS);
  const sharedNear = shinglesOf(sharedTexts, LEAK_NEAR_TOKENS);
  const recordVerbatim = shinglesOf(sharedRecordTexts, LEAK_VERBATIM_TOKENS);
  const recordNear = shinglesOf(sharedRecordTexts, LEAK_NEAR_TOKENS);
  const sharedTokenSequences = sharedTexts.map((text) => leakTokens(text));
  const recordTokenSequences = sharedRecordTexts.map((text) => leakTokens(text));
  const exemptTokenSequences = shortRuleExemptTexts.map((text) => leakTokens(text));
  let verbatim = false;
  let nearVerbatim = false;
  for (const text of confidentialTexts) {
    const tokens = leakTokens(text);
    if (tokens.length > 0 && tokens.length < LEAK_VERBATIM_TOKENS) {
      const exempt =
        recordTokenSequences.some((sequence) => containsTokenSequence(sequence, tokens)) ||
        exemptTokenSequences.some((sequence) => containsTokenSequence(sequence, tokens));
      if (!exempt && sharedTokenSequences.some((sequence) => containsTokenSequence(sequence, tokens))) verbatim = true;
    }
    const confidentialVerbatim = shinglesOf([text], LEAK_VERBATIM_TOKENS);
    for (const shingle of confidentialVerbatim) {
      if (!recordVerbatim.has(shingle) && sharedVerbatim.has(shingle)) verbatim = true;
    }
    const confidentialNear = shinglesOf([text], LEAK_NEAR_TOKENS);
    const ownNear = [...confidentialNear].filter((shingle) => !recordNear.has(shingle));
    if (ownNear.length > 0) {
      const present = ownNear.filter((shingle) => sharedNear.has(shingle)).length;
      if (present / ownNear.length >= LEAK_NEAR_RATIO) nearVerbatim = true;
    }
  }
  return { flagged: verbatim || nearVerbatim, verbatim, nearVerbatim };
}

/** One citation inside the canonical proposal: its text and its checker's answer, as checked before it was shown. */
export interface CanonicalCitation {
  readonly citation: string;
  readonly source: string;
  readonly result: string;
  readonly shown: string;
}

/** The merits figures inside the canonical proposal: the number and every figure behind it, with the full reasoning. */
export interface CanonicalMerits {
  readonly number: number;
  readonly chancePercent: number;
  readonly damages: number;
  readonly claimantCosts: number;
  readonly respondentCosts: number;
  readonly timeAdjustment: number;
  readonly reasoning: string;
}

/** The one proposal both parties receive: merits, deal terms, evidence, citations and the limits signal, and nothing tier 3. Whether a cross-check ran and whether it escalated are stated here; no second merits number ever is. */
export interface ProposalContent {
  readonly version: number;
  readonly merits: CanonicalMerits;
  readonly dealTerms: string;
  readonly evidence: readonly number[];
  readonly citations: readonly CanonicalCitation[];
  readonly limitsSignal: Signal;
  readonly respondentAbsent: boolean;
  readonly demoStamp: boolean;
  readonly reviewLabel: string;
  readonly crossCheckRan: boolean;
  readonly escalated: boolean;
}

// spec/dispute.md, "Every delivered proposal says whether a person reviewed it"
/** The review label inside the canonical bytes: "Reviewed by [neutral]" once a reviewer approved, else "not reviewed by a person". */
export function reviewLabelFor(reviewedByPerson: boolean, neutralName?: string): string {
  return reviewedByPerson ? `Reviewed by ${neutralName !== undefined && neutralName !== "" ? neutralName : "a person"}` : "not reviewed by a person";
}

/** The same proposal under its final review label, for the bytes delivered after a reviewer approves. */
export function withReviewLabel(content: ProposalContent, reviewLabel: string): ProposalContent {
  return { ...content, reviewLabel };
}

/** A reviewer's edited proposal: deal terms and reasoning may change, the merits figures and cited evidence never do. */
export function withReviewEdit(
  content: ProposalContent,
  edit: { readonly dealTerms?: string; readonly reasoning?: string },
  reviewLabel: string,
): ProposalContent {
  return {
    ...content,
    dealTerms: edit.dealTerms !== undefined && edit.dealTerms !== "" ? edit.dealTerms : content.dealTerms,
    merits: edit.reasoning !== undefined && edit.reasoning !== "" ? { ...content.merits, reasoning: edit.reasoning } : content.merits,
    reviewLabel,
  };
}

/** Builds the canonical proposal content once, from the fixed merits output, the final deal terms and the computed signal. */
export function buildProposalContent(args: {
  readonly version: number;
  readonly merits: NeutralOutput;
  readonly dealTerms: string;
  readonly citations: readonly CitationCheck[];
  readonly limitsSignal: Signal;
  readonly respondentAbsent: boolean;
  readonly reviewLabel?: string;
  readonly crossCheckRan?: boolean;
  readonly escalated?: boolean;
}): ProposalContent {
  const seen = new Set<string>();
  const citations: CanonicalCitation[] = [];
  for (const check of args.citations) {
    if (seen.has(check.citation)) continue;
    seen.add(check.citation);
    citations.push({ citation: check.citation, source: check.source, result: check.result, shown: check.shown });
  }
  return {
    version: args.version,
    merits: {
      number: args.merits.merits,
      chancePercent: args.merits.chancePercent,
      damages: args.merits.damages,
      claimantCosts: args.merits.claimantCosts,
      respondentCosts: args.merits.respondentCosts,
      timeAdjustment: args.merits.timeAdjustment,
      reasoning: args.merits.reasoning,
    },
    dealTerms: args.dealTerms,
    evidence: [...args.merits.evidence],
    citations,
    limitsSignal: args.limitsSignal,
    respondentAbsent: args.respondentAbsent,
    demoStamp: false,
    reviewLabel: args.reviewLabel ?? reviewLabelFor(false),
    crossCheckRan: args.crossCheckRan === true,
    escalated: args.escalated === true,
  };
}

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};

/** The canonical bytes of a proposal: stable JSON serialisation with object keys sorted, identical for identical content. */
export function canonicalProposalBytes(content: ProposalContent): string {
  return stableStringify(content);
}

/** The SHA-256 hash of canonical proposal bytes, so both parties' views can be checked byte for byte. */
export async function proposalHash(bytes: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** How the deal-terms step resolved under the leak check: clean, regenerated tier-2-free and clean, or held for a reviewer. */
export interface DealResolution {
  readonly status: "passed" | "regenerated-passed" | "held-for-reviewer";
  readonly dealText: string | null;
  readonly citations: readonly string[];
  readonly regenerated: boolean;
  readonly heldText?: string;
}

/**
 * Runs the deal-terms step and the leak check before anything is drafted or delivered. The first candidate is built
 * from cases that may use each side's own tier 2; if the shared output flags against any tier 2 text, it is
 * regenerated once from tier-2-free cases (the merits cases); if that still flags, the candidate is held for a
 * human reviewer and no text is returned for delivery. The merits number is an input throughout and never changes.
 */
export async function resolveDealTerms(args: {
  readonly model: Pick<ModelClient, "dealTerms">;
  readonly merits: NeutralOutput;
  readonly firstCases: { readonly claimant: AdvocateOutput; readonly respondent: AdvocateOutput };
  readonly regeneratedCases: { readonly claimant: AdvocateOutput; readonly respondent: AdvocateOutput };
  readonly confidentialTexts: readonly string[];
  readonly sharedRecordTexts: readonly string[];
}): Promise<DealResolution> {
  const shared = [args.merits.reasoning];
  const first = await args.model.dealTerms({
    merits: args.merits,
    claimantCase: args.firstCases.claimant,
    respondentCase: args.firstCases.respondent,
    prompt: buildDealTermsPrompt(args.merits, args.firstCases.claimant, args.firstCases.respondent),
  });
  const firstCheck = leakCheck([...shared, first.text], args.confidentialTexts, args.sharedRecordTexts, shared);
  if (!firstCheck.flagged) {
    return { status: "passed", dealText: first.text, citations: first.citations, regenerated: false };
  }
  const second = await args.model.dealTerms({
    merits: args.merits,
    claimantCase: args.regeneratedCases.claimant,
    respondentCase: args.regeneratedCases.respondent,
    prompt: buildDealTermsPrompt(args.merits, args.regeneratedCases.claimant, args.regeneratedCases.respondent),
  });
  const secondCheck = leakCheck([...shared, second.text], args.confidentialTexts, args.sharedRecordTexts, shared);
  if (secondCheck.flagged) {
    return { status: "held-for-reviewer", dealText: null, citations: [], regenerated: true, heldText: second.text };
  }
  return { status: "regenerated-passed", dealText: second.text, citations: second.citations, regenerated: true };
}
