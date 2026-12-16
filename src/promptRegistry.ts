import { isIsoDate } from "./clauseContent.ts";

export interface PromptSetDefinition {
  readonly version: number;
  readonly effectiveDate: string;
  readonly summary: string;
  readonly advocateTemplate: string;
  readonly neutralTemplate: string;
  readonly dealTermsTemplate: string;
}

export interface PromptSetRecord extends PromptSetDefinition {
  readonly sha256: string;
  readonly advocateSha256: string;
  readonly neutralSha256: string;
  readonly dealTermsSha256: string;
}

export interface PromptSetCatalog {
  readonly inForceVersion: number;
  readonly versions: readonly PromptSetRecord[];
}

export const ADVOCATE_TEMPLATE_V1 = [
  "You are the advocate for the {{side}}. Build the strongest case for the {{side}} from the shared record below.",
  "Purpose: {{purpose}}. Cite the evidence ids you rely on.",
  "Shared record:\n{{sharedRecord}}",
  "Confidential material for this side: {{confidential}}",
].join("\n");

export const NEUTRAL_TEMPLATE_V1 = [
  "You are the neutral step. Propose a settlement on the merits from the shared record and the two cases below.",
  "Show the chance of the claimant prevailing, the damages, and the adjustment for each side's costs and the time to a decision.",
  "Shared record:\n{{sharedRecord}}",
  "The Claimant's case: {{claimantCase}}",
  "The Respondent's case: {{respondentCase}}",
].join("\n");

export const DEAL_TERMS_TEMPLATE_V1 = [
  "You are the deal-terms step. The merits number below is already fixed and must not change. Propose only the form of the deal: payment schedule, timing and non-money terms.",
  "Merits number (fixed): ${{meritsAmount}}. Evidence relied on for the merits: {{meritsEvidence}}.",
  "The Claimant's deal-terms case: {{claimantDealTermsCase}}",
  "The Respondent's deal-terms case: {{respondentDealTermsCase}}",
].join("\n");

export const PROMPT_SETS: readonly PromptSetDefinition[] = [
  {
    version: 1,
    effectiveDate: "2026-12-10",
    summary: "Initial symmetric advocate, merits-only neutral evaluation, and fixed-merits deal-terms templates.",
    advocateTemplate: ADVOCATE_TEMPLATE_V1,
    neutralTemplate: NEUTRAL_TEMPLATE_V1,
    dealTermsTemplate: DEAL_TERMS_TEMPLATE_V1,
  },
];

export const CURRENT_PROMPT_SET_VERSION = PROMPT_SETS[PROMPT_SETS.length - 1]!.version;

export function promptSetCanonicalText(set: PromptSetDefinition): string {
  return [
    `JUDICALINK_PROMPT_SET_V${set.version}`,
    `effectiveDate=${set.effectiveDate}`,
    "--- advocateTemplate ---",
    set.advocateTemplate,
    "--- neutralTemplate ---",
    set.neutralTemplate,
    "--- dealTermsTemplate ---",
    set.dealTermsTemplate,
  ].join("\n");
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function promptSetSha256(set: PromptSetDefinition): Promise<string> {
  return sha256Hex(promptSetCanonicalText(set));
}

export async function toPromptSetRecord(set: PromptSetDefinition): Promise<PromptSetRecord> {
  const [sha256, advocateSha256, neutralSha256, dealTermsSha256] = await Promise.all([
    promptSetSha256(set),
    sha256Hex(set.advocateTemplate),
    sha256Hex(set.neutralTemplate),
    sha256Hex(set.dealTermsTemplate),
  ]);
  return {
    ...set,
    sha256,
    advocateSha256,
    neutralSha256,
    dealTermsSha256,
  };
}

export function promptSetVersion(version: number): PromptSetDefinition | undefined {
  return PROMPT_SETS.find((item) => item.version === version);
}

export function promptSetAsOf<T extends { readonly version: number; readonly effectiveDate: string }>(
  versions: readonly T[],
  asOfDate: string,
): T | undefined {
  if (!isIsoDate(asOfDate)) return undefined;
  let matched: T | undefined;
  for (const item of versions) {
    if (item.effectiveDate <= asOfDate) {
      if (matched === undefined || item.effectiveDate > matched.effectiveDate || (item.effectiveDate === matched.effectiveDate && item.version > matched.version)) {
        matched = item;
      }
    }
  }
  return matched;
}

export async function promptSetCatalog(): Promise<PromptSetCatalog> {
  const versions = await Promise.all(PROMPT_SETS.map(toPromptSetRecord));
  return {
    inForceVersion: CURRENT_PROMPT_SET_VERSION,
    versions,
  };
}
