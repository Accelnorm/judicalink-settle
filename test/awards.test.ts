// spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"; spec/fees.md, "Mode D adds a fixed arbitrator fee for each tier"
// The Mode D award over the generated machine and the shell's award document: no award stands without a named
// arbitrator's adoption after disclosure, California needs the personal-decision confirmation, an absent respondent
// still gets an award on the evidence (never a default), and the signed document builds only from that record.
import { describe, expect, it } from "vitest";
import { defaultTerms } from "../gen/clause.ts";
import {
  acknowledge,
  adopt,
  alwaysAwardAdoptedByANamedArbitrator,
  alwaysAwardRestsOnEvidence,
  alwaysCaliforniaAwardConfirmed,
  canAdopt,
  canApprove,
  canConfirmPersonalDecision,
  canDecideVerification,
  canDiscloseOutsideMaterial,
  clock,
  confirmPersonalDecision,
  decideVerification,
  discloseOutsideMaterial,
  draft,
  file,
  goAheadWithout,
  initial as disputeInitial,
  join,
  pay,
  recordConflictCheck,
  recordDisclosuresShown,
  recordService,
  assignNeutral,
  sendBack,
  startRun,
  verifyCompany,
  type Dispute,
  type Filing,
} from "../gen/dispute.ts";
import { meritsInput } from "../gen/submissions.ts";
import { memoryAdapter } from "../src/documents.ts";
import { recordedModel } from "../src/model.ts";
import { buildProposalContent, canonicalProposalBytes, proposalHash, withReviewLabel, type ProposalContent } from "../src/proposal.ts";
import { awaitingAdoption, reviewQueueEntry, reviewStatusOf } from "../src/review.ts";
import {
  ARBITRATOR_ADOPTION_STATEMENT,
  buildAwardDocument,
  signAwardEnvelope,
} from "../src/signatures.ts";

const SERVICE_PROOF = "dev-localhost inbox entry dev-notice_witness (dev only)";

const modeDFiling = (amount: number, california = false): Filing => ({
  kind: "Msa",
  claimantInUs: true,
  respondentInUs: true,
  underClause: true,
  terms: { ...defaultTerms, mode: "ModeD" },
  amount,
  emailVerified: true,
  noticeAcknowledged: true,
  rulesVersion: 1,
  california,
  californiaSafeguards: california,
});

function joinedModeD(amount: number, california = false): Dispute {
  let state = file(disputeInitial, "Claimant", modeDFiling(amount, california), "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  return join(state, "Respondent");
}

function withAssignedNeutral(state: Dispute): Dispute {
  const cleared = recordConflictCheck(state, "Platform", 1, true);
  return assignNeutral(recordDisclosuresShown(cleared, "Platform", 1), "Platform", 1, "ByPlatform");
}

function proposedModeD(amount = 300000, california = false): Dispute {
  let state = joinedModeD(amount, california);
  state = withAssignedNeutral(state);
  state = startRun(state, "Platform");
  return draft(state, "Platform", 5000, [1], 5000);
}

function verifiedBoth(state: Dispute): Dispute {
  return verifyCompany(verifyCompany(state, "Platform", "Claimant", true), "Platform", "Respondent", true);
}

async function awardContent(state: Dispute): Promise<ProposalContent> {
  const model = recordedModel();
  const neutral = await model.neutral({
    input: meritsInput([{ id: 1, owner: "Claimant", tier: "Shared" }]),
    claimantCase: { side: "Claimant", text: "Claimant case.", evidence: [1], citations: [] },
    respondentCase: { side: "Respondent", text: "Respondent case.", evidence: [1], citations: [] },
    prompt: "recorded",
  });
  const draftContent = buildProposalContent({
    version: state.current.version,
    merits: neutral,
    dealTerms: "Payable in three monthly instalments.",
    citations: [],
    limitsSignal: "NotWithinBothLimits",
    respondentAbsent: state.respondentAbsent,
    crossCheckRan: state.current.crossCheckRan,
    escalated: state.current.escalated,
  });
  return withReviewLabel(draftContent, "Adopted as their own award by Mara Ellison (fictional dev neutral)");
}

describe("Mode D award adoption", () => {
  // spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"
  it("refuses adoption without a named arbitrator, before disclosure, and before verification is resolved; then adopts", () => {
    const unassigned = draft(startRun(joinedModeD(300000), "Platform"), "Platform", 5000, [1], 5000);
    expect(unassigned.neutral).toBe(-1);
    expect(canAdopt(unassigned, "Neutral", "PersonSession")).toBe(false);

    const proposed = proposedModeD();
    expect(canAdopt(proposed, "Claimant", "PersonSession")).toBe(false);
    expect(canAdopt(proposed, "Neutral", "PersonSession")).toBe(false);
    expect(canDiscloseOutsideMaterial(proposed, "Neutral")).toBe(true);
    const disclosed = discloseOutsideMaterial(proposed, "Neutral");
    expect(disclosed.outsideMaterialDisclosed).toBe(true);
    expect(disclosed.log).toContainEqual({ tag: "DisclosureEntry" });
    expect(canAdopt(disclosed, "Neutral", "PersonSession")).toBe(false);
    expect(canDecideVerification(disclosed, "Neutral")).toBe(false);
    const verified = verifiedBoth(disclosed);
    expect(canAdopt(verified, "Neutral", "PersonSession")).toBe(true);
    const awarded = adopt(verified, "Neutral", "PersonSession");
    expect(awarded.phase).toBe("Awarded");
    expect(awarded.approved).toBe(true);
    expect(awarded.current.reviewedByPerson).toBe(true);
    expect(awarded.neutral).toBe(1);
    expect(awarded.log).toContainEqual({ tag: "ClosedEntry", phase: "Awarded", day: awarded.closedOn });
    expect(alwaysAwardAdoptedByANamedArbitrator(awarded)).toBe(true);
    expect(alwaysAwardRestsOnEvidence(awarded)).toBe(true);
    expect(reviewQueueEntry({ disputeId: "d-gate", state: disclosed, stage: "awaiting-review", sampleDrawn: false })?.reason).toBe("Arbitrator award: awaiting the arbitrator's adoption");
    expect(canApprove(disclosed, "Neutral", false)).toBe(false);
    const redrafted = draft(sendBack(disclosed, "Neutral"), "Platform", 6000, [1], 6000);
    expect(redrafted.current.version).toBe(2);
    expect(redrafted.outsideMaterialDisclosed).toBe(false);
    expect(awaitingAdoption(redrafted)).toBe(true);
    expect(reviewQueueEntry({ disputeId: "d-gate", state: awarded, stage: "awaiting-review", sampleDrawn: false })).toBeUndefined();
    expect(reviewStatusOf(awarded, "done", false)).toBe("approved");
  });

  // spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"
  it("refuses a California adoption until the arbitrator confirms they decide personally", () => {
    const proposed = verifiedBoth(proposedModeD(20000, true));
    const disclosed = discloseOutsideMaterial(proposed, "Neutral");
    expect(canAdopt(disclosed, "Neutral", "PersonSession")).toBe(false);
    expect(canConfirmPersonalDecision(disclosed, "Neutral")).toBe(true);
    const confirmed = confirmPersonalDecision(disclosed, "Neutral");
    expect(confirmed.personalDecisionConfirmed).toBe(true);
    expect(canAdopt(confirmed, "Neutral", "PersonSession")).toBe(true);
    const awarded = adopt(confirmed, "Neutral", "PersonSession");
    expect(awarded.phase).toBe("Awarded");
    expect(awarded.california).toBe(true);
    expect(alwaysCaliforniaAwardConfirmed(awarded)).toBe(true);
    expect(awaitingAdoption(disclosed)).toBe(true);
    expect(reviewStatusOf(confirmed, "awaiting-review", false)).toBe("awaiting-review");
    expect(reviewQueueEntry({ disputeId: "d-ca", state: awarded, stage: "done", sampleDrawn: false })).toBeUndefined();

    const newYork = proposedModeD(20000, false);
    expect(canConfirmPersonalDecision(newYork, "Neutral")).toBe(false);
  });

  // spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"
  it("awards on the evidence when the respondent took no part, labelled and never settled by signature", () => {
    let state = file(disputeInitial, "Claimant", modeDFiling(300000), "PersonSession");
    state = pay(state, "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
    state = clock(state, "Platform", 15);
    state = goAheadWithout(state, "Platform");
    expect(state.respondentAbsent).toBe(true);
    expect(state.phase).toBe("Open");
    state = withAssignedNeutral(state);
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 7000, [1], 7000);
    expect(state.current.respondentAbsent).toBe(true);
    state = discloseOutsideMaterial(state, "Neutral");
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(false);
    expect(canDecideVerification(state, "Neutral")).toBe(false);
    state = verifyCompany(state, "Platform", "Respondent", false);
    expect(canDecideVerification(state, "Neutral")).toBe(false);
    state = verifyCompany(state, "Platform", "Claimant", true);
    expect(canDecideVerification(state, "Neutral")).toBe(true);
    state = decideVerification(state, "Neutral");
    expect(state.verificationDecided).toBe(true);
    expect(state.log).toContainEqual({ tag: "VerificationDecidedEntry" });
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(true);
    const awarded = adopt(state, "Neutral", "PersonSession");
    expect(awarded.phase).toBe("Awarded");
    expect(awarded.phase).not.toBe("Settled");
    expect(awarded.respondentAbsent).toBe(true);
    expect(awarded.current.evidence).toEqual([1]);
    expect(awarded.signatures).toEqual([]);
    expect(alwaysAwardRestsOnEvidence(awarded)).toBe(true);
    expect(reviewStatusOf(state, "awaiting-review", false)).toBe("awaiting-review");
    expect(reviewQueueEntry({ disputeId: "d-absent", state, stage: "awaiting-review", sampleDrawn: false })?.reason).toBe("Arbitrator award: awaiting the arbitrator's adoption");
    expect(reviewStatusOf(awarded, "done", false)).toBe("approved");
  });

  // spec/dispute.md, "No Mode D award without a named arbitrator's adoption"
  it("queues a Mode D draft for adoption below the review floor and clears the queue once awarded", () => {
    const proposed = proposedModeD(20000);
    expect(awaitingAdoption(proposed)).toBe(true);
    const entry = reviewQueueEntry({ disputeId: "d-mode-d", state: proposed, stage: "awaiting-review", sampleDrawn: false });
    expect(entry?.reason).toBe("Arbitrator award: awaiting the arbitrator's adoption");
    expect(entry?.neutral).toBe(1);
    expect(reviewStatusOf(proposed, "awaiting-review", false)).toBe("awaiting-review");
    const awarded = adopt(verifiedBoth(discloseOutsideMaterial(proposed, "Neutral")), "Neutral", "PersonSession");
    expect(reviewQueueEntry({ disputeId: "d-mode-d", state: awarded, stage: "awaiting-review", sampleDrawn: false })).toBeUndefined();
    expect(reviewStatusOf(awarded, "done", false)).toBe("approved");
  });

  // spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"
  it("builds the signed award document only from an adopted record with the arbitrator's signature on these bytes", async () => {
    const store = memoryAdapter();
    const proposed = verifiedBoth(proposedModeD());
    const disclosed = discloseOutsideMaterial(proposed, "Neutral");
    const content = await awardContent(disclosed);
    const bytes = canonicalProposalBytes(content);
    const hash = await proposalHash(bytes);
    const signature = await signAwardEnvelope(store, {
      disputeId: "dispute-award-1",
      neutralId: 1,
      arbitratorEmail: "mara.ellison@dev-neutral.local",
      version: content.version,
      documentHash: hash,
      nowMs: 1_700_000_000_000,
    });
    const awarded = adopt(disclosed, "Neutral", "PersonSession");
    expect(await buildAwardDocument({ disputeId: "dispute-award-1", state: proposed, proposal: content, documentHash: hash, arbitratorName: "Mara Ellison (fictional dev neutral)", signature, outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"] })).toBeUndefined();
    expect(await buildAwardDocument({ disputeId: "dispute-award-1", state: awarded, proposal: content, documentHash: hash, arbitratorName: "Mara Ellison (fictional dev neutral)", signature: undefined, outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"] })).toBeUndefined();
    const award = await buildAwardDocument({
      disputeId: "dispute-award-1",
      state: awarded,
      proposal: content,
      documentHash: hash,
      arbitratorName: "Mara Ellison (fictional dev neutral)",
      signature,
      outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"],
    });
    expect(award?.seat).toBe("New York (the default seat)");
    expect(award?.arbitratorName).toBe("Mara Ellison (fictional dev neutral)");
    expect(award?.text).toContain("adopt it as my own reasoned award");
    expect(award?.text).toContain(ARBITRATOR_ADOPTION_STATEMENT);
    expect(award?.text).toContain("Evidence cited: 1.");
    expect(award?.outsideMaterial).toEqual(["Jacob & Youngs, Inc. v. Kent"]);
    expect(award?.text).toContain("- Jacob & Youngs, Inc. v. Kent");
    expect(award?.text).toContain("disclosed to the parties the AI-generated material from outside the shared record");
    expect(award?.text).toContain("Company verification: both parties' companies were verified.");
    expect(award?.respondentAbsent).toBe(false);
  });

  // spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"
  it("carries the SB 574 confirmation and the non-participation label into the absent California award text", async () => {
    const store = memoryAdapter();
    let state = file(disputeInitial, "Claimant", modeDFiling(300000, true), "PersonSession");
    state = pay(state, "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
    state = clock(state, "Platform", 15);
    state = goAheadWithout(state, "Platform");
    state = withAssignedNeutral(state);
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 7000, [1], 7000);
    state = discloseOutsideMaterial(state, "Neutral");
    expect(canDecideVerification(state, "Neutral")).toBe(false);
    state = verifyCompany(state, "Platform", "Respondent", false);
    state = verifyCompany(state, "Platform", "Claimant", true);
    state = decideVerification(state, "Neutral");
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(false);
    state = confirmPersonalDecision(state, "Neutral");
    const content = await awardContent(state);
    const hash = await proposalHash(canonicalProposalBytes(content));
    const signature = await signAwardEnvelope(store, {
      disputeId: "dispute-award-2",
      neutralId: 1,
      arbitratorEmail: "mara.ellison@dev-neutral.local",
      version: content.version,
      documentHash: hash,
      nowMs: 1_700_000_000_000,
    });
    const awarded = adopt(state, "Neutral", "PersonSession");
    const unconfirmed = { ...awarded, personalDecisionConfirmed: false };
    expect(await buildAwardDocument({ disputeId: "dispute-award-2", state: unconfirmed, proposal: content, documentHash: hash, arbitratorName: "Mara Ellison (fictional dev neutral)", signature, outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"] })).toBeUndefined();
    const award = await buildAwardDocument({
      disputeId: "dispute-award-2",
      state: awarded,
      proposal: content,
      documentHash: hash,
      arbitratorName: "Mara Ellison (fictional dev neutral)",
      signature,
      outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"],
    });
    expect(award?.seat).toBe("California (seat or governing law)");
    expect(award?.respondentAbsent).toBe(true);
    expect(award?.text).toContain("Respondent did not participate");
    expect(award?.text).toContain("not a default award");
    expect(award?.text).toContain("SB 574");
    expect(award?.text).toContain("confirm");
    expect(award?.text).toContain("Company verification: resolved by the arbitrator's recorded decision.");
    const namedAward = await buildAwardDocument({
      disputeId: "dispute-award-2",
      state: awarded,
      proposal: content,
      documentHash: hash,
      arbitratorName: "Mara Ellison (fictional dev neutral)",
      signature,
      outsideMaterial: ["Jacob & Youngs, Inc. v. Kent"],
      companyNames: { claimant: "Acme Claimant Inc", respondent: "Example Respondent Ltd" },
    });
    expect(namedAward?.text).toContain(
      "Company verification: resolved by the arbitrator's recorded decision. The companies checked were the claimant's Acme Claimant Inc and the respondent's Example Respondent Ltd.",
    );
  });
});
