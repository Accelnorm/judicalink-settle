import type { ScreenContext } from "../appContext.ts";
import { AUTHORITY_STATEMENT } from "../signatures.ts";
import { NOTICE_TEXT } from "../uploads.ts";

export function HumanStepScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, humanStepMessage, humanStepPreview, humanStepAuthority, setHumanStepAuthority, humanStepToken, humanStepKind, humanStepFiling, humanStepText, humanStepActionLabel, doHumanStep } = context;
  return (
    <>
      {humanStepToken !== undefined && humanStepToken !== "demo" && (
        <section aria-label="Human step" className="rounded border p-4" data-testid="human-step">
          <h2 className="font-semibold">A step only you can take</h2>
          <p>
            Your software asked for a person for this step. The link alone grants nothing: sign in below as yourself, then act here in the web
            app. Signing in as anyone else is refused.
          </p>
          <p data-testid="human-step-notice" className="mt-2">
            {NOTICE_TEXT}
          </p>
          {humanStepFiling !== undefined && (
            <div data-testid="human-step-filing" className="mt-2">
              <p>The filing your software made in your name:</p>
              <ul className="list-inside list-disc">
                {humanStepText(humanStepFiling.respondentName) !== undefined && <li>Respondent: {humanStepText(humanStepFiling.respondentName)}</li>}
                {humanStepText(humanStepFiling.amount) !== undefined && <li>Amount in dispute: ${humanStepText(humanStepFiling.amount)}</li>}
                {humanStepText(humanStepFiling.contractTitle) !== undefined && <li>Contract: {humanStepText(humanStepFiling.contractTitle)}</li>}
                {humanStepText(humanStepFiling.clauseReference) !== undefined && <li>Clause: {humanStepText(humanStepFiling.clauseReference)}</li>}
                {humanStepFiling.underClause === true && <li>Filed under the clause in that contract.</li>}
              </ul>
            </div>
          )}
          {humanStepKind === "sign" && (
            <p className="mt-2" data-testid="human-step-proposal">
              The proposal to sign is the delivered version{humanStepText(humanStepPreview?.proposalVersion) !== undefined ? ` ${humanStepText(humanStepPreview?.proposalVersion)}` : ""} of this dispute
              {humanStepText(humanStepPreview?.proposalMerits) !== undefined ? `, for $${humanStepText(humanStepPreview?.proposalMerits)}` : ""}.
            </p>
          )}
          {humanStepKind === "sign" && (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={humanStepAuthority} onChange={(event) => setHumanStepAuthority(event.target.checked)} />
              <span>{AUTHORITY_STATEMENT}</span>
            </label>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doHumanStep()}>
              {humanStepActionLabel}
            </button>
          </div>
          <p className="mt-2">Opening or reading this link records nothing and does not use it up. Only the button above can take this step, and its answer says exactly what it did.</p>
          {humanStepMessage !== undefined && (
            <p role="status" className="mt-2">
              {humanStepMessage}
            </p>
          )}
        </section>
      )}
    </>
  );
}
