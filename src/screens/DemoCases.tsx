import type { ScreenContext } from "../appContext.ts";
import { Badge, Button, Card, Eyebrow, PartyDot, Section } from "../components.tsx";
import { DEMO_CASES } from "../demo.ts";
import { money } from "../helpers.tsx";

const demoKind: Record<string, string> = {
  safe: "SAFE",
  saas: "SaaS MSA",
  services: "Services",
};

const walkthroughSteps = [
  {
    step: "01 · Shared record",
    text: "Both sides see the exact same contract clauses and evidence — nothing hidden.",
  },
  {
    step: "02 · Two AI advocates",
    text: "Identical advocate setups argue each side in full, with every legal citation verified before display.",
  },
  {
    step: "03 · Neutral proposal",
    text: "A neutral step calculates a reasoned settlement figure with an inspectable SHA-256 run receipt.",
  },
];

export function DemoCasesScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, openDemoCase } = context;
  return (
    <Section label="Sample disputes" id="demo-cases" className="flex flex-col gap-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Eyebrow>Interactive walkthrough · no sign-up</Eyebrow>
              <Badge variant="warn">Sample runs · non-binding</Badge>
            </div>
            <p className="font-display text-[36px] leading-[1.08] sm:text-[42px]">
              Both sides argued in full. <span className="italic text-muted">Then a fair settlement.</span>
            </p>
            <p className="max-w-[700px] text-lede leading-[1.55] text-ink-2">
              Pick a sample dispute to walk through the full advocate-and-neutral pipeline on recorded model responses.
              Nothing in a sample run is legal advice or can bind anyone.
            </p>
          </div>

          <ol
            aria-label="How each sample walkthrough works"
            className="grid gap-4 rounded-card border border-line bg-card p-5 shadow-card sm:grid-cols-3"
          >
            {walkthroughSteps.map((item) => (
              <li key={item.step} className="flex flex-col gap-1">
                <span className="text-xs font-bold tracking-[0.06em] text-claimant uppercase">{item.step}</span>
                <span className="text-sm leading-[1.5] text-ink-2">{item.text}</span>
              </li>
            ))}
          </ol>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {DEMO_CASES.map((demo) => (
              <Card as="article" key={demo.id} className="flex flex-col gap-3 p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Eyebrow>{demoKind[demo.id] ?? "Sample"}</Eyebrow>
                  <span className="text-xs font-semibold text-ink">{money(demo.amount)} in dispute</span>
                </div>
                <h3 className="font-display text-[30px] leading-[1.1]">{demo.title}</h3>
                <p className="text-[15px] leading-[1.55] text-ink-2">{demo.blurb}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-[1.55]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <PartyDot party="claimant" />
                    {demo.claimant}
                  </span>
                  <span aria-hidden="true" className="italic text-muted">v.</span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <PartyDot party="respondent" />
                    {demo.respondent}
                  </span>
                </p>
                <p
                  className={
                    demo.id === "safe"
                      ? "rounded-btn bg-ok-bg px-3 py-1.5 text-xs font-medium text-ok"
                      : "rounded-btn bg-claimant-bg px-3 py-1.5 text-xs font-medium text-claimant"
                  }
                >
                  Watch for: {demo.highlight}
                </p>
                <div className="mt-auto pt-2">
                  <Button variant="primary" disabled={busy} onClick={() => void openDemoCase(demo)}>
                    Explore walkthrough
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="ml-2">
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </Section>
  );
}
