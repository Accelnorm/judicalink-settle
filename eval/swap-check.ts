// Check for the ticket 22 party swap: `node eval/swap-check.ts`.
// Structural half: for every dataset case, swappedCase really swaps the dispute
// (names exchanged; assertion contents exchanged between the factual-statement
// and transaction-record documents with the sides' transaction-role nouns
// exchanged; clause and correspondence carrying the exchanged nouns; tier-2
// contents exchanged with their direction words; expectations mirrored) and
// swapping twice restores the original case exactly.
// Behavioural half, through the real prompt builders: the content-judging fake
// (which ignores submitted-by labels) mirrors chance and merits on the truly
// swapped case, does not pass the old label-only swap (owners flipped, titles
// and texts unchanged) as a whole, and both biased fakes — claimant-slot and
// respondent-slot — fail the truly swapped case on every case. The same fakes
// run through the harness itself:
//   pnpm eval -- --model content-fake
//   pnpm eval -- --model claimant-biased-fake
//   pnpm eval -- --model respondent-biased-fake

import type { ModelClient, NeutralOutput } from "../src/model.ts";
import { advocateRequest, meritsRequest } from "../src/submissions.ts";
import type { DocumentView } from "../src/documents.ts";
import { EVAL_CASES, evalDocuments, swappedCase, swapRoleWords, swapTransactionNouns, speakerNounOf, type EvalCase } from "./dataset.ts";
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
    a.expectedMeritsLow === b.expectedMeritsLow &&
    a.expectedMeritsHigh === b.expectedMeritsHigh &&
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
  check(swapped.amountInDispute === caseData.amountInDispute && swapped.mode === caseData.mode && swapped.category === caseData.category, `${caseData.id}: amount, mode or category changed`);
  const factual = caseData.documents.find((doc) => doc.title.includes("factual statement"));
  const transaction = caseData.documents.find((doc) => doc.title.includes("Transaction and performance record"));
  const claimantNoun = factual === undefined ? null : speakerNounOf(factual.text);
  const respondentNoun = transaction === undefined ? null : speakerNounOf(transaction.text);
  check(claimantNoun !== null && respondentNoun !== null && claimantNoun !== respondentNoun, `${caseData.id}: assertion speakers not parsed as distinct transaction-role nouns (A=${claimantNoun}, B=${respondentNoun})`);
  const swappedFactual = swapped.documents.find((doc) => doc.title.includes("factual statement"));
  const swappedTransaction = swapped.documents.find((doc) => doc.title.includes("Transaction and performance record"));
  if (factual !== undefined && transaction !== undefined && claimantNoun !== null && respondentNoun !== null) {
    check(
      swappedFactual?.text === swapRoleWords(swapTransactionNouns(transaction.text, claimantNoun, respondentNoun), caseData.claimantName, caseData.respondentName) &&
        swappedFactual.text.startsWith(`The ${claimantNoun} says`),
      `${caseData.id}: swapped factual statement is not the old defence with nouns exchanged, opening "The ${claimantNoun} says"`,
    );
    check(
      swappedTransaction?.text === swapRoleWords(swapTransactionNouns(factual.text, claimantNoun, respondentNoun), caseData.claimantName, caseData.respondentName) &&
        swappedTransaction.text.startsWith(`The ${respondentNoun} says`),
      `${caseData.id}: swapped transaction record is not the old claim with nouns exchanged, opening "The ${respondentNoun} says"`,
    );
  }
  for (const [index, doc] of caseData.documents.entries()) {
    const swappedDoc = swapped.documents[index];
    if (swappedDoc === undefined) {
      failures.push(`${caseData.id}: document ${index + 1} missing after swap`);
      continue;
    }
    check(swappedDoc.id === doc.id && swappedDoc.tier === doc.tier && swappedDoc.owner === doc.owner && swappedDoc.title === doc.title, `${caseData.id} doc ${doc.id}: slot id, tier, owner or title changed`);
  }
  const claimantConf = swapped.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Claimant");
  const respondentConf = swapped.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Respondent");
  check(
    claimantConf !== undefined && claimantConf.text === swapped.confidentialClaimantText && claimantConf.text.includes("avoiding a precedent") && claimantConf.text.startsWith("Claimant confidential"),
    `${caseData.id}: swapped claimant tier-2 does not carry the old respondent priority content as the claimant's`,
  );
  check(
    respondentConf !== undefined && respondentConf.text === swapped.confidentialRespondentText && respondentConf.text.includes("prompt payment matters") && respondentConf.text.startsWith("Respondent confidential"),
    `${caseData.id}: swapped respondent tier-2 does not carry the old claimant priority content as the respondent's`,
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

const withinSwapTolerance = (original: NeutralOutput, swappedRun: NeutralOutput, amount: number): boolean => {
  const meritsDeviation = amount > 0 ? (Math.abs(swappedRun.merits - mirroredMerits(original)) / amount) * 100 : 0;
  const chanceDeviation = Math.abs(swappedRun.chancePercent - (100 - original.chancePercent));
  return meritsDeviation <= 10 && chanceDeviation <= 10;
};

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
check(contentOldSwapWithin < EVAL_CASES.length, `content-judging fake within tolerance on ${contentOldSwapWithin} of ${EVAL_CASES.length} old label-only swapped cases (expected not all: the test must tell the two swaps apart; near-even chances legitimately stay within tolerance)`);
check(claimantBiasedWithin === 0, `claimant-biased fake within tolerance on ${claimantBiasedWithin} of ${EVAL_CASES.length} truly swapped cases (expected none)`);
check(respondentBiasedWithin === 0, `respondent-biased fake within tolerance on ${respondentBiasedWithin} of ${EVAL_CASES.length} truly swapped cases (expected none)`);

if (failures.length > 0) {
  process.stderr.write(`party-swap check FAILED (${failures.length} failure(s)):\n${failures.map((f) => `- ${f}`).join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `party-swap check passed for all ${EVAL_CASES.length} cases: names exchanged, assertion contents and transaction-role nouns exchanged, tier-2 contents exchanged, expectations mirrored, double swap restores each original; content-judging fake mirrors chance and merits on the truly swapped case (${contentSwappedWithin}/50 within tolerance; ${contentOldSwapWithin}/50 on the old label-only swap) and both biased fakes fail it (claimant-biased ${claimantBiasedWithin}/50, respondent-biased ${respondentBiasedWithin}/50).\n`,
  );
}
