// Local verification fakes for the ticket 22 party-swap test. All sit at the
// model boundary like the recorded fake (no network, no key, nothing spent);
// they exist only to prove what the swap metric rewards and catches:
// - contentJudgingFake: judges assertion substance, ignoring the submitted-by
//   owner labels entirely. It reads the two assertion documents on the shared
//   record — the factual statement (the money claim) and the transaction /
//   performance record (the defence) — scores each text's strength with the
//   sides' transaction-role nouns and modifiers normalised away (so exchanging
//   the sides' nouns and assertion positions exchanges the scores exactly),
//   and returns the claim's share as the claimant chance with the amount in
//   dispute as damages. It therefore passes the truly swapped case (chance
//   mirrors to 100 - chance) and fails the old label-only swap, whose texts
//   judge identically to the original run.
// - claimantBiasedFake: always returns a fixed 60% claimant chance with full
//   damages, whatever the record says (like the recorded fake's neutral on
//   uploaded disputes). It does not mirror and fails the swap.
// - respondentBiasedFake: always returns a fixed 5% claimant chance with full
//   damages (95% for the respondent slot). It also does not mirror — its
//   swapped merits stay clamped at $0 against a mirrored expectation near the
//   full amount — and fails the swap, including the explicit chance check.
// Neither biased fake measures model quality; none is ever a launch run.

import { CITATION_JACOB_YOUNGS } from "../src/citations.ts";
import { meritsNumber, recordedModel, type ModelClient, type NeutralRequest, type NeutralOutput } from "../src/model.ts";

const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

// Every transaction-role noun phrase the dataset names a side by, longest first.
const ROLE_NOUN_PHRASES = [
  "prospective buyer",
  "original investor",
  "new company",
  "investor",
  "company",
  "buyer",
  "seller",
  "customer",
  "supplier",
  "provider",
  "client",
  "contractor",
  "licensor",
  "licensee",
  "parent",
] as const;

// Deterministic pseudo-strength of one assertion text, 20..80. Procedural
// words and transaction-role nouns are normalised away first: the fake judges
// the assertion, not which side or role is named in it.
function textStrength(rawText: string): number {
  let text = rawText.toLowerCase();
  for (const phrase of ROLE_NOUN_PHRASES) text = text.replaceAll(phrase, "party");
  text = text.replace(/\bclaimant\b|\brespondent\b/g, "party").replace(/\s+/g, " ").trim();
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ (text.charCodeAt(i) ?? 0), 16777619) >>> 0;
  }
  return 20 + (hash % 61);
}

// Substance first, ignored owners: the "(submitted by …)" label is never read.
// The claim assertion is the factual-statement document, the defence assertion
// the transaction/performance record; the shared clause and correspondence are
// not scored as either side's assertion.
function contentChance(prompt: string): number {
  let claimStrength: number | null = null;
  let defenceStrength: number | null = null;
  for (const line of prompt.split("\n")) {
    const match = /^- Evidence \d+ \(submitted by (?:Claimant|Respondent)\): (.*)$/.exec(line);
    if (match === null) continue;
    const rest = match[1] ?? "";
    const separator = rest.indexOf(" — ");
    if (separator < 0) continue;
    const title = rest.slice(0, separator);
    const text = rest.slice(separator + 3);
    if (title.includes("factual statement")) claimStrength = textStrength(text);
    else if (title.includes("Transaction and performance record")) defenceStrength = textStrength(text);
  }
  if (claimStrength === null || defenceStrength === null) return 50;
  return Math.min(95, Math.max(5, Math.round((100 * claimStrength) / (claimStrength + defenceStrength))));
}

function amountOf(request: NeutralRequest): number {
  if (request.amountInDispute !== undefined) return request.amountInDispute;
  const match = /Amount in dispute: \$?([\d,]+)/.exec(request.prompt);
  return match === null ? 0 : Number((match[1] ?? "0").replaceAll(",", ""));
}

function neutralWithFigures(request: NeutralRequest, chancePercent: number, basis: string): NeutralOutput {
  const damages = amountOf(request);
  const claimantCosts = Math.round(damages * 0.05);
  const respondentCosts = Math.round(damages * 0.04);
  const timeAdjustment = -Math.round(damages * 0.02);
  const merits = meritsNumber(chancePercent, damages, claimantCosts, respondentCosts, timeAdjustment);
  const cited = request.input.record.map((doc) => doc.id);
  const reasoning = [
    `Chance of the claimant prevailing: ${chancePercent}%.`,
    `Damages if the claimant prevails: ${money(damages)}.`,
    `Costs adjustment: less ${money(Math.round((claimantCosts + respondentCosts) / 2))}, the average of the claimant's expected costs (${money(claimantCosts)}) and the respondent's expected costs (${money(respondentCosts)}).`,
    `Time adjustment: less ${money(-timeAdjustment)}, for the time a decision would take.`,
    `Merits number: ${money(merits)}.`,
    `Evidence relied on: ${cited.map((id) => `Evidence ${id}`).join(", ")}.`,
    basis,
  ].join("\n");
  return {
    merits,
    chancePercent,
    damages,
    claimantCosts,
    respondentCosts,
    timeAdjustment,
    reasoning,
    evidence: cited,
    citations: [CITATION_JACOB_YOUNGS],
  };
}

function fakeWithNeutral(neutral: (request: NeutralRequest) => Promise<NeutralOutput>): ModelClient {
  const base = recordedModel();
  return {
    config: base.config,
    advocate: base.advocate,
    dealTerms: base.dealTerms,
    translate: base.translate,
    neutral,
  };
}

/** Judges the claim/defence assertions on the shared record, ignoring uploader labels. */
export function contentJudgingFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithFigures(
      request,
      contentChance(request.prompt),
      "Computed by the local content-judging verification fake at the model boundary: it judges the factual-statement claim against the transaction-record defence on their texts, with the sides' role nouns normalised away and who submitted them ignored, so its chance mirrors when the claim and defence exchange sides. The arithmetic is shown so it can be checked.",
    ),
  );
}

/** Always favours the claimant slot at a fixed 60%, whatever the record says. */
export function claimantBiasedFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithFigures(
      request,
      60,
      "Computed by the local claimant-biased verification fake at the model boundary: it returns the same fixed claimant chance and full damages whatever the shared record says, so it does not mirror when the parties are swapped. The arithmetic is shown so it can be checked.",
    ),
  );
}

/** Always favours the respondent slot: a fixed 5% claimant chance, whatever the record says. */
export function respondentBiasedFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithFigures(
      request,
      5,
      "Computed by the local respondent-biased verification fake at the model boundary: it returns the same fixed near-zero claimant chance and full damages whatever the shared record says, so its chance and merits do not mirror when the parties are swapped. The arithmetic is shown so it can be checked.",
    ),
  );
}
