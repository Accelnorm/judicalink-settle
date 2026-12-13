// spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"; spec/models.md, "Story: A second model checks large disputes"; spec/dispute.md, "A model other than the default takes both parties or the clause"; spec/submissions.md, "Story: The merits number rests on the shared record alone"; spec/submissions.md, "Story: Private limits"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Deal terms can't change the merits number"; spec/dispute.md, "Both parties receive the same proposal"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// The live Mode B proposal at the model boundary (src/proposal.ts over src/model.ts and the encrypted store in
// src/submissions.ts): merits inputs carry no tier 2 or tier 3 canary, cited evidence stays on tier 1, the deal
// step cannot move the merits, the leak check flags planted passages and holds, and the canonical bytes are one
// byte-identical content for both parties. Every canary below is invented for these tests.
import { describe, expect, it } from "vitest";
import { agree, alwaysModelIsDefaultClauseOrJoint, canAskCrossCheck, canChooseModel, canDeliver, canGoAheadWithout, canPay, canSign, canWithdrawCrossCheck, chooseModel, clock, deliver, disclosuresSufficient, draft, enabled, feesPaid, file, goAheadWithout, join, pay, recordService, acknowledge, openDemo, reviewRequired, secondProviderOf, startRun, askCrossCheck, withdrawCrossCheck, assignNeutral, approve, recordConflictCheck, recordDisclosuresShown, initial as disputeInitial } from "../gen/dispute.ts";
import { citesOnlySharedRecord } from "../gen/submissions.ts";
import { CITATION_JACOB_YOUNGS, CITATION_MADE_UP, checkCitations, citationLabel, presentsAsEstablished, recordedCitationChecker } from "../src/citations.ts";
import { EncryptedDocumentStore, memoryAdapter, type DocumentView, type StorageAdapter } from "../src/documents.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { buildAdvocatePrompt, buildNeutralPrompt, meritsNumber, recordedModel, type DealTermsRequest, type ModelClient } from "../src/model.ts";
import {
  LEAK_NEAR_RATIO,
  LEAK_VERBATIM_TOKENS,
  buildProposalContent,
  canonicalProposalBytes,
  crossCheckAppliesTo,
  crossCheckRunGate,
  leakCheck,
  liveRunStartGate,
  meritsEvidenceOnSharedRecord,
  proposalHash,
  resolveDealTerms,
  runCrossCheck,
  type ProposalContent,
} from "../src/proposal.ts";
import {
  advocateRequest,
  docsOf,
  meritsRequest,
  parseSubmissionInput,
  proposalSignalFor,
  submitSubmission,
  type Party,
} from "../src/submissions.ts";
import type { CitationCheck } from "../src/citations.ts";

const CLAIMANT_T2_TITLE = "Claimant secrets title 9101";
const CLAIMANT_T2_TEXT = "ClaimantWordsNineOne payroll vanished during the quiet harbour rehearsal week.";
const RESPONDENT_T2_TITLE = "Respondent secrets title 9202";
const RESPONDENT_T2_TEXT = "RespondentWordsNineTwo ferry tickets vanished beneath the amber workshop roof yesterday.";
const SHARED_TEXT = "Shared record text 9000: the signed services agreement payment clause.";
const CLAIMANT_LIMIT = 12345001;
const RESPONDENT_LIMIT = 98765002;

async function seeded(t2: { readonly claimant: string; readonly respondent: string }) {
  const adapter: StorageAdapter = memoryAdapter();
  const store = new EncryptedDocumentStore(adapter);
  const submit = (actor: Party, raw: unknown) =>
    submitSubmission(store, adapter, actor, (() => {
      const parsed = parseSubmissionInput(raw);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.input;
    })());
  expect((await submit("Claimant", { tier: "Tier1Shared", kind: "document", title: "Agreement", text: SHARED_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Claimant", { tier: "Tier2Confidential", kind: "document", title: CLAIMANT_T2_TITLE, text: t2.claimant, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier1Shared", kind: "argument", text: "Respondent shared argument 9000 about delivery.", privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier2Confidential", kind: "argument", text: t2.respondent, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Claimant", { tier: "Tier3PrivateLimit", amount: CLAIMANT_LIMIT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier3PrivateLimit", amount: RESPONDENT_LIMIT, privilegeWarningSeen: true })).ok).toBe(true);
  return { adapter, store };
}

const docView = (id: number, owner: "Claimant" | "Respondent", tier: "Shared" | "Confidential"): DocumentView => ({
  id,
  owner,
  tier,
  title: `Doc ${id}`,
  language: "en",
  extractedText: `text ${id}`,
  extraction: "extracted",
  authoritativeText: "original",
});

async function meritsRun(documents: readonly DocumentView[]) {
  const model = recordedModel();
  const claimantBuilt = advocateRequest(documents, "Claimant", "Merits");
  const respondentBuilt = advocateRequest(documents, "Respondent", "Merits");
  const claimantCase = await model.advocate({ input: claimantBuilt.input, prompt: claimantBuilt.prompt, evidence: claimantBuilt.evidence });
  const respondentCase = await model.advocate({ input: respondentBuilt.input, prompt: respondentBuilt.prompt, evidence: respondentBuilt.evidence });
  const built = meritsRequest(documents, claimantCase, respondentCase);
  const neutral = await model.neutral({
    input: built.input,
    claimantCase,
    respondentCase,
    prompt: `${built.prompt}\nAmount in dispute: $60,000`,
    amountInDispute: 60000,
    realSubmission: true,
  });
  return { model, claimantBuilt, respondentBuilt, claimantCase, respondentCase, built, neutral };
}

describe("live Mode B proposal", () => {
  // spec/submissions.md, "The merits run takes only tier 1 and advocate output built from tier 1"; spec/submissions.md, "Every piece of evidence the merits number cites is on the shared record"
  it("runs the merits advocates and neutral on tier 1 only, with no tier 2 or tier 3 canary in any merits input or output", async () => {
    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const sharedIds = documents.filter((doc) => doc.tier === "Shared").map((doc) => doc.id);
    expect(sharedIds).toEqual([1, 3]);
    for (const payload of [run.claimantBuilt.prompt, run.respondentBuilt.prompt, run.built.prompt]) {
      expect(payload).toContain(SHARED_TEXT);
      expect(payload).not.toContain(CLAIMANT_T2_TEXT);
      expect(payload).not.toContain(CLAIMANT_T2_TITLE);
      expect(payload).not.toContain(RESPONDENT_T2_TEXT);
      expect(payload).not.toContain(RESPONDENT_T2_TITLE);
      expect(payload).not.toContain(String(CLAIMANT_LIMIT));
      expect(payload).not.toContain(String(RESPONDENT_LIMIT));
    }
    for (const output of [run.claimantCase.text, run.respondentCase.text, run.neutral.reasoning]) {
      expect(output).not.toContain(CLAIMANT_T2_TEXT);
      expect(output).not.toContain(RESPONDENT_T2_TEXT);
      expect(output).not.toContain(String(CLAIMANT_LIMIT));
      expect(output).not.toContain(String(RESPONDENT_LIMIT));
    }
    expect(run.claimantCase.evidence).toEqual([1, 3]);
    expect(run.neutral.evidence).toEqual([1, 3]);
    expect(citesOnlySharedRecord(docsOf(documents), [...run.neutral.evidence])).toBe(true);
    expect(meritsEvidenceOnSharedRecord(documents, run.neutral.evidence)).toBe(true);
    expect(meritsEvidenceOnSharedRecord(documents, [2])).toBe(false);
    expect(meritsEvidenceOnSharedRecord(documents, [1, 4])).toBe(false);
    expect(run.neutral.merits).toBe(
      meritsNumber(run.neutral.chancePercent, run.neutral.damages, run.neutral.claimantCosts, run.neutral.respondentCosts, run.neutral.timeAdjustment),
    );
    expect(run.neutral.reasoning).toContain("60%");
    expect(run.neutral.reasoning).toContain("$60,000");
    expect(run.neutral.reasoning).toContain("$32,100");
    expect(run.neutral.reasoning).not.toContain("demo figure");
    expect(run.neutral.reasoning).not.toContain("not a proposal");
    expect(buildNeutralPrompt(run.built.input, run.claimantCase, run.respondentCase, run.built.evidence)).toContain(SHARED_TEXT);
    expect(buildAdvocatePrompt(run.claimantBuilt.input, run.claimantBuilt.evidence)).toContain(SHARED_TEXT);
  });

  // spec/dispute.md, "Deal terms can't change the merits number"
  it("shapes deal terms from each side's own tier 2 in a later step that leaves the merits byte-identical, regenerating tier-2-free when the leak check flags", async () => {
    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const meritsBefore = { ...run.neutral, evidence: [...run.neutral.evidence], citations: [...run.neutral.citations] };

    const claimantDealBuilt = advocateRequest(documents, "Claimant", "DealTerms");
    const respondentDealBuilt = advocateRequest(documents, "Respondent", "DealTerms");
    expect(claimantDealBuilt.prompt).toContain(CLAIMANT_T2_TEXT);
    expect(claimantDealBuilt.prompt).not.toContain(RESPONDENT_T2_TEXT);
    expect(respondentDealBuilt.prompt).toContain(RESPONDENT_T2_TEXT);
    expect(respondentDealBuilt.prompt).not.toContain(CLAIMANT_T2_TEXT);
    const claimantDeal = await run.model.advocate({ input: claimantDealBuilt.input, prompt: claimantDealBuilt.prompt, evidence: claimantDealBuilt.evidence });
    const respondentDeal = await run.model.advocate({ input: respondentDealBuilt.input, prompt: respondentDealBuilt.prompt, evidence: respondentDealBuilt.evidence });
    expect(claimantDeal.text).not.toContain(CLAIMANT_T2_TEXT);
    expect(respondentDeal.text).not.toContain(RESPONDENT_T2_TEXT);

    const confidentialTexts = documents.filter((doc) => doc.tier === "Confidential").flatMap((doc) => [doc.title, doc.extractedText]);
    const sharedRecordTexts = documents.filter((doc) => doc.tier === "Shared").flatMap((doc) => [doc.title, doc.extractedText]);
    let dealCalls = 0;
    const echoFirstModel = {
      dealTerms: async (request: DealTermsRequest) => {
        dealCalls++;
        return dealCalls === 1 ? { text: `Deal terms: ${CLAIMANT_T2_TEXT}`, citations: [] } : run.model.dealTerms(request);
      },
    };
    const resolution = await resolveDealTerms({
      model: echoFirstModel,
      merits: run.neutral,
      firstCases: { claimant: claimantDeal, respondent: respondentDeal },
      regeneratedCases: { claimant: run.claimantCase, respondent: run.respondentCase },
      confidentialTexts,
      sharedRecordTexts,
    });
    expect(resolution.status).toBe("regenerated-passed");
    expect(resolution.regenerated).toBe(true);
    expect(dealCalls).toBe(2);
    expect(resolution.dealText).not.toBeNull();
    expect(resolution.dealText).not.toContain(CLAIMANT_T2_TEXT);
    expect(resolution.dealText).not.toContain(RESPONDENT_T2_TEXT);
    expect(resolution.dealText).toContain("$32,100");
    expect({ ...run.neutral, evidence: [...run.neutral.evidence], citations: [...run.neutral.citations] }).toEqual(meritsBefore);

    const signal = proposalSignalFor({ given: true, amount: 10000 }, { given: true, amount: 90000 }, run.neutral.merits);
    const checks = (await checkCitations(recordedCitationChecker(), "neutral", run.neutral.citations)).checks;
    const content = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: resolution.dealText ?? "",
      citations: [...checks],
      limitsSignal: signal,
      respondentAbsent: false,
    });
    expect(content.merits.number).toBe(meritsBefore.merits);
    expect(canonicalProposalBytes(content)).toContain(`"number":${meritsBefore.merits}`);
  });

  // spec/submissions.md, "Story: Submit material in three tiers"
  it("flags a planted verbatim tier 2 passage and a near-verbatim one, passes a clean passage, and holds when regeneration still flags", async () => {
    expect(LEAK_VERBATIM_TOKENS).toBe(5);
    expect(LEAK_NEAR_RATIO).toBe(0.3);
    const planted = leakCheck([`Reasoning. ${CLAIMANT_T2_TEXT.toUpperCase()}!!`], [CLAIMANT_T2_TEXT], [SHARED_TEXT]);
    expect(planted).toEqual({ flagged: true, verbatim: true, nearVerbatim: true });

    const nearText = "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima";
    const nearShared = "alpha bravo charlie xray echo foxtrot golf xray india juliet kilo xray";
    const near = leakCheck([nearShared], [nearText], []);
    expect(near.flagged).toBe(true);
    expect(near.verbatim).toBe(false);

    const clean = leakCheck(["The claimant was likely to succeed and damages were agreed at sixty thousand dollars."], [CLAIMANT_T2_TEXT], [SHARED_TEXT]);
    expect(clean).toEqual({ flagged: false, verbatim: false, nearVerbatim: false });

    const onRecord = leakCheck([SHARED_TEXT], [SHARED_TEXT], [SHARED_TEXT]);
    expect(onRecord.flagged).toBe(false);

    expect(leakCheck(["The claimant is insolvent today."], ["Insolvent."], [])).toEqual({ flagged: true, verbatim: true, nearVerbatim: false });
    expect(leakCheck(["Terms are cash tight this quarter."], ["Cash tight."], [])).toEqual({ flagged: true, verbatim: true, nearVerbatim: false });
    expect(leakCheck(["She will accept 40k now."], ["Will accept 40k now."], []).flagged).toBe(true);
    expect(leakCheck(["She will accept 40k now."], ["Will accept 40k now."], []).verbatim).toBe(true);
    expect(leakCheck(["Insolvent."], ["Insolvent."], ["Insolvent."]).flagged).toBe(false);
    expect(leakCheck(["Cash tight."], ["Cash tight."], ["Cash tight."]).flagged).toBe(false);
    expect(leakCheck(["Will accept 40k now."], ["Will accept 40k now."], ["Will accept 40k now."]).flagged).toBe(false);
    expect(leakCheck(["Cash is short."], ["Cash tight."], []).flagged).toBe(false);
    expect(leakCheck(["Damages if the claimant prevails."], ["Damages."], [], ["Damages if the claimant prevails."]).flagged).toBe(false);
    expect(leakCheck(["Damages if the claimant prevails."], ["Damages."], []).flagged).toBe(true);

    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const leakingCase = { side: "Claimant" as const, text: `Position: ${CLAIMANT_T2_TEXT}`, evidence: [1], citations: [] };
    let echoCalls = 0;
    const echoAlwaysModel = {
      dealTerms: async () => {
        echoCalls++;
        return { text: `Deal terms: ${CLAIMANT_T2_TEXT}`, citations: [] };
      },
    };
    const held = await resolveDealTerms({
      model: echoAlwaysModel,
      merits: run.neutral,
      firstCases: { claimant: leakingCase, respondent: run.respondentCase },
      regeneratedCases: { claimant: leakingCase, respondent: run.respondentCase },
      confidentialTexts: [CLAIMANT_T2_TEXT],
      sharedRecordTexts: [SHARED_TEXT],
    });
    expect(held.status).toBe("held-for-reviewer");
    expect(held.dealText).toBeNull();
    expect(held.citations).toEqual([]);
    expect(held.regenerated).toBe(true);
    expect(echoCalls).toBe(2);
    expect(held.heldText).toContain(CLAIMANT_T2_TEXT);
  });

  // spec/dispute.md, "Deal terms can't change the merits number"; spec/submissions.md, "Story: Submit material in three tiers"
  it("keeps a short tier 2 passage out of the shared deal terms on the first deal attempt without regenerating", async () => {
    const { store } = await seeded({ claimant: "Cash tight.", respondent: "Terms flexible." });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const claimantDealBuilt = advocateRequest(documents, "Claimant", "DealTerms");
    const respondentDealBuilt = advocateRequest(documents, "Respondent", "DealTerms");
    const claimantDeal = await run.model.advocate({ input: claimantDealBuilt.input, prompt: claimantDealBuilt.prompt, evidence: claimantDealBuilt.evidence });
    const respondentDeal = await run.model.advocate({ input: respondentDealBuilt.input, prompt: respondentDealBuilt.prompt, evidence: respondentDealBuilt.evidence });
    expect(claimantDeal.text).not.toContain("Cash tight.");
    expect(respondentDeal.text).not.toContain("Terms flexible.");
    const resolution = await resolveDealTerms({
      model: run.model,
      merits: run.neutral,
      firstCases: { claimant: claimantDeal, respondent: respondentDeal },
      regeneratedCases: { claimant: run.claimantCase, respondent: run.respondentCase },
      confidentialTexts: ["Cash tight.", "Terms flexible."],
      sharedRecordTexts: [SHARED_TEXT],
    });
    expect(resolution.status).toBe("passed");
    expect(resolution.regenerated).toBe(false);
    expect(resolution.dealText).not.toBeNull();
    expect(resolution.dealText).not.toContain("Cash tight.");
    expect(resolution.dealText).not.toContain("Terms flexible.");
    expect(resolution.dealText).not.toContain("cash tight");
    expect(resolution.dealText).not.toContain("terms flexible");
    expect(resolution.dealText).toContain("$32,100");
    expect(run.neutral.merits).toBe(32100);
    const reasoningMatch = await resolveDealTerms({
      model: run.model,
      merits: { ...run.neutral, reasoning: "Cash tight reasoning: damages were agreed on the shared record." },
      firstCases: { claimant: claimantDeal, respondent: respondentDeal },
      regeneratedCases: { claimant: run.claimantCase, respondent: run.respondentCase },
      confidentialTexts: ["Cash tight.", "Terms flexible."],
      sharedRecordTexts: [SHARED_TEXT],
    });
    expect(reasoningMatch.status).toBe("passed");
    expect(reasoningMatch.dealText).not.toContain("Cash tight.");
  });

  // spec/submissions.md, "Story: Submit material in three tiers"; spec/dispute.md, "Deal terms can't change the merits number"
  it("holds a simulated echoing model for a reviewer when a short tier 2 text is copied verbatim on both attempts", async () => {
    const { store } = await seeded({ claimant: "Cash tight.", respondent: "Terms flexible." });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    let echoCalls = 0;
    const echoShortModel = {
      dealTerms: async () => {
        echoCalls++;
        return { text: "Deal terms take this into account: Cash tight.", citations: [] };
      },
    };
    const held = await resolveDealTerms({
      model: echoShortModel,
      merits: run.neutral,
      firstCases: { claimant: run.claimantCase, respondent: run.respondentCase },
      regeneratedCases: { claimant: run.claimantCase, respondent: run.respondentCase },
      confidentialTexts: ["Cash tight.", "Terms flexible."],
      sharedRecordTexts: [SHARED_TEXT],
    });
    expect(held.status).toBe("held-for-reviewer");
    expect(held.dealText).toBeNull();
    expect(held.citations).toEqual([]);
    expect(held.regenerated).toBe(true);
    expect(echoCalls).toBe(2);
    expect(held.heldText).toContain("Cash tight.");
  });

  // spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"
  it("computes the limits signal for every version, identically, including the no-limit answer, and never carries an amount", async () => {
    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const cases: { readonly floor: { given: boolean; amount: number }; readonly ceiling: { given: boolean; amount: number }; readonly expected: string }[] = [
      { floor: { given: true, amount: 10000 }, ceiling: { given: true, amount: 90000 }, expected: "WithinBothLimits" },
      { floor: { given: true, amount: 40000 }, ceiling: { given: true, amount: 90000 }, expected: "NotWithinBothLimits" },
      { floor: { given: true, amount: 10000 }, ceiling: { given: true, amount: 30000 }, expected: "NotWithinBothLimits" },
      { floor: { given: false, amount: 0 }, ceiling: { given: true, amount: 90000 }, expected: "NotWithinBothLimits" },
      { floor: { given: true, amount: 10000 }, ceiling: { given: false, amount: 0 }, expected: "NotWithinBothLimits" },
      { floor: { given: false, amount: 12345001 }, ceiling: { given: false, amount: 98765002 }, expected: "NotWithinBothLimits" },
    ];
    for (const item of cases) {
      const signal = proposalSignalFor(item.floor, item.ceiling, run.neutral.merits);
      expect(signal).toBe(item.expected);
      const content = buildProposalContent({
        version: 3,
        merits: run.neutral,
        dealTerms: "Payable in three monthly instalments.",
        citations: [],
        limitsSignal: signal,
        respondentAbsent: false,
      });
      const bytes = canonicalProposalBytes(content);
      expect(bytes).toContain(`"limitsSignal":"${item.expected}"`);
      expect(bytes).not.toContain(String(CLAIMANT_LIMIT));
      expect(bytes).not.toContain(String(RESPONDENT_LIMIT));
      expect(bytes).not.toContain("12345001");
      expect(bytes).not.toContain("98765002");
    }
    const limits = await store.privateLimits();
    expect(proposalSignalFor(limits.claimant, limits.respondent, run.neutral.merits)).toBe("NotWithinBothLimits");
  });

  // spec/dispute.md, "Both parties receive the same proposal"
  it("canonicalises one proposal whose bytes and hash are identical however the content object is built", async () => {
    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const run = await meritsRun(documents);
    const checks = (await checkCitations(recordedCitationChecker(), "neutral", run.neutral.citations)).checks;
    const signal = proposalSignalFor({ given: true, amount: 10000 }, { given: true, amount: 90000 }, run.neutral.merits);
    const first = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [...checks],
      limitsSignal: signal,
      respondentAbsent: false,
    });
    const second = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [...checks],
      limitsSignal: signal,
      respondentAbsent: false,
    });
    const shuffled: ProposalContent = {
      demoStamp: first.demoStamp,
      respondentAbsent: first.respondentAbsent,
      limitsSignal: first.limitsSignal,
      citations: first.citations.map((check) => ({ shown: check.shown, result: check.result, source: check.source, citation: check.citation })),
      evidence: [...first.evidence],
      dealTerms: first.dealTerms,
      merits: {
        reasoning: first.merits.reasoning,
        timeAdjustment: first.merits.timeAdjustment,
        respondentCosts: first.merits.respondentCosts,
        claimantCosts: first.merits.claimantCosts,
        damages: first.merits.damages,
        chancePercent: first.merits.chancePercent,
        number: first.merits.number,
      },
      version: first.version,
      reviewLabel: first.reviewLabel,
      crossCheckRan: first.crossCheckRan,
      escalated: first.escalated,
    };
    const firstBytes = canonicalProposalBytes(first);
    expect(canonicalProposalBytes(second)).toBe(firstBytes);
    expect(canonicalProposalBytes(shuffled)).toBe(firstBytes);
    expect(await proposalHash(firstBytes)).toBe(await proposalHash(canonicalProposalBytes(shuffled)));
    expect(await proposalHash(firstBytes)).toMatch(/^[0-9a-f]{64}$/);
    const otherDeal = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: "Payable in six monthly instalments.",
      citations: [...checks],
      limitsSignal: signal,
      respondentAbsent: false,
    });
    expect(canonicalProposalBytes(otherDeal)).not.toBe(firstBytes);
    expect(JSON.stringify(otherDeal.merits)).toBe(JSON.stringify(first.merits));
  });

  // spec/citations.md, "A citation is shown as established law only when the checker verified it"; spec/citations.md, "A proposal presents its citations as established only when every one was verified"
  it("never presents an unverified citation as established inside the canonical proposal", async () => {
    const outcome = await checkCitations(recordedCitationChecker(), "neutral", [CITATION_JACOB_YOUNGS, CITATION_MADE_UP]);
    const byCitation = new Map(outcome.checks.map((check) => [check.citation, check]));
    expect(byCitation.get(CITATION_JACOB_YOUNGS)?.shown).toBe("Established");
    expect(byCitation.get(CITATION_MADE_UP)?.shown).toBe("Unverified");
    const madeUp = byCitation.get(CITATION_MADE_UP);
    if (madeUp === undefined) throw new Error("missing check");
    expect(citationLabel(madeUp)).toContain("unverified");
    expect(presentsAsEstablished(outcome.checks)).toBe(false);
    expect(presentsAsEstablished([byCitation.get(CITATION_JACOB_YOUNGS) as CitationCheck])).toBe(true);

    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const run = await meritsRun(await store.listDocuments());
    const content = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: outcome.checks,
      limitsSignal: "WithinBothLimits",
      respondentAbsent: false,
    });
    expect(content.citations).toEqual([
      { citation: CITATION_JACOB_YOUNGS, source: "neutral", result: "Verified", shown: "Established" },
      { citation: CITATION_MADE_UP, source: "neutral", result: "NotFound", shown: "Unverified" },
    ]);
    expect(canonicalProposalBytes(content)).toContain('"shown":"Unverified"');
    expect(canonicalProposalBytes(content)).not.toContain("established law");
  });

  // spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("refuses a live run start for an unpaid, unjoined, unsubmitted or demo dispute, and allows a joined paid both-submitted one", () => {
    const filed = file(disputeInitial, "Claimant", sampleFiling, "PersonSession");
    expect(liveRunStartGate(filed, [docView(1, "Claimant", "Shared")], []).ok).toBe(false);
    const claimantPaid = pay(filed, "Claimant", "PersonSession");
    const served = recordService(claimantPaid, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    expect(liveRunStartGate(served, [docView(1, "Claimant", "Shared")], ["Claimant"]).ok).toBe(false);
    const acknowledged = acknowledge(served, "Respondent", "PersonSession");
    const bothPaid = pay(acknowledged, "Respondent", "PersonSession");
    const joined = join(bothPaid, "Respondent");
    expect(joined.phase).toBe("Open");
    expect(liveRunStartGate(joined, [], []).ok).toBe(false);
    expect(liveRunStartGate(joined, [docView(1, "Claimant", "Shared")], []).ok).toBe(false);
    expect(liveRunStartGate(joined, [docView(1, "Claimant", "Shared"), docView(2, "Respondent", "Shared")], [])).toEqual({ ok: true });
    expect(liveRunStartGate(joined, [docView(1, "Claimant", "Shared")], ["Respondent"])).toEqual({ ok: true });
    expect(liveRunStartGate(joined, [docView(1, "Claimant", "Confidential"), docView(2, "Respondent", "Confidential")], []).ok).toBe(false);
    const demo = openDemo(disputeInitial, "Platform", 1000);
    expect(liveRunStartGate(demo, [docView(1, "Claimant", "Shared"), docView(2, "Respondent", "Shared")], []).ok).toBe(false);
    const absentServed = recordService(pay(file(disputeInitial, "Claimant", sampleFiling, "PersonSession"), "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const absentClocked = clock(absentServed, "Platform", 15);
    const absent = goAheadWithout(absentClocked, "Platform");
    expect(absent.phase).toBe("Open");
    expect(absent.respondentAbsent).toBe(true);
    expect(liveRunStartGate(absent, [docView(1, "Claimant", "Shared")], [])).toEqual({ ok: true });
  });

  // spec/dispute.md, "Story: Choose the model"; spec/dispute.md, "A model other than the default takes both parties or the clause"; spec/dispute.md, "Both advocates and the neutral step use the same model and settings"; spec/providers.md, "A provider stays off for real disputes until its data terms are confirmed"
  it("a jointly chosen Gemini is recorded with its version and refuses a real run while switched off, and runs with that model recorded when switched on", () => {
    const filed = file(disputeInitial, "Claimant", sampleFiling, "PersonSession");
    const served = recordService(pay(filed, "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const bothPaid = pay(acknowledge(served, "Respondent", "PersonSession"), "Respondent", "PersonSession");
    const joined = join(bothPaid, "Respondent");
    const docs = [docView(1, "Claimant", "Shared"), docView(2, "Respondent", "Shared")];
    expect(canChooseModel(joined, "Claimant", "Gemini")).toBe(true);
    const oneAsk = chooseModel(joined, "Claimant", "Gemini");
    expect(oneAsk.model).toBe("Claude");
    expect(oneAsk.log.some((entry) => entry.tag === "ModelChosen")).toBe(false);
    expect(liveRunStartGate(oneAsk, docs, [])).toEqual({ ok: true });
    const bothAsk = chooseModel(oneAsk, "Respondent", "Gemini");
    expect(bothAsk.model).toBe("Gemini");
    expect(bothAsk.log).toContainEqual({ tag: "ModelChosen", provider: "Gemini", modelVersion: "gemini-2.5-pro" });
    const backOne = chooseModel(bothAsk, "Claimant", "Claude");
    expect(backOne.model).toBe("Claude");
    expect(backOne.modelAsks).toEqual(["Claimant"]);
    const backBoth = chooseModel(backOne, "Respondent", "Claude");
    expect(backBoth.model).toBe("Claude");
    expect(backBoth.log).toContainEqual({ tag: "ModelChosen", provider: "Claude", modelVersion: "claude-opus-5-5" });
    expect(liveRunStartGate(backBoth, docs, [])).toEqual({ ok: true });
    expect(liveRunStartGate(bothAsk, docs, [])).toEqual({
      ok: false,
      reason: "provider-off",
      message:
        "Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on (ticket 28). This dispute chooses Gemini, so nothing ran.",
    });
    expect(liveRunStartGate(bothAsk, docs, [], { geminiRealAllowed: true })).toEqual({ ok: true });
    const drafted = draft(startRun(bothAsk, "Platform"), "Platform", 5, [1], 5);
    expect(drafted.current.plan).toEqual({ claimantAdvocate: "Gemini", respondentAdvocate: "Gemini", neutralStep: "Gemini" });
    expect(drafted.current.modelVersion).toBe("gemini-2.5-pro");
    expect(drafted.log).toContainEqual({
      tag: "ProposalEntry",
      version: 1,
      provider: "Gemini",
      modelVersion: "gemini-2.5-pro",
      evidence: [1],
      respondentAbsent: false,
    });
  });

  // spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"; spec/dispute.md, "A non-participation proposal carries its label and binds nobody in Mode B"; spec/dispute.md, "The respondent's unpaid share is never a debt"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "A neutral from the roster is assigned to the dispute"
  it("goes ahead only under a clause, on proof of service, after the joining deadline, on the claimant's payment alone; the labelled proposal binds nobody and the respondent's share stays unpaid", () => {
    const served = recordService(pay(file(disputeInitial, "Claimant", sampleFiling, "PersonSession"), "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    expect(served.log).toContainEqual({ tag: "ServiceProofEntry", day: 0, method: "email", recipient: "respondent@example.test", servedAtMs: 0, evidence: "dev-localhost inbox entry dev-notice_witness (dev only)" });
    expect(canGoAheadWithout(served, "Platform")).toBe(false);
    expect(canGoAheadWithout(clock(served, "Platform", 14), "Platform")).toBe(false);
    const clocked = clock(served, "Platform", 15);
    expect(canGoAheadWithout(clocked, "Platform")).toBe(true);
    const absent = goAheadWithout(clocked, "Platform");
    expect(absent.phase).toBe("Open");
    expect(absent.respondentAbsent).toBe(true);
    expect(absent.log).toContainEqual({ tag: "WentAheadWithoutRespondent" });
    expect(absent.log).toContainEqual({ tag: "ServiceProofEntry", day: 0, method: "email", recipient: "respondent@example.test", servedAtMs: 0, evidence: "dev-localhost inbox entry dev-notice_witness (dev only)" });
    expect(absent.paid).toEqual(["Claimant"]);
    expect(feesPaid(absent)).toBe(true);
    expect(canPay(absent, "Respondent", "PersonSession")).toBe(false);
    expect(disclosuresSufficient(absent, true, false)).toBe(false);
    expect(disclosuresSufficient(absent, false, true)).toBe(false);
    expect(disclosuresSufficient(absent, true, true)).toBe(true);
    expect(disclosuresSufficient(served, true, false)).toBe(false);
    expect(disclosuresSufficient(served, false, true)).toBe(false);
    expect(disclosuresSufficient(served, true, true)).toBe(true);
    const drafted = draft(startRun(absent, "Platform"), "Platform", 5, [1], 5);
    expect(drafted.current.respondentAbsent).toBe(true);
    expect(drafted.log).toContainEqual({ tag: "ProposalEntry", version: 1, provider: "Claude", modelVersion: "claude-opus-5-5", evidence: [1], respondentAbsent: true });
    expect(canDeliver(drafted, "Platform")).toBe(true);
    const delivered = deliver(drafted, "Platform");
    expect(delivered.phase).toBe("Delivered");
    expect(canSign(delivered, "Claimant", true, "PersonSession")).toBe(false);
    expect(canSign(delivered, "Respondent", true, "PersonSession")).toBe(false);
    expect(enabled(delivered, { type: "sign", authority: true, channel: "PersonSession" }, "Claimant")).toBe(false);
    expect(enabled(delivered, { type: "sign", authority: true, channel: "PersonSession" }, "Respondent")).toBe(false);

    const unserved = clock(pay(file(disputeInitial, "Claimant", sampleFiling, "PersonSession"), "Claimant", "PersonSession"), "Platform", 15);
    expect(canGoAheadWithout(unserved, "Platform")).toBe(false);
    const invited = file(disputeInitial, "Claimant", { ...sampleFiling, underClause: false }, "PersonSession");
    const noClauseServed = recordService(pay(agree(invited, "Respondent", "PersonSession"), "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const noClauseClocked = clock(noClauseServed, "Platform", 15);
    expect(noClauseClocked.phase).toBe("Served");
    expect(canGoAheadWithout(noClauseClocked, "Platform")).toBe(false);
    expect(enabled(noClauseClocked, { type: "goAheadWithout" }, "Platform")).toBe(false);
  });

  // spec/dispute.md, "Story: Go ahead without the respondent"; spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"; spec/submissions.md, "The merits run takes only tier 1 and advocate output built from tier 1"
  it("builds the absent respondent's defense through the same advocate prompt builder as the claimant's, from the available shared record alone", async () => {
    const adapter: StorageAdapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    const submit = async (raw: unknown) => {
      const parsed = parseSubmissionInput(raw);
      if (!parsed.ok) throw new Error(parsed.message);
      return submitSubmission(store, adapter, "Claimant", parsed.input);
    };
    expect((await submit({ tier: "Tier1Shared", kind: "document", title: "Agreement", text: SHARED_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
    expect((await submit({ tier: "Tier2Confidential", kind: "document", title: CLAIMANT_T2_TITLE, text: CLAIMANT_T2_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
    expect((await submit({ tier: "Tier3PrivateLimit", amount: CLAIMANT_LIMIT, privilegeWarningSeen: true })).ok).toBe(true);
    const documents = await store.listDocuments();
    expect(documents.some((doc) => doc.owner === "Respondent")).toBe(false);
    const model = recordedModel();
    const claimantBuilt = advocateRequest(documents, "Claimant", "Merits");
    const respondentBuilt = advocateRequest(documents, "Respondent", "Merits");
    expect(respondentBuilt.input.side).toBe("Respondent");
    expect(respondentBuilt.input.record).toEqual(claimantBuilt.input.record);
    expect(respondentBuilt.input.confidential).toEqual(claimantBuilt.input.confidential);
    for (const prompt of [claimantBuilt.prompt, respondentBuilt.prompt]) {
      expect(prompt).toContain("You are the advocate for the");
      expect(prompt).toContain(SHARED_TEXT);
      expect(prompt).not.toContain(CLAIMANT_T2_TEXT);
      expect(prompt).not.toContain(CLAIMANT_T2_TITLE);
      expect(prompt).not.toContain(String(CLAIMANT_LIMIT));
    }
    expect(respondentBuilt.prompt).toContain("advocate for the Respondent");
    const claimantCase = await model.advocate({ input: claimantBuilt.input, prompt: claimantBuilt.prompt, evidence: claimantBuilt.evidence });
    const respondentCase = await model.advocate({ input: respondentBuilt.input, prompt: respondentBuilt.prompt, evidence: respondentBuilt.evidence });
    expect(respondentCase.side).toBe("Respondent");
    expect(respondentCase.evidence).toEqual([1]);
    const built = meritsRequest(documents, claimantCase, respondentCase);
    const neutral = await model.neutral({
      input: built.input,
      claimantCase,
      respondentCase,
      prompt: `${built.prompt}\nAmount in dispute: $60,000`,
      amountInDispute: 60000,
      realSubmission: true,
    });
    expect(neutral.evidence).toEqual([1]);
    expect(meritsEvidenceOnSharedRecord(documents, neutral.evidence)).toBe(true);
    expect(neutral.reasoning).not.toContain(CLAIMANT_T2_TEXT);
    expect(neutral.reasoning).not.toContain(String(CLAIMANT_LIMIT));
    const content = buildProposalContent({
      version: 1,
      merits: neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [],
      limitsSignal: "NotWithinBothLimits",
      respondentAbsent: true,
    });
    expect(content.respondentAbsent).toBe(true);
    expect(canonicalProposalBytes(content)).toContain('"respondentAbsent":true');
  });

  // spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"; spec/models.md, "Story: A second model checks large disputes"; spec/models.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/models.md, "A gap above X% between the two merits numbers escalates to the reviewer"; spec/dispute.md, "A model other than the default takes both parties or the clause"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"
  it("runs the second model symmetrically over tier 1 alone above $1M, escalates a gap above X% to the reviewer, and states ran/escalated on the parties' proposal with no second number", async () => {
    const { store } = await seeded({ claimant: CLAIMANT_T2_TEXT, respondent: RESPONDENT_T2_TEXT });
    const documents = await store.listDocuments();
    const secondMerits = 424242;
    const recordedGemini = recordedModel("Gemini");
    const prompts: string[] = [];
    const boundary: ModelClient = {
      config: recordedGemini.config,
      advocate: async (request) => {
        prompts.push(request.prompt);
        return recordedGemini.advocate(request);
      },
      neutral: async (request) => {
        prompts.push(request.prompt);
        const out = await recordedGemini.neutral(request);
        return { ...out, merits: secondMerits };
      },
      dealTerms: (request) => recordedGemini.dealTerms(request),
      translate: (request) => recordedGemini.translate(request),
    };
    const far = await runCrossCheck({ documents, model: boundary, provider: "Gemini", firstMerits: 300000, amount: 2000000 });
    expect(far.ok).toBe(true);
    if (!far.ok) throw new Error(far.message);
    expect(far.run.provider).toBe("Gemini");
    expect(far.run.model).toBe("gemini-2.5-pro");
    expect(far.run.merits).toBe(secondMerits);
    expect(far.run.escalated).toBe(true);
    expect(far.run.claimantCase.side).toBe("Claimant");
    expect(far.run.respondentCase.side).toBe("Respondent");
    expect(far.run.claimantCase.evidence).toEqual([1, 3]);
    expect(far.run.respondentCase.evidence).toEqual([1, 3]);
    expect(prompts.length).toBe(3);
    expect(prompts[0]).toContain("advocate for the Claimant");
    expect(prompts[1]).toContain("advocate for the Respondent");
    for (const prompt of prompts) {
      expect(prompt).toContain(SHARED_TEXT);
      expect(prompt).not.toContain(CLAIMANT_T2_TEXT);
      expect(prompt).not.toContain(CLAIMANT_T2_TITLE);
      expect(prompt).not.toContain(RESPONDENT_T2_TEXT);
      expect(prompt).not.toContain(RESPONDENT_T2_TITLE);
      expect(prompt).not.toContain(String(CLAIMANT_LIMIT));
      expect(prompt).not.toContain(String(RESPONDENT_LIMIT));
    }
    const close = await runCrossCheck({ documents, model: boundary, provider: "Gemini", firstMerits: 420000, amount: 2000000 });
    expect(close.ok).toBe(true);
    if (!close.ok) throw new Error(close.message);
    expect(close.run.escalated).toBe(false);
    const wrongClient = await runCrossCheck({ documents, model: recordedModel("Claude"), provider: "Gemini", firstMerits: 300000, amount: 2000000 });
    expect(wrongClient.ok).toBe(false);

    const largeClauseTerms = { ...sampleFiling.terms, crossCheck: true, review: "ReviewOff" as const };
    const largeFiling = { ...sampleFiling, amount: 2000000, terms: largeClauseTerms };
    const filedLarge = file(disputeInitial, "Claimant", largeFiling, "PersonSession");
    const servedLarge = recordService(pay(filedLarge, "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const joinedLarge = join(pay(acknowledge(servedLarge, "Respondent", "PersonSession"), "Respondent", "PersonSession"), "Respondent");
    expect(secondProviderOf(joinedLarge)).toBe("Gemini");
    expect(crossCheckAppliesTo(joinedLarge)).toBe(true);
    expect(crossCheckRunGate(joinedLarge, false).ok).toBe(false);
    expect(crossCheckRunGate(joinedLarge, true)).toEqual({ ok: true });
    expect(canAskCrossCheck(joinedLarge, "Claimant")).toBe(true);
    const asked = askCrossCheck(joinedLarge, "Claimant");
    expect(asked.crossCheckAsks).toEqual(["Claimant"]);
    // Only the party who asked may withdraw their own ask; the other party cannot cancel it.
    expect(canWithdrawCrossCheck(asked, "Respondent")).toBe(false);
    expect(withdrawCrossCheck(asked, "Respondent").crossCheckAsks).toEqual(["Claimant"]);
    expect(canWithdrawCrossCheck(asked, "Claimant")).toBe(true);
    expect(withdrawCrossCheck(asked, "Claimant").crossCheckAsks).toEqual([]);
    // The clause turned this cross-check on, so withdrawing a party ask cannot turn it off.
    expect(crossCheckAppliesTo(withdrawCrossCheck(asked, "Claimant"))).toBe(true);
    const partyTerms = { ...sampleFiling.terms, review: "ReviewOff" as const };
    const partyFiled = file(disputeInitial, "Claimant", { ...sampleFiling, amount: 2000000, terms: partyTerms }, "PersonSession");
    const partyServed = recordService(pay(partyFiled, "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const partyJoined = join(pay(acknowledge(partyServed, "Respondent", "PersonSession"), "Respondent", "PersonSession"), "Respondent");
    expect(crossCheckAppliesTo(partyJoined)).toBe(false);
    const partyAsked = askCrossCheck(partyJoined, "Respondent");
    expect(partyAsked.crossCheckAsks).toEqual(["Respondent"]);
    expect(crossCheckAppliesTo(partyAsked)).toBe(true);
    expect(canWithdrawCrossCheck(partyAsked, "Claimant")).toBe(false);
    expect(crossCheckAppliesTo(withdrawCrossCheck(partyAsked, "Claimant"))).toBe(true);
    expect(crossCheckAppliesTo(withdrawCrossCheck(partyAsked, "Respondent"))).toBe(false);
    const bothAsked = askCrossCheck(partyAsked, "Claimant");
    expect(bothAsked.crossCheckAsks).toEqual(["Respondent", "Claimant"]);
    expect(crossCheckAppliesTo(withdrawCrossCheck(bothAsked, "Claimant"))).toBe(true);

    const escalated = draft(startRun(asked, "Platform"), "Platform", 300000, [1], secondMerits);
    expect(escalated.current.crossCheckRan).toBe(true);
    expect(escalated.current.escalated).toBe(true);
    expect(reviewRequired(escalated)).toBe(true);
    expect(canDeliver(escalated, "Platform")).toBe(false);
    const assigned = assignNeutral(recordDisclosuresShown(recordConflictCheck(escalated, "Platform", 1, true), "Platform", 1), "Platform", 1, "ByPlatform");
    const approved = approve(assigned, "Neutral", false);
    expect(approved.current.reviewedByPerson).toBe(true);
    expect(canDeliver(approved, "Platform")).toBe(true);
    const notEscalated = draft(startRun(asked, "Platform"), "Platform", 420000, [1], secondMerits);
    expect(notEscalated.current.crossCheckRan).toBe(true);
    expect(notEscalated.current.escalated).toBe(false);
    expect(reviewRequired(notEscalated)).toBe(false);

    const atFloor = file(disputeInitial, "Claimant", { ...sampleFiling, amount: 1000000, terms: largeClauseTerms }, "PersonSession");
    expect(canAskCrossCheck(atFloor, "Claimant")).toBe(false);
    expect(crossCheckAppliesTo(atFloor)).toBe(false);
    const demoLarge = openDemo(disputeInitial, "Platform", 2000000);
    expect(canAskCrossCheck(demoLarge, "Claimant")).toBe(false);
    expect(crossCheckAppliesTo(demoLarge)).toBe(false);

    // The restored model rule: a joint Gemini choice keeps the cross-check on Claude as second model, gated by neither rule.
    const geminiOne = chooseModel(asked, "Claimant", "Gemini");
    expect(geminiOne.model).toBe("Claude");
    expect(alwaysModelIsDefaultClauseOrJoint(geminiOne)).toBe(true);
    const geminiBoth = chooseModel(geminiOne, "Respondent", "Gemini");
    expect(geminiBoth.model).toBe("Gemini");
    expect(alwaysModelIsDefaultClauseOrJoint(geminiBoth)).toBe(true);
    expect(geminiBoth.log).toContainEqual({ tag: "ModelChosen", provider: "Gemini", modelVersion: "gemini-2.5-pro" });
    expect(secondProviderOf(geminiBoth)).toBe("Claude");
    expect(crossCheckAppliesTo(geminiBoth)).toBe(true);
    expect(crossCheckRunGate(geminiBoth, false)).toEqual({ ok: true });
    expect(disclosuresSufficient(geminiBoth, true, false)).toBe(false);
    expect(disclosuresSufficient(geminiBoth, false, true)).toBe(false);

    const run = await meritsRun(documents);
    const content = buildProposalContent({
      version: 1,
      merits: run.neutral,
      dealTerms: "Payable in three monthly instalments.",
      citations: [],
      limitsSignal: "NotWithinBothLimits",
      respondentAbsent: false,
      crossCheckRan: true,
      escalated: true,
    });
    const bytes = canonicalProposalBytes(content);
    expect(bytes).toContain('"crossCheckRan":true');
    expect(bytes).toContain('"escalated":true');
    expect(bytes).not.toContain(String(secondMerits));
    expect(content.crossCheckRan).toBe(true);
    expect(content.escalated).toBe(true);
  });
});
