import type { MouseEvent } from "react";
import type { ScreenContext } from "../appContext.ts";
import { DEMO_CASES } from "../demo.ts";
import { runLabel, citationList, money } from "../helpers.tsx";
import { Badge, Button, Card, Eyebrow, PartyDot, Section, Steps } from "../components.tsx";
import { AiRunReceipt, Authorities, BigNumber, BothSides, DocHeader, DocSection, ProposalDoc, Reasoning } from "../proposalDocument.tsx";

const demoSteps = ["Claimant's case", "Respondent's case", "Neutral step", "Walkthrough complete"];

const demoShortLabel: Record<string, string> = {
  safe: "SAFE",
  saas: "SaaS MSA",
  services: "Services",
};

export function DemoRunScreen({
  context,
  onNavigate,
}: {
  readonly context: ScreenContext;
  readonly onNavigate?: (path: string) => void;
}) {
  const {
    dispute,
    demoRun,
    busy,
    uploaded,
    deletionLog,
    shownDemo,
    isUploadRun,
    isSandboxRun,
    shownTitle,
    shownClaimant,
    shownRespondent,
    shownEvidence,
    claimantChecks,
    respondentChecks,
    neutralChecks,
    failures,
    openDemoCase,
    resumeDemo,
  } = context;

  const stageIndex = demoRun?.stage === "respondent" ? 1 : demoRun?.stage === "neutral" ? 2 : demoRun?.stage === "done" ? 3 : 0;
  if (dispute === undefined) return null;
  if (!((dispute.demo || demoRun !== undefined) && (shownDemo !== undefined || isUploadRun || isSandboxRun) && demoRun !== undefined)) {
    return null;
  }

  const sandboxMeta = isSandboxRun ? demoRun.sandbox : undefined;
  const shownAmount = sandboxMeta?.amount ?? shownDemo?.amount;

  const go = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (onNavigate === undefined || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate(path);
  };

  const unverifiedCount = demoRun.citationLog.filter((check) => check.result !== "Verified").length;

  return (
    <Section label="Sample walkthrough" className="flex flex-col gap-6">
      {/* Top navigation & quick case switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <a
          href={isSandboxRun ? "/demo" : "/walkthrough"}
          onClick={go(isSandboxRun ? "/demo" : "/walkthrough")}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-claimant no-underline hover:underline"
        >
          <span aria-hidden="true">←</span> {isSandboxRun ? "New sandbox dispute" : "All sample disputes"}
        </a>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Switch sample dispute">
          {DEMO_CASES.map((demo) => {
            const active = shownDemo?.id === demo.id;
            return (
              <button
                key={demo.id}
                type="button"
                disabled={busy || active}
                onClick={() => void openDemoCase(demo)}
                className={
                  active
                    ? "rounded-btn bg-ink px-3 py-1.5 text-xs font-semibold text-white"
                    : "cursor-pointer rounded-btn border border-line-2 bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-[#f8f9fb] disabled:opacity-50"
                }
              >
                {demoShortLabel[demo.id] ?? demo.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Case header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Eyebrow>
            {isSandboxRun
              ? "Live AI sandbox"
              : shownDemo !== undefined
                ? `${demoShortLabel[shownDemo.id] ?? "Sample"} walkthrough`
                : "Uploaded sample"}
          </Eyebrow>
          <Badge variant="warn" data-testid="demo-stamp">
            {isSandboxRun ? "Sandbox run · non-binding" : "Sample run · non-binding"}
          </Badge>
          {sandboxMeta !== undefined && (
            <Badge variant="default" data-testid="sandbox-governing-law">
              {sandboxMeta.governingLaw} law
            </Badge>
          )}
        </div>
        <h1 className="font-display text-m leading-[1.06] sm:text-l">{shownTitle}</h1>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base text-ink-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <PartyDot party="claimant" />
            {shownClaimant}
          </span>
          <span aria-hidden="true" className="italic text-muted">v.</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <PartyDot party="respondent" />
            {shownRespondent}
          </span>
          {shownAmount !== undefined && (
            <>
              <span aria-hidden="true" className="text-muted">·</span>
              <strong className="text-ink">{money(shownAmount)} in dispute</strong>
            </>
          )}
        </p>
        <p className="max-w-[700px] text-sm text-muted">
          {isSandboxRun
            ? `Interactive sandbox conference under ${sandboxMeta?.governingLaw ?? "selected"} law with checked legal citations. Nothing here is legal advice or can bind anyone.`
            : isUploadRun
              ? "Recorded walkthrough over your uploaded documents (auto-deleted within 7 days). Nothing here can bind anyone."
              : "Recorded walkthrough with sample facts and verified legal citations. Nothing here is legal advice or can bind anyone."}
        </p>
      </div>

      {/* Progress */}
      <div className="flex flex-col gap-2">
        <Steps
          label="Demo progress"
          steps={demoSteps.map((label, index) => ({
            label,
            state: demoRun.stage === "done" || index < stageIndex ? "done" : index === stageIndex ? "now" : "todo",
          }))}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" data-testid="demo-progress" className="text-xs text-muted">
            {runLabel(demoRun)}
          </p>
          {demoRun.stage !== "done" && (
            <Button variant="primary" type="button" disabled={busy} onClick={() => void resumeDemo()}>
              Continue walkthrough
            </Button>
          )}
        </div>
      </div>

      {/* Beat 1: Shared record */}
      <div className="flex flex-col gap-3">
        <div>
          <Eyebrow>Step 1 · Shared record</Eyebrow>
          <h2 className="font-display mt-1 text-s leading-[1.15]">Evidence seen by both sides</h2>
        </div>
        <ol className="grid gap-4 md:grid-cols-3">
          {shownEvidence.map((item) => {
            const isRespondent = item.owner === "Respondent";
            return (
              <li key={item.id}>
                <Card className="flex h-full flex-col gap-2 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <PartyDot party={isRespondent ? "respondent" : "claimant"} />
                    <span className={isRespondent ? "text-[#9c430a]" : "text-claimant"}>
                      Evidence {item.id} · {item.owner}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="text-sm leading-[1.55] text-ink-2">{item.text}</p>
                </Card>
              </li>
            );
          })}
        </ol>
      </div>

      {isUploadRun && uploaded.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <h3 className="text-sm font-semibold">Uploaded documents</h3>
          <ul className="list-disc pl-5 text-sm text-ink-2">
            {uploaded.map((doc) => (
              <li key={doc.id} data-testid="uploaded-document">
                {doc.title} ({doc.language}) — Original (authoritative):{" "}
                {doc.extraction === "extracted" ? doc.extractedText : "text could not be extracted from this scanned or unreadable document"}
                {doc.translation !== undefined && <span> AI translation (recorded demo translation): {doc.translation}</span>}
              </li>
            ))}
          </ul>
          {deletionLog.length > 0 && (
            <p data-testid="deletion-log" className="text-xs text-muted">
              Deletion log (no document content): {deletionLog.length} event{deletionLog.length === 1 ? "" : "s"} recorded.
            </p>
          )}
        </Card>
      )}

      {/* Beat 2: Adversarial advocacy + Citation guard spotlight */}
      {(demoRun.claimantCase !== undefined || demoRun.respondentCase !== undefined) && (
        <div className="flex flex-col gap-4">
          <div>
            <Eyebrow>Step 2 · Adversarial advocacy</Eyebrow>
            <h2 className="font-display mt-1 text-s leading-[1.15]">Both sides argued in full</h2>
          </div>

          {unverifiedCount > 0 && (
            <div className="rounded-btn border border-[#b9dfc6] bg-ok-bg px-4 py-3 text-sm text-ok">
              <strong>Citation guard in action:</strong> Every legal authority in both briefs was checked before display —{" "}
              {unverifiedCount} unverified citation{unverifiedCount === 1 ? " was" : "s were"} caught and flagged rather than presented as established law.
            </div>
          )}

          <BothSides
            claimant={demoRun.claimantCase}
            respondent={demoRun.respondentCase}
            claimantHeading={`Claimant's case (${shownClaimant})`}
            respondentHeading={`Respondent's case (${shownRespondent})`}
            claimantExtra={
              claimantChecks.length > 0 && (
                <>
                  <p className="text-[13px] text-ink-2">Legal citations, checked before this brief was shown:</p>
                  {citationList(claimantChecks)}
                </>
              )
            }
            respondentExtra={
              respondentChecks.length > 0 && (
                <>
                  <p className="text-[13px] text-ink-2">Legal citations, checked before this brief was shown:</p>
                  {citationList(respondentChecks)}
                </>
              )
            }
          />
        </div>
      )}

      {/* Beat 3: Neutral proposal & AI Run Receipt */}
      {demoRun.neutral !== undefined && (
        <div className="flex flex-col gap-3">
          <div>
            <Eyebrow>Step 3 · Neutral evaluation</Eyebrow>
            <h2 className="font-display mt-1 text-s leading-[1.15]">Reasoned settlement &amp; verifiable receipt</h2>
          </div>
          <ProposalDoc>
            <DocHeader
              eyebrow={isSandboxRun ? "Neutral evaluation · sandbox" : "Neutral evaluation · sample"}
              title={isSandboxRun ? "Sandbox settlement proposal" : "Sample settlement proposal"}
            >
              <Badge variant="warn" data-testid="demo-result-stamp" className="px-3 py-1.5 text-[13px] tracking-[0.06em] uppercase">
                {isSandboxRun ? "Sandbox, not a proposal" : "Demo, not a proposal"}
              </Badge>
            </DocHeader>
            <BigNumber label="Merits number" value={demoRun.neutral.merits} testId="demo-merits" />
            <Reasoning text={demoRun.neutral.reasoning} testId="demo-reasoning" />
            <p data-testid="demo-citations" className="text-[13px] text-ink-2">
              Evidence citations recorded in the audit log:{" "}
              {demoRun.neutral.evidence
                .map((evidenceId) => {
                  const item = shownEvidence.find((doc) => doc.id === evidenceId);
                  return item === undefined ? `Evidence ${evidenceId}` : `Evidence ${evidenceId} (${item.title})`;
                })
                .join(", ")}
            </p>
            <DocSection title="Authorities cited" aside="Legal citations in this proposal, checked before it was shown">
              <Authorities checks={neutralChecks} testId="legal-citations" />
            </DocSection>
            <AiRunReceipt
              args={{
                mode: "demo",
                config: demoRun.config,
                sharedDocuments: shownEvidence.map((item) => ({
                  id: item.id,
                  owner: item.owner === "Respondent" ? "Respondent" : "Claimant",
                  title: item.title,
                  text: item.text,
                })),
                claimantCase: demoRun.claimantCase,
                respondentCase: demoRun.respondentCase,
                citations: demoRun.citationLog,
              }}
            />
          </ProposalDoc>
        </div>
      )}

      {failures.length > 0 && (
        <p data-testid="citation-failures" className="rounded-btn bg-warn-bg p-4 text-sm text-warn-ink">
          Checker failures (logged) are unverified, not a pass:{" "}
          {failures.map((check) => check.citation).join("; ")}
        </p>
      )}

      {/* Beat 4: Clear Next-Step CTA bar */}
      {demoRun.stage === "done" && (
        <div className="flex flex-col gap-4 rounded-card bg-ink p-6 text-white shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-[28px] leading-[1.1]">Ready to use Judicalink in a real contract?</h3>
            <p className="text-sm text-soft">
              Add a tailored dispute clause to your agreements, start a real settlement, or explore another sample.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/clause"
              onClick={go("/clause")}
              className="rounded-btn bg-white px-4 py-2.5 text-sm font-semibold text-ink no-underline hover:bg-[#f0f2f7]"
            >
              Build a clause
            </a>
            <a
              href="/file"
              onClick={go("/file")}
              className="rounded-btn border border-night-line bg-night-2 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-[#252a44]"
            >
              Start a real dispute
            </a>
            <a
              href={isSandboxRun ? "/demo" : "/walkthrough"}
              onClick={go(isSandboxRun ? "/demo" : "/walkthrough")}
              className="rounded-btn px-3 py-2.5 text-sm font-medium text-soft no-underline hover:text-white"
            >
              {isSandboxRun ? "Run another sandbox" : "All samples"}
            </a>
          </div>
        </div>
      )}
    </Section>
  );
}
