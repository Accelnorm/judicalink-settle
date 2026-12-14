import type { ReactNode } from "react";
import type { ScreenContext } from "../appContext.ts";
import { DRAFT_MARKER } from "../clauseContent.ts";
import { Badge, Button, Section, Eyebrow } from "../components.tsx";

function Options<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  testIds = {},
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: T;
  readonly options: readonly (readonly [T, string])[];
  readonly onChange: (next: T) => void;
  readonly testIds?: Partial<Record<T, string>>;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <span id={id} className="text-[13px] font-semibold">
        {label}
      </span>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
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
    </div>
  );
}

export function ClauseBuilderScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, rulesVersion, clauseVariant, setClauseVariant, builderMode, setBuilderMode, builderCostPenalty, setBuilderCostPenalty, builderFeeAllocation, setBuilderFeeAllocation, builderModel, setBuilderModel, builderReview, setBuilderReview, clauseCopied, rulesText, modelClause, copyModelClause } = context;
  const version = rulesText?.version ?? rulesVersion;
  const [heading, ...paragraphs] = modelClause.split("\n").filter((line) => line.trim() !== "");
  return (
    <>
      <Section label="Model clause builder" id="clause-builder" className="flex flex-col gap-7" title="Model clause builder" titleLevel={1}>
        <div className="flex max-w-[800px] flex-col gap-3">
          <Eyebrow>Model clause{version !== undefined ? ` · Platform Rules version ${version}` : ""}</Eyebrow>
          <p className="font-display text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[60px]">Put AI settlement in your contract</p>
          <p className="text-[17px] leading-relaxed text-ink-2">
            Tick the options and copy the resulting clause into your contract, so that Judicalink Settle — administered by Judicalink under the
            Judicalink Platform Rules — is the first step in a dispute. {DRAFT_MARKER} No sign-up is needed to use this builder.
          </p>
        </div>
        <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section aria-label="Clause options" className="flex flex-col gap-6 rounded-card border border-line bg-card p-7 shadow-card">
            <Options
              id="clause-variant"
              label="Clause for"
              value={clauseVariant}
              onChange={setClauseVariant}
              options={[
                ["TermSheetSafe", "A term sheet or SAFE"],
                ["MsaSaasServices", "An MSA, SaaS or services agreement"],
              ]}
            />
            <Options
              id="clause-mode"
              label="Mode"
              value={builderMode}
              onChange={setBuilderMode}
              options={[
                ["ModeB", "Mode B: a proposal, binding when both parties sign"],
                ["ModeD", "Mode D: an award adopted and signed by a human arbitrator"],
              ]}
            />
            <Options
              id="clause-cost-penalty"
              label="Cost penalty"
              value={builderCostPenalty ? "on" : "off"}
              onChange={(next) => setBuilderCostPenalty(next === "on")}
              testIds={{ on: "clause-cost-penalty" }}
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
                  <a href="#platform-rules" onClick={(event) => { event.preventDefault(); document.getElementById("platform-rules")?.scrollIntoView(); }}>Platform Rules version {version}</a> is in force.{" "}
                </>
              ) : (
                ""
              )}
              {DRAFT_MARKER} A dispute pins the version in force at filing and it never changes for that dispute; a published version never changes, and
              earlier versions stay readable at /api/rules?version=1, /api/rules?version=2 and so on.
            </p>
          </section>
        </div>
        <div id="platform-rules" className="flex flex-col gap-3">
          <h3 className="font-display text-[32px] leading-[1.15] font-normal">The Judicalink Platform Rules</h3>
          {rulesText?.text !== undefined && (
            <pre data-testid="platform-rules-text" className="max-h-[32rem] overflow-auto rounded-card border border-line bg-card p-6 font-doc text-[15px] leading-relaxed whitespace-pre-wrap">
              {rulesText.text}
            </pre>
          )}
        </div>
      </Section>
    </>
  );
}
