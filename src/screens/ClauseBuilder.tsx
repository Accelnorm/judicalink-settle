import type { ScreenContext } from "../appContext.ts";
import { DRAFT_MARKER } from "../clauseContent.ts";

export function ClauseBuilderScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, rulesVersion, clauseVariant, setClauseVariant, builderMode, setBuilderMode, builderCostPenalty, setBuilderCostPenalty, builderFeeAllocation, setBuilderFeeAllocation, builderModel, setBuilderModel, builderReview, setBuilderReview, clauseCopied, rulesText, modelClause, copyModelClause } = context;
  return (
    <>
      <section aria-label="Model clause builder" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Model clause builder</h2>
        <p>
          Tick the options and copy the resulting clause into your contract, so that Judicalink Settle — administered by Judicalink under the
          Judicalink Platform Rules — is the first step in a dispute. {DRAFT_MARKER} No sign-up is needed to use this builder.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label htmlFor="clause-variant">
            Clause for
            <select id="clause-variant" className="ml-2 rounded border px-2 py-1" value={clauseVariant} onChange={(e) => setClauseVariant(e.target.value === "MsaSaasServices" ? "MsaSaasServices" : "TermSheetSafe")}>
              <option value="TermSheetSafe">A term sheet or SAFE</option>
              <option value="MsaSaasServices">An MSA, SaaS or services agreement</option>
            </select>
          </label>
          <label htmlFor="clause-mode">
            Mode
            <select id="clause-mode" className="ml-2 rounded border px-2 py-1" value={builderMode} onChange={(e) => setBuilderMode(e.target.value === "ModeD" ? "ModeD" : "ModeB")}>
              <option value="ModeB">Mode B: a proposal, binding when both parties sign</option>
              <option value="ModeD">Mode D: an award adopted and signed by a human arbitrator</option>
            </select>
          </label>
          <label className="flex items-start gap-2" htmlFor="clause-cost-penalty">
            <input id="clause-cost-penalty" type="checkbox" data-testid="clause-cost-penalty" className="mt-1" checked={builderCostPenalty} onChange={(e) => setBuilderCostPenalty(e.target.checked)} />
            <span>Cost penalty on</span>
          </label>
          <label htmlFor="clause-fee-allocation">
            Who pays the fee
            <select id="clause-fee-allocation" className="ml-2 rounded border px-2 py-1" value={builderFeeAllocation} onChange={(e) => setBuilderFeeAllocation(e.target.value)}>
              <option value="50">Split 50/50</option>
              <option value="100">The claimant pays all of it</option>
              <option value="0">The respondent pays all of it</option>
            </select>
          </label>
          <label htmlFor="clause-model">
            Model (optional)
            <select id="clause-model" className="ml-2 rounded border px-2 py-1" value={builderModel} onChange={(e) => setBuilderModel(e.target.value === "Claude" || e.target.value === "Gemini" ? e.target.value : "DefaultModel")}>
              <option value="DefaultModel">No model named (the default applies)</option>
              <option value="Claude">Claude</option>
              <option value="Gemini">Gemini</option>
            </select>
          </label>
          <label htmlFor="clause-review">
            Human review (optional)
            <select id="clause-review" className="ml-2 rounded border px-2 py-1" value={builderReview} onChange={(e) => setBuilderReview(e.target.value === "ReviewAlways" || e.target.value === "ReviewOff" ? e.target.value : "ReviewAsRequired")}>
              <option value="ReviewAsRequired">As the Platform Rules require</option>
              <option value="ReviewAlways">Always required</option>
              <option value="ReviewOff">Off under this clause</option>
            </select>
          </label>
        </div>
        <label htmlFor="model-clause-text">
          Your clause
          <textarea id="model-clause-text" data-testid="model-clause-text" readOnly rows={16} className="mt-1 block w-full rounded border px-2 py-1 whitespace-pre-wrap" value={modelClause} />
        </label>
        <div>
          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void copyModelClause()}>
            Copy the clause
          </button>
          {clauseCopied !== undefined && (
            <p role="status" data-testid="clause-copy-result">
              {clauseCopied}
            </p>
          )}
        </div>
        <div>
          <h3 className="font-semibold">The Judicalink Platform Rules</h3>
          <p data-testid="platform-rules-version">
            {rulesText !== undefined ? `Version ${rulesText.version} is in force. ` : rulesVersion !== undefined ? `Version ${rulesVersion} is in force. ` : ""}
            {DRAFT_MARKER} A dispute pins the version in force at filing and it never changes for that dispute; a published version never changes, and
            earlier versions stay readable at /api/rules?version=1, /api/rules?version=2 and so on.
          </p>
          {rulesText?.text !== undefined && (
            <pre data-testid="platform-rules-text" className="mt-2 rounded border p-3 whitespace-pre-wrap">
              {rulesText.text}
            </pre>
          )}
        </div>
      </section>
    </>
  );
}
