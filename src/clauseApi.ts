// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"
import { validClauseTerms, type ClauseTerms, type ReviewSetting } from "../gen/clause.ts";
import { DRAFT_MARKER, buildModelClause, rulesTextHash as hashOfText, type ClauseVariant } from "./clauseContent.ts";

export const CLAUSE_API_PATH = "/v1/clause";
export const CLAUSE_VARIANTS: readonly ClauseVariant[] = ["TermSheetSafe", "MsaSaasServices"];
export const CLAUSE_MODES: readonly ClauseTerms["mode"][] = ["ModeB", "ModeD"];
export const CLAUSE_MODEL_OPTIONS: readonly string[] = ["DefaultModel", "Claude", "Gemini"];
export const CLAUSE_REVIEW_OPTIONS: readonly ReviewSetting[] = ["ReviewAsRequired", "ReviewAlways", "ReviewOff"];

export type ClauseOptionsVerdict =
  | { readonly ok: true; readonly variant: ClauseVariant; readonly terms: ClauseTerms }
  | { readonly ok: false; readonly message: string };

const fail = (message: string): ClauseOptionsVerdict => ({ ok: false, message });

export function parseClauseOptions(input: Readonly<Record<string, unknown>>): ClauseOptionsVerdict {
  if (input.crossCheck !== undefined) {
    return fail("The clause builder has no cross-check tick to send here: omit crossCheck. Nothing was returned.");
  }
  const variantRaw = input.variant;
  const variant: ClauseVariant = variantRaw === undefined ? "TermSheetSafe" : variantRaw === "TermSheetSafe" || variantRaw === "MsaSaasServices" ? variantRaw : "TermSheetSafe";
  if (variantRaw !== undefined && variantRaw !== "TermSheetSafe" && variantRaw !== "MsaSaasServices") {
    return fail("Name the clause variant: TermSheetSafe for a term sheet or SAFE, or MsaSaasServices for an MSA, SaaS or services agreement. Nothing was returned.");
  }
  const modeRaw = input.mode;
  if (modeRaw !== undefined && modeRaw !== "ModeB" && modeRaw !== "ModeD") {
    return fail("The clause mode must be ModeB or ModeD. Nothing was returned.");
  }
  const costPenaltyRaw = input.costPenalty;
  const costPenalty: boolean | undefined =
    costPenaltyRaw === undefined ? false : typeof costPenaltyRaw === "boolean" ? costPenaltyRaw : costPenaltyRaw === "true" ? true : costPenaltyRaw === "false" ? false : undefined;
  if (costPenalty === undefined) {
    return fail("The cost-penalty option must be true or false. Nothing was returned.");
  }
  const claimantPercentRaw = input.claimantPercent;
  const claimantPercent: number | undefined =
    claimantPercentRaw === undefined
      ? 50
      : typeof claimantPercentRaw === "number" && Number.isSafeInteger(claimantPercentRaw)
        ? claimantPercentRaw
        : typeof claimantPercentRaw === "string" && /^\d+$/.test(claimantPercentRaw.trim())
          ? Number(claimantPercentRaw.trim())
          : undefined;
  if (claimantPercent === undefined || claimantPercent < 0 || claimantPercent > 100) {
    return fail("Who pays the fee must be a whole percentage: how much of it the claimant pays, from 0 to 100. Nothing was returned.");
  }
  const modelRaw = input.model;
  const model: ClauseTerms["model"] | undefined =
    modelRaw === undefined || modelRaw === "DefaultModel"
      ? { tag: "DefaultModel" }
      : modelRaw === "Claude"
        ? { tag: "Pick", provider: "Claude" }
        : modelRaw === "Gemini"
          ? { tag: "Pick", provider: "Gemini" }
          : undefined;
  if (model === undefined) {
    return fail("The model option must be DefaultModel, Claude or Gemini. Nothing was returned.");
  }
  const reviewRaw = input.review;
  if (reviewRaw !== undefined && reviewRaw !== "ReviewAsRequired" && reviewRaw !== "ReviewAlways" && reviewRaw !== "ReviewOff") {
    return fail("The review option must be ReviewAsRequired, ReviewAlways or ReviewOff. Nothing was returned.");
  }
  const terms: ClauseTerms = {
    mode: modeRaw === "ModeD" ? "ModeD" : "ModeB",
    costPenalty,
    claimantPercent,
    model,
    review: reviewRaw === undefined ? "ReviewAsRequired" : reviewRaw,
    crossCheck: false,
  };
  if (!validClauseTerms(terms)) {
    return fail("Who pays the fee must be a whole percentage: how much of it the claimant pays, from 0 to 100. Nothing was returned.");
  }
  return { ok: true, variant, terms };
}

export const modelOptionOf = (terms: ClauseTerms): string => (terms.model.tag === "DefaultModel" ? "DefaultModel" : terms.model.provider);

export interface ClauseRulesReference {
  readonly rulesVersion: number;
  readonly rulesTextHash: number;
  readonly rulesUrl: string;
}

export interface ClauseApiBody extends ClauseRulesReference {
  readonly variant: ClauseVariant;
  readonly mode: ClauseTerms["mode"];
  readonly costPenalty: boolean;
  readonly claimantPercent: number;
  readonly model: string;
  readonly review: ReviewSetting;
  readonly crossCheck: false;
  readonly draft: boolean;
  readonly draftMarker: string | null;
  readonly clauseText: string;
}

export function clauseApiBody(parsed: { readonly variant: ClauseVariant; readonly terms: ClauseTerms }, rules: ClauseRulesReference): ClauseApiBody {
  const clauseText = buildModelClause(parsed.variant, parsed.terms);
  const draft = clauseText.includes(DRAFT_MARKER);
  return {
    variant: parsed.variant,
    mode: parsed.terms.mode,
    costPenalty: parsed.terms.costPenalty,
    claimantPercent: parsed.terms.claimantPercent,
    model: modelOptionOf(parsed.terms),
    review: parsed.terms.review,
    crossCheck: false,
    draft,
    draftMarker: draft ? DRAFT_MARKER : null,
    clauseText,
    rulesVersion: rules.rulesVersion,
    rulesTextHash: rules.rulesTextHash,
    rulesUrl: rules.rulesUrl,
  };
}

export const clauseCacheTag = (body: ClauseApiBody): string => `"rules-v${body.rulesVersion}-${body.rulesTextHash}-${hashOfText(body.clauseText).toString(16)}"`;
