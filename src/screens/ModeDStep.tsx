import type { ScreenContext } from "../appContext.ts";
import { Button, Emulated } from "../components.tsx";

export function ModeDStepScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, awardMessage, doDiscloseOutsideMaterial, doConfirmPersonalDecision, doDecideVerification, doRunBothCompanyChecks, doAdoptAward } = context;
  return (
    <>
                  {dispute?.terms.mode === "ModeD" && (
                    <div className="flex flex-col gap-2" data-testid="mode-d-arbitrator">
                      <p>
                        Arbitrator award: this AI draft becomes an award only when you, the assigned arbitrator, adopt it as your own reasoned award and sign it.
                        No award issues without your named adoption — and a missing party never makes it a default award.
                      </p>
                      <p data-testid="mode-d-status">
                        Outside material disclosed to the parties: {dispute.outsideMaterialDisclosed ? "yes" : "not yet"}.
                        {dispute.california ? ` California: personal decision confirmed: ${dispute.personalDecisionConfirmed ? "yes" : "not yet"}.` : ""}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) ? ` Verification decided by the arbitrator: ${dispute.verificationDecided ? "yes" : "not yet"}.` : ""}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" data-testid="disclose-outside-material" disabled={busy || dispute.outsideMaterialDisclosed} onClick={() => void doDiscloseOutsideMaterial()}>
                          Disclose AI material from outside the record to the parties
                        </Button>
                        {dispute.california && (
                          <Button type="button" data-testid="confirm-personal-decision" disabled={busy || dispute.personalDecisionConfirmed} onClick={() => void doConfirmPersonalDecision()}>
                            Confirm I decide personally (SB 574)
                          </Button>
                        )}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) && (
                          <>
                            <Emulated>company verification</Emulated>
                            <Button type="button" data-testid="run-company-checks" disabled={busy} onClick={() => void doRunBothCompanyChecks()}>
                              Run both companies&apos; checks
                            </Button>
                            <Button
                            type="button"
                            data-testid="decide-verification"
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
                            </Button>
                          </>
                        )}
                        <Button variant="primary" type="button" data-testid="adopt-award" disabled={busy} onClick={() => void doAdoptAward()}>
                          Adopt as my own award and sign it
                        </Button>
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
