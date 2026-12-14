import type { ScreenContext } from "../appContext.ts";
import { DEMO_CASES } from "../demo.ts";
import { money } from "../helpers.tsx";

export function DemoCasesScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, demoRun, busy, openDemoCase } = context;
  return (
    <>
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
    </>
  );
}
