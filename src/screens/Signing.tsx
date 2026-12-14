import type { ScreenContext } from "../appContext.ts";
import { canSign } from "../../gen/dispute.ts";
import { AUTHORITY_STATEMENT } from "../signatures.ts";

export function SigningScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, authorityConfirmed, setAuthorityConfirmed, companyLegalName, setCompanyLegalName, signMessage, settlementAgreement, awardView, awardDisclosure, isFiledReal, myRole, doSignProposal, doLoadAgreement, downloadAgreement, doRunMyCompanyCheck, doLoadAward, doLoadAwardDisclosure } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <section aria-label="Accept and sign" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Accept and sign the same version</h2>
              <p data-testid="signing-status">
                {dispute.phase === "Awarded"
                  ? `Awarded on day ${dispute.closedOn}: the named arbitrator adopted version ${dispute.current.version} as their own reasoned award and signed it. There is nothing for either party to sign; the signed award below is the same for either party to read.`
                  : dispute.phase === "Settled"
                    ? `Settled on day ${dispute.closedOn}: both parties signed version ${dispute.current.version}, each stating their authority to bind their company. That version never changes now, and the signed agreement below is the same for either party to download.`
                    : dispute.phase === "Delivered"
                    ? `Proposal version ${dispute.current.version} is delivered. Signatures recorded on it: ${dispute.signatures.join(", ") || "none"}. A signature counts only for this version: a new version cancels partial signatures, and this proposal binds only when every party has signed the same version.`
                    : "Signing opens once a proposal is delivered. This proposal will bind only when every party has signed the same version, each stating their authority to bind their company."}
              </p>
              {dispute.respondentAbsent && dispute.phase !== "Settled" && (
                <p>
                  Respondent did not participate: this proposal is labelled accordingly
                  {dispute.terms.mode === "ModeD" ? ", and the arbitrator decides on the evidence — never a default award." : ", binds nobody in Mode B, and cannot be signed into a settlement."}
                </p>
              )}
              {dispute.terms.mode === "ModeD" && dispute.outsideMaterialDisclosed && (
                <div className="flex flex-col gap-2">
                  <p>AI-generated material from outside the shared record was disclosed to you before the arbitrator adopts the award:</p>
                  {awardDisclosure === undefined ? (
                    <button type="button" data-testid="load-award-disclosure" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAwardDisclosure()}>
                      Show the disclosed material
                    </button>
                  ) : awardDisclosure === null ? (
                    <p>No disclosure record stands yet for this version.</p>
                  ) : (
                    <ul className="list-disc pl-6" data-testid="award-disclosure">
                      {awardDisclosure.items.length > 0 ? (
                        awardDisclosure.items.map((item) => <li key={item}>{item}</li>)
                      ) : (
                        <li>No AI-generated material from outside the shared record was identified in this draft.</li>
                      )}
                    </ul>
                  )}
                </div>
              )}
              {dispute.phase === "Delivered" && !dispute.respondentAbsent && canSign(dispute, myRole === "respondent" ? "Respondent" : "Claimant", true, "PersonSession") && (
                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="authority-statement"
                      className="mt-1"
                      checked={authorityConfirmed}
                      onChange={(e) => setAuthorityConfirmed(e.target.checked)}
                    />
                    <span>{AUTHORITY_STATEMENT}</span>
                  </label>
                  <div>
                    <button type="button" data-testid="sign-proposal" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || !authorityConfirmed} onClick={() => void doSignProposal()}>
                      Sign this version
                    </button>
                  </div>
                  <p>
                    Signing completes at the local fake e-signature provider in this dev build: an envelope bound to these exact proposal bytes, with
                    your statement stored in the audit log. No real signature is made and nothing is sent anywhere; the real provider account is an owner
                    step.
                  </p>
                </div>
              )}
              {dispute.phase === "Delivered" && !dispute.respondentAbsent && !dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && !canSign(dispute, myRole === "respondent" ? "Respondent" : "Claimant", true, "PersonSession") && (
                <div className="flex flex-col gap-2">
                  <p data-testid="signing-blocked">
                    You cannot sign this version yet: for an amount this large, your company&apos;s verification must pass before your signature counts, and the server refuses signatures until it has.
                  </p>
                  <label htmlFor="company-legal-name">
                    Your company&apos;s exact legal name (as registered — set or correct it here if the name on file is wrong)
                    <input
                      id="company-legal-name"
                      type="text"
                      className="ml-2 rounded border px-2 py-1"
                      value={companyLegalName}
                      onChange={(e) => setCompanyLegalName(e.target.value)}
                    />
                  </label>
                  <div>
                    <button type="button" data-testid="run-company-check" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunMyCompanyCheck()}>
                      Run my company check
                    </button>
                  </div>
                </div>
              )}
              {dispute.phase === "Delivered" && dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && (
                <p data-testid="signed-waiting">You have signed version {dispute.current.version}, stating your authority. It binds only when the other party signs the same version.</p>
              )}
              {signMessage !== undefined && (
                <p role="status" data-testid="signing-result">
                  {signMessage}
                </p>
              )}
              {dispute.phase === "Settled" &&
                (settlementAgreement === undefined ? (
                  <button type="button" data-testid="load-agreement" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAgreement()}>
                    Show the signed settlement agreement
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p>
                      Signed settlement agreement (SHA-256 <code data-testid="agreement-hash">{settlementAgreement.hash}</code>), the same for either
                      party:
                    </p>
                    <div>
                      <button type="button" data-testid="download-agreement" className="rounded border px-3 py-1 disabled:opacity-40" onClick={downloadAgreement}>
                        Download the signed agreement
                      </button>
                    </div>
                    <pre data-testid="settlement-agreement" style={{ whiteSpace: "pre-wrap" }}>
                      {settlementAgreement.text}
                    </pre>
                  </div>
                ))}
              {dispute.phase === "Awarded" &&
                (awardView === undefined ? (
                  <button type="button" data-testid="load-award" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAward()}>
                    Show the arbitrator&apos;s award
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p>
                      Arbitration award signed by {awardView.arbitratorName} (SHA-256 <code data-testid="award-hash">{awardView.hash}</code>), seat{" "}
                      {awardView.seat}, the same for either party:
                    </p>
                    {awardView.respondentAbsent && (
                      <p data-testid="award-absent-label">Respondent did not participate: this award was decided on the evidence, never by default.</p>
                    )}
                    <pre data-testid="mode-d-award" style={{ whiteSpace: "pre-wrap" }}>
                      {awardView.text}
                    </pre>
                  </div>
                ))}
            </section>
          )}
    </>
  );
}
