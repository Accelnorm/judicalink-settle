import type { ReactNode } from "react";
import type { AdvocateOutput } from "./model.ts";
import type { ReviewStatusView } from "./api.ts";
import { presentsAsEstablished, type CitationCheck } from "./citations.ts";
import { citationList, money } from "./helpers.tsx";
import { Badge, Eyebrow, PartyDot, type BadgeVariant } from "./components.tsx";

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
