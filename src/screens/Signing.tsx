import { useState } from "react";
import type { ScreenContext } from "../appContext.ts";
import { canSign } from "../../gen/dispute.ts";
import { AUTHORITY_STATEMENT, ESIGN_CONSENT_STATEMENT } from "../signatures.ts";
import { Badge, Button, Card, Eyebrow, Field, Section, panel, controlClass, Emulated } from "../components.tsx";

export function SigningScreen({ context }: { readonly context: ScreenContext }) {
  const {
    dispute,
    busy,
    signedIn,
    authorityConfirmed,
    setAuthorityConfirmed,
    companyLegalName,
    setCompanyLegalName,
    signMessage,
    settlementAgreement,
    awardView,
    awardDisclosure,
    isFiledReal,
    myRole,
    doSignProposal,
    doLoadAgreement,
    downloadAgreement,
    doRunMyCompanyCheck,
    doLoadAward,
    doLoadAwardDisclosure,
  } = context;

  const [signerName, setSignerName] = useState("");
  const [signerTitle, setSignerTitle] = useState("");

  if (dispute === undefined) return null;

  const downloadCertificateJson = () => {
    if (settlementAgreement?.certificate === undefined) return;
    const blob = new Blob([JSON.stringify(settlementAgreement.certificate, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `judicalink-execution-certificate-${settlementAgreement.disputeId}-v${settlementAgreement.version}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
        <Section label="Accept and sign" className={panel} title="Accept and sign the same version">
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
              {dispute.terms.mode === "ModeD"
                ? ", and the arbitrator decides on the evidence — never a default award."
                : ", binds nobody under a settlement proposal, and cannot be signed into a settlement."}
            </p>
          )}
          {dispute.terms.mode === "ModeD" && dispute.outsideMaterialDisclosed && (
            <div className="flex flex-col gap-2">
              <p>AI-generated material from outside the shared record was disclosed to you before the arbitrator adopts the award:</p>
              {awardDisclosure === undefined ? (
                <Button className="self-start" type="button" data-testid="load-award-disclosure" disabled={busy} onClick={() => void doLoadAwardDisclosure()}>
                  Show the disclosed material
                </Button>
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
            <div className="flex flex-col gap-4 rounded-xl border border-line bg-paper/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Eyebrow>Native ESIGN / UETA electronic signature</Eyebrow>
                <Badge variant="ok">SHA-256 + RFC 3161 timestamped</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field htmlFor="signer-legal-name" label="Full legal name">
                  <input
                    id="signer-legal-name"
                    data-testid="signer-name"
                    type="text"
                    placeholder="e.g., Jane Doe"
                    className={controlClass}
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                  />
                </Field>
                <Field htmlFor="signer-title" label="Title &amp; company (optional)">
                  <input
                    id="signer-title"
                    data-testid="signer-title"
                    type="text"
                    placeholder="e.g., General Counsel, Acme Inc."
                    className={controlClass}
                    value={signerTitle}
                    onChange={(e) => setSignerTitle(e.target.value)}
                  />
                </Field>
              </div>
              {signerName.trim() !== "" && (
                <div className="rounded-lg border border-line bg-white px-4 py-2.5 text-sm text-ink">
                  <span className="text-xs uppercase tracking-[0.06em] text-muted">Electronic signature preview: </span>
                  <span className="font-doc text-base italic">
                    /s/ {signerName.trim()}
                    {signerTitle.trim() !== "" ? `, ${signerTitle.trim()}` : ""}
                  </span>
                </div>
              )}
              <label className="flex items-start gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  data-testid="authority-statement"
                  className="mt-1"
                  checked={authorityConfirmed}
                  onChange={(e) => setAuthorityConfirmed(e.target.checked)}
                />
                <span>{AUTHORITY_STATEMENT}</span>
              </label>
              <p className="text-xs leading-relaxed text-muted">
                {ESIGN_CONSENT_STATEMENT} Signing records your verified email ({signedIn.email}), UTC timestamp, IP
                address, and exact proposal SHA-256 hash, sealed with independent RFC 3161 trusted timestamps.
              </p>
              <div>
                <Button
                  variant="primary"
                  type="button"
                  data-testid="sign-proposal"
                  disabled={busy || !authorityConfirmed}
                  onClick={() => void doSignProposal({ signerName: signerName.trim() || undefined, signerTitle: signerTitle.trim() || undefined })}
                >
                  Sign this version
                </Button>
              </div>
            </div>
          )}
          {dispute.phase === "Delivered" && !dispute.respondentAbsent && !dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && !canSign(dispute, myRole === "respondent" ? "Respondent" : "Claimant", true, "PersonSession") && (
            <div className="flex flex-col gap-2">
              <p data-testid="signing-blocked">
                You cannot sign this version yet: for an amount this large, your company&apos;s verification must pass before your signature counts, and the server refuses signatures until it has.
              </p>
              <Field htmlFor="company-legal-name" label="Your company's exact legal name (as registered — set or correct it here if the name on file is wrong)">
                <input
                  id="company-legal-name"
                  type="text"
                  className={controlClass}
                  value={companyLegalName}
                  onChange={(e) => setCompanyLegalName(e.target.value)}
                />
              </Field>
              <Emulated>company verification</Emulated>
              <div>
                <Button type="button" data-testid="run-company-check" disabled={busy} onClick={() => void doRunMyCompanyCheck()}>
                  Run my company check
                </Button>
              </div>
            </div>
          )}
          {dispute.phase === "Delivered" && dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && (
            <p data-testid="signed-waiting">
              You have signed version {dispute.current.version}, stating your authority. It binds only when the other party signs the same version.
            </p>
          )}
          {signMessage !== undefined && (
            <p role="status" data-testid="signing-result">
              {signMessage}
            </p>
          )}
          {dispute.phase === "Settled" &&
            (settlementAgreement === undefined ? (
              <Button className="self-start" type="button" data-testid="load-agreement" disabled={busy} onClick={() => void doLoadAgreement()}>
                Show the signed settlement agreement
              </Button>
            ) : (
              <div className="flex flex-col gap-4">
                <p>
                  Signed settlement agreement (SHA-256 <code data-testid="agreement-hash" className="break-all">{settlementAgreement.hash}</code>), the same for either
                  party:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="primary" data-testid="download-agreement" disabled={busy} onClick={downloadAgreement}>
                    Download signed agreement (.txt)
                  </Button>
                  <Button type="button" onClick={() => window.print()}>
                    Print / Save PDF
                  </Button>
                  {settlementAgreement.certificate !== undefined && (
                    <Button type="button" data-testid="download-certificate" onClick={downloadCertificateJson}>
                      Download RFC 3161 proof bundle (.json)
                    </Button>
                  )}
                </div>

                {settlementAgreement.certificate !== undefined && (
                  <Card className="flex flex-col gap-3 p-5" data-testid="execution-certificate">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                      <Eyebrow>ESIGN / UETA Certificate of Completion</Eyebrow>
                      <Badge variant="ok">Executed · Version {settlementAgreement.version}</Badge>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {settlementAgreement.certificate.signatures.map((sig) => (
                        <div key={sig.envelopeId} className="flex flex-col gap-1 rounded-xl border border-line bg-paper/70 p-3.5 text-xs text-ink-2">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-sm text-ink">{sig.party}</strong>
                            <code className="text-[11px] text-muted">{sig.envelopeId}</code>
                          </div>
                          <div className="font-doc text-sm italic text-ink">
                            /s/ {sig.signerName ?? `${sig.party} Authorized Signer`}
                            {sig.signerTitle ? `, ${sig.signerTitle}` : ""}
                          </div>
                          {sig.signerEmail && <div>Verified email: {sig.signerEmail}</div>}
                          <div>Signed UTC: {sig.signedAtIso}</div>
                          {sig.clientIp && <div>Client IP: {sig.clientIp}</div>}
                          {sig.signatureHash && (
                            <div className="truncate" title={sig.signatureHash}>
                              Receipt SHA-256: <code>{sig.signatureHash.slice(0, 16)}…</code>
                            </div>
                          )}
                          <div>
                            RFC 3161 TSA:{" "}
                            {sig.timestamps.length > 0
                              ? sig.timestamps.map((t) => t.authority).join(", ")
                              : "none recorded"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                <pre data-testid="settlement-agreement" className="break-all rounded-xl border border-line bg-paper/50 p-4 font-mono text-xs leading-relaxed" style={{ whiteSpace: "pre-wrap" }}>
                  {settlementAgreement.text}
                </pre>
              </div>
            ))}
          {dispute.phase === "Awarded" &&
            (awardView === undefined ? (
              <Button className="self-start" type="button" data-testid="load-award" disabled={busy} onClick={() => void doLoadAward()}>
                Show the arbitrator&apos;s award
              </Button>
            ) : (
              <div className="flex flex-col gap-2">
                <p>
                  Arbitration award signed by {awardView.arbitratorName} (SHA-256 <code data-testid="award-hash" className="break-all">{awardView.hash}</code>), seat{" "}
                  {awardView.seat}, the same for either party:
                </p>
                {awardView.respondentAbsent && (
                  <p data-testid="award-absent-label">Respondent did not participate: this award was decided on the evidence, never by default.</p>
                )}
                <pre data-testid="mode-d-award" className="break-all" style={{ whiteSpace: "pre-wrap" }}>
                  {awardView.text}
                </pre>
              </div>
            ))}
        </Section>
      )}
    </>
  );
}
