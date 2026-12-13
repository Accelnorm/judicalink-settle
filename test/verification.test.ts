// spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "Story: Mode D award"
// The company-verification boundary (src/verification.ts) over the generated machine: the deterministic fake
// registry answers from the legal name on file, each result is applied through verifyCompany and stands in
// the audit log pass or fail, a Mode B signature above the threshold waits for that party's pass (a failure
// tells the company how to fix it and never undoes an earlier pass), and a Mode D award waits for both
// companies — a respondent who took no part included — or the arbitrator's recorded decision. No individual
// identity check is modelled or run anywhere here.
import { describe, expect, it } from "vitest";
import { defaultTerms } from "../gen/clause.ts";
import {
  VERIFY_FLOOR,
  acknowledge,
  adopt,
  alwaysVerificationDecisionIsLogged,
  alwaysVerificationPassesAreLogged,
  askReviewOff,
  canAdopt,
  canSign,
  clock,
  decideVerification,
  deliver,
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
  sign,
  signerVerified,
  startRun,
  stepFailedCheckKeepsEarlierPass,
  verificationApplies,
  verifyCompany,
  type Dispute,
  type Filing,
} from "../gen/dispute.ts";
import { LocalFakeCompanyRegistry } from "../src/verification.ts";

const SERVICE_PROOF = "dev-localhost inbox entry dev-notice_witness (dev only)";
const registry = new LocalFakeCompanyRegistry();

const modeBFiling = (amount: number): Filing => ({
  kind: "Msa",
  claimantInUs: true,
  respondentInUs: true,
  underClause: true,
  terms: defaultTerms,
  amount,
  emailVerified: true,
  noticeAcknowledged: true,
  rulesVersion: 1,
  california: false,
  californiaSafeguards: false,
});

const modeDFiling = (amount: number): Filing => ({ ...modeBFiling(amount), terms: { ...defaultTerms, mode: "ModeD" } });

async function checked(state: Dispute, party: "Claimant" | "Respondent", companyName?: string): Promise<{ state: Dispute; passed: boolean; fixMessage: string }> {
  const result = await registry.checkCompany({ party, companyName });
  return { state: verifyCompany(state, "Platform", party, result.passed), passed: result.passed, fixMessage: result.fixMessage };
}

function deliveredModeB(amount: number): Dispute {
  let state = file(disputeInitial, "Claimant", modeBFiling(amount), "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  state = askReviewOff(state, "Claimant");
  state = askReviewOff(state, "Respondent");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 500, [1], 500);
  return deliver(state, "Platform");
}

describe("company verification", () => {
  // spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
  it("the fake registry is deterministic: named companies pass, unnamed and unregistered fail with a fix, ambiguous stays unresolved", async () => {
    const passed = await registry.checkCompany({ party: "Claimant", companyName: "  Acme Claimant Inc. " });
    expect(passed).toMatchObject({ status: "passed", passed: true, reason: "verified", devOnly: true, companyName: "Acme Claimant Inc." });
    const unnamed = await registry.checkCompany({ party: "Respondent" });
    expect(unnamed.passed).toBe(false);
    expect(unnamed.reason).toBe("no-company-on-file");
    expect(unnamed.fixMessage).toContain("exact legal name");
    const blank = await registry.checkCompany({ party: "Claimant", companyName: "   " });
    expect(blank.reason).toBe("no-company-on-file");
    const unregistered = await registry.checkCompany({ party: "Claimant", companyName: "Unregistered Holdings LLC" });
    expect(unregistered).toMatchObject({ status: "failed", passed: false, reason: "not-found-in-registry" });
    expect(unregistered.fixMessage).toContain("legal suffix");
    const ambiguous = await registry.checkCompany({ party: "Respondent", companyName: "Ambiguous Widgets Inc" });
    expect(ambiguous).toMatchObject({ status: "unresolved", passed: false, reason: "ambiguous-match" });
    expect(ambiguous.fixMessage).toContain("state of incorporation");
    expect(await registry.checkCompany({ party: "Claimant", companyName: "Acme Claimant Inc." })).toEqual(passed);
  });

  // spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
  it("above the threshold a signature waits for that party's pass; a failure is logged, tells the party how to fix it, and undoes no earlier pass", async () => {
    let state = deliveredModeB(300000);
    expect(VERIFY_FLOOR).toBe(250000);
    expect(verificationApplies(state, "Claimant")).toBe(true);
    expect(signerVerified(state, "Claimant")).toBe(false);
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(false);

    const failed = await checked(state, "Claimant", undefined);
    expect(failed.passed).toBe(false);
    expect(failed.fixMessage).toContain("exact legal name");
    state = failed.state;
    expect(state.log).toContainEqual({ tag: "CompanyVerifiedEntry", party: "Claimant", passed: false });
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(false);

    const passed = await checked(state, "Claimant", "Acme Claimant Inc.");
    state = passed.state;
    expect(state.verified).toContain("Claimant");
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(true);
    expect(canSign(state, "Respondent", true, "PersonSession")).toBe(false);
    expect(alwaysVerificationPassesAreLogged(state)).toBe(true);

    const failedAgain = await checked(state, "Claimant", undefined);
    expect(stepFailedCheckKeepsEarlierPass(state, failedAgain.state)).toBe(true);
    expect(failedAgain.state.verified).toContain("Claimant");
    expect(canSign(failedAgain.state, "Claimant", true, "PersonSession")).toBe(true);

    const respondent = await checked(state, "Respondent", "Example Respondent Ltd");
    const settled = sign(sign(respondent.state, "Claimant", true, "PersonSession"), "Respondent", true, "PersonSession");
    expect(settled.phase).toBe("Settled");
    expect(alwaysVerificationPassesAreLogged(settled)).toBe(true);
  });

  // spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
  it("at or below the threshold no company check waits for a signature, and the threshold itself is held", async () => {
    const below = deliveredModeB(VERIFY_FLOOR - 1);
    expect(verificationApplies(below, "Claimant")).toBe(false);
    expect(signerVerified(below, "Claimant")).toBe(true);
    expect(canSign(below, "Claimant", true, "PersonSession")).toBe(true);
    const at = deliveredModeB(VERIFY_FLOOR);
    expect(verificationApplies(at, "Claimant")).toBe(true);
    expect(signerVerified(at, "Claimant")).toBe(false);
    expect(canSign(at, "Claimant", true, "PersonSession")).toBe(false);
    const passed = await checked(at, "Claimant", "Acme Claimant Inc.");
    expect(canSign(passed.state, "Claimant", true, "PersonSession")).toBe(true);
  });

  // spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"
  it("a Mode D award waits for both companies verified — an absent respondent checked from registry information, no signature needed — or the arbitrator's recorded decision", async () => {
    let state = file(disputeInitial, "Claimant", modeDFiling(300000), "PersonSession");
    state = pay(state, "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
    state = clock(state, "Platform", 15);
    state = goAheadWithout(state, "Platform");
    expect(state.respondentAbsent).toBe(true);
    expect(verificationApplies(state, "Respondent")).toBe(true);

    const claimant = await checked(state, "Claimant", "Acme Claimant Inc.");
    state = claimant.state;
    const unresolved = await registry.checkCompany({ party: "Respondent", companyName: "Ambiguous Respondent LLC" });
    expect(unresolved.status).toBe("unresolved");
    state = verifyCompany(state, "Platform", "Respondent", unresolved.passed);
    expect(state.log).toContainEqual({ tag: "CompanyVerifiedEntry", party: "Respondent", passed: false });
    expect(state.verified).toEqual(["Claimant"]);

    state = recordConflictCheck(state, "Platform", 1, true);
    state = assignNeutral(recordDisclosuresShown(state, "Platform", 1), "Platform", 1, "ByPlatform");
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 7000, [1], 7000);
    state = discloseOutsideMaterial(state, "Neutral");
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(false);

    const respondent = await checked(state, "Respondent", "Example Respondent Ltd");
    state = respondent.state;
    expect(alwaysVerificationPassesAreLogged(state)).toBe(true);
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(true);
    const awarded = adopt(state, "Neutral", "PersonSession");
    expect(awarded.phase).toBe("Awarded");
    expect(awarded.respondentAbsent).toBe(true);
    expect(awarded.signatures).toEqual([]);
    expect(awarded.verificationDecided).toBe(false);
    expect(alwaysVerificationDecisionIsLogged(awarded)).toBe(true);
  });

  // spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"
  it("an unresolved Mode D check stands only on the assigned arbitrator's recorded decision, logged with it", async () => {
    let state = file(disputeInitial, "Claimant", modeDFiling(20000), "PersonSession");
    state = pay(state, "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", 0, SERVICE_PROOF);
    state = clock(state, "Platform", 15);
    state = goAheadWithout(state, "Platform");
    const unresolved = await checked(state, "Respondent", "Ambiguous Respondent LLC");
    expect(unresolved.passed).toBe(false);
    expect(unresolved.fixMessage).toContain("state of incorporation");
    state = unresolved.state;
    expect(state.log).toContainEqual({ tag: "CompanyVerifiedEntry", party: "Respondent", passed: false });
    state = recordConflictCheck(state, "Platform", 1, true);
    state = assignNeutral(recordDisclosuresShown(state, "Platform", 1), "Platform", 1, "ByPlatform");
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 7000, [1], 7000);
    state = discloseOutsideMaterial(state, "Neutral");
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(false);
    state = decideVerification(state, "Neutral");
    expect(alwaysVerificationDecisionIsLogged(state)).toBe(true);
    expect(state.log).toContainEqual({ tag: "VerificationDecidedEntry" });
    expect(canAdopt(state, "Neutral", "PersonSession")).toBe(true);
    expect(adopt(state, "Neutral", "PersonSession").phase).toBe("Awarded");
  });
});
