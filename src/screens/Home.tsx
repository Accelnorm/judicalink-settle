// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"; spec/dispute.md, "A non-participation proposal carries its label and binds nobody in Mode B"; spec/submissions.md, "Story: Submit material in three tiers"; spec/models.md, "Story: Both sides get the same advocate"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Story: Human review before delivery"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"; spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "A demo dispute never reaches a signing or binding state"; spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed here"; spec/clause.md, "Story: Tick the options of a clause"
import type { MouseEvent, ReactNode } from "react";
import type { ScreenContext } from "../appContext.ts";
import { Badge, Eyebrow } from "../components.tsx";

const containerClass = "mx-auto w-full max-w-wrap px-page-x max-md:px-4";

type FlowStep = {
  readonly label: string;
  readonly sub: string;
  readonly icon: ReactNode;
  readonly tone?: "neutral" | "muted" | "claimant" | "ok";
};

function StepIcon({ d, size = 18 }: { readonly d: string; readonly size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function ArrowRightIcon({ className = "shrink-0" }: { readonly className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12h14M13 5l7 7-7 7" />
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
  ctaLabel,
  ctaHref,
  onCtaClick,
}: {
  readonly eyebrow: string;
  readonly heading: string;
  readonly beforeTitle: string;
  readonly beforeNote: string;
  readonly beforeSteps: readonly FlowStep[];
  readonly afterTitle: string;
  readonly afterNote: string;
  readonly afterSteps: readonly FlowStep[];
  readonly ctaLabel: string;
  readonly ctaHref: string;
  readonly onCtaClick: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <article className="flex flex-col justify-between gap-5 rounded-card border border-line bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h3 className="font-display text-[26px] leading-tight font-normal tracking-[-0.01em] text-ink sm:text-[30px]">{heading}</h3>
        </div>

        <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-paper p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
              Before
            </Badge>
            <h4 className="text-[14px] font-semibold text-ink-2">{beforeTitle}</h4>
          </div>
          <FlowDiagram steps={beforeSteps} variant="before" />
          <p className="text-[13px] leading-snug text-muted">{beforeNote}</p>
        </div>

        <div className="flex flex-col gap-2.5 rounded-xl border border-claimant/25 bg-white p-3.5 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="ok" className="px-2.5 py-0.5 text-[11px] uppercase tracking-[0.06em]">
              After
            </Badge>
            <h4 className="text-[14px] font-semibold text-ink">{afterTitle}</h4>
          </div>
          <FlowDiagram steps={afterSteps} variant="after" />
          <p className="text-[13px] leading-snug text-ink-2">{afterNote}</p>
        </div>
      </div>

      <div className="border-t border-line pt-4">
        <a
          href={ctaHref}
          onClick={onCtaClick}
          className="group inline-flex items-center gap-2 text-sm font-semibold text-claimant no-underline hover:text-ink"
        >
          <span>{ctaLabel}</span>
          <ArrowRightIcon className="shrink-0 transition-transform group-hover:translate-x-0.5" />
        </a>
      </div>
    </article>
  );
}

function HeroPreviewCard() {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-[28px] bg-radial from-claimant/25 via-claimant/5 to-transparent blur-2xl"
      />
      <div className="relative overflow-hidden rounded-[20px] border border-night-line bg-night-2/95 p-5 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-claimant/20 text-claimant-hi">
              <StepIcon size={15} d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />
            </span>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-claimant-hi">AI Run Receipt</div>
              <div className="text-[12px] text-soft">Symmetric conference · Tamper-evident receipt</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-ok/15 px-2.5 py-1 text-[11px] font-semibold text-[#8ee3b3]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#4ade80]" />
            Verified run
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-white/12 bg-ink/80 p-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-claimant-hi" />
              <span className="text-[12px] font-semibold text-white">Claimant Advocate AI</span>
            </div>
            <span aria-hidden="true" className="text-[11px] text-faint">↔</span>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-respondent" />
              <span className="text-[12px] font-semibold text-white">Respondent Advocate AI</span>
            </div>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-soft">
            Identical merits prompt over the shared record. Private limits stay sealed from opposing counsel.
          </p>
        </div>

        <div className="my-3 flex items-center justify-center gap-2 text-[11px] font-medium text-faint">
          <span aria-hidden="true" className="h-px flex-1 bg-white/10" />
          <span>Neutral Evaluation Step</span>
          <span aria-hidden="true" className="h-px flex-1 bg-white/10" />
        </div>

        <div className="rounded-xl border border-ok/30 bg-[#0d1f18] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ok text-[11px] text-white">{"\u2713"}</span>
              Reasoned Settlement Proposal
            </div>
            <span className="text-[11px] font-medium text-[#8ee3b3]">Ready for counsel</span>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-[11px]">
            <div>
              <dt className="text-faint">Citations</dt>
              <dd className="mt-0.5 font-semibold text-white">Checked</dd>
            </div>
            <div>
              <dt className="text-faint">Confidentiality</dt>
              <dd className="mt-0.5 font-semibold text-white">Leak-checked</dd>
            </div>
            <div>
              <dt className="text-faint">Binding rule</dt>
              <dd className="mt-0.5 font-semibold text-white">Both must sign</dd>
            </div>
          </dl>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-faint">
          <span>Model version &amp; prompt records exportable</span>
          <span className="font-medium text-soft">Tamper-evident seal</span>
        </div>
      </div>
    </div>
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

const PILLARS = [
  {
    title: "Symmetric AI Advocacy",
    body: "Both sides receive the identical AI advocate process over the shared record before any neutral proposal is drafted.",
  },
  {
    title: "Three-Tier Confidentiality",
    body: "Shared exhibits, confidential memos, and private settlement limits remain strictly partitioned.",
  },
  {
    title: "Inspectable Run Receipts",
    body: "Every proposal exports model versions, tamper-evident record digests, verbatim prompts, and checked citations.",
  },
  {
    title: "Human-Only Binding",
    body: "Proposals bind only when every party signs the same version. Arbitrator awards require human adoption.",
  },
] as const;

const PROCESS_STEPS = [
  {
    number: "01",
    title: "Start pre-litigation or refer a live case",
    body: "Begin under a contract clause, or invite opposing counsel to an AI settlement conference for a pending court or arbitration matter.",
  },
  {
    number: "02",
    title: "Notify, join, and fund",
    body: "The other side receives formal notice, acknowledges it, and pays its share alongside the initiating party. No AI run starts on a real matter until required shares are paid.",
  },
  {
    number: "03",
    title: "Submit the record in three tiers",
    body: "Each side uploads shared contracts, pleadings, or exhibits, plus optional confidential material and private settlement limits visible only to the neutral step.",
  },
  {
    number: "04",
    title: "Run symmetric advocates and the neutral step",
    body: "Both sides' cases are built with the exact same advocate process over the shared record before the neutral step drafts a reasoned settlement proposal.",
  },
  {
    number: "05",
    title: "Human review where required",
    body: "When rules require human review, no proposal is delivered until a reviewer approves it. For an arbitrator award, the draft waits for the named human arbitrator to adopt it.",
  },
  {
    number: "06",
    title: "Sign to settle, or move on",
    body: "A settlement proposal binds only when every party signs the same version. At the deadline—or upon written notice of failure—the conference closes and each side is free to proceed.",
  },
] as const;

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
    <div className="flex flex-col">
      <section aria-label="Home" className="on-dark relative overflow-hidden bg-ink text-white">
        <div className={`${containerClass} py-14 sm:py-20 lg:py-24`}>
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            <div className="flex flex-col gap-6 lg:col-span-6">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[12px] font-medium text-soft">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-claimant-hi" />
                <span>AI Settlement Conferences · For legal counsel &amp; neutrals</span>
              </div>

              <h1 className="font-display text-[44px] leading-[1.02] font-normal tracking-[-0.02em] text-white sm:text-[56px] lg:text-[64px]">
                Fair settlements, before court costs mount.
              </h1>

              <p className="max-w-[560px] text-[17px] leading-[1.6] text-soft">
                An automated settlement conference for commercial disputes—replacing informal pre-litigation meetings or running a
                confidential conference for a live case. Both sides receive identical AI advocacy before a neutral proposal is drafted.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="/file"
                  onClick={go("/file")}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-btn bg-white px-6 py-3 text-[15px] font-semibold text-ink no-underline transition-colors hover:bg-paper"
                >
                  <span>Settle with AI</span>
                  <ArrowRightIcon />
                </a>
                <a
                  href="/walkthrough"
                  onClick={go("/walkthrough")}
                  className="inline-flex min-h-12 items-center justify-center rounded-btn border border-night-line bg-night-2 px-5 py-3 text-[15px] font-semibold text-white no-underline transition-colors hover:border-soft hover:bg-[#242942]"
                >
                  Interactive walkthrough
                </a>
                <a
                  href="/clause"
                  onClick={go("/clause")}
                  className="inline-flex min-h-11 items-center gap-1.5 px-2 text-[14px] font-semibold text-claimant-hi no-underline hover:text-white"
                >
                  <span>Build a contract clause</span>
                  <ArrowRightIcon />
                </a>
              </div>

              <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-[13px] text-soft">
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-[#4ade80]">{"\u2713"}</span>
                  Symmetric AI advocates
                </li>
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-[#4ade80]">{"\u2713"}</span>
                  Human-only binding signatures
                </li>
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-[#4ade80]">{"\u2713"}</span>
                  Verifiable run receipts
                </li>
              </ul>
            </div>

            <div className="lg:col-span-6">
              <HeroPreviewCard />
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Core safeguards" className="border-b border-line bg-white">
        <div className={`${containerClass} py-10 sm:py-12`}>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="flex flex-col gap-1.5 lg:border-l lg:border-line lg:pl-6 lg:first:border-l-0 lg:first:pl-0">
                <h2 className="text-[15px] font-semibold text-ink">{pillar.title}</h2>
                <p className="text-[13.5px] leading-relaxed text-muted">{pillar.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Use cases" className="bg-paper py-16 sm:py-20">
        <div className={`${containerClass} flex flex-col gap-10`}>
          <div className="flex flex-col gap-2.5 max-w-[680px]">
            <Eyebrow>Two ways to use Judicalink Settle</Eyebrow>
            <h2 className="font-display text-[34px] leading-[1.08] font-normal tracking-[-0.015em] text-ink sm:text-[44px]">
              Built for pre-litigation clauses and active dockets
            </h2>
            <p className="text-[16px] leading-relaxed text-ink-2">
              Use Judicalink Settle as the first line of defense in commercial contracts, or refer an already-filed matter for a fast,
              confidential evaluation.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ComparisonCard
              eyebrow="Pre-litigation"
              heading="Informal Dispute Resolution vs. AI Settlement"
              beforeTitle="Informal Dispute Resolution Conference"
              beforeSteps={PRE_LIT_BEFORE}
              beforeNote="Manual meet-and-confer clauses stall on scheduling and positional posturing with no neutral evaluation."
              afterTitle="AI Settlement Conference"
              afterSteps={PRE_LIT_AFTER}
              afterNote="Automates the pre-litigation step on a fixed clock: symmetric AI case-building, confidential tiers, and a reasoned proposal."
              ctaLabel="Start a pre-litigation process"
              ctaHref="/file"
              onCtaClick={go("/file", "clause")}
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
              ctaLabel="Refer a live case"
              ctaHref="/file"
              onCtaClick={go("/file", "invitation")}
            />
          </div>
        </div>
      </section>

      <section aria-label="How AI settlement works" className="border-y border-line bg-white py-16 sm:py-20">
        <div className={`${containerClass} flex flex-col gap-10`}>
          <div className="flex flex-col gap-2.5 max-w-[680px]">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="font-display text-[34px] leading-[1.08] font-normal tracking-[-0.015em] text-ink sm:text-[44px]">
              Six structured steps from notice to signature
            </h2>
            <p className="text-[16px] leading-relaxed text-ink-2">
              Every conference runs on clear procedural rules, transparent funding gates, and a fixed deadline—so neither side gets stuck in
              endless limbo.
            </p>
          </div>

          <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {PROCESS_STEPS.map((step) => (
              <li key={step.number} className="flex flex-col gap-3 rounded-card border border-line bg-paper/60 p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-2 bg-white font-mono text-[13px] font-semibold text-claimant">
                  {step.number}
                </span>
                <h3 className="text-[16px] font-semibold leading-snug text-ink">{step.title}</h3>
                <p className="text-[14px] leading-relaxed text-ink-2">{step.body}</p>
              </li>
            ))}
          </ol>

          <p className="rounded-xl border border-line bg-paper px-5 py-4 text-[13.5px] leading-relaxed text-ink-2">
            <strong className="text-ink">Non-participation under a clause:</strong> In a clause matter where the other side does not join
            after proper notice and the joining deadline, the step can proceed without them; any resulting settlement proposal binds nobody.
          </p>
        </div>
      </section>

      <section aria-label="AI transparency and verifiability" className="on-dark bg-ink py-16 text-white sm:py-20">
        <div className={`${containerClass} flex flex-col gap-10`}>
          <div className="flex flex-col gap-2.5 max-w-[700px]">
            <span className="text-eyebrow font-semibold uppercase tracking-[0.08em] text-claimant-hi">
              AI transparency &amp; verifiability
            </span>
            <h2 className="font-display text-[34px] leading-[1.08] font-normal tracking-[-0.015em] text-white sm:text-[44px]">
              Every run is inspectable, hashed, and formally verified
            </h2>
            <p className="text-[16px] leading-relaxed text-soft">
              Counsel should never have to take an AI process on faith. Judicalink Settle records cryptographic proof of what ran, on which
              record, and under which version of the rules.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <article className="flex flex-col gap-2.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-claimant/20 text-claimant-hi">
                <StepIcon d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />
              </span>
              <h3 className="text-[16px] font-semibold text-white">Inspectable AI Run Receipts</h3>
              <p className="text-[14px] leading-relaxed text-soft">
                Every proposal includes an exportable receipt with the model version, tamper-evident record digests, verbatim merits
                prompts, citation checks, and any leak-check regenerations.
              </p>
            </article>

            <article className="flex flex-col gap-2.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-claimant/20 text-claimant-hi">
                <StepIcon d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />
              </span>
              <h3 className="text-[16px] font-semibold text-white">Symmetric AI &amp; checked authorities</h3>
              <p className="text-[14px] leading-relaxed text-soft">
                Both sides get the identical advocate prompt over the shared record alone, every legal citation is checked before display,
                and both parties receive the exact same sealed proposal.
              </p>
            </article>

            <article className="flex flex-col gap-2.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-claimant/20 text-claimant-hi">
                <StepIcon d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </span>
              <h3 className="text-[16px] font-semibold text-white">Versioned rules &amp; cryptographic sealing</h3>
              <p className="text-[14px] leading-relaxed text-soft">
                <a href="/rules" onClick={go("/rules")} className="font-semibold text-claimant-hi underline underline-offset-2 hover:text-white">
                  Platform Rules
                </a>{" "}
                are permanently versioned with as-of date lookup. Rejected proposals under a cost-penalty clause can be hashed, RFC 3161
                timestamped, and optionally anchored on-chain.
              </p>
            </article>

            <article className="flex flex-col gap-2.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-claimant/20 text-claimant-hi">
                <StepIcon d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </span>
              <h3 className="text-[16px] font-semibold text-white">Verified process rules (VibeStack)</h3>
              <p className="text-[14px] leading-relaxed text-soft">
                Core safeguards—locked rules and fees, shared-record-only merits, human-only binding signatures, unbypassable review, and
                90-day auto-deletion—are mathematically verified in VibeStack and compiled into the engine.{" "}
                <a href="/verification" onClick={go("/verification")} className="font-semibold text-claimant-hi underline underline-offset-2 hover:text-white">
                  See how VibeStack verification works →
                </a>
              </p>
            </article>
          </div>

          <p className="rounded-xl border border-white/10 bg-white/5 px-5 py-4 text-[13px] leading-relaxed text-soft">
            <strong className="text-white">Planned:</strong> published, version-hashed prompt templates and independent cryptographic
            execution proofs (verifiable TLS / confidential-computing attestation) so parties can verify model calls without having to trust
            our servers.
          </p>
        </div>
      </section>

      <section aria-label="Scope and legal clarity" className="bg-paper py-16 sm:py-20">
        <div className={`${containerClass} flex flex-col gap-10`}>
          <div className="flex flex-col gap-2 max-w-[620px]">
            <Eyebrow>Scope &amp; legal clarity</Eyebrow>
            <h2 className="font-display text-[34px] leading-[1.08] font-normal tracking-[-0.015em] text-ink sm:text-[42px]">
              Clear boundaries from day one
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <section aria-label="What binds, and what does not" className="flex flex-col gap-3 rounded-card border border-line bg-white p-6 shadow-card">
              <h3 className="font-display text-[24px] leading-tight font-normal text-ink">What binds, and what does not</h3>
              <ul className="flex list-disc flex-col gap-2.5 pl-5 text-[14px] leading-relaxed text-ink-2">
                <li>
                  <strong className="text-ink">Settlement proposal:</strong> binds only when every party signs the same version. One
                  signature alone does not bind anyone.
                </li>
                <li>
                  <strong className="text-ink">Arbitrator award:</strong> party signatures do not bind it; a named human arbitrator reviews,
                  adopts, and signs the award as their own.
                </li>
                <li>
                  <strong className="text-ink">Demo:</strong> never binds anyone.
                </li>
              </ul>
            </section>

            <section aria-label="Who this is for" className="flex flex-col justify-between gap-4 rounded-card border border-line bg-white p-6 shadow-card">
              <div className="flex flex-col gap-3">
                <h3 className="font-display text-[24px] leading-tight font-normal text-ink">Who this is for</h3>
                <ul className="flex list-disc flex-col gap-2.5 pl-5 text-[14px] leading-relaxed text-ink-2">
                  <li>Transactional counsel drafting contracts or term sheets who want an automated pre-litigation settlement conference.</li>
                  <li>Litigators, in-house counsel, and parties resolving an active dispute before filing or by referral from a live case.</li>
                </ul>
              </div>
              <p className="border-t border-line pt-3 text-[13px] leading-relaxed text-muted">
                Available for eligible commercial and investment disputes between US parties.
              </p>
            </section>

            <section aria-label="What this is not" className="flex flex-col gap-3 rounded-card border border-line bg-white p-6 shadow-card">
              <h3 className="font-display text-[24px] leading-tight font-normal text-ink">What this is not</h3>
              <ul className="flex list-disc flex-col gap-2.5 pl-5 text-[14px] leading-relaxed text-ink-2">
                <li>Judicalink Settle is not legal advice, and it does not represent either side.</li>
                <li>The clause wording offered here is a draft until a lawyer approves it.</li>
              </ul>
            </section>
          </div>
        </div>
      </section>

      <section
        aria-label="Settle with AI"
        className="on-dark relative overflow-hidden border-t border-white/10 bg-linear-to-br from-[#0f1222] via-[#151b38] to-[#1e2759] py-16 text-white sm:py-20"
      >
        <div className={`${containerClass} flex flex-col gap-8`}>
          <div className="flex flex-col gap-3 max-w-[680px]">
            <span className="text-eyebrow font-semibold uppercase tracking-[0.08em] text-claimant-hi">Get started · Settle with AI</span>
            <h2 className="font-display text-[36px] leading-[1.06] font-normal tracking-[-0.015em] text-white sm:text-[48px]">
              Bring AI settlement to your next dispute
            </h2>
            <p className="text-[16px] leading-relaxed text-soft">
              Start an AI settlement conference for a dispute today, or include our contract clause now to prevent costly lawsuits later.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <a
              href="/file"
              onClick={go("/file")}
              className="group flex items-center justify-between gap-4 rounded-card border border-white/15 bg-white/8 p-6 text-left text-white no-underline backdrop-blur-xs transition-all hover:border-white/35 hover:bg-white/12"
            >
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-claimant-hi">Resolve now</span>
                <span className="font-display text-[26px] leading-tight font-normal text-white">Start a dispute</span>
                <span className="text-[14px] leading-relaxed text-soft">
                  Open an AI settlement conference now—under a contract clause or by mutual agreement.
                </span>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-ink transition-transform group-hover:translate-x-1">
                <ArrowRightIcon />
              </span>
            </a>

            <a
              href="/clause"
              onClick={go("/clause")}
              className="group flex items-center justify-between gap-4 rounded-card border border-white/15 bg-white/8 p-6 text-left text-white no-underline backdrop-blur-xs transition-all hover:border-white/35 hover:bg-white/12"
            >
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-claimant-hi">Prevent a lawsuit</span>
                <span className="font-display text-[26px] leading-tight font-normal text-white">
                  Include the clause now
                </span>
                <span className="text-[14px] leading-relaxed text-soft">
                  Add a pre-litigation settlement clause to your contracts so future disputes settle before court costs mount.
                </span>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-ink transition-transform group-hover:translate-x-1">
                <ArrowRightIcon />
              </span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-[14px]">
            <span className="text-faint">Want to explore first?</span>
            <a href="/walkthrough" onClick={go("/walkthrough")} className="font-semibold text-white underline underline-offset-4 hover:text-claimant-hi">
              Interactive walkthrough
            </a>
            <a href="/verification" onClick={go("/verification")} className="font-semibold text-white underline underline-offset-4 hover:text-claimant-hi">
              Formal Verification
            </a>
            <a href="/rules" onClick={go("/rules")} className="font-semibold text-white underline underline-offset-4 hover:text-claimant-hi">
              Read Platform Rules
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
