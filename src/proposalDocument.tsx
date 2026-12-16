import { useEffect, useState, type ReactNode } from "react";
import type { AdvocateOutput } from "./model.ts";
import type { ReviewStatusView } from "./api.ts";
import { presentsAsEstablished, type CitationCheck } from "./citations.ts";
import { citationList, money } from "./helpers.tsx";
import { Badge, Button, Eyebrow, PartyDot, type BadgeVariant } from "./components.tsx";
import { buildAiRunReceipt, type AiRunReceiptData, type BuildReceiptArgs } from "./runReceipt.ts";

export type DocStatus = "draft" | "awaiting human review" | "reviewed" | "released";

export function docStatus(review: ReviewStatusView | undefined, phase?: string): DocStatus {
  if (phase === "Delivered" || phase === "Settled" || phase === "Released") return "released";
  if (phase === "Awarded") return "reviewed";
  if (review === undefined) return "draft";
  if (review.status === "awaiting-review" || review.status === "held-for-reviewer") return "awaiting human review";
  if (review.status === "approved") return "reviewed";
  if (review.status === "delivered-reviewed" || review.status === "delivered-unreviewed") return "released";
  return "draft";
}

const statusVariant: Record<DocStatus, BadgeVariant> = {
  draft: "default",
  "awaiting human review": "warn",
  reviewed: "ok",
  released: "night",
};

export function StatusBadge({ status, version }: { readonly status: DocStatus; readonly version: number }) {
  return (
    <Badge variant={statusVariant[status]} data-testid="proposal-status" className={status === "awaiting human review" ? "px-3 py-1.5 text-[13px]" : ""}>
      <span className="capitalize">{status}</span> · version {version}
    </Badge>
  );
}

export function ProposalDoc({ testId, className = "", children }: { readonly testId?: string; readonly className?: string; readonly children?: ReactNode }) {
  return (
    <article data-testid={testId} className={`proposal-doc flex flex-col gap-7 rounded-card border border-line bg-card p-6 shadow-card sm:p-9 ${className}`.trim()}>
      {children}
    </article>
  );
}

export function DocHeader({ eyebrow, title, children }: { readonly eyebrow: ReactNode; readonly title: ReactNode; readonly children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow>{eyebrow}</Eyebrow>
        {children !== undefined && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
      <h3 className="font-display text-s font-normal tracking-[-0.01em]">{title}</h3>
    </header>
  );
}

export function DocSection({ title, aside, children, testId, className = "" }: { readonly title: ReactNode; readonly aside?: ReactNode; readonly children?: ReactNode; readonly testId?: string; readonly className?: string }) {
  return (
    <section data-testid={testId} className={`flex flex-col gap-4 break-inside-avoid ${className}`.trim()}>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-2">
        <h4 className="font-display text-[26px] leading-tight font-normal">{title}</h4>
        {aside !== undefined && <span className="text-[13px] text-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export function BigNumber({ label, value, testId }: { readonly label: ReactNode; readonly value: number; readonly testId?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] text-muted">{label}</span>
      <strong data-testid={testId} className="font-display text-[64px] leading-[0.95] font-normal tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-[88px]">
        {money(value)}
      </strong>
    </div>
  );
}

export function Figures({ items }: { readonly items: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 rounded-xl border border-line bg-card px-4 py-3.5">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Reasoning({ text, testId }: { readonly text: string; readonly testId?: string }) {
  return (
    <div data-testid={testId} className="flex max-w-[68ch] flex-col gap-3 font-doc text-[17px] leading-[1.7] text-ink-2">
      {text.split("\n").map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  );
}

export function DealTerms({ text, testId }: { readonly text: string; readonly testId?: string }) {
  const terms = text.split("\n").filter((line) => line.trim() !== "");
  return (
    <ol data-testid={testId} className="flex max-w-[68ch] list-decimal flex-col gap-2 pl-7 font-doc text-[17px] leading-[1.7] marker:font-semibold marker:text-muted">
      {terms.map((term, index) => (
        <li key={index} className="pl-1">
          {term}
        </li>
      ))}
    </ol>
  );
}

export function Authorities({ checks, testId }: { readonly checks: readonly CitationCheck[]; readonly testId?: string }) {
  return (
    <div data-testid={testId} className="flex flex-col gap-3">
      {checks.length === 0 ? <p className="text-[15px] text-ink-2">No legal citations were cited.</p> : citationList(checks)}
      {checks.length > 0 &&
        (presentsAsEstablished(checks) ? (
          <p className="text-[13px] text-muted">Every legal citation above was verified, so this proposal presents them as established law.</p>
        ) : (
          <p className="text-[13px] text-muted">Not every legal citation was verified. Unverified citations are flagged above and are not presented as established law.</p>
        ))}
    </div>
  );
}

function SideCase({ party, heading, output, children }: { readonly party: "claimant" | "respondent"; readonly heading: ReactNode; readonly output: AdvocateOutput; readonly children?: ReactNode }) {
  const tone = party === "claimant" ? "border-claimant-hi bg-claimant-bg" : "border-respondent-line bg-respondent-bg";
  const ink = party === "claimant" ? "text-claimant" : "text-[#9c430a]";
  return (
    <article className={`flex flex-col gap-3 rounded-card border p-5 shadow-card break-inside-avoid ${tone}`}>
      <h4 className={`flex items-center gap-2 font-semibold ${ink}`}>
        <PartyDot party={party} /> {heading}
      </h4>
      <p className="font-doc text-[16px] leading-[1.65] text-ink">{output.text}</p>
      <p className="text-[13px] text-ink-2">Cites evidence: {output.evidence.join(", ")}</p>
      {children}
    </article>
  );
}

export function BothSides({
  claimant,
  respondent,
  claimantHeading,
  respondentHeading,
  claimantExtra,
  respondentExtra,
}: {
  readonly claimant: AdvocateOutput | undefined;
  readonly respondent: AdvocateOutput | undefined;
  readonly claimantHeading: ReactNode;
  readonly respondentHeading: ReactNode;
  readonly claimantExtra?: ReactNode;
  readonly respondentExtra?: ReactNode;
}) {
  if (claimant === undefined && respondent === undefined) return null;
  return (
    <DocSection title="Both sides, argued in full" className="proposal-both-sides">
      <div className="grid items-start gap-6 md:grid-cols-2">
        {claimant !== undefined && (
          <SideCase party="claimant" heading={claimantHeading} output={claimant}>
            {claimantExtra}
          </SideCase>
        )}
        {respondent !== undefined && (
          <SideCase party="respondent" heading={respondentHeading} output={respondent}>
            {respondentExtra}
          </SideCase>
        )}
      </div>
    </DocSection>
  );
}

function shortHash(hex: string): string {
  return hex.length > 16 ? `${hex.slice(0, 12)}…${hex.slice(-6)}` : hex;
}

export function AiRunReceipt({ args }: { readonly args: BuildReceiptArgs }) {
  const [receipt, setReceipt] = useState<AiRunReceiptData | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  const key = JSON.stringify({
    mode: args.mode,
    config: args.config,
    sharedDocuments: args.sharedDocuments,
    claimantText: args.claimantCase?.text,
    respondentText: args.respondentCase?.text,
    amountInDispute: args.amountInDispute,
    citations: args.citations.map((c) => `${c.citation}:${c.result}`),
    proposalVersion: args.proposalVersion,
    proposalHash: args.proposalHash,
    regenerated: args.regenerated,
    leakStatus: args.leakStatus,
    crossCheckRan: args.crossCheckRan,
    escalated: args.escalated,
  });

  useEffect(() => {
    let active = true;
    void buildAiRunReceipt(args).then((built) => {
      if (active) setReceipt(built);
    });
    return () => {
      active = false;
    };
  }, [key]);

  const copyJson = async (): Promise<void> => {
    if (receipt === undefined) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(receipt, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const downloadJson = (): void => {
    if (receipt === undefined) return;
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `judicalink-run-receipt-${receipt.mode}${receipt.proposalVersion !== undefined ? `-v${receipt.proposalVersion}` : ""}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const verifiedCount = args.citations.filter((c) => c.result === "Verified").length;
  const retryCount = args.regenerated === true || args.leakStatus === "regenerated-passed" ? 1 : 0;

  return (
    <details
      data-testid="ai-run-receipt"
      className="rounded-xl border border-line bg-paper/70 px-4 py-3 text-[13px] leading-normal text-ink-2"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-semibold text-ink">
        <span className="flex flex-wrap items-center gap-2">
          <span>AI Run Receipt</span>
          <Badge variant="default" className="text-[11px] font-medium">
            {args.config.provider} ({args.config.model})
          </Badge>
          <span className="font-normal text-muted">
            {args.sharedDocuments.length} shared-record input{args.sharedDocuments.length === 1 ? "" : "s"} · {verifiedCount}/{args.citations.length} citations verified
            {retryCount > 0 ? ` · ${retryCount} regeneration` : ""}
          </span>
        </span>
        <span className="text-[12px] font-medium text-claimant">Inspect prompts &amp; hashes ▾</span>
      </summary>

      <div className="mt-4 flex flex-col gap-5 border-t border-line pt-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-[0.06em] text-muted">Model &amp; region</div>
            <div className="mt-0.5 font-semibold text-ink">
              {args.config.provider} · {args.config.model}
            </div>
            <div className="text-[12px] text-muted">
              US-only processing · Data terms {args.config.termsConfirmed ? "confirmed" : "pending confirmation"}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-[0.06em] text-muted">Execution &amp; retries</div>
            <div className="mt-0.5 font-semibold text-ink">
              {retryCount === 0 ? "0 regenerations" : `${retryCount} regeneration`}
            </div>
            <div className="text-[12px] text-muted">
              {receipt?.retries.detail ?? "First candidate passed"}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-[0.06em] text-muted">Citation &amp; symmetry checks</div>
            <div className="mt-0.5 font-semibold text-ink">
              {verifiedCount}/{args.citations.length} verified · {receipt?.symmetricAdvocatePrompts ? "Symmetric prompts" : "Checking…"}
            </div>
            <div className="text-[12px] text-muted">
              {args.crossCheckRan
                ? args.escalated
                  ? "Second-model cross-check ran (escalated)"
                  : "Second-model cross-check ran (aligned)"
                : "Single-model run (cross-check not required)"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h5 className="text-[13px] font-semibold text-ink">Shared-record inputs fed to the merits step</h5>
            <span className="text-[12px] text-muted">Confidential materials &amp; private limits are excluded from merits</span>
          </div>
          {receipt === undefined ? (
            <p className="text-[12px] text-muted">Computing SHA-256 digests…</p>
          ) : receipt.sharedInputs.length === 0 ? (
            <p className="text-[12px] text-muted">No shared-record documents recorded.</p>
          ) : (
            <ul className="flex flex-col gap-1.5" data-testid="receipt-shared-inputs">
              {receipt.sharedInputs.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
                  <span>
                    <strong className="text-ink">Evidence {item.id}</strong> — {item.title}{" "}
                    <span className="text-muted">({item.owner})</span>
                  </span>
                  <code className="text-[11px] text-muted" title={item.sha256}>
                    sha256:{shortHash(item.sha256)}
                  </code>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h5 className="text-[13px] font-semibold text-ink">Verbatim merits prompts</h5>
            <div className="flex flex-wrap items-center gap-2">
              {receipt !== undefined && (
                <a
                  href={receipt.promptSet.path}
                  data-testid="receipt-prompt-set-link"
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] font-medium text-claimant no-underline hover:border-claimant"
                  title={`Prompt template set v${receipt.promptSet.version} · sha256:${receipt.promptSet.sha256}`}
                >
                  <span>Templates v{receipt.promptSet.version}</span>
                  <code className="font-mono text-[10px] text-muted">{shortHash(receipt.promptSet.sha256)}</code>
                </a>
              )}
              {receipt?.symmetricAdvocatePrompts && (
                <Badge variant="ok" className="text-[11px]">
                  Verified symmetric: identical advocate template for both sides
                </Badge>
              )}
            </div>
          </div>
          {receipt === undefined ? (
            <p className="text-[12px] text-muted">Building merits prompts…</p>
          ) : (
            <div className="flex flex-col gap-2" data-testid="receipt-prompts">
              {receipt.prompts.map((entry) => (
                <details key={entry.step} className="rounded-lg border border-line bg-white px-3 py-2">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-medium text-ink">
                    <span>{entry.label}</span>
                    <code className="text-[11px] font-normal text-muted" title={entry.sha256}>
                      sha256:{shortHash(entry.sha256)}
                    </code>
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-paper p-3 font-mono text-[12px] leading-relaxed text-ink-2">
                    {entry.prompt}
                  </pre>
                </details>
              ))}
            </div>
          )}
          {args.mode === "live" && (
            <p className="text-[12px] text-muted">
              Note: The deal-terms step may reference each party&apos;s confidential material, so its prompt is intentionally omitted here to protect confidentiality; its output is checked by the leak check before delivery.
            </p>
          )}
        </div>

        {args.proposalHash !== undefined && (
          <div className="rounded-lg border border-line bg-white px-3 py-2 text-[12px]">
            <span className="font-semibold text-ink">Canonical proposal SHA-256: </span>
            <code className="break-all text-muted">{args.proposalHash}</code>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void copyJson()} disabled={receipt === undefined}>
            {copied ? "Copied receipt JSON" : "Copy receipt JSON"}
          </Button>
          <Button type="button" onClick={downloadJson} disabled={receipt === undefined}>
            Download receipt (.json)
          </Button>
        </div>
      </div>
    </details>
  );
}
