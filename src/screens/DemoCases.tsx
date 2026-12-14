import type { ScreenContext } from "../appContext.ts";
import { Button, Card, Eyebrow, PartyDot, Section } from "../components.tsx";
import { DEMO_CASES } from "../demo.ts";
import { money } from "../helpers.tsx";

const demoKind: Record<string, string> = {
  safe: "SAFE",
  saas: "SaaS MSA",
  services: "Services",
};

export function DemoCasesScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, demoRun, busy, openDemoCase } = context;
  return (
    <>
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <Section label="Demo disputes" id="demo-cases" title="Try a demo dispute — no sign-up">
          <p className="font-display text-[30px] leading-[1.1]">
            Both sides argued in full. <span className="italic text-muted">Then a fair settlement.</span>
          </p>
          <p className="max-w-[680px] text-lede leading-[1.55] text-ink-2">
            Pick a ready-made dispute. An advocate for each side and a neutral step run on recorded model responses, and
            the result is stamped demo, not a proposal: nothing in a demo can bind anyone.
          </p>
          <div className="mt-3 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {DEMO_CASES.map((demo) => (
              <Card as="article" key={demo.id} className="flex flex-col gap-3 p-7">
                <Eyebrow>{demoKind[demo.id] ?? "Demo"}</Eyebrow>
                <h3 className="font-display text-[30px] leading-[1.1]">{demo.title}</h3>
                <p className="text-[15px] leading-[1.55] text-ink-2">{demo.blurb}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-[1.55]">
                  <span className="inline-flex items-center gap-2"><PartyDot party="claimant" />{demo.claimant}</span>
                  <span aria-hidden="true" className="italic text-muted">v.</span>
                  <span className="inline-flex items-center gap-2"><PartyDot party="respondent" />{demo.respondent}</span>
                </p>
                <p className="text-sm leading-[1.55] text-muted">
                  Amount in dispute: <strong className="text-ink">{money(demo.amount)}</strong>
                </p>
                <div className="mt-auto pt-2">
                  <Button variant="primary" disabled={busy} onClick={() => void openDemoCase(demo)}>
                    Run this demo
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="ml-2">
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
