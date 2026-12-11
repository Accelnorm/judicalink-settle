// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "The audit log is append-only"
import { useEffect, useRef, useState } from "react";
import type { Dispute, Entry } from "../gen/dispute.ts";
import { enabled, isClosed } from "../gen/dispute.ts";
import { create, load, send } from "./api.ts";
import { steps, type Step } from "./lifecycle.ts";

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

/**
 * A dispute's page: create one, then send it the events of the lifecycle; each button is offered exactly when the
 * rules allow its event, and the state and the audit log shown are what the dispute's durable object keeps.
 * @model spec/dispute.md
 */
export function App() {
  const [id, setId] = useState(idFromHash);
  const [dispute, setDispute] = useState<Dispute>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // The dispute the page was opened on, read once. Whatever the page did since wins over this answer when it comes
  // late, so that a slow read never shows an older state than the one the page already has.
  const changes = useRef(0);
  const opened = useRef(id);
  useEffect(() => {
    const first = opened.current;
    if (first === undefined) return;
    const before = changes.current;
    load(first).then(
      (d) => changes.current === before && setDispute(d),
      (e: unknown) => changes.current === before && setError(String(e)),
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
    });

  const take = (step: Step) =>
    run(async () => {
      if (id === undefined) return;
      setDispute(await send(id, step.event, step.by));
    });

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Judicalink Settle</h1>
        <button type="button" className="rounded border px-3 py-1" onClick={() => void open()}>
          New dispute
        </button>
      </header>
      {error !== undefined && <p role="alert">{error}</p>}
      {dispute === undefined ? (
        <p>Create a dispute to see its state and audit log.</p>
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
          </section>
          <section aria-label="Events" className="flex flex-wrap gap-2">
            {steps.map((step) => (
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
