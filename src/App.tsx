// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "The audit log is append-only"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// Citations are shown per the spec's rules: a citation is presented as established law only when the checker
// verified it, and a checker failure is unverified and logged, never a pass.
import { useEffect, useRef, useState } from "react";
import type { Dispute, Entry } from "../gen/dispute.ts";
import { enabled, isClosed } from "../gen/dispute.ts";
import {
  create,
  load,
  loadDemoRun,
  loadDemoUpload,
  loadUploadStatus,
  send,
  startDemo,
  startUploadDemo,
  stepDemo,
  uploadDemoDocuments,
  type DemoRun,
  type UploadStatus,
  type UploadedDocument,
} from "./api.ts";
import { citationLabel, failedChecks, presentsAsEstablished, type CitationCheck } from "./citations.ts";
import { DEMO_CASES, demoCase, type DemoCase } from "./demo.ts";
import { steps, type Step } from "./lifecycle.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT } from "./uploads.ts";

const idFromHash = () => (/^#([0-9a-f]{64})$/.exec(location.hash)?.[1]);

/** One audit log entry, as a line of text. */
export function describe(entry: Entry): string {
  const { tag, ...fields } = entry;
  const details = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return details.length > 0 ? `${tag} (${details.join(", ")})` : tag;
}

/** What the page calls the phase: filed, proposal pending or closed, with the spec's own phase beside it. */
function stage(d: Dispute): string {
  if (d.phase === "Draft") return "not filed yet";
  if (isClosed(d.phase)) return "closed";
  if (d.phase === "Proposed" || d.phase === "Delivered") return "proposal pending";
  return "filed";
}

const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

const fileBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};

/** What the page says while the advocates and the neutral step run, one step at a time. */
function runLabel(run: DemoRun): string {
  if (run.stage === "claimant") return "Building the claimant's case\u2026";
  if (run.stage === "respondent") return "Building the respondent's case\u2026";
  if (run.stage === "neutral") return "Running the neutral step and checking its citations\u2026";
  return "Demo complete \u2014 demo, not a proposal";
}

/** One step's legal citations, each with the checker's answer beside it: checked only when verified. */
function citationList(checks: readonly CitationCheck[]) {
  if (checks.length === 0) return null;
  return (
    <ul className="list-disc pl-6" data-testid="legal-citation-list">
      {checks.map((check) => (
        <li key={`${check.source}:${check.citation}`}>
          {check.citation} — <strong>{citationLabel(check)}</strong>
        </li>
      ))}
    </ul>
  );
}

/**
 * A dispute's page: create one, then send it the events of the lifecycle; each button is offered exactly when the
 * rules allow its event, and the state and the audit log shown are what the dispute's durable object keeps.
 * @model spec/dispute.md
 */
export function App() {
  const [id, setId] = useState(idFromHash);
  const [dispute, setDispute] = useState<Dispute>();
  const [demoRun, setDemoRun] = useState<DemoRun>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>();
  const [uploaded, setUploaded] = useState<readonly UploadedDocument[]>([]);
  const [deletionLog, setDeletionLog] = useState<readonly unknown[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [amountText, setAmountText] = useState("25000");
  const [language, setLanguage] = useState("en");
  const [uploader, setUploader] = useState<"Claimant" | "Respondent">("Claimant");
  const [noticeSeen, setNoticeSeen] = useState(false);
  const [privilegeSeen, setPrivilegeSeen] = useState(false);

  // The dispute the page was opened on, read once. Whatever the page did since wins over this answer when it comes
  // late, so that a slow read never shows an older state than the one the page already has.
  const changes = useRef(0);
  const opened = useRef(id);
  useEffect(() => {
    const before = changes.current;
    loadUploadStatus().then(
      (s) => changes.current === before && setUploadStatus(s),
      () => undefined,
    );
    const first = opened.current;
    if (first === undefined) return;
    load(first).then(
      (d) => changes.current === before && setDispute(d),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoRun(first).then(
      (r) => changes.current === before && setDemoRun(r),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoUpload(first).then(
      (u) => {
        if (changes.current !== before) return;
        setUploaded(u.documents);
        setDeletionLog(u.deletionLog);
        setUploadStatus({ uploads: u.uploads, notice: u.notice, privilegeWarning: u.privilegeWarning });
      },
      () => undefined,
    );
  }, []);

  // The address names the dispute shown, so that a reload shows it again.
  useEffect(() => {
    if (id !== undefined && location.hash !== `#${id}`) history.replaceState(null, "", `#${id}`);
  }, [id]);

  // While an event is on its way, the events are not offered and another click does nothing; New dispute stays offered.
  const pending = useRef(false);
  const run = async (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    changes.current += 1;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const open = () =>
    run(async () => {
      const made = await create();
      setId(made.id);
      setDispute(made.state);
      setDemoRun(undefined);
      setUploaded([]);
      setDeletionLog([]);
    });

  const take = (step: Step) =>
    run(async () => {
      if (id === undefined) return;
      setDispute(await send(id, step.event, step.by));
    });

  // The advocates and the neutral step run as separate requests, one after another, so the page stays free to
  // show each answer as it arrives instead of waiting on one long run. Each step's answer replaces the last.
  const continueDemo = async (forId: string, first: DemoRun) => {
    let currentRun = first;
    setDemoRun(currentRun);
    while (currentRun.stage !== "done") {
      const progress = await stepDemo(forId);
      changes.current += 1;
      currentRun = progress.run;
      setDispute(progress.state);
      setDemoRun(currentRun);
    }
  };

  const openDemoCase = (demo: DemoCase) =>
    run(async () => {
      let targetId = id;
      let targetState = dispute;
      if (targetId === undefined || targetState === undefined || targetState.phase !== "Draft" || demoRun !== undefined) {
        const made = await create();
        targetId = made.id;
        targetState = made.state;
        setId(made.id);
        setDispute(made.state);
        setDemoRun(undefined);
      }
      const started = await startDemo(targetId, demo.id);
      changes.current += 1;
      setDispute(started.state);
      await continueDemo(targetId, started.run);
    });

  const resumeDemo = () =>
    run(async () => {
      if (id === undefined || demoRun === undefined) return;
      await continueDemo(id, demoRun);
    });

  const uploadOwn = () =>
    run(async () => {
      let targetId = id;
      let targetState = dispute;
      if (targetId === undefined || targetState === undefined || targetState.phase !== "Draft" || demoRun !== undefined) {
        const made = await create();
        targetId = made.id;
        targetState = made.state;
        setId(made.id);
        setDispute(made.state);
        setDemoRun(undefined);
      }
      const documents = [];
      for (const file of files) documents.push({ title: file.name, contentBase64: await fileBase64(file) });
      const reply = await uploadDemoDocuments(targetId, uploader, {
        amount: Number(amountText) || 0,
        language,
        noticeAcknowledged: noticeSeen,
        privilegeWarningSeen: privilegeSeen,
        documents,
      });
      setUploaded(reply.documents);
      setDeletionLog(reply.deletionLog);
      setUploadStatus({ uploads: reply.uploads, notice: reply.notice, privilegeWarning: reply.privilegeWarning });
      const started = await startUploadDemo(targetId);
      changes.current += 1;
      setDispute(started.state);
      await continueDemo(targetId, started.run);
    });

  const shownDemo = demoRun === undefined ? undefined : demoCase(demoRun.demoId);
  const isUploadRun = demoRun?.demoId === "upload";
  const shownTitle = shownDemo?.title ?? "Your demo upload (demo)";
  const shownClaimant = shownDemo?.claimant ?? "You (the uploading party, demo)";
  const shownRespondent = shownDemo?.respondent ?? "The other side (demo)";
  const shownEvidence = isUploadRun
    ? uploaded.map((doc) => ({
        id: doc.id,
        owner: doc.owner,
        tier: doc.tier,
        title: doc.title,
        text:
          doc.extraction === "extracted"
            ? doc.translation === undefined
              ? doc.extractedText
              : `${doc.extractedText} [AI translation: ${doc.translation}]`
            : "(text could not be extracted from this scanned or unreadable document)",
      }))
    : (shownDemo?.evidence ?? []);
  const uploadsOn = uploadStatus?.uploads.uploadsOn ?? false;
  const uploadSwitchText =
    uploadStatus === undefined
      ? "Uploads: checking whether uploads are on\u2026"
      : uploadsOn
        ? `Uploads are on for ${uploadStatus.uploads.provider} (data terms confirmed: yes; US-only processing: yes).`
        : `Uploads are off for ${uploadStatus.uploads.provider} (data terms confirmed: ${uploadStatus.uploads.termsConfirmed ? "yes" : "no"}; US-only processing: ${uploadStatus.uploads.usOnly ? "yes" : "no"}). Uploads are refused and nothing is stored until the operator switches them on.`;
  const shownSteps = dispute?.demo === true ? steps.filter((step) => !step.label.startsWith("Sign as")) : steps;
  const claimantChecks = demoRun?.citationLog.filter((check) => check.source === "claimant") ?? [];
  const respondentChecks = demoRun?.citationLog.filter((check) => check.source === "respondent") ?? [];
  const neutralChecks = demoRun?.citationLog.filter((check) => check.source === "neutral") ?? [];
  const failures = demoRun === undefined ? [] : failedChecks(demoRun.citationLog);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Judicalink Settle</h1>
        <button type="button" className="rounded border px-3 py-1" onClick={() => void open()}>
          New dispute
        </button>
      </header>
      {error !== undefined && <p role="alert">{error}</p>}
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <section aria-label="Demo disputes">
          <h2 className="text-lg font-semibold">Try a demo dispute — no sign-up</h2>
          <p>
            Pick a ready-made dispute. An advocate for each side and a neutral step run on recorded model responses, and
            the result is stamped demo, not a proposal: nothing in a demo can bind anyone.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {DEMO_CASES.map((demo) => (
              <article key={demo.id} className="rounded border p-3">
                <h3 className="font-semibold">{demo.title}</h3>
                <p>{demo.blurb}</p>
                <p>
                  Amount in dispute: {money(demo.amount)}
                </p>
                <p>
                  {demo.claimant} <span aria-hidden="true">v.</span> {demo.respondent}
                </p>
                <button
                  type="button"
                  className="mt-2 rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy}
                  onClick={() => void openDemoCase(demo)}
                >
                  Run this demo
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <section aria-label="Upload your own dispute" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Upload your own dispute — demo</h2>
          <p data-testid="upload-switch">{uploadSwitchText}</p>
          <p data-testid="upload-notice">{NOTICE_TEXT}</p>
          <p data-testid="privilege-warning">{PRIVILEGE_WARNING_TEXT}</p>
          <p>
            PDF and common document uploads are stored encrypted, separately for this demo dispute, and deleted automatically within 7 days.
            Documents in other languages are accepted: the AI translates them, and the original stays the authoritative text and is shown as
            such. The run that follows is the same advocate-and-neutral run as a ready-made dispute, stamped demo, not a proposal.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor="upload-amount">
              Amount in dispute
              <input
                id="upload-amount"
                type="number"
                min="0"
                className="ml-2 rounded border px-2 py-1"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </label>
            <label htmlFor="upload-language">
              Document language
              <input
                id="upload-language"
                type="text"
                placeholder="en, Spanish, Portuguese\u2026"
                className="ml-2 rounded border px-2 py-1"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </label>
            <label htmlFor="upload-owner">
              Uploading as
              <select
                id="upload-owner"
                className="ml-2 rounded border px-2 py-1"
                value={uploader}
                onChange={(e) => setUploader(e.target.value === "Respondent" ? "Respondent" : "Claimant")}
              >
                <option value="Claimant">Claimant</option>
                <option value="Respondent">Respondent</option>
              </select>
            </label>
            <label htmlFor="upload-files">
              Contract and documents
              <input
                id="upload-files"
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx"
                className="ml-2"
                onChange={(e) => setFiles([...(e.target.files ?? [])])}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={noticeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setNoticeSeen(!noticeSeen)}
            >
              I have read the notice above
            </button>
            <button
              type="button"
              aria-pressed={privilegeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setPrivilegeSeen(!privilegeSeen)}
            >
              I have read the privilege warning above
            </button>
          </div>
          <button
            type="button"
            className="self-start rounded border px-3 py-1 disabled:opacity-40"
            disabled={busy || !uploadsOn || !noticeSeen || !privilegeSeen || files.length === 0}
            onClick={() => void uploadOwn()}
          >
            Upload and run the demo
          </button>
          {files.length > 0 && (
            <p>
              Selected: {files.map((file) => file.name).join(", ")}
            </p>
          )}
        </section>
      )}
      {dispute === undefined ? (
        <p>Create a dispute to see its state and audit log, or run a demo dispute above.</p>
      ) : (
        <>
          <section aria-label="State">
            <p>
              Dispute <code className="break-all" data-testid="dispute-id">{id}</code>
            </p>
            <p>
              Stage: <strong data-testid="stage">{stage(dispute)}</strong> (phase <code data-testid="phase">{dispute.phase}</code>)
            </p>
            <p>
              Fee per party: {dispute.fee}; proposal version: {dispute.current.version}; signatures: {dispute.signatures.join(", ") || "none"}
            </p>
            {dispute.demo && (
              <p data-testid="demo-stamp">
                <strong>Demo, not a proposal.</strong> Nothing in this demo can bind anyone, and signing is not offered in a demo dispute.
              </p>
            )}
          </section>
          {(dispute.demo || demoRun !== undefined) && (shownDemo !== undefined || isUploadRun) && demoRun !== undefined && (
            <section aria-label="Demo run" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{shownTitle}</h2>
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
                <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void resumeDemo()}>
                  Continue the demo run
                </button>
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
              {demoRun.claimantCase !== undefined && (
                <article>
                  <h3 className="font-semibold">The claimant's case ({shownClaimant})</h3>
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
                <article>
                  <h3 className="font-semibold">The respondent's case ({shownRespondent})</h3>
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
              {demoRun.neutral !== undefined && (
                <article>
                  <h3 className="font-semibold">Neutral step — demo, not a proposal</h3>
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
                </article>
              )}
              {failures.length > 0 && (
                <p data-testid="citation-failures">
                  Checker failures (logged) are unverified, not a pass:{" "}
                  {failures.map((check) => check.citation).join("; ")}
                </p>
              )}
            </section>
          )}
          <section aria-label="Events" className="flex flex-wrap gap-2">
            {shownSteps.map((step) => (
              <button
                key={step.label}
                type="button"
                className="rounded border px-3 py-1 disabled:opacity-40"
                disabled={busy || !enabled(dispute, step.event, step.by)}
                onClick={() => void take(step)}
              >
                {step.label} ({step.by.toLowerCase()})
              </button>
            ))}
          </section>
          <section aria-label="Audit log">
            <h2 className="text-lg font-semibold">Audit log</h2>
            {dispute.log.length === 0 ? (
              <p>Nothing has happened yet.</p>
            ) : (
              <ol className="list-decimal pl-6" data-testid="audit-log">
                {dispute.log.map((entry, index) => (
                  <li key={index}>{describe(entry)}</li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </main>
  );
}
