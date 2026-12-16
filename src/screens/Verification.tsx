// spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"; spec/submissions.md, "The merits run takes only tier 1 and advocate output built from tier 1"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/citations.md, "A citation is shown as established law only when the checker verified it"
import type { MouseEvent } from "react";

interface VerificationScreenProps {
  readonly onNavigate: (path: string, basis?: "clause" | "invitation") => void;
}

interface HowStep {
  readonly number: string;
  readonly title: string;
  readonly body: string;
}

interface SafeguardCard {
  readonly title: string;
  readonly points: readonly string[];
  readonly iconPath: string;
}

const HOW_STEPS: readonly HowStep[] = [
  {
    number: "01",
    title: "Written as clear rules",
    body: "Every step of a conference—from privacy to signing and deletion—is written down as a plain, specific rule.",
  },
  {
    number: "02",
    title: "Checked in VibeStack",
    body: "VibeStack tests those rules automatically to make sure key safeguards cannot be skipped or broken.",
  },
  {
    number: "03",
    title: "Built into the software",
    body: "Those checked rules run the platform directly, and every conference keeps a tamper-evident receipt of what happened.",
  },
];

const SAFEGUARD_CARDS: readonly SafeguardCard[] = [
  {
    title: "Equal AI for both sides",
    points: [
      "Both sides get the exact same AI setup and model over the shared file.",
      "Legal citations are checked before they are shown—failed checks never pass.",
      "On disputes over $1M with cross-check on, a large gap between two models goes to a human reviewer.",
    ],
    iconPath: "M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z",
  },
  {
    title: "Strict privacy walls",
    points: [
      "Neither side can ever see the other party's confidential notes.",
      "The core settlement figure rests on the shared file alone.",
      "Private walk-away limits stay secret—parties learn only whether a proposal fits inside both.",
    ],
    iconPath: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  },
  {
    title: "Humans stay in control",
    points: [
      "A settlement binds only when every party signs the exact same version.",
      "When human review is on, a proposal cannot be sent until a licensed neutral approves it.",
      "Demo disputes can never become binding.",
    ],
    iconPath: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  },
  {
    title: "Locked rules & flat fees",
    points: [
      "The Platform Rules version in effect when you file never changes mid-dispute.",
      "Flat fees are set up front and never depend on the settlement outcome.",
      "If the other side chooses not to join, their unpaid share is never a debt.",
    ],
    iconPath: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  },
  {
    title: "Data safety & auto-deletion",
    points: [
      "AI providers run on real disputes only after zero-retention, US-only terms are confirmed.",
      "Dispute files auto-delete 90 days after close unless both sides ask to keep them (7 days for demos).",
      "Activity logs are kept for 7 years without storing any deleted document contents.",
    ],
    iconPath: "M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
  },
  {
    title: "Safe software connections",
    points: [
      "External tools and AI assistants can help prepare a case, not cross human-only lines.",
      "Only a signed-in person can set private limits or sign a binding agreement.",
      "Either side can cleanly close or release a dispute at the deadline or by written notice.",
    ],
    iconPath: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  },
];

const BUILT_IN_TODAY: readonly string[] = [
  "Who can see which documents, and when files are deleted.",
  "Equal AI setup for both sides and checked legal citations.",
  "Mutual signing, human review gates, locked rules, and flat fees.",
];

const OUTSIDE_VERIFICATION: readonly string[] = [
  "The quality of the AI's reasoning—addressed through equal advocacy, citation checks, and human neutral review.",
  "Independent proof of third-party AI servers—planned next via verifiable execution proofs.",
  "Legal advice—your own lawyer should always review any proposal or contract clause before signing.",
];

function CardIcon({ d }: { readonly d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function VerificationScreen({ onNavigate }: VerificationScreenProps) {
  const go = (path: string, basis?: "clause" | "invitation") => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path, basis);
  };

  const containerClass = "mx-auto w-full max-w-wrap px-page-x max-md:px-4";

  return (
    <div className="flex w-full flex-col">
      <section aria-label="Formal verification overview" className="on-dark relative overflow-hidden bg-ink text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 70% at 80% 15%, rgba(61, 108, 224, 0.22) 0%, rgba(19, 25, 39, 0) 70%), radial-gradient(45% 55% at 15% 85%, rgba(27, 127, 75, 0.14) 0%, rgba(19, 25, 39, 0) 70%)",
          }}
        />
        <div className={`${containerClass} relative py-14 sm:py-18`}>
          <div className="flex max-w-[720px] flex-col gap-5">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[12px] font-medium text-soft">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ok" />
            Verified with VibeStack
          </span>

          <h1 className="font-display text-[36px] leading-[1.05] font-normal tracking-[-0.02em] text-white sm:text-[50px]">
            Fair process rules built into the software, not just fine print.
          </h1>

          <p className="max-w-[620px] text-[16px] leading-[1.6] text-soft sm:text-[17.5px]">
            Most platforms promise fair handling in a Terms of Service document and ask you to take their word for it. Judicalink Settle
            checks its core rules in <strong className="font-semibold text-white">VibeStack</strong> and enforces them directly in how the
            platform runs.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="/walkthrough"
              onClick={go("/walkthrough")}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-white px-5 py-2.5 text-[14px] font-semibold text-ink no-underline transition-colors hover:bg-paper"
            >
              <span>See the walkthrough</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </a>
            <a
              href="/rules"
              onClick={go("/rules")}
              className="inline-flex min-h-11 items-center justify-center rounded-btn border border-white/20 bg-white/5 px-5 py-2.5 text-[14px] font-semibold text-white no-underline transition-colors hover:bg-white/10"
            >
              Read Platform Rules
            </a>
          </div>
          </div>
        </div>
      </section>

      <section aria-label="How VibeStack works" className="border-b border-line bg-white py-12 sm:py-16">
        <div className={`${containerClass} flex flex-col gap-8`}>
          <div className="flex max-w-[640px] flex-col gap-2">
            <span className="text-eyebrow font-semibold uppercase tracking-[0.08em] text-claimant">How it works</span>
            <h2 className="font-display text-[30px] leading-[1.1] font-normal tracking-[-0.015em] text-ink sm:text-[38px]">
              Checked before it ever runs on your dispute
            </h2>
          </div>

          <ol className="grid gap-5 md:grid-cols-3">
            {HOW_STEPS.map((step) => (
              <li key={step.number} className="flex flex-col gap-2.5 rounded-card border border-line bg-paper/60 p-5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-2 bg-white font-mono text-[12px] font-semibold text-claimant">
                  {step.number}
                </span>
                <h3 className="text-[16px] font-semibold text-ink">{step.title}</h3>
                <p className="text-[14px] leading-relaxed text-ink-2">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-label="Verified process rules" className="border-b border-line bg-paper py-12 sm:py-16">
        <div className={`${containerClass} flex flex-col gap-8`}>
          <div className="flex max-w-[660px] flex-col gap-2">
            <span className="text-eyebrow font-semibold uppercase tracking-[0.08em] text-claimant">What is enforced</span>
            <h2 className="font-display text-[30px] leading-[1.1] font-normal tracking-[-0.015em] text-ink sm:text-[38px]">
              Six rules the platform cannot break
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {SAFEGUARD_CARDS.map((card) => (
              <article key={card.title} className="flex flex-col gap-4 rounded-card border border-line bg-white p-6 shadow-xs">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-claimant-tint text-claimant">
                    <CardIcon d={card.iconPath} />
                  </span>
                  <h3 className="text-[16px] font-semibold leading-snug text-ink">{card.title}</h3>
                </div>
                <ul className="flex flex-col gap-2.5 text-[13.5px] leading-relaxed text-ink-2">
                  {card.points.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-0.5 shrink-0 font-semibold text-ok">
                        {"\u2713"}
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Scope of verification" className="on-dark bg-ink py-12 text-white sm:py-16">
        <div className={`${containerClass} flex flex-col gap-8`}>
          <div className="flex max-w-[640px] flex-col gap-2">
            <span className="text-eyebrow font-semibold uppercase tracking-[0.08em] text-claimant-hi">Clear boundaries</span>
            <h2 className="font-display text-[30px] leading-[1.1] font-normal tracking-[-0.015em] text-white sm:text-[38px]">
              What verification covers—and what it doesn&apos;t
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <article className="flex flex-col gap-3.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ok text-[12px] font-bold text-white">
                  {"\u2713"}
                </span>
                <h3 className="text-[16px] font-semibold text-white">Checked by software today</h3>
              </div>
              <ul className="flex flex-col gap-2.5 text-[14px] leading-relaxed text-soft">
                {BUILT_IN_TODAY.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span aria-hidden="true" className="mt-0.5 shrink-0 text-[#8ee3b3]">
                      {"\u2022"}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="flex flex-col gap-3.5 rounded-card border border-night-line bg-night-2/85 p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-[12px] font-bold text-white">
                  i
                </span>
                <h3 className="text-[16px] font-semibold text-white">Outside software verification</h3>
              </div>
              <ul className="flex flex-col gap-2.5 text-[14px] leading-relaxed text-soft">
                {OUTSIDE_VERIFICATION.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span aria-hidden="true" className="mt-0.5 shrink-0 text-faint">
                      {"\u2022"}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section aria-label="Next steps" className="border-t border-line bg-white py-12 sm:py-16">
        <div className={`${containerClass}`}>
          <div className="on-dark relative overflow-hidden rounded-[20px] bg-ink px-6 py-10 text-white shadow-xl sm:px-10 sm:py-12">
            <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex max-w-[540px] flex-col gap-2">
                <h2 className="font-display text-[28px] leading-[1.1] font-normal tracking-[-0.015em] text-white sm:text-[36px]">
                  See the verified process in action
                </h2>
                <p className="text-[14.5px] leading-relaxed text-soft">
                  Try the guided walkthrough, inspect the Platform Rules, or start a settlement conference.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="/file"
                  onClick={go("/file")}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-white px-5 py-2.5 text-[14px] font-semibold text-ink no-underline transition-colors hover:bg-paper"
                >
                  <span>Settle with AI</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </a>
                <a
                  href="/walkthrough"
                  onClick={go("/walkthrough")}
                  className="inline-flex min-h-11 items-center justify-center rounded-btn border border-white/20 bg-white/5 px-5 py-2.5 text-[14px] font-semibold text-white no-underline transition-colors hover:bg-white/10"
                >
                  Walkthrough
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
