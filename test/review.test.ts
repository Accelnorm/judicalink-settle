// spec/dispute.md, "Story: Human review before delivery"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"; spec/dispute.md, "Turning review off takes both parties or the clause"; spec/dispute.md, "Every delivered proposal says whether a person reviewed it"; spec/dispute.md, "A neutral from the roster is assigned to the dispute"
// The human-review gate over the generated machine (gen/dispute.ts) and the shell helpers (src/review.ts,
// src/proposal.ts): $50k and over needs approval unless both parties or the clause turned review off (neither alone),
// below $50k the recorded sample and any party flag need it, delivery is refused until approval, a send-back returns
// the dispute to drafting, a reviewer edit preserves the AI original beside the edited bytes that are delivered, and
// the review label sits inside the one canonical bytes both parties receive.
import { describe, expect, it } from "vitest";
import { defaultTerms } from "../gen/clause.ts";
import {
  acknowledge,
  approve,
  askReviewOff,
  assignNeutral,
  canApprove,
  canAssignNeutral,
  canDeliver,
  canFlag,
  canSample,
  canSendBack,
  deliver,
  draft,
  file,
  flag,
  initial as disputeInitial,
  join,
  lawOnePartyCannotTurnReviewOff,
  pay,
  recordConflictCheck,
  recordDisclosuresShown,
  recordService,
  reviewRequired,
  reviewTurnedOff,
  sample,
  sendBack,
  startRun,
  turnsReviewOff,
  type Dispute,
  type Filing,
} from "../gen/dispute.ts";
import { meritsInput } from "../gen/submissions.ts";
import { buildProposalContent, canonicalProposalBytes, reviewLabelFor, withReviewEdit, withReviewLabel } from "../src/proposal.ts";
import { drawSampleOutcome, parseReviewEdit, reviewQueueEntry, reviewReason, reviewStatusOf, sampledFromByte, shouldDrawSample } from "../src/review.ts";
import { recordedModel } from "../src/model.ts";

const filingFor = (amount: number, review: "ReviewAsRequired" | "ReviewAlways" | "ReviewOff" = "ReviewAsRequired"): Filing => ({
  kind: "Saas",
  claimantInUs: true,
  respondentInUs: true,
  underClause: true,
  terms: { ...defaultTerms, review },
  amount,
  emailVerified: true,
  noticeAcknowledged: true,
  rulesVersion: 1,
  california: false,
  californiaSafeguards: false,
});

function joined(amount: number, review?: "ReviewAsRequired" | "ReviewAlways" | "ReviewOff"): Dispute {
  let state = file(disputeInitial, "Claimant", filingFor(amount, review), "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  return state;
}

function withAssignedNeutral(state: Dispute, neutral: number, how: "Jointly" | "AfterStrikes" | "ByPlatform"): Dispute {
  const cleared = recordConflictCheck(state, "Platform", neutral, true);
  return assignNeutral(recordDisclosuresShown(cleared, "Platform", neutral), "Platform", neutral, how);
}

function proposed(amount: number, review?: "ReviewAsRequired" | "ReviewAlways" | "ReviewOff"): Dispute {
  let state = joined(amount, review);
  state = withAssignedNeutral(state, 1, "ByPlatform");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 5000, [1], 5000);
  return state;
}

describe("human review before delivery", () => {
  // spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("refuses delivery of a $50k-and-over proposal until the assigned neutral approves it, then delivers it reviewed", () => {
    const state = proposed(60000);
    expect(state.phase).toBe("Proposed");
    expect(reviewRequired(state)).toBe(true);
    expect(reviewReason(state)).toBe("amount is $50k or more");
    expect(canDeliver(state, "Platform")).toBe(false);
    expect(canApprove(state, "Neutral", false)).toBe(true);
    const approved = approve(state, "Neutral", false);
    expect(approved.approved).toBe(true);
    expect(approved.current.reviewedByPerson).toBe(true);
    expect(approved.log).toContainEqual({ tag: "ReviewEntry", version: 1, edited: false });
    expect(canDeliver(approved, "Platform")).toBe(true);
    const delivered = deliver(approved, "Platform");
    expect(delivered.phase).toBe("Delivered");
    expect(delivered.log).toContainEqual({ tag: "DeliveredEntry", version: 1, reviewedByPerson: true });
  });

  // spec/dispute.md, "Turning review off takes both parties or the clause"
  it("delivers unreviewed only when both parties asked review off or the clause turned it off, never on one party alone", () => {
    expect(lawOnePartyCannotTurnReviewOff("ReviewAsRequired", ["Claimant"])).toBe(true);
    expect(lawOnePartyCannotTurnReviewOff("ReviewAsRequired", ["Respondent"])).toBe(true);
    expect(lawOnePartyCannotTurnReviewOff("ReviewAsRequired", [])).toBe(true);
    expect(turnsReviewOff("ReviewAsRequired", ["Claimant"])).toBe(false);
    expect(turnsReviewOff("ReviewAsRequired", ["Claimant", "Respondent"])).toBe(true);
    expect(turnsReviewOff("ReviewOff", [])).toBe(true);

    const oneSided = proposed(60000);
    const claimantOnly = askReviewOff(oneSided, "Claimant");
    expect(reviewTurnedOff(claimantOnly)).toBe(false);
    expect(reviewRequired(claimantOnly)).toBe(true);
    expect(reviewStatusOf(claimantOnly, "awaiting-review", false)).toBe("awaiting-review");
    expect(reviewQueueEntry({ disputeId: "d-off", state: claimantOnly, stage: "awaiting-review", sampleDrawn: false })?.reason).toBe("amount is $50k or more");
    expect(canDeliver(claimantOnly, "Platform")).toBe(false);

    const bothAsked = askReviewOff(claimantOnly, "Respondent");
    expect(reviewTurnedOff(bothAsked)).toBe(true);
    expect(reviewRequired(bothAsked)).toBe(false);
    expect(canDeliver(bothAsked, "Platform")).toBe(true);
    const delivered = deliver(bothAsked, "Platform");
    expect(delivered.phase).toBe("Delivered");
    expect(delivered.approved).toBe(false);
    expect(reviewStatusOf(delivered, "done", false)).toBe("delivered-unreviewed");
    expect(delivered.log).toContainEqual({ tag: "DeliveredEntry", version: 1, reviewedByPerson: false });

    const clauseOff = proposed(250000, "ReviewOff");
    expect(reviewTurnedOff(clauseOff)).toBe(true);
    expect(reviewRequired(clauseOff)).toBe(false);
    expect(canDeliver(clauseOff, "Platform")).toBe(true);
    expect(deliver(clauseOff, "Platform").log).toContainEqual({ tag: "DeliveredEntry", version: 1, reviewedByPerson: false });
  });

  // spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("takes the below-$50k sample through the spec's sample event input, forced sampled and forced not", () => {
    expect(sampledFromByte(0)).toBe(true);
    expect(sampledFromByte(1)).toBe(false);
    expect(sampledFromByte(10)).toBe(true);
    expect(sampledFromByte(255)).toBe(false);
    expect(typeof drawSampleOutcome()).toBe("boolean");

    const base = proposed(20000);
    expect(reviewRequired(base)).toBe(false);
    expect(shouldDrawSample(base)).toBe(true);
    expect(shouldDrawSample(proposed(60000))).toBe(false);
    const turnedOff = askReviewOff(askReviewOff(base, "Claimant"), "Respondent");
    expect(shouldDrawSample(turnedOff)).toBe(false);
    expect(shouldDrawSample(proposed(20000, "ReviewOff"))).toBe(false);
    expect(canSample(base, "Platform", true)).toBe(true);

    const forcedIn = sample(base, "Platform", true);
    expect(forcedIn.sampled).toBe(true);
    expect(reviewRequired(forcedIn)).toBe(true);
    expect(reviewReason(forcedIn)).toBe("random sample");
    expect(canDeliver(forcedIn, "Platform")).toBe(false);
    const approvedIn = approve(forcedIn, "Neutral", false);
    expect(deliver(approvedIn, "Platform").log).toContainEqual({ tag: "DeliveredEntry", version: 1, reviewedByPerson: true });

    const forcedOut = sample(base, "Platform", false);
    expect(forcedOut.sampled).toBe(false);
    expect(reviewRequired(forcedOut)).toBe(false);
    expect(canDeliver(forcedOut, "Platform")).toBe(true);
    expect(deliver(forcedOut, "Platform").log).toContainEqual({ tag: "DeliveredEntry", version: 1, reviewedByPerson: false });
  });

  // spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("lets any party flag a case into review below $50k, and then delivery waits for approval", () => {
    const base = proposed(20000);
    expect(canFlag(base, "Respondent")).toBe(true);
    const flagged = flag(base, "Respondent");
    expect(flagged.flagged).toBe(true);
    expect(reviewRequired(flagged)).toBe(true);
    expect(reviewReason(flagged)).toBe("flagged by a party");
    expect(canDeliver(flagged, "Platform")).toBe(false);
    const approved = approve(flagged, "Neutral", false);
    expect(deliver(approved, "Platform").phase).toBe("Delivered");
  });

  // spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("sends a proposal back to drafting without delivering it, and the next draft is a new version", () => {
    const state = proposed(60000);
    expect(canSendBack(state, "Neutral")).toBe(true);
    const sent = sendBack(state, "Neutral");
    expect(sent.phase).toBe("Drafting");
    expect(sent.approved).toBe(false);
    expect(sent.current.reviewedByPerson).toBe(false);
    expect(sent.log).toContainEqual({ tag: "SentBackEntry", version: 1 });
    expect(reviewStatusOf(sent, "deal-terms", true)).toBe("sent-back");
    expect(reviewQueueEntry({ disputeId: "d-back", state: sent, stage: "deal-terms", sampleDrawn: false })).toBeUndefined();
    expect(canDeliver(sent, "Platform")).toBe(false);
    const redrafted = draft(sent, "Platform", 4000, [1], 4000);
    expect(redrafted.current.version).toBe(2);
    expect(redrafted.phase).toBe("Proposed");
    expect(reviewQueueEntry({ disputeId: "d-back", state: redrafted, stage: "awaiting-review", sampleDrawn: false })?.version).toBe(2);
  });

  // spec/dispute.md, "Every delivered proposal says whether a person reviewed it"; spec/dispute.md, "Both parties receive the same proposal"
  it("puts the review label inside the one canonical bytes both parties receive, reviewed and not reviewed", async () => {
    const model = recordedModel();
    const neutral = await model.neutral({
      input: meritsInput([{ id: 1, owner: "Claimant", tier: "Shared" }]),
      claimantCase: { side: "Claimant", text: "Claimant case.", evidence: [1], citations: [] },
      respondentCase: { side: "Respondent", text: "Respondent case.", evidence: [1], citations: [] },
      prompt: "recorded",
    });
    const unreviewed = buildProposalContent({
      version: 1,
      merits: neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [],
      limitsSignal: "NotWithinBothLimits",
      respondentAbsent: false,
    });
    for (const bytes of [canonicalProposalBytes(unreviewed), canonicalProposalBytes({ ...unreviewed })]) {
      expect(bytes).toContain(`"reviewLabel":"not reviewed by a person"`);
      expect(bytes).toBe(canonicalProposalBytes(unreviewed));
    }
    const reviewed = withReviewLabel(unreviewed, reviewLabelFor(true, "reviewer@local.test"));
    expect(reviewed.reviewLabel).toBe("Reviewed by reviewer@local.test");
    expect(canonicalProposalBytes(reviewed)).toContain(`"reviewLabel":"Reviewed by reviewer@local.test"`);
    expect(canonicalProposalBytes(reviewed)).not.toBe(canonicalProposalBytes(unreviewed));
  });

  // spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("keeps the AI original bytes when a reviewer edits, and the delivered bytes are the edited version with the merits untouched", async () => {
    const model = recordedModel();
    const neutral = await model.neutral({
      input: meritsInput([{ id: 1, owner: "Claimant", tier: "Shared" }]),
      claimantCase: { side: "Claimant", text: "Claimant case.", evidence: [1], citations: [] },
      respondentCase: { side: "Respondent", text: "Respondent case.", evidence: [1], citations: [] },
      prompt: "recorded",
    });
    const original = buildProposalContent({
      version: 1,
      merits: neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [],
      limitsSignal: "WithinBothLimits",
      respondentAbsent: false,
    });
    const originalBytes = canonicalProposalBytes(original);
    const edited = withReviewEdit(original, { dealTerms: "Edited by the reviewer: payable in two monthly instalments." }, reviewLabelFor(true, "neutral 1"));
    const editedBytes = canonicalProposalBytes(edited);
    expect(editedBytes).toContain("Edited by the reviewer: payable in two monthly instalments.");
    expect(editedBytes).toContain(`"reviewLabel":"Reviewed by neutral 1"`);
    expect(editedBytes).not.toBe(originalBytes);
    expect(canonicalProposalBytes(original)).toBe(originalBytes);
    expect(original.dealTerms).toBe("Payable in three monthly instalments.");
    expect(edited.merits.number).toBe(original.merits.number);
    expect(edited.evidence).toEqual(original.evidence);
    expect(edited.merits).toEqual(original.merits);
  });

  // spec/dispute.md, "Story: Human review before delivery"
  it("queues a proposal awaiting review and a leak-held run, and nothing else", () => {
    const waiting = proposed(60000);
    const entry = reviewQueueEntry({ disputeId: "d1", state: waiting, stage: "awaiting-review", sampleDrawn: false });
    expect(entry?.reason).toBe("amount is $50k or more");
    expect(entry?.heldForReviewer).toBe(false);
    expect(entry?.version).toBe(1);
    expect(entry?.neutral).toBe(1);

    const approved = approve(waiting, "Neutral", false);
    expect(reviewQueueEntry({ disputeId: "d1", state: approved, stage: "delivery", sampleDrawn: false })).toBeUndefined();
    expect(reviewQueueEntry({ disputeId: "d1", state: proposed(20000), stage: "delivery", sampleDrawn: true })).toBeUndefined();

    const heldState = startRun(withAssignedNeutral(joined(60000), 1, "ByPlatform"), "Platform");
    const held = reviewQueueEntry({ disputeId: "d2", state: heldState, stage: "held-for-reviewer", sampleDrawn: false });
    expect(held?.heldForReviewer).toBe(true);
    expect(held?.reason).toBe("leak check held the candidate");
    expect(held?.phase).toBe("Drafting");
  });

  // spec/dispute.md, "A neutral from the roster is assigned to the dispute"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("cannot approve or send back before a neutral is assigned", () => {
    const unassigned = joined(60000);
    expect(unassigned.neutral).toBe(-1);
    expect(canApprove({ ...unassigned, phase: "Proposed" }, "Neutral", false)).toBe(false);
    expect(canSendBack({ ...unassigned, phase: "Proposed" }, "Neutral")).toBe(false);
    const unassignedProposed = draft(startRun(joined(60000), "Platform"), "Platform", 5000, [1], 5000);
    expect(reviewQueueEntry({ disputeId: "d-unassigned", state: unassignedProposed, stage: "awaiting-review", sampleDrawn: false })?.neutral).toBe(-1);
    expect(reviewStatusOf(unassignedProposed, "awaiting-review", false)).toBe("awaiting-review");
    expect(canAssignNeutral(unassignedProposed, "Platform", 2, "Jointly")).toBe(false);
    expect(canAssignNeutral(recordConflictCheck(unassignedProposed, "Platform", 2, true), "Platform", 2, "Jointly")).toBe(false);
    expect(canAssignNeutral(recordDisclosuresShown(recordConflictCheck(unassignedProposed, "Platform", 2, true), "Platform", 2), "Platform", 2, "Jointly")).toBe(true);
    const assigned = withAssignedNeutral(unassignedProposed, 2, "Jointly");
    expect(assigned.phase).toBe("Proposed");
    expect(assigned.neutral).toBe(2);
    expect(reviewQueueEntry({ disputeId: "d-unassigned", state: assigned, stage: "awaiting-review", sampleDrawn: false })?.neutral).toBe(2);
    expect(canApprove(assigned, "Neutral", false)).toBe(true);
  });

  // spec/dispute.md, "Story: Human review before delivery"
  it("parses a reviewer edit at the boundary and refuses oversized or non-text edits", () => {
    expect(parseReviewEdit({ editedDealTerms: "Two instalments." })).toEqual({ ok: true, edit: { dealTerms: "Two instalments." } });
    expect(parseReviewEdit({})).toEqual({ ok: true, edit: {} });
    expect(parseReviewEdit(undefined)).toEqual({ ok: true, edit: {} });
    expect(parseReviewEdit({ editedDealTerms: 42 }).ok).toBe(false);
    expect(parseReviewEdit({ editedDealTerms: "x".repeat(8193) }).ok).toBe(false);
    expect(parseReviewEdit("nope").ok).toBe(false);
  });
});
