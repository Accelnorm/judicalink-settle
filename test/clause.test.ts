// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "Rules versions are numbered from 1 in the order they are published"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/dispute.md, "The Platform Rules version pinned at filing never changes"; spec/dispute.md, "A model other than the default takes both parties or the clause"
// The builder's generated clause and the published Rules text come from the one lawyer-editable source
// (src/clauseContent.ts): every enforceability element is in the generated words for both variants and both
// modes, each ticked option changes the words, and a dispute filed under a clause takes the clause's settings
// into its mode, cost penalty, fee shares, model and review.
import { describe, expect, it } from "vitest";
import { defaultTerms, type ClauseTerms } from "../gen/clause.ts";
import {
  alwaysModelIsDefaultClauseOrJoint,
  canChooseModel,
  canFile,
  file,
  initial as disputeInitial,
  reviewRequired,
} from "../gen/dispute.ts";
import { claimantShare, lawSharesAddUp, respondentShare } from "../gen/fees.ts";
import { inForce, initial as rulebookInitial, publish, step as rulebookStep, stepPublishedVersionsNeverChange } from "../gen/rulebook.ts";
import {
  DRAFT_MARKER,
  PLATFORM_RULES_VERSIONS,
  buildModelClause,
  isIsoDate,
  rulesTextForVersion,
  rulesTextHash,
  rulesTextToServe,
  rulesVersionAsOf,
  type ClauseVariant,
} from "../src/clauseContent.ts";
import { parseFiling } from "../src/filing.ts";

const CONTRACT = { title: "contract.txt", text: "Section 9: disputes go to Judicalink Settle first." };
const base = {
  kind: "Saas",
  respondentName: "Example Respondent Ltd",
  claimantInUs: true,
  respondentInUs: true,
  amount: 60000,
  underClause: true,
  clauseReference: "Section 9",
  contract: CONTRACT,
  noticeAcknowledged: true,
};

describe("the model clause builder", () => {
  // spec/clause.md, "Story: Tick the options of a clause"
  it("generates a clause with every enforceability element, for both variants and both modes", () => {
    for (const variant of ["TermSheetSafe", "MsaSaasServices"] as ClauseVariant[]) {
      for (const mode of ["ModeB", "ModeD"] as const) {
        const text = buildModelClause(variant, { ...defaultTerms, mode, costPenalty: true });
        expect(text).toContain(DRAFT_MARKER);
        expect(text).toContain("Judicalink Settle");
        expect(text).toContain("administered by Judicalink");
        expect(text).toContain("Judicalink Platform Rules");
        expect(text).toContain("shall");
        expect(text).toContain("first step");
        expect(text).toContain("condition precedent");
        expect(text).toContain("14 days");
        expect(text).toContain("At most 3 rounds");
        if (mode === "ModeB") {
          expect(text).toContain("30 days after the first proposal is delivered");
          expect(text).toContain("bind only when every party has signed the same version");
        } else {
          expect(text).toContain("named human arbitrator shall adopt");
        }
        expect(text).toContain("written notice that this step has failed");
        expect(text).toContain("urgent or interim relief from a court");
        expect(text).toContain("Cost penalty:");
      }
    }
    expect(buildModelClause("TermSheetSafe", defaultTerms)).toContain("term sheet or SAFE");
    expect(buildModelClause("TermSheetSafe", defaultTerms)).toContain("cap, discount and pro-rata");
    expect(buildModelClause("MsaSaasServices", defaultTerms)).toContain("this agreement");
    expect(buildModelClause("MsaSaasServices", defaultTerms)).toContain("SaaS subscription or services");
    expect(buildModelClause("MsaSaasServices", defaultTerms)).not.toContain("Cost penalty:");
  });

  // spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("writes each ticked option into the clause words", () => {
    const claimantPaysAll = buildModelClause("MsaSaasServices", { ...defaultTerms, claimantPercent: 100 });
    expect(claimantPaysAll).toContain("the claimant shall pay 100% of the fee");
    expect(claimantPaysAll).toContain("the respondent shall pay 0% of it");
    const respondentPaysAll = buildModelClause("MsaSaasServices", { ...defaultTerms, claimantPercent: 0 });
    expect(respondentPaysAll).toContain("the claimant shall pay 0% of the fee");
    expect(respondentPaysAll).toContain("the respondent shall pay 100% of it");
    expect(buildModelClause("TermSheetSafe", defaultTerms)).toContain("the claimant shall pay 50% of the fee");

    expect(buildModelClause("TermSheetSafe", defaultTerms)).toContain("No model is named in this clause");
    expect(buildModelClause("TermSheetSafe", { ...defaultTerms, model: { tag: "Pick", provider: "Gemini" } })).toContain(
      "Gemini (gemini-2.5-pro)",
    );
    expect(buildModelClause("TermSheetSafe", { ...defaultTerms, model: { tag: "Pick", provider: "Claude" } })).toContain(
      "Claude (claude-opus-5-5)",
    );

    expect(buildModelClause("TermSheetSafe", { ...defaultTerms, review: "ReviewAlways" })).toContain(
      "Every proposal shall be reviewed by a licensed human reviewer",
    );
    expect(buildModelClause("TermSheetSafe", { ...defaultTerms, review: "ReviewOff" })).toContain(
      "human review is not required by this clause",
    );
    expect(buildModelClause("TermSheetSafe", defaultTerms)).toContain("Human review shall take place where the Platform Rules require it");

    expect(buildModelClause("TermSheetSafe", { ...defaultTerms, crossCheck: true })).toContain("a second model shall check");
    expect(buildModelClause("TermSheetSafe", defaultTerms)).not.toContain("a second model shall check");
  });
});

describe("the published Platform Rules texts", () => {
  // spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"
  it("holds version 1 in the lawyer-editable source, marked DRAFT, known by the hash of its text", () => {
    expect(PLATFORM_RULES_VERSIONS.map((published) => published.version)).toEqual([1]);
    const text = rulesTextForVersion(1);
    expect(text).toBeDefined();
    expect(text).toContain(DRAFT_MARKER);
    expect(text).toContain("The Judicalink Platform Rules — version 1");
    expect(text).toContain("earlier versions stay readable");
    expect(text).toContain("never changes for that dispute");
    expect(rulesTextHash(text ?? "")).toBe(rulesTextHash(text ?? ""));
    expect(rulesTextHash("version one")).not.toBe(rulesTextHash("version two"));
    const v1 = publish(rulebookInitial, "Operator", rulesTextHash(text ?? ""));
    expect(inForce(v1)).toBe(1);
    expect(v1.versions[0]).toEqual({ number: 1, textHash: rulesTextHash(text ?? "") });
    const v2 = publish(v1, "Operator", rulesTextHash("a later version"));
    expect(inForce(v2)).toBe(2);
    expect(stepPublishedVersionsNeverChange(v1, v2)).toBe(true);
    expect(v2.versions[0]).toEqual({ number: 1, textHash: rulesTextHash(text ?? "") });
    expect(rulebookStep(v1, { type: "publish", textHash: 9 }, "Claimant")).toEqual(v1);
    expect(rulesTextForVersion(99)).toBeUndefined();
  });

  // spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"
  it("serves stored text as-is and bundled text only beside its own hash, never a mismatched pair", () => {
    const bundled = rulesTextForVersion(1) ?? "";
    expect(rulesTextHash(bundled)).not.toBe(1);
    expect(rulesTextToServe("stored v1 words", bundled, 1)).toBe("stored v1 words");
    expect(rulesTextToServe("stored v1 words", undefined, rulesTextHash("anything else"))).toBe("stored v1 words");
    expect(rulesTextToServe(undefined, bundled, rulesTextHash(bundled))).toBe(bundled);
    expect(rulesTextToServe(undefined, bundled, 1)).toBeUndefined();
    const edited = "edited bundled words that are not the published v1 text";
    expect(rulesTextHash(edited)).not.toBe(rulesTextHash(bundled));
    expect(rulesTextToServe(undefined, edited, rulesTextHash(bundled))).toBeUndefined();
    expect(rulesTextToServe(undefined, undefined, rulesTextHash(bundled))).toBeUndefined();
  });

  it("resolves which published Rules version was in force as of a specific date", () => {
    expect(isIsoDate("2026-12-10")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("not-a-date")).toBe(false);

    const history = [
      { version: 1, effectiveDate: "2026-12-10" },
      { version: 2, effectiveDate: "2027-03-01" },
      { version: 3, effectiveDate: "2027-03-01" },
    ];
    expect(rulesVersionAsOf(history, "2026-12-09")).toBeUndefined();
    expect(rulesVersionAsOf(history, "2026-12-10")?.version).toBe(1);
    expect(rulesVersionAsOf(history, "2027-02-28")?.version).toBe(1);
    expect(rulesVersionAsOf(history, "2027-03-01")?.version).toBe(3);
    expect(rulesVersionAsOf(history, "2028-01-01")?.version).toBe(3);
    expect(rulesVersionAsOf(history, "invalid")).toBeUndefined();
  });
});

describe("a dispute filed under a clause", () => {
  // spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("takes the clause's mode, cost penalty, fee allocation, named model and review into the dispute terms", () => {
    const verdict = parseFiling(
      { ...base, costPenalty: true, claimantPercent: 100, model: "Gemini", review: "ReviewAlways" },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    expect(canFile(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession")).toBe(true);
    const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    const terms: ClauseTerms = {
      mode: "ModeB",
      costPenalty: true,
      claimantPercent: 100,
      model: { tag: "Pick", provider: "Gemini" },
      review: "ReviewAlways",
      crossCheck: false,
    };
    expect(filed.terms).toEqual(terms);
    expect(filed.model).toBe("Gemini");
    expect(filed.fee).toBe(500);
    expect(claimantShare(filed.fee, filed.terms.claimantPercent)).toBe(1000);
    expect(respondentShare(filed.fee, filed.terms.claimantPercent)).toBe(0);
    expect(lawSharesAddUp(filed.fee, filed.terms.claimantPercent)).toBe(true);
    expect(reviewRequired(filed)).toBe(true);
    expect(alwaysModelIsDefaultClauseOrJoint(filed)).toBe(true);
    // spec/dispute.md, "A model other than the default takes both parties or the clause"
    expect(canChooseModel(filed, "Claimant", "Claude")).toBe(false);
    expect(canChooseModel(filed, "Respondent", "Claude")).toBe(false);
    expect(canChooseModel(filed, "Claimant", "Gemini")).toBe(false);
  });

  // spec/dispute.md, "A dispute filed under a clause takes the clause's settings"
  it("refuses clause options that do not read, and non-default options on a filing with no clause", () => {
    for (const [extra, words] of [
      [{ claimantPercent: 101 }, "percentage"],
      [{ claimantPercent: -1 }, "percentage"],
      [{ claimantPercent: 50.5 }, "percentage"],
      [{ claimantPercent: "50" }, "percentage"],
      [{ model: "GPT" }, "model the clause names"],
      [{ review: "Sometimes" }, "review setting"],
      [{ costPenalty: "yes" }, "cost-penalty"],
    ] as const) {
      const verdict = parseFiling({ ...base, ...extra }, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.message).toContain(words);
    }
    const noClauseWithOptions = parseFiling(
      { ...base, underClause: false, contract: undefined, clauseReference: undefined, costPenalty: true },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(noClauseWithOptions.ok).toBe(false);
    if (!noClauseWithOptions.ok) expect(noClauseWithOptions.message).toContain("no clause is an invitation under the defaults");
    const noClauseDefaults = parseFiling(
      { ...base, underClause: false, contract: undefined, clauseReference: undefined },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(noClauseDefaults.ok).toBe(true);
    if (noClauseDefaults.ok) expect(noClauseDefaults.accepted.filing.terms).toEqual(defaultTerms);
  });

  // spec/dispute.md, "A dispute filed under a clause takes the clause's settings"
  it("keeps the clause's review-off setting in the filed terms, so review is not required by amount alone", () => {
    const verdict = parseFiling(
      { ...base, amount: 60000, review: "ReviewOff" },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    expect(filed.terms.review).toBe("ReviewOff");
    expect(reviewRequired(filed)).toBe(false);
  });
});
