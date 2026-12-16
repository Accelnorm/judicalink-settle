// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/fees.md, "The fee tier is set by the amount in dispute"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/fees.md, "Mode D adds a fixed arbitrator fee for each tier"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"
// What a filing form sends, read at the boundary and checked against the spec's own filing guard before any dispute
// exists: the kind, both parties' places, the amount, the basis (the clause in an uploaded contract, identified, or no
// clause, so the filing is an invitation), the claimant's acknowledgement of the notice, and for a clause filing the
// clause's settings (mode, cost penalty, who pays the fee, the model it names and its review setting), which the
// dispute then takes, and whether the seat or governing law is California, whose Mode D filing is refused here
// unless the California safeguards are declared (the arbitrator confirms they decide personally and AI use is
// disclosed to the parties, recorded later by the arbitrator's own steps).
import { type ClauseTerms, type Mode, type ReviewSetting } from "../gen/clause.ts";
import type { ModelPick } from "../gen/models.ts";
import { canFile, initial as disputeInitial, isV1Kind, type DisputeKind, type Filing } from "../gen/dispute.ts";
import { feeTier, perPartyFee, type FeeTier } from "../gen/fees.ts";
import { NOTICE_TEXT } from "./uploads.ts";

/** The jurisdictions the design doc names as candidates for later, after the US-only v1 (design doc section 12). */
export const CANDIDATE_JURISDICTIONS = [
  "England and Wales",
  "Singapore",
  "Canada (common-law provinces first)",
  "Australia",
  "Hong Kong",
  "Israel",
  "DIFC",
] as const;

/** The refusal a non-US filing meets, naming the candidate jurisdictions for later. */
export const NON_US_MESSAGE = `v1 is US-only: both parties must be in the US, and this filing was refused. Candidate jurisdictions for later are: ${CANDIDATE_JURISDICTIONS.join(", ")}.`;

/** The default seat of a Mode D dispute: New York, unless the seat or governing law is California. */
export const DEFAULT_SEAT = "New York";

/** the seat or governing law labels a filing may carry at this boundary. */
export const SEAT_LABELS = { newYork: "New York", california: "California" } as const;

/** The refusal a California Mode D filing without the safeguards meets at filing (California SB 574). */
export const CALIFORNIA_MODE_D_MESSAGE =
  "An arbitrator award with a California seat or California governing law is restricted under California SB 574: it is allowed only where the arbitrator confirms they decide personally and AI use is disclosed to the parties. Declare the California safeguards, or file for a settlement proposal or with a New York seat or governing law. Nothing was filed.";

const KINDS: readonly DisputeKind[] = ["Safe", "TermSheet", "Msa", "Saas", "Services", "Consumer", "Employment", "OtherKind"];

/** The v1 kinds a filing may name, in the words a refusal uses. */
export const V1_KIND_LABELS: Readonly<Record<string, string>> = {
  Safe: "a term sheet or SAFE dispute",
  TermSheet: "a term sheet or SAFE dispute",
  Msa: "a B2B commercial contract (MSA)",
  Saas: "a B2B commercial contract (SaaS agreement)",
  Services: "a B2B commercial contract (services agreement)",
};

/** The contract a clause filing uploads: its name and its text or bytes, as the upload boundary reads it. */
export interface ContractInput {
  readonly title: string;
  readonly text?: string;
  readonly contentBase64?: string;
}

/** A filing the boundary accepted, beside what the machine does not hold: who the other party is and how the clause was identified. */
export interface AcceptedFiling {
  readonly filing: Filing;
  readonly respondentName: string;
  readonly respondentEmail?: string;
  readonly claimantName?: string;
  readonly claimantCompany?: string;
  readonly respondentCompany?: string;
  readonly relatedEntities?: string[];
  readonly clauseReference?: string;
  readonly contract?: ContractInput;
  readonly tier: FeeTier;
  readonly fee: number;
  readonly mode: Mode;
  readonly california: boolean;
  readonly seat: string;
  readonly noticeAcknowledged: boolean;
}

export type FilingVerdict = { readonly ok: true; readonly accepted: AcceptedFiling } | { readonly ok: false; readonly message: string };

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

const inUs = (body: Record<string, unknown>, flag: string, place: string): boolean | undefined => {
  if (typeof body[flag] === "boolean") return body[flag] as boolean;
  const value = body[place];
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const lower = value.trim().toLowerCase();
  return lower === "us" || lower === "usa" || lower === "united states" || lower === "united states of america";
};

/**
 * Reads one filing (already past sign-in, so `emailVerified` and `rulesVersion` come from the server, never the form)
 * and refuses it with a short explanation the spec's guard answers the same way: a non-v1 kind, a party outside the US,
 * an unverified email, an unacknowledged notice, or a clause basis with no contract or no clause identified.
 */
export function parseFiling(
  raw: unknown,
  context: { readonly emailVerified: boolean; readonly rulesVersion: number; readonly viaToken?: boolean },
): FilingVerdict {
  const body = record(raw);
  if (body === undefined) return { ok: false, message: "The filing was not readable. Nothing was filed." };
  if (!context.emailVerified) {
    return { ok: false, message: "Verify your email before filing: use the verification link in the local dev inbox, then sign in again. Nothing was filed." };
  }
  const kind = typeof body.kind === "string" && (KINDS as readonly string[]).includes(body.kind) ? (body.kind as DisputeKind) : undefined;
  if (kind === undefined || !isV1Kind(kind)) {
    const named = typeof body.kind === "string" && body.kind !== "" ? ` (${body.kind})` : "";
    return {
      ok: false,
      message: `v1 covers only ${Object.values(V1_KIND_LABELS).filter((label, index, all) => all.indexOf(label) === index).join(", ")}; this dispute type${named} is refused for now. Nothing was filed.`,
    };
  }
  const claimantInUs = inUs(body, "claimantInUs", "claimantLocation");
  const respondentInUs = inUs(body, "respondentInUs", "respondentLocation");
  if (claimantInUs === undefined || respondentInUs === undefined) {
    return { ok: false, message: "Say whether you and the other party are in the US. Nothing was filed." };
  }
  if (!claimantInUs || !respondentInUs) return { ok: false, message: NON_US_MESSAGE };
  if (context.viaToken !== true && body.noticeAcknowledged !== true) {
    return { ok: false, message: `Read and acknowledge the notice before filing: ${NOTICE_TEXT} Nothing was filed.` };
  }
  const amount = body.amount;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0) {
    return { ok: false, message: "Enter the amount in dispute as a whole number of dollars. Nothing was filed." };
  }
  const respondentName = typeof body.respondentName === "string" ? body.respondentName.trim() : "";
  if (respondentName === "" || respondentName.length > 200) {
    return { ok: false, message: "Enter the other party's name. Nothing was filed." };
  }
  const optionalName = (field: string, label: string): string | { message: string } | undefined => {
    const value = body[field];
    if (value === undefined) return undefined;
    if (typeof value !== "string") return { message: `The ${label} does not look like a name. Nothing was filed.` };
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    if (trimmed.length > 200) return { message: `The ${label} is too long. Nothing was filed.` };
    return trimmed;
  };
  const claimantName = optionalName("claimantName", "your name");
  if (claimantName !== undefined && typeof claimantName === "object") return { ok: false, message: claimantName.message };
  const claimantCompany = optionalName("claimantCompany", "your company");
  if (claimantCompany !== undefined && typeof claimantCompany === "object") return { ok: false, message: claimantCompany.message };
  const respondentCompany = optionalName("respondentCompany", "the other party's company");
  if (respondentCompany !== undefined && typeof respondentCompany === "object") return { ok: false, message: respondentCompany.message };
  const rawEntities = body.relatedEntities;
  let relatedEntities: string[] | undefined;
  if (rawEntities !== undefined) {
    const list =
      typeof rawEntities === "string"
        ? rawEntities.split(",")
        : Array.isArray(rawEntities) && rawEntities.every((item) => typeof item === "string")
          ? (rawEntities as string[])
          : undefined;
    if (list === undefined || list.length > 10 || list.some((item) => item.trim() === "" || item.trim().length > 200)) {
      return { ok: false, message: "Related entities for the conflict check must be a short list of names (at most 10). Nothing was filed." };
    }
    relatedEntities = [...new Set(list.map((item) => item.trim()))];
    if (relatedEntities.length === 0) relatedEntities = undefined;
  }
  const respondentEmail =
    typeof body.respondentEmail === "string" && body.respondentEmail.trim() !== "" ? body.respondentEmail.trim().toLowerCase() : undefined;
  if (respondentEmail !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(respondentEmail)) {
    return { ok: false, message: "The other party's email does not look like an email address. Nothing was filed." };
  }
  const underClause = body.underClause === true;
  const clauseReference = typeof body.clauseReference === "string" && body.clauseReference.trim() !== "" ? body.clauseReference.trim() : undefined;
  if (clauseReference !== undefined && clauseReference.length > 1000) {
    return { ok: false, message: "Identify the clause more briefly. Nothing was filed." };
  }
  const rawContract = record(body.contract);
  const contract: ContractInput | undefined =
    rawContract === undefined
      ? undefined
      : {
          title:
            typeof rawContract.title === "string" && rawContract.title.trim() !== "" ? rawContract.title.trim().slice(0, 300) : "Contract",
          text: typeof rawContract.text === "string" ? rawContract.text : undefined,
          contentBase64: typeof rawContract.contentBase64 === "string" ? rawContract.contentBase64 : undefined,
        };
  if (underClause && contract === undefined) {
    return { ok: false, message: "Upload the contract that contains the clause, then file under it. Nothing was filed." };
  }
  if (underClause && contract !== undefined && contract.text === undefined && contract.contentBase64 === undefined) {
    return { ok: false, message: "The uploaded contract has no content. Nothing was filed." };
  }
  if (underClause && clauseReference === undefined) {
    return { ok: false, message: "Identify the clause in the contract (its number or its words). Nothing was filed." };
  }
  const modeRaw = body.mode;
  const mode: Mode = modeRaw === undefined || modeRaw === "ModeB" ? "ModeB" : modeRaw === "ModeD" ? "ModeD" : "ModeB";
  if (modeRaw !== undefined && modeRaw !== "ModeB" && modeRaw !== "ModeD") {
    return { ok: false, message: "The clause's resolution type must be a settlement proposal (binding on signature) or an arbitrator award (adopted by a human arbitrator). Nothing was filed." };
  }
  if (!underClause && mode === "ModeD") {
    return { ok: false, message: "An arbitrator award is an option of the clause in the contract; a filing with no clause is an invitation for a settlement proposal. Nothing was filed." };
  }
  const costPenaltyRaw = body.costPenalty;
  if (costPenaltyRaw !== undefined && typeof costPenaltyRaw !== "boolean") {
    return { ok: false, message: "The clause's cost-penalty option must be on or off. Nothing was filed." };
  }
  const crossCheckRaw = body.crossCheck;
  if (crossCheckRaw !== undefined && typeof crossCheckRaw !== "boolean") {
    return { ok: false, message: "The clause's cross-check option must be on or off. Nothing was filed." };
  }
  const claimantPercentRaw = body.claimantPercent;
  const claimantPercent =
    claimantPercentRaw === undefined ? 50 : typeof claimantPercentRaw === "number" && Number.isSafeInteger(claimantPercentRaw) ? claimantPercentRaw : undefined;
  if (claimantPercent === undefined || claimantPercent < 0 || claimantPercent > 100) {
    return { ok: false, message: "Who pays the fee must be a whole percentage: how much of it the claimant pays, from 0 to 100. Nothing was filed." };
  }
  const modelRaw = body.model;
  const modelPick: ModelPick | undefined =
    modelRaw === undefined || modelRaw === "DefaultModel"
      ? { tag: "DefaultModel" }
      : modelRaw === "Claude"
        ? { tag: "Pick", provider: "Claude" }
        : modelRaw === "Gemini"
          ? { tag: "Pick", provider: "Gemini" }
          : undefined;
  if (modelPick === undefined) {
    return { ok: false, message: "The model the clause names must be the default model, Claude or Gemini. Nothing was filed." };
  }
  const reviewRaw = body.review;
  const review: ReviewSetting =
    reviewRaw === undefined || reviewRaw === "ReviewAsRequired"
      ? "ReviewAsRequired"
      : reviewRaw === "ReviewAlways" || reviewRaw === "ReviewOff"
        ? reviewRaw
        : "ReviewAsRequired";
  if (reviewRaw !== undefined && reviewRaw !== "ReviewAsRequired" && reviewRaw !== "ReviewAlways" && reviewRaw !== "ReviewOff") {
    return { ok: false, message: "The clause's review setting must be review as the Rules require, always, or off. Nothing was filed." };
  }
  const terms: ClauseTerms = {
    mode,
    costPenalty: costPenaltyRaw === true,
    claimantPercent,
    model: modelPick,
    review,
    crossCheck: crossCheckRaw === true,
  };
  if (
    !underClause &&
    (terms.costPenalty || terms.claimantPercent !== 50 || terms.model.tag !== "DefaultModel" || terms.review !== "ReviewAsRequired" || terms.crossCheck)
  ) {
    return {
      ok: false,
      message:
        "A filing with no clause is an invitation under the defaults (settlement proposal, no cost penalty, a 50/50 fee, the default model, review as the Rules require): omit the clause options, or file under a clause. Nothing was filed.",
    };
  }
  const seatOf = (field: string, label: string): string | { message: string } | undefined => {
    const value = body[field];
    if (value === undefined) return undefined;
    if (typeof value !== "string") return { message: `The ${label} does not look like a place. Nothing was filed.` };
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    if (trimmed.length > 200) return { message: `The ${label} is too long. Nothing was filed.` };
    const lower = trimmed.toLowerCase();
    if (lower === "new york" || lower === "ny" || lower === "new york state") return SEAT_LABELS.newYork;
    if (lower === "california" || lower === "ca") return SEAT_LABELS.california;
    return { message: `v1's seat is New York by default, and a California seat or governing law is the restricted case; this filing's ${label} (${trimmed}) is not offered. Nothing was filed.` };
  };
  const seat = seatOf("seat", "seat");
  if (seat !== undefined && typeof seat === "object") return { ok: false, message: seat.message };
  const governingLaw = seatOf("governingLaw", "governing law");
  if (governingLaw !== undefined && typeof governingLaw === "object") return { ok: false, message: governingLaw.message };
  const california = body.california === true || seat === SEAT_LABELS.california || governingLaw === SEAT_LABELS.california;
  const californiaSafeguards = body.californiaSafeguards === true;
  if (california && mode === "ModeD" && !californiaSafeguards) {
    return { ok: false, message: CALIFORNIA_MODE_D_MESSAGE };
  }
  const filing: Filing = {
    kind,
    claimantInUs,
    respondentInUs,
    underClause,
    terms,
    amount,
    emailVerified: context.emailVerified,
    noticeAcknowledged: context.viaToken === true ? false : true,
    rulesVersion: context.rulesVersion,
    california,
    californiaSafeguards,
  };
  if (context.viaToken !== true && !canFile(disputeInitial, "Claimant", filing, "PersonSession")) {
    return { ok: false, message: "The filing does not meet the Platform Rules in force. Nothing was filed." };
  }
  return {
    ok: true,
    accepted: {
      filing,
      respondentName,
      respondentEmail,
      claimantName,
      claimantCompany,
      respondentCompany,
      relatedEntities,
      clauseReference,
      contract,
      tier: feeTier(amount),
      fee: perPartyFee(amount, filing.terms.mode === "ModeD"),
      mode,
      california,
      seat: california ? SEAT_LABELS.california : SEAT_LABELS.newYork,
      noticeAcknowledged: context.viaToken !== true,
    },
  };
}
