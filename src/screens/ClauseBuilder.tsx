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
          <p className="text-[17px] leading-relaxed text-ink-2">
            Tick the options and copy the resulting clause into your contract, so that Judicalink Settle — administered by Judicalink under the
            Judicalink Platform Rules — is the first step in a dispute. {DRAFT_MARKER} No sign-up is needed to use this builder.
          </p>
          <p className="text-[17px] leading-relaxed text-ink-2">
            Once this clause is in a contract, a dispute filed under it takes the settings ticked here — mode, cost penalty, fee split, model and
            review — and Judicalink Settle is the first step before arbitration or court on the merits. The defaults marked below are a sensible
            starting point when the contract says nothing more. This builder is not legal advice, and the wording is DRAFT until a lawyer approves it.
          </p>
        </div>
        <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section aria-label="Clause options" className="flex flex-col gap-6 rounded-card border border-line bg-card p-7 shadow-card">
            <Options
              id="clause-variant"
              label="Clause for"
              value={clauseVariant}
              onChange={setClauseVariant}
              help="Which contract is this clause going into? Default on this page: a term sheet or SAFE."
              meaningsLabel="What each Clause for choice means"
              explain={{
                TermSheetSafe: "Use this for a term sheet or a SAFE. The opening words name disputes about that document, including its price, cap, discount and pro-rata terms.",
                MsaSaasServices: "Use this for an MSA, SaaS or services agreement. The opening words name disputes about this agreement, including any SaaS subscription or services supplied under it.",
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
              help="How does a result become binding? Default: Settlement proposal."
              meaningsLabel="What each resolution type means"
              explain={{
                ModeB: "The platform proposes a settlement, and it binds only when every party has signed the same version. Pick this when both sides signing the same proposal is the way you want a settlement to become binding.",
                ModeD: "A named human arbitrator reviews the AI-drafted award, adopts it as their own reasoned award, and signs it; the award binds as that arbitrator's award. Pick this when you want a named human arbitrator to decide. An arbitrator award also adds a fixed arbitrator fee for the tier of the dispute, on top of the platform fee.",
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
              help="What if a side rejects the final proposal and does worse later? Default: off."
              meaningsLabel="What each Cost penalty choice means"
              explain={{
                off: "The clause has no cost-penalty paragraph, and no rejected final proposal is sealed for a later tribunal under this choice.",
                on: "If a party rejects the final proposal and does not do better in the later proceeding, that party bears the costs consequences the Platform Rules provide, in the style of an offer of judgment. The rejected proposal is sealed and may be shown to a later tribunal only after the merits are decided. Pick this when the parties want a rejected final proposal preserved, sealed, so costs can follow the result.",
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
              help="Who pays the platform fee? Default: split it 50/50. The fee is fixed at filing and does not depend on the outcome."
              meaningsLabel="What each fee choice means"
              explain={{
                "50": "The claimant pays half and the respondent pays half of the total fee, and the two shares add up to the total. Pick the split when neither side is to carry the whole fee under the clause.",
                "100": "The claimant pays all of the total fee and the respondent pays none of it under this allocation. Pick this only when the parties have agreed the claimant carries the whole fee.",
                "0": "The respondent pays all of the total fee and the claimant pays none of it under this allocation. Pick this only when the parties have agreed the respondent carries the whole fee.",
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
              help="Which AI model runs the work for both sides? Default: no model named — the default model is Claude."
              meaningsLabel="What each Model choice means"
              explain={{
                DefaultModel: "The clause names no model, so the default applies: Claude runs both advocates and the neutral step. Leave it unnamed when the parties have no reason to fix a different provider in the clause itself.",
                Claude: "The clause names Claude explicitly, with its model version recorded. Claude is also the default provider, and it runs both advocates and the neutral step. Pick a named model when the parties want the clause itself to fix that provider for both sides.",
                Gemini: "The clause names Gemini, with its model version recorded, and Gemini runs both advocates and the neutral step. Naming Gemini here is the clause route; without a clause, a non-default provider takes both parties choosing it together before the first run. Pick a named model when the parties want the clause itself to fix that provider for both sides.",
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
              help="Does a person check the proposal before it goes out? Default: as the Platform Rules require."
              meaningsLabel="What each Human review choice means"
              explain={{
                ReviewAsRequired: "A licensed human reviews the proposal before delivery where the Platform Rules require it, including from $50,000 and where a proposal is flagged, sampled, or an escalated cross-check needs approval. Every delivered proposal says whether a person reviewed it.",
                ReviewAlways: "Every proposal is reviewed by a licensed human reviewer before it is delivered or adopted, whatever the amount. Pick this when you want a person to check every proposal.",
                ReviewOff: "This clause does not require human review, so the amount-based requirement is turned off. The clause can turn review off, and both parties together can too — one party alone cannot — but review may still be required where a proposal is escalated, flagged or sampled.",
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
              {DRAFT_MARKER} A dispute pins the version in force at filing and it never changes for that dispute; every published version stays
              permanently readable and citable by version or effective date on the{" "}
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
      </Section>
    </>
  );
}
