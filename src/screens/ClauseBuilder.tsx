import type { ReactNode } from "react";
import type { ScreenContext } from "../appContext.ts";
import { DRAFT_MARKER } from "../clauseContent.ts";
import { Badge, Button, Section, Eyebrow, ForAgentsPlaceholder } from "../components.tsx";

function Options<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  testIds = {},
  help,
  explain,
  meaningsLabel = "What each choice means",
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: T;
  readonly options: readonly (readonly [T, string])[];
  readonly onChange: (next: T) => void;
  readonly testIds?: Partial<Record<T, string>>;
  readonly help: string;
  readonly explain: Partial<Record<T, string>>;
  readonly meaningsLabel?: string;
}) {
  const helpId = `${id}-help`;
  return (
    <div className="flex flex-col gap-2.5">
      <span id={id} className="text-[13px] font-semibold">
        {label}
      </span>
      <p id={helpId} className="text-sm leading-relaxed text-ink-2">
        {help}
      </p>
      <div role="group" aria-labelledby={id} aria-describedby={helpId} className="flex flex-wrap gap-2">
        {options.map(([optionValue, optionLabel]) => (
          <button
            key={optionValue}
            type="button"
            aria-pressed={value === optionValue}
            data-testid={testIds[optionValue]}
            onClick={() => onChange(optionValue)}
            className={`min-h-11 rounded-full border px-4 py-2.5 text-left text-sm ${value === optionValue ? "border-ink bg-ink font-semibold text-white" : "border-line-2 bg-white text-ink hover:bg-paper"}`}
          >
            {optionLabel}
          </button>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-ink">{meaningsLabel}</summary>
        <dl className="mt-2.5 flex flex-col gap-2.5">
          {options.map(([optionValue, optionLabel]) => (
            <div key={optionValue}>
              <dt className="text-sm font-semibold">{optionLabel}</dt>
              <dd className="text-sm leading-relaxed text-ink-2">{explain[optionValue]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

export function ClauseBuilderScreen({ context, onNavigate }: { readonly context: ScreenContext; readonly onNavigate?: (path: string) => void }) {
  const { busy, rulesVersion, clauseVariant, setClauseVariant, builderMode, setBuilderMode, builderCostPenalty, setBuilderCostPenalty, builderFeeAllocation, setBuilderFeeAllocation, builderModel, setBuilderModel, builderReview, setBuilderReview, clauseCopied, rulesText, modelClause, copyModelClause } = context;
  const version = rulesText?.version ?? rulesVersion;
  const [heading, ...paragraphs] = modelClause.split("\n").filter((line) => line.trim() !== "");
  return (
    <>
      <Section label="Model clause builder" id="clause-builder" className="flex flex-col gap-7" title="Model clause builder" titleLevel={1}>
        <div className="flex max-w-[800px] flex-col gap-3">
          <Eyebrow>Model clause{version !== undefined ? ` · Platform Rules version ${version}` : ""}</Eyebrow>
          <p className="font-display text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[60px]">Put AI settlement in your contract</p>
          <p className="text-[16px] leading-relaxed text-ink-2">
            Pick your options and copy the clause into your contract to make AI settlement the first step before arbitration or court.{" "}
            {DRAFT_MARKER} Not legal advice; no sign-up needed.
          </p>
        </div>
        <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section aria-label="Clause options" className="flex flex-col gap-6 rounded-card border border-line bg-card p-7 shadow-card">
            <Options
              id="clause-variant"
              label="Clause for"
              value={clauseVariant}
              onChange={setClauseVariant}
              help="Contract type (default: term sheet or SAFE)."
              meaningsLabel="Details"
              explain={{
                TermSheetSafe: "Covers disputes over a term sheet or SAFE, including price, cap, discount, and pro-rata terms.",
                MsaSaasServices: "Covers disputes over an MSA, SaaS subscription, or services agreement.",
              }}
              options={[
                ["TermSheetSafe", "A term sheet or SAFE"],
                ["MsaSaasServices", "An MSA, SaaS or services agreement"],
              ]}
            />
            <Options
              id="clause-mode"
              label="Resolution type"
              value={builderMode}
              onChange={setBuilderMode}
              help="How the outcome binds (default: settlement proposal)."
              meaningsLabel="Details"
              explain={{
                ModeB: "Binds only when every party signs the same proposal.",
                ModeD: "A named human arbitrator reviews, adopts, and signs the award. Adds a fixed arbitrator fee.",
              }}
              options={[
                ["ModeB", "Settlement proposal: binding when both parties sign"],
                ["ModeD", "Arbitrator award: adopted and signed by a human arbitrator"],
              ]}
            />
            <Options
              id="clause-cost-penalty"
              label="Cost penalty"
              value={builderCostPenalty ? "on" : "off"}
              onChange={(next) => setBuilderCostPenalty(next === "on")}
              testIds={{ on: "clause-cost-penalty" }}
              help="Shift costs if a party rejects and does worse later (default: off)."
              meaningsLabel="Details"
              explain={{
                off: "No cost-penalty paragraph; rejected proposals are not sealed for a later tribunal.",
                on: "Offer-of-judgment style: a rejected proposal is sealed and shown to a later tribunal only after merits are decided.",
              }}
              options={[
                ["off", "Off"],
                ["on", "Cost penalty on"],
              ]}
            />
            <Options
              id="clause-fee-allocation"
              label="Who pays the fee"
              value={builderFeeAllocation === "100" || builderFeeAllocation === "0" ? builderFeeAllocation : "50"}
              onChange={setBuilderFeeAllocation}
              help="Fixed upfront fee split (default: 50/50)."
              meaningsLabel="Details"
              explain={{
                "50": "Claimant and respondent each pay half.",
                "100": "Claimant pays the full fee.",
                "0": "Respondent pays the full fee.",
              }}
              options={[
                ["50", "Split 50/50"],
                ["100", "The claimant pays all of it"],
                ["0", "The respondent pays all of it"],
              ]}
            />
            <Options
              id="clause-model"
              label="Model (optional)"
              value={builderModel}
              onChange={setBuilderModel}
              help="AI model for both sides (default: Claude)."
              meaningsLabel="Details"
              explain={{
                DefaultModel: "Uses the platform default (Claude) for both advocates and the neutral step.",
                Claude: "Pins Claude explicitly in the clause for both sides.",
                Gemini: "Pins Gemini explicitly in the clause for both sides.",
              }}
              options={[
                ["DefaultModel", "No model named (the default applies)"],
                ["Claude", "Claude"],
                ["Gemini", "Gemini"],
              ]}
            />
            <Options
              id="clause-review"
              label="Human review (optional)"
              value={builderReview}
              onChange={setBuilderReview}
              help="Licensed human check before delivery (default: per Platform Rules)."
              meaningsLabel="Details"
              explain={{
                ReviewAsRequired: "Human review runs when required by Platform Rules (e.g., $50k+, flagged, or escalated).",
                ReviewAlways: "A licensed human reviews every proposal regardless of amount.",
                ReviewOff: "Turns off amount-based review; flagged or escalated proposals may still be reviewed.",
              }}
              options={[
                ["ReviewAsRequired", "As the Platform Rules require"],
                ["ReviewAlways", "Always required"],
                ["ReviewOff", "Off under this clause"],
              ]}
            />
          </section>
          <section aria-label="Your clause" className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Badge variant="warn" className="px-3 py-1.5 tracking-[0.08em] uppercase">Draft · lawyer review pending</Badge>
              <Button variant="primary" type="button" disabled={busy} onClick={() => void copyModelClause()}>
                Copy the clause
              </Button>
            </div>
            {clauseCopied !== undefined && (
              <p role="status" data-testid="clause-copy-result" className={`rounded-xl px-4 py-3 text-sm ${clauseCopied.startsWith("Copied") ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}>
                {clauseCopied.startsWith("Copied") && <span aria-hidden="true">{"✓ "}</span>}
                {clauseCopied}
              </p>
            )}
            <article
              data-testid="model-clause-text"
              aria-label="Your clause"
              className="flex flex-col gap-4 rounded-card border border-line bg-card px-[22px] py-7 font-doc text-[17px] leading-[1.7] shadow-[0_12px_32px_rgba(15,18,34,0.08)] sm:px-[52px] sm:py-12"
            >
              {heading !== undefined && <h3 className="font-display text-[30px] leading-[1.15] font-normal">{heading}</h3>}
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </article>
            <p data-testid="platform-rules-version" className="text-[13px] leading-normal text-muted">
              {version !== undefined ? (
                <>
                  <a
                    href={`/rules/v${version}`}
                    className="font-semibold text-ink underline underline-offset-4"
                    onClick={(event) => {
                      if (onNavigate === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onNavigate(`/rules/v${version}`);
                    }}
                  >
                    Platform Rules version {version}
                  </a>{" "}
                  is in force.{" "}
                </>
              ) : (
                <>
                  <a
                    href="/rules"
                    className="font-semibold text-ink underline underline-offset-4"
                    onClick={(event) => {
                      if (onNavigate === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onNavigate("/rules");
                    }}
                  >
                    View The Judicalink Platform Rules
                  </a>
                  .{" "}
                </>
              )}
              {DRAFT_MARKER} Disputes lock the rules version in force at filing; all versions stay archived on the{" "}
              <a
                href="/rules"
                className="underline underline-offset-4"
                onClick={(event) => {
                  if (onNavigate === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  onNavigate("/rules");
                }}
              >
                Platform Rules page
              </a>
              .
            </p>
          </section>
        </div>
        <ForAgentsPlaceholder description="Agent-friendly access is coming soon so AI agents can generate and insert clauses programmatically." />
      </Section>
    </>
  );
}
