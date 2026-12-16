// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"; spec/dispute.md, "A non-participation proposal carries its label and binds nobody in Mode B"; spec/submissions.md, "Story: Submit material in three tiers"; spec/models.md, "Story: Both sides get the same advocate"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Story: Human review before delivery"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"; spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "A demo dispute never reaches a signing or binding state"; spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed here"; spec/clause.md, "Story: Tick the options of a clause"
import type { MouseEvent, ReactNode } from "react";
import type { ScreenContext } from "../appContext.ts";
import { Badge, Eyebrow, Section, panel } from "../components.tsx";

const secondaryLink =
  "inline-flex min-h-11 items-center justify-center rounded-btn border border-line-2 bg-white px-4 py-2.5 text-[14px] font-semibold text-ink no-underline hover:bg-paper";

type FlowStep = {
  readonly label: string;
  readonly sub: string;
  readonly icon: ReactNode;
  readonly tone?: "neutral" | "muted" | "claimant" | "ok";
};

function StepIcon({ d }: { readonly d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function SymmetricSidesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="7" cy="12" r="4" className="fill-claimant-hi stroke-claimant" strokeWidth="1.5" />
      <circle cx="17" cy="12" r="4" className="fill-respondent-bg stroke-respondent" strokeWidth="1.5" />
      <path d="M11 12h2" className="stroke-ink-2" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function FlowDiagram({ steps, variant }: { readonly steps: readonly FlowStep[]; readonly variant: "before" | "after" }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-1.5" role="list">
      {steps.map((step, index) => {
        const boxTone =
          variant === "before"
            ? "border-line bg-white/80 text-ink-2"
            : step.tone === "ok"
              ? "border-ok/30 bg-ok-bg/70 text-ok"
              : step.tone === "claimant"
                ? "border-claimant/25 bg-claimant-bg/70 text-claimant"
                : "border-line-2 bg-white text-ink";
        return (
          <div key={step.label} role="listitem" className="relative flex items-stretch">
            <div className={`flex w-full flex-col gap-1.5 rounded-xl border px-2.5 py-2.5 ${boxTone}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/90 text-current shadow-xs">
                  {step.icon}
                </span>
                {index < steps.length - 1 && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="hidden shrink-0 text-faint sm:block"
                  >
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                )}
              </div>
              <div className="text-[12px] leading-tight font-semibold text-ink">{step.label}</div>
              <div className="text-[11px] leading-snug text-muted">{step.sub}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ComparisonCard({
  eyebrow,
  heading,
  beforeTitle,
  beforeNote,
  beforeSteps,
  afterTitle,
  afterNote,
  afterSteps,
}: {
  readonly eyebrow: string;
  readonly heading: string;
  readonly beforeTitle: string;
  readonly beforeNote: string;
  readonly beforeSteps: readonly FlowStep[];
  readonly afterTitle: string;
  readonly afterNote: string;
  readonly afterSteps: readonly FlowStep[];
}) {
  return (
    <article className="flex flex-col gap-3.5 rounded-card border border-line bg-paper/70 p-4 sm:p-5">
      <div className="flex flex-col gap-0.5">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="font-display text-[24px] leading-tight font-normal tracking-[-0.01em] text-ink sm:text-[26px]">{heading}</h2>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-paper p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
            Before
          </Badge>
          <h3 className="text-[14px] font-semibold text-ink-2">{beforeTitle}</h3>
        </div>
        <FlowDiagram steps={beforeSteps} variant="before" />
        <p className="text-[13px] leading-snug text-muted">{beforeNote}</p>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-claimant/25 bg-white p-3.5 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ok" className="px-2.5 py-0.5 text-[11px] uppercase tracking-[0.06em]">
            After
          </Badge>
          <h3 className="text-[14px] font-semibold text-ink">{afterTitle}</h3>
        </div>
        <FlowDiagram steps={afterSteps} variant="after" />
        <p className="text-[13px] leading-snug text-ink-2">{afterNote}</p>
      </div>
    </article>
  );
}

const PRE_LIT_BEFORE: readonly FlowStep[] = [
  {
    label: "Demand notice",
    sub: "Dispute letter sent",
    icon: <StepIcon d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />,
  },
  {
    label: "Calendar tag",
    sub: "Weeks to schedule",
    icon: <StepIcon d="M8 2v4M16 2v4M3 10h18M5 6h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />,
  },
  {
    label: "Ad-hoc call",
    sub: "Positional sparring",
    icon: <StepIcon d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  },
  {
    label: "Impasse",
    sub: "Arbitration or suit",
    icon: <StepIcon d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.93 4.93l14.14 14.14" />,
  },
];

const PRE_LIT_AFTER: readonly FlowStep[] = [
  {
    label: "Clause trigger",
    sub: "Start & notify online",
    icon: <StepIcon d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />,
  },
  {
    label: "Both records",
    sub: "Shared + confidential",
    icon: <SymmetricSidesIcon />,
    tone: "claimant",
  },
  {
    label: "AI conference",
    sub: "Equal advocates + neutral",
    icon: <StepIcon d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />,
    tone: "claimant",
  },
  {
    label: "Sign or release",
    sub: "Reasoned proposal",
    icon: <StepIcon d="M20 6L9 17l-5-5" />,
    tone: "ok",
  },
];

const FILED_BEFORE: readonly FlowStep[] = [
  {
    label: "Active docket",
    sub: "Discovery fees mount",
    icon: <StepIcon d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z" />,
  },
  {
    label: "Wait for MSC",
    sub: "Months for court date",
    icon: <StepIcon d="M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z" />,
  },
  {
    label: "Full-day session",
    sub: "Slow shuttle caucus",
    icon: <StepIcon d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  },
  {
    label: "Back to court",
    sub: "Positions hardened",
    icon: <StepIcon d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />,
  },
];

const FILED_AFTER: readonly FlowStep[] = [
  {
    label: "Refer to us",
    sub: "Stipulate or order",
    icon: <StepIcon d="M5 12h14M13 5l7 7-7 7" />,
  },
  {
    label: "Upload file",
    sub: "Pleadings + private limits",
    icon: <SymmetricSidesIcon />,
    tone: "claimant",
  },
  {
    label: "AI Settlement",
    sub: "Symmetric brief + draft",
    icon: <StepIcon d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />,
    tone: "claimant",
  },
  {
    label: "Stipulate & close",
    sub: "Binds only if both sign",
    icon: <StepIcon d="M20 6L9 17l-5-5" />,
    tone: "ok",
  },
];

export function HomeScreen({ context }: { readonly context: ScreenContext }) {
  const { navigate, setFilingBasis } = context;
  const go =
    (path: string, basis?: "clause" | "invitation") =>
    (event: MouseEvent<HTMLAnchorElement>): void => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (basis !== undefined) setFilingBasis(basis);
      navigate(path);
    };
  return (
    <>
      <section aria-label="Home" className={panel}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
            <div className="flex flex-col gap-1.5">
              <Eyebrow>Judicalink Settle · For legal counsel &amp; neutrals</Eyebrow>
              <h1 className="font-display text-[38px] leading-[1.05] font-normal tracking-[-0.01em] sm:text-[48px]">
                AI Settlement Conferences
              </h1>
              <p className="max-w-[700px] text-[16px] leading-relaxed text-ink-2">
                An automated settlement conference for commercial disputes—replacing informal pre-litigation meetings or running a
                settlement conference for a live case. Both sides receive identical AI advocacy before a neutral proposal is drafted.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 lg:shrink-0">
              <a href="/walkthrough" onClick={go("/walkthrough")} className={secondaryLink}>
                Interactive walkthrough
              </a>
              <a href="/clause" onClick={go("/clause")} className={secondaryLink}>
                Build a contract clause
              </a>
            </div>
          </div>

          <div
            aria-label="Settle with AI"
            className="on-dark flex flex-col gap-3 rounded-card bg-ink p-4 text-white sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div className="flex flex-col gap-0.5 sm:max-w-[220px]">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-soft">Get started</span>
              <span className="font-display text-[26px] leading-none font-normal text-white">Settle with AI</span>
            </div>
            <div className="grid flex-1 gap-2.5 sm:grid-cols-2">
              <a
                href="/file"
                onClick={go("/file", "clause")}
                className="group flex items-center justify-between gap-3 rounded-btn border border-night-line bg-night-2 px-4 py-3 text-left text-white no-underline transition-colors hover:border-soft hover:bg-[#242942]"
              >
                <span className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold text-white">Pre-litigation process</span>
                  <span className="text-[12px] text-soft">Replace an informal dispute resolution conference</span>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-soft group-hover:text-white">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </a>
              <a
                href="/file"
                onClick={go("/file", "invitation")}
                className="group flex items-center justify-between gap-3 rounded-btn border border-night-line bg-night-2 px-4 py-3 text-left text-white no-underline transition-colors hover:border-soft hover:bg-[#242942]"
              >
                <span className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold text-white">Settlement conference for a live case</span>
                  <span className="text-[12px] text-soft">Refer a pending court or arbitration case to us</span>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-soft group-hover:text-white">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        <div className="grid gap-4 pt-1 lg:grid-cols-2">
          <ComparisonCard
            eyebrow="Pre-litigation"
            heading="Informal Dispute Resolution vs. AI Settlement"
            beforeTitle="Informal Dispute Resolution Conference"
            beforeSteps={PRE_LIT_BEFORE}
            beforeNote="Manual meet-and-confer clauses stall on scheduling and positional posturing with no neutral evaluation."
            afterTitle="AI Settlement Conference"
            afterSteps={PRE_LIT_AFTER}
            afterNote="Automates the pre-litigation step on a fixed clock: symmetric AI case-building, confidential tiers, and a reasoned proposal."
          />
          <ComparisonCard
            eyebrow="Live cases"
            heading="Settlement Conference vs. Referral to AI Settlement"
            beforeTitle="Traditional Settlement Conference"
            beforeSteps={FILED_BEFORE}
            beforeNote="Court-annexed MSCs and private mediations wait months into discovery and burn full-day counsel fees."
            afterTitle="Referral to AI Settlement"
            afterSteps={FILED_AFTER}
            afterNote="Refer any pending case by stipulation or court order for a fast, confidential proposal—binding only if every party signs."
          />
        </div>
      </section>

      <Section label="How AI settlement works" className={panel} title="How AI settlement works">
        <ol className="flex list-decimal flex-col gap-4 pl-6 text-ink-2 marker:font-semibold marker:text-ink">
          <li>
            <strong className="text-ink">Start pre-litigation or refer a live case.</strong> Begin under a contract clause, or invite opposing
            counsel to an AI settlement conference for a pending case.
          </li>
          <li>
            <strong className="text-ink">Notify, join, and fund.</strong> The other side receives formal notice, acknowledges it, and pays its
            share alongside the initiating party. No AI run starts on a real matter until required shares are paid.
          </li>
          <li>
            <strong className="text-ink">Submit the record in tiers.</strong> Each side uploads shared contracts, pleadings, or exhibits, plus
            optional confidential material and private settlement limits visible only to the neutral step.
          </li>
          <li>
            <strong className="text-ink">Run symmetric AI advocates and the neutral step.</strong> Both sides&apos; cases are built with the same
            advocate process before the neutral step drafts a reasoned settlement proposal.
          </li>
          <li>
            <strong className="text-ink">Human review where required.</strong> When rules require human review, no proposal is delivered until
            a reviewer approves it. For an arbitrator award, the draft waits for the named human arbitrator to adopt it.
          </li>
          <li>
            <strong className="text-ink">Sign to settle, or move on.</strong> A settlement proposal binds only when every party signs the same
            version. At the deadline—or upon written notice of failure—the conference closes and each side is free to proceed in arbitration or
            court.
          </li>
        </ol>
        <p className="text-sm leading-relaxed text-ink-2">
          In a clause matter where the other side does not join after proper notice and the joining deadline, the step can proceed without
          them; any resulting settlement proposal binds nobody.
        </p>
      </Section>

      <Section label="AI transparency and verifiability" className={panel} title="AI transparency &amp; verifiability">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper/70 p-4">
            <h3 className="text-[15px] font-semibold text-ink">Inspectable AI Run Receipts</h3>
            <p className="text-[13px] leading-relaxed text-ink-2">
              Every proposal includes an exportable receipt with the model version, shared-record SHA-256 digests, verbatim merits prompts,
              citation checks, and any leak-check regenerations.
            </p>
          </div>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper/70 p-4">
            <h3 className="text-[15px] font-semibold text-ink">Symmetric AI &amp; checked authorities</h3>
            <p className="text-[13px] leading-relaxed text-ink-2">
              Both sides get the identical advocate prompt over the shared record alone, every legal citation is checked before display, and
              both parties receive the same SHA-256-hashed proposal.
            </p>
          </div>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper/70 p-4">
            <h3 className="text-[15px] font-semibold text-ink">Versioned rules &amp; cryptographic sealing</h3>
            <p className="text-[13px] leading-relaxed text-ink-2">
              <a href="/rules" onClick={go("/rules")} className="font-semibold text-claimant underline underline-offset-2 hover:text-ink">
                Platform Rules
              </a>{" "}
              are permanently versioned with as-of date lookup. Rejected proposals under a cost-penalty clause can be hashed, RFC 3161
              timestamped, and optionally anchored on-chain.
            </p>
          </div>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper/70 p-4">
            <h3 className="text-[15px] font-semibold text-ink">Verified process rules (VibeStack)</h3>
            <p className="text-[13px] leading-relaxed text-ink-2">
              Core safeguards—locked rules and fees, shared-record-only merits, human-only binding signatures, unbypassable review, and
              90-day auto-deletion—are mathematically verified in VibeStack and compiled into the engine.
            </p>
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          <strong className="text-ink">Planned:</strong> published, version-hashed prompt templates and independent cryptographic execution
          proofs (verifiable TLS / confidential-computing attestation) so parties can verify model calls without having to trust our
          servers.
        </p>
      </Section>

      <Section label="What binds, and what does not" className={panel} title="What binds, and what does not">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>
            <strong className="text-ink">Settlement proposal:</strong> binds only when every party signs the same version. One signature alone
            does not bind anyone.
          </li>
          <li>
            <strong className="text-ink">Arbitrator award:</strong> party signatures do not bind it; a named human arbitrator reviews, adopts,
            and signs the award as their own.
          </li>
          <li>
            <strong className="text-ink">Demo:</strong> never binds anyone.
          </li>
        </ul>
      </Section>

      <Section label="Who this is for" className={panel} title="Who this is for">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>Transactional counsel drafting contracts or term sheets who want an automated pre-litigation settlement conference.</li>
          <li>Litigators, in-house counsel, and parties resolving an active dispute before filing or by referral from a live case.</li>
        </ul>
        <p className="text-sm leading-relaxed text-ink-2">Available for eligible commercial and investment disputes between US parties.</p>
      </Section>

      <Section label="What this is not" className={panel} title="What this is not">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>Judicalink Settle is not legal advice, and it does not represent either side.</li>
          <li>The clause wording offered here is a draft until a lawyer approves it.</li>
        </ul>
      </Section>
    </>
  );
}
