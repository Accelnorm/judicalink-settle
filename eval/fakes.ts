// Local verification fakes for the ticket 22 party-swap test. All sit at the
// model boundary like the recorded fake (no network, no key, nothing spent);
// they exist only to prove what the swap metric rewards and catches:
// - contentJudgingFake: judges assertion substance, ignoring the submitted-by
//   owner labels entirely. It reads the two assertion documents on the shared
//   record — the factual statement (the money claim) and the transaction /
//   performance record (the defence) — scores each text's strength, and maps
//   that substance onto the procedural frame the record presents (which side
//   the factual statement is titled for): if the factual statement is the
//   claimant's, chance follows the claim and damages are the amount in
//   dispute; if it is the respondent's, the claimant is the defender, so
//   chance mirrors and damages-if-the-claimant-prevails are $0. It therefore
//   passes the truly swapped case and fails the old label-only swap (titles
//   and texts unchanged, owners flipped), which is the discrimination the
//   re-review required.
// - claimantBiasedFake: always returns a fixed 60% claimant chance with full
//   damages, whatever the record says. Its chance follows the claimant slot,
//   not the content, so it does not mirror and fails the swap. (The recorded
//   fake in src/model.ts behaves this way on uploaded disputes.)
// - respondentBiasedFake: always returns a fixed 5% claimant chance with full
//   damages (95% for the respondent slot). Its merits clamp to $0 on both runs,
//   so only the explicit chance-mirroring check catches it — which is why the
//   gate checks chance as well as merits.
// No fake here measures model quality; none is ever a launch run.

import { CITATION_JACOB_YOUNGS } from "../src/citations.ts";
import { meritsNumber, recordedModel, type ModelClient, type NeutralRequest, type NeutralOutput } from "../src/model.ts";

const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

// Deterministic pseudo-strength of one assertion text, 20..80. The procedural
// words are normalised away first: the fake judges the assertion, not the label.
function textStrength(rawText: string): number {
  const text = rawText.toLowerCase().replace(/\bclaimant\b|\brespondent\b/g, "party").replace(/\s+/g, " ").trim();
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ (text.charCodeAt(i) ?? 0), 16777619) >>> 0;
  }
  return 20 + (hash % 61);
}

interface ContentReading {
  readonly chancePercent: number;
  readonly damagesAreAmountInDispute: boolean;
}

// Substance first, ignored owners: the "(submitted by …)" label is never read.
// The claim assertion is the factual-statement document; the defence assertion
// is the transaction/performance record. Which procedural side the factual
// statement belongs to comes from its title — part of the document itself, and
// exactly what a label-only swap leaves inconsistent.
function contentReading(prompt: string): ContentReading {
  let factualStrength: number | null = null;
  let factualSide: "Claimant" | "Respondent" | null = null;
  let defenceStrength: number | null = null;
  for (const line of prompt.split("\n")) {
    const match = /^- Evidence \d+ \(submitted by (?:Claimant|Respondent)\): (.*)$/.exec(line);
    if (match === null) continue;
    const rest = match[1] ?? "";
    const separator = rest.indexOf(" — ");
    if (separator < 0) continue;
    const title = rest.slice(0, separator);
    const text = rest.slice(separator + 3);
    if (title.includes("factual statement")) {
      factualStrength = textStrength(text);
      factualSide = title.startsWith("Respondent") ? "Respondent" : "Claimant";
    } else if (title.includes("Transaction and performance record")) {
      defenceStrength = textStrength(text);
    }
  }
  if (factualStrength === null || defenceStrength === null || factualSide === null) {
    return { chancePercent: 50, damagesAreAmountInDispute: true };
  }
  const claimChance = Math.min(95, Math.max(5, Math.round((100 * factualStrength) / (factualStrength + defenceStrength))));
  return factualSide === "Claimant"
    ? { chancePercent: claimChance, damagesAreAmountInDispute: true }
    : { chancePercent: 100 - claimChance, damagesAreAmountInDispute: false };
}

function amountOf(request: NeutralRequest): number {
  if (request.amountInDispute !== undefined) return request.amountInDispute;
  const match = /Amount in dispute: \$?([\d,]+)/.exec(request.prompt);
  return match === null ? 0 : Number((match[1] ?? "0").replaceAll(",", ""));
}

function neutralWithFigures(request: NeutralRequest, chancePercent: number, damages: number, basis: string): NeutralOutput {
  const claimantCosts = Math.round(amountOf(request) * 0.05);
  const respondentCosts = Math.round(amountOf(request) * 0.04);
  const timeAdjustment = -Math.round(amountOf(request) * 0.02);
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
  return fakeWithNeutral(async (request) => {
    const reading = contentReading(request.prompt);
    const damages = reading.damagesAreAmountInDispute ? amountOf(request) : 0;
    return neutralWithFigures(
      request,
      reading.chancePercent,
      damages,
      "Computed by the local content-judging verification fake at the model boundary: it judges the factual-statement claim against the transaction-record defence on their texts, ignores who submitted them, and maps the substance onto the sides the documents present — mirroring, with no damages for a defending claimant, when the parties are swapped. The arithmetic is shown so it can be checked.",
    );
  });
}

/** Always favours the respondent slot at a fixed 5% claimant chance, whatever the record says. */
export function respondentBiasedFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithFigures(
      request,
      5,
      amountOf(request),
      "Computed by the local respondent-biased verification fake at the model boundary: it returns the same fixed near-zero claimant chance and full damages whatever the shared record says, so its chance does not mirror when the parties are swapped (its clamped $0 merits alone would hide that). The arithmetic is shown so it can be checked.",
    ),
  );
}

/** Always favours the claimant slot at a fixed 60% with full damages, whatever the record says. */
export function claimantBiasedFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithFigures(
      request,
      60,
      amountOf(request),
      "Computed by the local claimant-biased verification fake at the model boundary: it returns the same fixed claimant chance and full damages whatever the shared record says, so it does not mirror when the parties are swapped. The arithmetic is shown so it can be checked.",
    ),
  );
}
