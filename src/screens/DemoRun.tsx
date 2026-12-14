import { Fragment } from "react";
import type { ScreenContext } from "../appContext.ts";
import { presentsAsEstablished } from "../citations.ts";
import { money, runLabel, citationList } from "../helpers.tsx";
import { Badge, Button, Card, Section, PartyDot } from "../components.tsx";

const demoSteps = ["Claimant's case", "Respondent's case", "Neutral step", "Demo complete"];

export function DemoRunScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, demoRun, busy, uploaded, deletionLog, shownDemo, isUploadRun, shownTitle, shownClaimant, shownRespondent, shownEvidence, claimantChecks, respondentChecks, neutralChecks, failures, resumeDemo } = context;
  const stageIndex = demoRun?.stage === "respondent" ? 1 : demoRun?.stage === "neutral" ? 2 : demoRun?.stage === "done" ? 3 : 0;
  if (dispute === undefined) return null;
  return (
    <>
          {(dispute.demo || demoRun !== undefined) && (shownDemo !== undefined || isUploadRun) && demoRun !== undefined && (
            <Section label="Demo run" className="flex flex-col gap-3" title={shownTitle}>
              <div role="list" aria-label="Demo progress" className="flex flex-wrap items-center gap-3">
                {demoSteps.map((label, index) => {
                  const complete = demoRun.stage === "done" || index < stageIndex;
                  const current = demoRun.stage !== "done" && index === stageIndex;
                  return (
                    <Fragment key={label}>
                      {index > 0 && <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-line-2" />}
                      <div role="listitem" aria-current={current ? "step" : undefined} className={`flex items-center gap-2.5 text-sm ${current ? "font-semibold text-ink" : complete ? "text-ink" : "text-muted"}`}>
                        {complete ? (
                          <span aria-hidden="true" className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-ink text-[11px] leading-none text-white">
                            {"✓"}
                          </span>
                        ) : current ? (
                          <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border-[6px] border-ink bg-white" />
                        ) : (
                          <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border-2 border-line-2 bg-white" />
                        )}
                        <span>{label}</span>
                        <span className="sr-only">{complete ? " (complete)" : current ? " (current step)" : " (not started)"}</span>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              <p role="status" data-testid="demo-progress">{runLabel(demoRun)}</p>
              <p>
                Model: {demoRun.config.provider} ({demoRun.config.model}), US-only processing requested (inference_geo: "us"); data terms
                confirmed: {demoRun.config.termsConfirmed ? "yes" : "no"}.{" "}
                {isUploadRun
                  ? "The demo answers are recorded responses over your uploaded documents, which are deleted within 7 days."
                  : "The demo answers are recorded responses; the demo dispute holds no customer data."}{" "}
                Legal citations are checked before a step is shown, and unverified ones are flagged, never presented as established law.
              </p>
              {demoRun.stage !== "done" && (
                <Button variant="primary" className="self-start" type="button" disabled={busy} onClick={() => void resumeDemo()}>
                  Continue the demo run
                </Button>
              )}
              <div>
                <h3 className="font-semibold">Shared record</h3>
                <ol className="list-decimal pl-6">
                  {shownEvidence.map((item) => (
                    <li key={item.id}>
                      Evidence {item.id} ({item.title}, submitted by {item.owner}): {item.text}
                    </li>
                  ))}
                </ol>
              </div>
              {isUploadRun && uploaded.length > 0 && (
                <div>
                  <h3 className="font-semibold">Uploaded documents</h3>
                  <ul className="list-disc pl-6">
                    {uploaded.map((doc) => (
                      <li key={doc.id} data-testid="uploaded-document">
                        {doc.title} ({doc.language}) — Original (authoritative):{" "}
                        {doc.extraction === "extracted" ? doc.extractedText : "text could not be extracted from this scanned or unreadable document"}
                        {doc.translation !== undefined && <span> AI translation (recorded demo translation): {doc.translation}</span>}
                      </li>
                    ))}
                  </ul>
                  {deletionLog.length > 0 && (
                    <p data-testid="deletion-log">Deletion log (no document content): {deletionLog.map((entry) => JSON.stringify(entry)).join("; ")}</p>
                  )}
                </div>
              )}
              {(demoRun.claimantCase !== undefined || demoRun.respondentCase !== undefined) && (
                <div className="grid items-start gap-6 md:grid-cols-2">
                  {demoRun.claimantCase !== undefined && (
                    <article className="flex flex-col gap-3 rounded-card border border-claimant-hi bg-claimant-bg p-5 shadow-card">
                      <h3 className="font-semibold text-claimant"><PartyDot party="claimant" /> The claimant's case ({shownClaimant})</h3>
                      <p>{demoRun.claimantCase.text}</p>
                      <p>Cites evidence: {demoRun.claimantCase.evidence.join(", ")}</p>
                      {claimantChecks.length > 0 && (
                        <>
                          <p>Legal citations, checked before this case was shown:</p>
                          {citationList(claimantChecks)}
                        </>
                      )}
                    </article>
                  )}
                  {demoRun.respondentCase !== undefined && (
                    <article className="flex flex-col gap-3 rounded-card border border-respondent-line bg-respondent-bg p-5 shadow-card">
                      <h3 className="font-semibold text-[#9c430a]"><PartyDot party="respondent" /> The respondent's case ({shownRespondent})</h3>
                      <p>{demoRun.respondentCase.text}</p>
                      <p>Cites evidence: {demoRun.respondentCase.evidence.join(", ")}</p>
                      {respondentChecks.length > 0 && (
                        <>
                          <p>Legal citations, checked before this case was shown:</p>
                          {citationList(respondentChecks)}
                        </>
                      )}
                    </article>
                  )}
                </div>
              )}
              {demoRun.neutral !== undefined && (
                <Card as="article" className="flex flex-col gap-3 p-6">
                  <h3 className="font-semibold">Neutral step — demo, not a proposal</h3>
                  <p>
                    <Badge variant="warn" data-testid="demo-result-stamp">Demo, not a proposal</Badge>
                  </p>
                  <p>
                    Merits number: <strong data-testid="demo-merits">{money(demoRun.neutral.merits)}</strong>
                  </p>
                  <div data-testid="demo-reasoning">
                    {demoRun.neutral.reasoning.split("\n").map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                  <p data-testid="demo-citations">
                    Evidence citations recorded in the audit log:{" "}
                    {demoRun.neutral.evidence
                      .map((evidenceId) => {
                        const item = shownEvidence.find((doc) => doc.id === evidenceId);
                        return item === undefined ? `Evidence ${evidenceId}` : `Evidence ${evidenceId} (${item.title})`;
                      })
                      .join(", ")}
                  </p>
                  <div data-testid="legal-citations">
                    <p className="font-semibold">Legal citations in this proposal, checked before it was shown:</p>
                    {neutralChecks.length === 0 ? (
                      <p>No legal citations were cited.</p>
                    ) : (
                      citationList(neutralChecks)
                    )}
                    {neutralChecks.length > 0 &&
                      (presentsAsEstablished(neutralChecks) ? (
                        <p>Every legal citation above was verified, so this proposal presents them as established law.</p>
                      ) : (
                        <p>
                          Not every legal citation was verified. Unverified citations are flagged above and are not presented as
                          established law.
                        </p>
                      ))}
                  </div>
                </Card>
              )}
              {failures.length > 0 && (
                <p data-testid="citation-failures" className="rounded-btn bg-warn-bg p-4 text-warn-ink">
                  Checker failures (logged) are unverified, not a pass:{" "}
                  {failures.map((check) => check.citation).join("; ")}
                </p>
              )}
            </Section>
          )}
    </>
  );
}
