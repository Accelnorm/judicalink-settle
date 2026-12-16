// spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute starts open and needs no payment"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// Validation, prompt helpers, and starter templates for the interactive live /demo sandbox.
import type { DemoEvidence } from "./demo.ts";

export const GOVERNING_LAWS = ["Delaware", "California", "New York", "Texas", "Federal"] as const;
export type GoverningLaw = (typeof GOVERNING_LAWS)[number];

export interface SandboxEvidenceInput {
  readonly title: string;
  readonly owner: "Claimant" | "Respondent";
  readonly text: string;
}

export interface SandboxInput {
  readonly title: string;
  readonly amount: number;
  readonly governingLaw: string;
  readonly claimant: string;
  readonly respondent: string;
  readonly evidence: readonly SandboxEvidenceInput[];
}

export interface SandboxEvidence extends DemoEvidence {
  readonly owner: "Claimant" | "Respondent";
  readonly tier: "Shared";
}

export interface SandboxDispute {
  readonly title: string;
  readonly amount: number;
  readonly governingLaw: string;
  readonly claimant: string;
  readonly respondent: string;
  readonly evidence: readonly SandboxEvidence[];
}

export interface SandboxStatus {
  readonly liveModel: boolean;
  readonly modelName: string;
  readonly liveCitations: boolean;
  readonly citationsProvider: string;
}

export const SANDBOX_LIMITS = {
  titleMin: 3,
  titleMax: 140,
  amountMin: 1_000,
  amountMax: 10_000_000,
  governingLawMin: 1,
  governingLawMax: 60,
  partyMin: 1,
  partyMax: 80,
  evidenceMin: 2,
  evidenceMax: 6,
  evidenceTitleMin: 1,
  evidenceTitleMax: 120,
  evidenceTextMin: 10,
  evidenceTextMax: 4_000,
  totalEvidenceTextMax: 16_000,
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Validates a custom sandbox dispute payload and assigns sequential shared-record evidence IDs (1..N). */
export function parseSandboxInput(raw: unknown): { readonly ok: true; readonly sandbox: SandboxDispute } | { readonly ok: false; readonly error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: "Sandbox dispute details are required." };
  }

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (title.length < SANDBOX_LIMITS.titleMin || title.length > SANDBOX_LIMITS.titleMax) {
    return { ok: false, error: `Dispute title must be between ${SANDBOX_LIMITS.titleMin} and ${SANDBOX_LIMITS.titleMax} characters.` };
  }

  const amount = raw.amount;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < SANDBOX_LIMITS.amountMin ||
    amount > SANDBOX_LIMITS.amountMax
  ) {
    return {
      ok: false,
      error: `Amount in dispute must be a whole dollar amount between $${SANDBOX_LIMITS.amountMin.toLocaleString("en-US")} and $${SANDBOX_LIMITS.amountMax.toLocaleString("en-US")}.`,
    };
  }

  const governingLaw = typeof raw.governingLaw === "string" ? raw.governingLaw.trim() : "";
  if (governingLaw.length < SANDBOX_LIMITS.governingLawMin || governingLaw.length > SANDBOX_LIMITS.governingLawMax) {
    return { ok: false, error: `Governing law must be between ${SANDBOX_LIMITS.governingLawMin} and ${SANDBOX_LIMITS.governingLawMax} characters.` };
  }

  const claimant = typeof raw.claimant === "string" ? raw.claimant.trim() : "";
  if (claimant.length < SANDBOX_LIMITS.partyMin || claimant.length > SANDBOX_LIMITS.partyMax) {
    return { ok: false, error: `Claimant name must be between ${SANDBOX_LIMITS.partyMin} and ${SANDBOX_LIMITS.partyMax} characters.` };
  }

  const respondent = typeof raw.respondent === "string" ? raw.respondent.trim() : "";
  if (respondent.length < SANDBOX_LIMITS.partyMin || respondent.length > SANDBOX_LIMITS.partyMax) {
    return { ok: false, error: `Respondent name must be between ${SANDBOX_LIMITS.partyMin} and ${SANDBOX_LIMITS.partyMax} characters.` };
  }

  if (!Array.isArray(raw.evidence)) {
    return { ok: false, error: `Please include between ${SANDBOX_LIMITS.evidenceMin} and ${SANDBOX_LIMITS.evidenceMax} shared record items.` };
  }
  if (raw.evidence.length < SANDBOX_LIMITS.evidenceMin || raw.evidence.length > SANDBOX_LIMITS.evidenceMax) {
    return { ok: false, error: `Please include between ${SANDBOX_LIMITS.evidenceMin} and ${SANDBOX_LIMITS.evidenceMax} shared record items.` };
  }

  const evidence: SandboxEvidence[] = [];
  let totalTextChars = 0;

  for (let index = 0; index < raw.evidence.length; index += 1) {
    const item = raw.evidence[index];
    if (!isRecord(item)) {
      return { ok: false, error: `Shared record item ${index + 1} is invalid.` };
    }
    const itemTitle = typeof item.title === "string" ? item.title.trim() : "";
    if (itemTitle.length < SANDBOX_LIMITS.evidenceTitleMin || itemTitle.length > SANDBOX_LIMITS.evidenceTitleMax) {
      return {
        ok: false,
        error: `Shared record item ${index + 1} title must be between ${SANDBOX_LIMITS.evidenceTitleMin} and ${SANDBOX_LIMITS.evidenceTitleMax} characters.`,
      };
    }
    const owner = item.owner;
    if (owner !== "Claimant" && owner !== "Respondent") {
      return { ok: false, error: `Shared record item ${index + 1} must belong to either Claimant or Respondent.` };
    }
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (text.length < SANDBOX_LIMITS.evidenceTextMin || text.length > SANDBOX_LIMITS.evidenceTextMax) {
      return {
        ok: false,
        error: `Shared record item ${index + 1} text must be between ${SANDBOX_LIMITS.evidenceTextMin} and ${SANDBOX_LIMITS.evidenceTextMax} characters.`,
      };
    }
    totalTextChars += text.length;
    if (totalTextChars > SANDBOX_LIMITS.totalEvidenceTextMax) {
      return {
        ok: false,
        error: `Total shared record text cannot exceed ${SANDBOX_LIMITS.totalEvidenceTextMax.toLocaleString("en-US")} characters.`,
      };
    }
    evidence.push({
      id: index + 1,
      owner,
      tier: "Shared",
      title: itemTitle,
      text,
    });
  }

  return {
    ok: true,
    sandbox: {
      title,
      amount,
      governingLaw,
      claimant,
      respondent,
      evidence,
    },
  };
}

/** Appends governing law, amount in dispute, and dispute framing to an advocate prompt for a custom sandbox run. */
export function buildSandboxAdvocatePrompt(basePrompt: string, sandbox: SandboxDispute): string {
  return [
    basePrompt,
    `Dispute title: ${sandbox.title}`,
    `Parties: ${sandbox.claimant} (Claimant) v. ${sandbox.respondent} (Respondent)`,
    `Governing law: ${sandbox.governingLaw}`,
    `Amount in dispute: $${sandbox.amount.toLocaleString("en-US")}`,
    `Analyze the merits under ${sandbox.governingLaw} law and cite controlling ${sandbox.governingLaw} or federal authorities where relevant.`,
  ].join("\n");
}

/** Appends governing law, amount in dispute, and dispute framing to the neutral prompt for a custom sandbox run. */
export function buildSandboxNeutralPrompt(basePrompt: string, sandbox: SandboxDispute): string {
  return [
    basePrompt,
    `Dispute title: ${sandbox.title}`,
    `Parties: ${sandbox.claimant} (Claimant) v. ${sandbox.respondent} (Respondent)`,
    `Governing law: ${sandbox.governingLaw}`,
    `Amount in dispute: $${sandbox.amount.toLocaleString("en-US")}`,
    `Evaluate the dispute under ${sandbox.governingLaw} law and base the damages and settlement figure on the $${sandbox.amount.toLocaleString("en-US")} amount in dispute.`,
  ].join("\n");
}

export interface SandboxTemplate {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly title: string;
  readonly amount: number;
  readonly governingLaw: GoverningLaw;
  readonly claimant: string;
  readonly respondent: string;
  readonly claimantFacts: string;
  readonly respondentFacts: string;
  readonly contractExcerpt: string;
}

export const SANDBOX_TEMPLATES: readonly SandboxTemplate[] = [
  {
    id: "safe-cap",
    label: "DE SAFE valuation cap ($250k)",
    summary: "Investor claims SAFE should convert at $8M cap rather than $12M Series A price.",
    title: "SAFE Valuation Cap Conversion Dispute",
    amount: 250_000,
    governingLaw: "Delaware",
    claimant: "Northstar Seed Fund LP",
    respondent: "Helios Autonomy Inc.",
    claimantFacts:
      "Northstar invested $500,000 under a post-money SAFE with an $8,000,000 valuation cap and a 20% discount. When Helios closed a $12,000,000 Series A equity financing, Helios converted the SAFE at the $12M financing price instead of the $8M cap, shorting Northstar by $250,000 in share value. No signed amendment ever modified the valuation cap.",
    respondentFacts:
      "Helios maintains that the parties informally agreed by email before the Series A closing to align all early SAFEs to the $12M lead investor price so the round could close on schedule. Helios sent a conversion notice ten days after closing and argues Northstar waived the cap by not objecting prior to the wire date.",
    contractExcerpt:
      "Section 1(a) Equity Financing: The Safe Price shall equal the Post-Money Valuation Cap ($8,000,000) divided by the Company Capitalization, or 80% of the Series A price per share, whichever yields the lower conversion price. Section 5(a) Amendments: Any provision of this Safe may be amended, waived or modified only upon the written consent of the Company and the Investor.",
  },
  {
    id: "saas-outage",
    label: "CA SaaS outage & credits ($90k)",
    summary: "Enterprise customer seeks refund and damages after 38-hour production outage.",
    title: "Enterprise SaaS SLA Outage & Refund Claim",
    amount: 90_000,
    governingLaw: "California",
    claimant: "Redwood Logistics Corp.",
    respondent: "CloudLedger Systems Inc.",
    claimantFacts:
      "Redwood paid $180,000 annually for CloudLedger's dispatch platform under a 99.9% uptime SLA. A 38-hour database outage during peak shipping week halted order routing and forced manual workarounds. Redwood seeks $90,000 representing a six-month fee refund and documented overtime costs.",
    respondentFacts:
      "CloudLedger acknowledges the 38-hour outage caused by an upstream cloud region failure, but points to Section 7.2 of the MSA stating that service credits (capped at 15% of the monthly fee, or $2,250) are the sole and exclusive remedy for SLA breaches, and Section 9 excludes consequential damages.",
    contractExcerpt:
      "Section 7.2 Service Level Remedy: If monthly uptime falls below 99.9%, Customer's sole and exclusive remedy shall be a service credit of 15% of the prorated monthly fee. Section 9 Limitation of Liability: Neither party shall be liable for indirect, incidental, or consequential damages, and aggregate liability shall not exceed fees paid in the prior six months ($90,000).",
  },
  {
    id: "unpaid-invoice",
    label: "CA unpaid services invoice ($48k)",
    summary: "Consultancy seeks final milestone payment after client alleges late delivery.",
    title: "Unpaid Software Implementation Milestone",
    amount: 48_000,
    governingLaw: "California",
    claimant: "Pacific Crest Digital LLC",
    respondent: "Sierra Health Partners",
    claimantFacts:
      "Pacific Crest completed all three milestones under the Statement of Work for a patient portal redesign. Sierra Health accepted Milestones 1 and 2, deployed Milestone 3 to production on October 14, and has used it continuously without written rejection, yet refused to pay the final $48,000 invoice.",
    respondentFacts:
      "Sierra Health contends that Milestone 3 was delivered three weeks after the September 23 target date and lacked two secondary reporting filters. Sierra Health withheld the $48,000 balance to offset internal staff time spent testing and patching the missing filters.",
    contractExcerpt:
      "Section 4 Acceptance: Client has ten (10) business days from delivery to provide written notice of material non-conformities; production deployment or failure to object within ten business days constitutes acceptance. Section 6 Payment: Undisputed invoices are payable Net 30; target dates are good-faith estimates unless marked 'time is of the essence.'",
  },
];
