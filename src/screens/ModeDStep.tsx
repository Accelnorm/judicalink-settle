import type { ScreenContext } from "../appContext.ts";

export function ModeDStepScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, awardMessage, doDiscloseOutsideMaterial, doConfirmPersonalDecision, doDecideVerification, doRunBothCompanyChecks, doAdoptAward } = context;
  return (
    <>
                  {dispute?.terms.mode === "ModeD" && (
                    <div className="flex flex-col gap-2" data-testid="mode-d-arbitrator">
                      <p>
                        Mode D: this AI draft becomes an award only when you, the assigned arbitrator, adopt it as your own reasoned award and sign it.
                        No award issues without your named adoption — and a missing party never makes it a default award.
                      </p>
                      <p data-testid="mode-d-status">
                        Outside material disclosed to the parties: {dispute.outsideMaterialDisclosed ? "yes" : "not yet"}.
                        {dispute.california ? ` California: personal decision confirmed: ${dispute.personalDecisionConfirmed ? "yes" : "not yet"}.` : ""}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) ? ` Verification decided by the arbitrator: ${dispute.verificationDecided ? "yes" : "not yet"}.` : ""}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" data-testid="disclose-outside-material" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.outsideMaterialDisclosed} onClick={() => void doDiscloseOutsideMaterial()}>
                          Disclose AI material from outside the record to the parties
                        </button>
                        {dispute.california && (
                          <button type="button" data-testid="confirm-personal-decision" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.personalDecisionConfirmed} onClick={() => void doConfirmPersonalDecision()}>
                            Confirm I decide personally (SB 574)
                          </button>
                        )}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) && (
                          <>
                            <button type="button" data-testid="run-company-checks" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunBothCompanyChecks()}>
                              Run both companies&apos; checks
                            </button>
                            <button
                            type="button"
                            data-testid="decide-verification"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={
                              busy ||
                              dispute.verificationDecided ||
                              !((!dispute.verified.includes("Claimant") &&
                                dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Claimant" && entry.passed === false)) ||
                                (!dispute.verified.includes("Respondent") &&
                                  dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Respondent" && entry.passed === false))) ||
                                !dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Claimant") ||
                                !dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Respondent")
                            }
                            onClick={() => void doDecideVerification()}
                          >
                              Record my verification decision
                            </button>
                          </>
                        )}
                        <button type="button" data-testid="adopt-award" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAdoptAward()}>
                          Adopt as my own award and sign it
                        </button>
                      </div>
                      {awardMessage !== undefined && (
                        <p role="status" data-testid="award-result">
                          {awardMessage}
                        </p>
                      )}
                    </div>
                  )}
    </>
  );
}
