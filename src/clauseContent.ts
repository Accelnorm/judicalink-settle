// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"
// The clause and Platform Rules wording a lawyer edits (ticket 26 approves it; until then every text is marked DRAFT). This file is the one source for that wording: the builder page generates the clause from it, and the published Rules version 1 text below is the text the rulebook seeds, so the page, the filing and the pinned version all read the same words. The legal entity's exact name goes in once it exists; until then the text says "Judicalink".
import type { ClauseTerms } from "../gen/clause.ts";
import { modelVersion, providerOf } from "../gen/models.ts";

/** The two clause variants: one for term sheets and SAFEs, one for MSA, SaaS and services agreements. */
export type ClauseVariant = "TermSheetSafe" | "MsaSaasServices";

/** Every generated clause and published Rules text carries this until ticket 26 approves the wording. */
export const DRAFT_MARKER = "DRAFT — not approved for use yet: legal review pending.";

/** The fixed deadlines the clause states, mirroring the Platform Rules: joining after service, and the round limit. */
export const CLAUSE_JOIN_DAYS = 14;
export const CLAUSE_MAX_ROUNDS = 3;
export const CLAUSE_ROUND_DAYS = 30;

const variantOpening = (variant: ClauseVariant): string =>
  variant === "TermSheetSafe"
    ? "Any dispute arising out of or relating to this term sheet or SAFE, including the price, cap, discount and pro-rata terms it contains, shall first be submitted to Judicalink Settle under this clause."
    : "Any dispute arising out of or relating to this agreement, including any SaaS subscription or services supplied under it, shall first be submitted to Judicalink Settle under this clause.";

/** The model sentence the ticked options produce: the default, or the provider the clause names with its version. */
function modelSentence(terms: ClauseTerms): string {
  if (terms.model.tag === "DefaultModel") {
    return "No model is named in this clause: the default model under the Platform Rules shall apply to both advocates and the neutral step.";
  }
  const provider = providerOf(terms.model);
  return `The model named in this clause is ${provider} (${modelVersion(provider)}): both advocates and the neutral step shall use that model, and neither party may change the model alone.`;
}

/** The human-review sentence the ticked options produce. */
function reviewSentence(terms: ClauseTerms): string {
  if (terms.review === "ReviewAlways") {
    return "Every proposal shall be reviewed by a licensed human reviewer before it is delivered or adopted.";
  }
  if (terms.review === "ReviewOff") {
    return "The parties agree that human review is not required by this clause; the Platform Rules may still require review where a proposal is escalated, flagged or sampled.";
  }
  return "Human review shall take place where the Platform Rules require it.";
}

/**
 * Builds the model clause for one variant from the ticked options: mandatory wording, this step first, fixed
 * deadlines, a defined way out, and a carve-out for urgent court relief, naming Judicalink Settle administered by
 * Judicalink under the Judicalink Platform Rules. Marked DRAFT until ticket 26 approves the wording.
 */
export function buildModelClause(variant: ClauseVariant, terms: ClauseTerms): string {
  const modeSentence =
    terms.mode === "ModeD"
      ? "For an arbitrator award, a named human arbitrator shall adopt the award as their own reasoned award; the award binds as the Platform Rules provide."
      : "For a settlement proposal, the platform's proposal shall bind only when every party has signed the same version of it.";
  const lines = [
    `Judicalink Settle clause — ${DRAFT_MARKER}`,
    "",
    `${variantOpening(variant)} This clause shall be the first step in any such dispute and a condition precedent to arbitration or court proceedings on the merits: neither party shall commence arbitration or court proceedings on the merits until this Judicalink Settle step has ended under this clause.`,
    "",
    `Judicalink Settle is administered by Judicalink under the Judicalink Platform Rules. The Rules version in force on the day a dispute is filed shall apply to that dispute, and that version shall not change for the dispute afterwards.`,
    "",
    `${modeSentence} The respondent shall join within ${CLAUSE_JOIN_DAYS} days after service of the notice of the dispute. At most ${CLAUSE_MAX_ROUNDS} rounds shall run. For a settlement proposal, the step shall be released ${CLAUSE_ROUND_DAYS} days after the first proposal is delivered unless every party has signed the same version by then or both parties have agreed an extension.`,
    "",
    "This step ends, and each party is then free to go to arbitration or court, when the deadline passes without a binding settlement or award, or when either party gives written notice that this step has failed. Nothing in this clause prevents either party from seeking urgent or interim relief from a court.",
    "",
    `The platform fee shall be allocated as follows: the claimant shall pay ${terms.claimantPercent}% of the fee and the respondent shall pay ${100 - terms.claimantPercent}% of it, fixed at filing under the Platform Rules.`,
    "",
    modelSentence(terms),
    "",
    reviewSentence(terms),
  ];
  if (terms.crossCheck) {
    lines.push(
      "",
      "For a dispute over $1M, a second model shall check the first model's merits number as the Platform Rules provide, and a large gap between them shall reach a human reviewer before approval.",
    );
  }
  if (terms.costPenalty) {
    lines.push(
      "",
      "Cost penalty: if a party rejects the final proposal and does not do better in the later proceeding, that party shall bear the costs consequences the Platform Rules provide, in the style of an offer of judgment. The rejected proposal shall be sealed and may be shown to the later tribunal only after the merits are decided, as the Platform Rules provide.",
    );
  }
  return lines.join("\n");
}

/** One published Platform Rules version as the lawyer-editable source holds it: its number, effective date (YYYY-MM-DD), and full text. */
export interface PublishedRules {
  readonly version: number;
  readonly effectiveDate: string;
  readonly text: string;
}

/** Whether a string is a valid calendar date in ISO YYYY-MM-DD format. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/**
 * Resolves which published Platform Rules version was in force on a given ISO date (YYYY-MM-DD):
 * the latest version whose effectiveDate is on or before `asOf`, or undefined if `asOf` precedes
 * the earliest published version (or is not a valid date).
 */
export function rulesVersionAsOf<T extends { readonly version: number; readonly effectiveDate?: string }>(
  versions: readonly T[],
  asOf: string,
): T | undefined {
  if (!isIsoDate(asOf)) return undefined;
  let best: T | undefined;
  for (const item of versions) {
    if (item.effectiveDate === undefined || !isIsoDate(item.effectiveDate)) continue;
    if (item.effectiveDate <= asOf) {
      if (best === undefined || item.effectiveDate > (best.effectiveDate ?? "") || (item.effectiveDate === best.effectiveDate && item.version > best.version)) {
        best = item;
      }
    }
  }
  return best;
}

/** The hash a published version is known by in the rulebook: a stable checksum of its text. */
export function rulesTextHash(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

const RULES_HEADING = "The Judicalink Platform Rules";

/** The published Platform Rules texts, in version order. A lawyer edits a new version here; a published version never changes. */
export const PLATFORM_RULES_VERSIONS: readonly PublishedRules[] = [
  {
    version: 1,
    effectiveDate: "2026-12-10",
    text: [
      `${RULES_HEADING} — version 1. ${DRAFT_MARKER}`,
      "",
      "1. Incorporation and version. The Judicalink Settle clause in a contract incorporates these Rules. A dispute is governed by the version in force on the day it is filed; that version never changes for that dispute, and earlier versions stay readable from Judicalink.",
      "",
      "2. What can be filed. A dispute between US parties over a term sheet or SAFE, or under a B2B MSA, SaaS or services agreement. Each party builds its case from the shared record; the platform proposes a settlement on the merits (binding only when both parties sign), or a named human arbitrator adopts and signs an award.",
      "",
      `3. Deadlines and the way out. The respondent shall join within ${CLAUSE_JOIN_DAYS} days after proof of service is recorded. At most ${CLAUSE_MAX_ROUNDS} rounds shall run. For a settlement proposal, ${CLAUSE_ROUND_DAYS} days after the first proposal is delivered the dispute is released unless every party has signed the same version or both parties agreed an extension. Either party may end the step earlier by written notice that it has failed. Urgent or interim court relief remains available at any time.`,
      "",
      "4. Fees. The fee is fixed at filing from the amount in dispute, the resolution type and the allocation in the clause (50/50 by default), and never depends on a proposal or the outcome. No AI run starts on a real dispute until the shares the Rules require are paid.",
      "",
      "5. One model. Every run uses the dispute's one model for both advocates and the neutral step: the default model, the model the clause names, or another provider only where both parties chose it together before the first run and it is recorded in the audit log with its version.",
      "",
      "6. Human review. A licensed human reviews a proposal where the amount, the clause, a flag, the random sample or an escalated cross-check requires it, and no proposal is delivered until a reviewer approves it where review is required. Every delivered proposal says whether a person reviewed it.",
      "",
      "7. Binding outcomes. A settlement proposal binds only when every party signs the same version. An arbitrator award binds as the adopted award of the named arbitrator. A demo dispute never binds.",
      "",
      "8. Confidentiality and the cost penalty. Proposals are confidential and inadmissible, except that where the clause opted into the cost penalty the Platform Rules seal the rejected proposal for a later tribunal under rule 3's deadlines; it is opened only on a joint request or a tribunal's order after the merits are decided.",
    ].join("\n"),
  },
];

/** The bundled published text for one version, where the lawyer-editable source holds it. */
export function rulesTextForVersion(version: number): string | undefined {
  return PLATFORM_RULES_VERSIONS.find((published) => published.version === version)?.text;
}

/**
 * The text served for one published version: the text stored at publish time wins as-is; where nothing was
 * stored, the bundled text is served only where its hash is the version's published textHash. A bundled text
 * whose hash differs — a legacy hash-only seed, or a later edit to this file — is never served beside that
 * version's hash, so a published version can never change by editing this source.
 */
export function rulesTextToServe(stored: string | undefined, bundled: string | undefined, textHash: number): string | undefined {
  if (stored !== undefined) return stored;
  if (bundled !== undefined && rulesTextHash(bundled) === textHash) return bundled;
  return undefined;
}
