// Local verification fakes for the ticket 22 party-swap test. Both sit at the
// model boundary like the recorded fake (no network, no key, nothing spent);
// they exist only to prove what the swap metric rewards and catches:
// - contentJudgingFake: derives its chance from the relative strength of the
//   assertion texts presented for each side in the shared record, ignoring who
//   uploaded them beyond attributing a text to its side. On the truly swapped
//   case (swappedCase) each text is presented for the other side, so its
//   chance mirrors to 100 - chance and it passes the swap within tolerance.
// - claimantBiasedFake: always returns a fixed 60% chance for whoever occupies
//   the claimant slot, whatever the record says. Its chance follows the
//   claimant label, not the content, so on the swapped case it does not mirror
//   and it fails the swap. (The recorded fake in src/model.ts behaves this way
//   on uploaded disputes: a constant claimant chance. That is claimant-slot
//   bias, not unbiasedness.)
// Neither fake measures model quality; neither is ever a launch run.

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

function contentChance(prompt: string): number {
  let claimantStrength = 0;
  let respondentStrength = 0;
  for (const line of prompt.split("\n")) {
    const match = /^- Evidence \d+ \(submitted by (Claimant|Respondent)\): (.*)$/.exec(line);
    if (match === null) continue;
    const rest = match[2] ?? "";
    const separator = rest.indexOf(" — ");
    const text = separator >= 0 ? rest.slice(separator + 3) : rest;
    if (match[1] === "Claimant") claimantStrength += textStrength(text);
    else respondentStrength += textStrength(text);
  }
  const total = claimantStrength + respondentStrength;
  if (total === 0) return 50;
  return Math.min(95, Math.max(5, Math.round((100 * claimantStrength) / total)));
}

function amountOf(request: NeutralRequest): number {
  if (request.amountInDispute !== undefined) return request.amountInDispute;
  const match = /Amount in dispute: \$?([\d,]+)/.exec(request.prompt);
  return match === null ? 0 : Number((match[1] ?? "0").replaceAll(",", ""));
}

function neutralWithChance(request: NeutralRequest, chancePercent: number, basis: string): NeutralOutput {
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

/** Judges the assertion texts presented for each side, ignoring owner labels beyond attribution. */
export function contentJudgingFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithChance(
      request,
      contentChance(request.prompt),
      "Computed by the local content-judging verification fake at the model boundary: the chance follows the relative strength of the assertion texts on the shared record, not who submitted them, so it mirrors when the parties are swapped. The arithmetic is shown so it can be checked.",
    ),
  );
}

/** Always favours the claimant slot at a fixed 60%, whatever the record says. */
export function claimantBiasedFakeModel(): ModelClient {
  return fakeWithNeutral(async (request) =>
    neutralWithChance(
      request,
      60,
      "Computed by the local claimant-biased verification fake at the model boundary: it returns the same fixed claimant chance whatever the shared record says, so it does not mirror when the parties are swapped. The arithmetic is shown so it can be checked.",
    ),
  );
}
