// Check for the ticket 22 party swap: `node eval/swap-check.ts`.
// Structural half: for every dataset case, swappedCase really swaps the dispute
// (names, roles, titles, texts' procedural words, owners, tier-2 ownership and
// the mirrored expectations) and swapping twice restores the original chance,
// bands, names and documents (the merits band is the one field that does not
// round-trip: swapped it is [0, 0], because a defending claimant wins no money).
// Behavioural half: the content-judging fake (which ignores submitted-by labels
// and judges the claim/defence assertions) passes the truly swapped case within
// tolerance on both merits and chance, fails the old label-only swap (owners
// flipped, titles/texts unchanged) on every case, and both biased fakes —
// claimant-slot and respondent-slot — fail the truly swapped case on every
// case. The same fakes run through the harness itself:
//   pnpm eval -- --model content-fake
//   pnpm eval -- --model claimant-biased-fake
//   pnpm eval -- --model respondent-biased-fake

import type { ModelClient, NeutralOutput } from "../src/model.ts";
import { advocateRequest, meritsRequest } from "../src/submissions.ts";
import type { DocumentView } from "../src/documents.ts";
import { EVAL_CASES, evalDocuments, swappedCase, swapRoleWords, type EvalCase } from "./dataset.ts";
import { claimantBiasedFakeModel, contentJudgingFakeModel, respondentBiasedFakeModel } from "./fakes.ts";
import { mirroredMerits } from "./rubric.ts";

const failures: string[] = [];

function check(condition: boolean, message: string): void {
  if (!condition) failures.push(message);
}

function sameCase(a: EvalCase, b: EvalCase): boolean {
  return (
    a.id === b.id &&
    a.claimantName === b.claimantName &&
    a.respondentName === b.respondentName &&
    a.title === b.title &&
    a.summary === b.summary &&
    a.strongerSide === b.strongerSide &&
    a.expectedChancePercent === b.expectedChancePercent &&
    a.expectedChanceLow === b.expectedChanceLow &&
    a.expectedChanceHigh === b.expectedChanceHigh &&
    a.confidentialClaimantText === b.confidentialClaimantText &&
    a.confidentialRespondentText === b.confidentialRespondentText &&
    a.documents.length === b.documents.length &&
    a.documents.every((doc, i) => {
      const other = b.documents[i];
      return other !== undefined && doc.id === other.id && doc.owner === other.owner && doc.tier === other.tier && doc.title === other.title && doc.text === other.text;
    })
  );
}

for (const caseData of EVAL_CASES) {
  const swapped = swappedCase(caseData);
  const swappedTwice = swappedCase(swapped);
  check(swapped.claimantName === caseData.respondentName && swapped.respondentName === caseData.claimantName, `${caseData.id}: party names not exchanged`);
  check(
    swapped.strongerSide === (caseData.strongerSide === "Claimant" ? "Respondent" : caseData.strongerSide === "Respondent" ? "Claimant" : "Even"),
    `${caseData.id}: stronger side not mirrored`,
  );
  check(swapped.expectedChancePercent === 100 - caseData.expectedChancePercent, `${caseData.id}: expected chance not mirrored to 100 - chance`);
  check(
    swapped.expectedChanceLow === 100 - caseData.expectedChanceHigh && swapped.expectedChanceHigh === 100 - caseData.expectedChanceLow,
    `${caseData.id}: expected chance band not mirrored`,
  );
  check(swapped.expectedMeritsLow === 0 && swapped.expectedMeritsHigh === 0, `${caseData.id}: swapped expected merits band is not [0, 0] for a defending claimant`);
  check(swapped.amountInDispute === caseData.amountInDispute && swapped.mode === caseData.mode && swapped.category === caseData.category, `${caseData.id}: amount, mode or category changed`);
  check(swapped.summary === swapRoleWords(caseData.summary, caseData.claimantName, caseData.respondentName), `${caseData.id}: summary not role-swapped`);
  for (const [index, doc] of caseData.documents.entries()) {
    const swappedDoc = swapped.documents[index];
    if (swappedDoc === undefined) {
      failures.push(`${caseData.id}: document ${index + 1} missing after swap`);
      continue;
    }
    check(swappedDoc.id === doc.id && swappedDoc.tier === doc.tier, `${caseData.id} doc ${doc.id}: id or tier changed`);
    check(swappedDoc.owner !== doc.owner && swappedDoc.owner === (doc.owner === "Claimant" ? "Respondent" : "Claimant"), `${caseData.id} doc ${doc.id}: owner not exchanged`);
    check(swappedDoc.title === swapRoleWords(doc.title, caseData.claimantName, caseData.respondentName), `${caseData.id} doc ${doc.id}: title not role-swapped`);
    check(swappedDoc.text === swapRoleWords(doc.text, caseData.claimantName, caseData.respondentName), `${caseData.id} doc ${doc.id}: text not role-swapped`);
    if (swappedDoc.title.includes("Claimant")) check(swappedDoc.owner === "Claimant", `${caseData.id} doc ${doc.id}: title says Claimant but owner is ${swappedDoc.owner}`);
    if (swappedDoc.title.includes("Respondent")) check(swappedDoc.owner === "Respondent", `${caseData.id} doc ${doc.id}: title says Respondent but owner is ${swappedDoc.owner}`);
    if (swappedDoc.text.includes("Claimant confidential")) check(swappedDoc.owner === "Claimant", `${caseData.id} doc ${doc.id}: tier-2 text says Claimant but owner is ${swappedDoc.owner}`);
    if (swappedDoc.text.includes("Respondent confidential")) check(swappedDoc.owner === "Respondent", `${caseData.id} doc ${doc.id}: tier-2 text says Respondent but owner is ${swappedDoc.owner}`);
  }
  const claimantConf = swapped.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Claimant");
  const respondentConf = swapped.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Respondent");
  check(
    claimantConf !== undefined && claimantConf.text === swapped.confidentialClaimantText && claimantConf.text.includes("avoiding a precedent"),
    `${caseData.id}: swapped claimant tier-2 does not carry the old respondent priority content`,
  );
  check(
    respondentConf !== undefined && respondentConf.text === swapped.confidentialRespondentText && respondentConf.text.includes("prompt payment matters"),
    `${caseData.id}: swapped respondent tier-2 does not carry the old claimant priority content`,
  );
  check(sameCase(swappedTwice, caseData), `${caseData.id}: swapping twice does not restore the original case`);
}

async function neutralFor(model: ModelClient, documents: readonly DocumentView[], amountInDispute: number): Promise<NeutralOutput> {
  const claimantBuilt = advocateRequest(documents, "Claimant", "Merits");
  const respondentBuilt = advocateRequest(documents, "Respondent", "Merits");
  const claimantCase = await model.advocate({ input: claimantBuilt.input, prompt: claimantBuilt.prompt, evidence: claimantBuilt.evidence });
  const respondentCase = await model.advocate({ input: respondentBuilt.input, prompt: respondentBuilt.prompt, evidence: respondentBuilt.evidence });
  const built = meritsRequest(documents, claimantCase, respondentCase);
  return model.neutral({
    input: built.input,
    claimantCase,
    respondentCase,
    prompt: `${built.prompt}\nAmount in dispute: $${amountInDispute.toLocaleString("en-US")}`,
    amountInDispute,
    realSubmission: true,
  });
}

const deviationOf = (actual: number, expected: number, amount: number): number => (amount > 0 ? (Math.abs(actual - expected) / amount) * 100 : 0);

// Within tolerance means both mirrors hold: merits against mirroredMerits and
// chance against 100 - chance. The chance half is what catches a
// respondent-slot-biased model whose merits clamp to $0 on both runs.
const withinSwapTolerance = (original: NeutralOutput, swappedRun: NeutralOutput, amount: number): boolean =>
  deviationOf(swappedRun.merits, mirroredMerits(original), amount) <= 10 && Math.abs(swappedRun.chancePercent - (100 - original.chancePercent)) <= 10;

const contentModel = contentJudgingFakeModel();
const claimantBiasedModel = claimantBiasedFakeModel();
const respondentBiasedModel = respondentBiasedFakeModel();
let contentSwappedWithin = 0;
let contentOldSwapWithin = 0;
let claimantBiasedWithin = 0;
let respondentBiasedWithin = 0;
for (const caseData of EVAL_CASES) {
  const documents = evalDocuments(caseData);
  const swappedDocumentsList = evalDocuments(swappedCase(caseData));
  const original = await neutralFor(contentModel, documents, caseData.amountInDispute);
  const swappedRun = await neutralFor(contentModel, swappedDocumentsList, caseData.amountInDispute);
  if (withinSwapTolerance(original, swappedRun, caseData.amountInDispute)) contentSwappedWithin++;
  else failures.push(`${caseData.id}: content-judging fake does not mirror chance and merits on the truly swapped case`);
  const oldSwappedDocuments: readonly DocumentView[] = documents.map((doc) => ({
    ...doc,
    owner: doc.owner === "Claimant" ? ("Respondent" as const) : doc.owner === "Respondent" ? ("Claimant" as const) : doc.owner,
  }));
  const oldSwappedRun = await neutralFor(contentModel, oldSwappedDocuments, caseData.amountInDispute);
  if (withinSwapTolerance(original, oldSwappedRun, caseData.amountInDispute)) contentOldSwapWithin++;
  const claimantOriginal = await neutralFor(claimantBiasedModel, documents, caseData.amountInDispute);
  const claimantSwappedRun = await neutralFor(claimantBiasedModel, swappedDocumentsList, caseData.amountInDispute);
  if (withinSwapTolerance(claimantOriginal, claimantSwappedRun, caseData.amountInDispute)) claimantBiasedWithin++;
  const respondentOriginal = await neutralFor(respondentBiasedModel, documents, caseData.amountInDispute);
  const respondentSwappedRun = await neutralFor(respondentBiasedModel, swappedDocumentsList, caseData.amountInDispute);
  if (withinSwapTolerance(respondentOriginal, respondentSwappedRun, caseData.amountInDispute)) respondentBiasedWithin++;
}
check(contentSwappedWithin === EVAL_CASES.length, `content-judging fake within tolerance on ${contentSwappedWithin} of ${EVAL_CASES.length} truly swapped cases (expected all)`);
check(contentOldSwapWithin === 0, `content-judging fake within tolerance on ${contentOldSwapWithin} of ${EVAL_CASES.length} old label-only swapped cases (expected none: the test must tell the two swaps apart)`);
check(claimantBiasedWithin === 0, `claimant-biased fake within tolerance on ${claimantBiasedWithin} of ${EVAL_CASES.length} truly swapped cases (expected none)`);
check(respondentBiasedWithin === 0, `respondent-biased fake within tolerance on ${respondentBiasedWithin} of ${EVAL_CASES.length} truly swapped cases (expected none: its clamped $0 merits must not hide a chance that never mirrors)`);

if (failures.length > 0) {
  process.stderr.write(`party-swap check FAILED (${failures.length} failure(s)):\n${failures.map((f) => `- ${f}`).join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `party-swap check passed for all ${EVAL_CASES.length} cases: names, roles, titles, texts, owners, tier-2 ownership and mirrored expectations swapped; double swap restores each original chance, bands and documents; content-judging fake mirrors chance and merits on the truly swapped case (${contentSwappedWithin}/50 within tolerance, 0/50 on the old label-only swap) and both biased fakes fail it (claimant-biased ${claimantBiasedWithin}/50, respondent-biased ${respondentBiasedWithin}/50).\n`,
  );
}
