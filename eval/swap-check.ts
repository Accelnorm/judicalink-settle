// Structural check for the ticket 22 party swap: `node eval/swap-check.ts`.
// Asserts, for every dataset case, that swappedCase really swaps the dispute
// (names, roles, titles, texts' procedural words, owners, tier-2 ownership and
// the mirrored expectations) and that swapping twice restores the original.
// The behavioural half — a content-judging fake passes the swap and a
// claimant-biased fake fails it — is run through the harness itself:
//   pnpm eval -- --model content-fake
//   pnpm eval -- --model claimant-biased-fake

import { EVAL_CASES, swappedCase, swapRoleWords, type EvalCase } from "./dataset.ts";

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

if (failures.length > 0) {
  process.stderr.write(`party-swap structural check FAILED (${failures.length} failure(s)):\n${failures.map((f) => `- ${f}`).join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`party-swap structural check passed for all ${EVAL_CASES.length} cases: names, roles, titles, texts, owners, tier-2 ownership and mirrored expectations swapped; double swap restores each original.\n`);
}
