import type { ScreenContext } from "../appContext.ts";
import { QUOTED } from "../../gen/fees.ts";
import { NOTICE_TEXT } from "../uploads.ts";

export function FilingScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, account, signedIn, accountEmail, setAccountEmail, accountPassword, setAccountPassword, inbox, dashboard, apiTokens, tokenName, setTokenName, tokenAccess, setTokenAccess, tokenScope, setTokenScope, tokenDisputes, setTokenDisputes, tokenSecretOnce, tokenMessage, rulesVersion, accountMessage, filingKind, setFilingKind, claimantName, setClaimantName, claimantCompany, setClaimantCompany, respondentCompany, setRespondentCompany, relatedEntities, setRelatedEntities, respondentName, setRespondentName, respondentEmail, setRespondentEmail, claimantPlace, setClaimantPlace, respondentPlace, setRespondentPlace, filingAmount, setFilingAmount, filingBasis, setFilingBasis, filingMode, setFilingMode, filingCostPenalty, setFilingCostPenalty, filingFeeAllocation, setFilingFeeAllocation, filingClauseModel, setFilingClauseModel, filingReview, setFilingReview, filingSeat, setFilingSeat, filingCaSafeguards, setFilingCaSafeguards, clauseReference, setClauseReference, setContractFile, filingNoticeSeen, setFilingNoticeSeen, filingMessage, doSignUp, doLogIn, doLogOut, showInbox, doVerify, doFile, doCreateToken, doRevokeToken } = context;
  return (
    <>
      <section aria-label="Account and filing" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">File a real dispute</h2>
        <p>
          {rulesVersion !== undefined ? `Platform Rules v${rulesVersion} are in force; a filing pins the version in force and it never changes. ` : ""}
          v1 covers only term sheet and SAFE disputes and B2B commercial contracts (MSA, SaaS, services), between US parties.
        </p>
        {signedIn === undefined ? (
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor="account-email">
              Email
              <input id="account-email" type="email" className="ml-2 rounded border px-2 py-1" value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} />
            </label>
            <label htmlFor="account-password">
              Password
              <input id="account-password" type="password" className="ml-2 rounded border px-2 py-1" value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} />
            </label>
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doSignUp()}>
              Sign up
            </button>
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLogIn()}>
              Sign in
            </button>
          </div>
        ) : (
          <p>
            Signed in as {signedIn.email}
            {signedIn.emailVerified ? " (email verified)" : " (email not verified yet)"}{" "}
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLogOut()}>
              Sign out
            </button>
          </p>
        )}
        {account !== undefined && signedIn === undefined && (
          <p>
            Account for {account.email}
            {account.emailVerified ? " (email verified — sign in to file)" : " (email not verified yet — follow the dev-inbox link above, then sign in)"}
          </p>
        )}
        {accountMessage !== undefined && <p role="status">{accountMessage}</p>}
        {signedIn?.emailVerified && (
          <div aria-label="Personal access tokens" className="flex flex-col gap-2 rounded border p-3">
            <h3 className="font-semibold">Personal access tokens for your software</h3>
            <p className="text-sm">
              A token acts only as you, in your party role, scoped to the disputes you choose (or all of yours), read-only or read-write. It is
              shown once and stored only as a hash. Acts that bind you, pay, or set your private limit still need you in the web app. Tokens an AI
              assistant received when you approved it (OAuth) are listed here too and revoked here, in the same place.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label htmlFor="token-name">
                Token name
                <input id="token-name" className="ml-2 rounded border px-2 py-1" value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
              </label>
              <label htmlFor="token-access">
                Access
                <select id="token-access" className="ml-2 rounded border px-2 py-1" value={tokenAccess} onChange={(e) => setTokenAccess(e.target.value === "read-only" ? "read-only" : "read-write")}>
                  <option value="read-write">Read-write</option>
                  <option value="read-only">Read-only</option>
                </select>
              </label>
              <label htmlFor="token-scope">
                Disputes
                <select id="token-scope" className="ml-2 rounded border px-2 py-1" value={tokenScope} onChange={(e) => setTokenScope(e.target.value === "chosen" ? "chosen" : "all")}>
                  <option value="all">All my disputes</option>
                  <option value="chosen">Chosen disputes</option>
                </select>
              </label>
              {tokenScope === "chosen" && (
                <label htmlFor="token-disputes">
                  Dispute ids (comma separated)
                  <input id="token-disputes" className="ml-2 rounded border px-2 py-1" value={tokenDisputes} onChange={(e) => setTokenDisputes(e.target.value)} />
                </label>
              )}
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doCreateToken()}>
                Create token
              </button>
            </div>
            {tokenSecretOnce !== undefined && (
              <p role="status" data-testid="token-secret-once">
                Your new token (shown once): <code>{tokenSecretOnce}</code>
              </p>
            )}
            {tokenMessage !== undefined && <p role="status">{tokenMessage}</p>}
            <ul className="list-disc pl-6" data-testid="api-tokens">
              {apiTokens.map((token) => (
                <li key={token.id}>
                  {token.name} — {token.access}, {token.scope === "all" ? "all my disputes" : `chosen disputes (${token.disputeIds.length})`}
                  {token.revoked ? " (revoked)" : ""}{" "}
                  {!token.revoked && (
                    <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={busy} onClick={() => void doRevokeToken(token.id)}>
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void showInbox()}>
            Show the local dev inbox
          </button>
          <p className="text-sm">Local emulator only, on this machine: verification links are shown here and no email is sent anywhere.</p>
          {inbox.length > 0 && (
            <ul className="list-disc pl-6" data-testid="dev-inbox">
              {inbox.map((entry) => (
                <li key={entry.token}>
                  Verification for {entry.email}: <code>{entry.token}</code>{" "}
                  <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={busy} onClick={() => void doVerify(entry.token)}>
                    Verify this email
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {signedIn !== undefined && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label htmlFor="filing-kind">
                Dispute type
                <select id="filing-kind" className="ml-2 rounded border px-2 py-1" value={filingKind} onChange={(e) => setFilingKind(e.target.value)}>
                  <option value="TermSheet">Term sheet</option>
                  <option value="Safe">SAFE</option>
                  <option value="Msa">MSA</option>
                  <option value="Saas">SaaS agreement</option>
                  <option value="Services">Services agreement</option>
                </select>
              </label>
              <label htmlFor="respondent-name">
                Other party
                <input id="respondent-name" type="text" className="ml-2 rounded border px-2 py-1" value={respondentName} onChange={(e) => setRespondentName(e.target.value)} />
              </label>
              <label htmlFor="respondent-email">
                Other party&apos;s email (optional)
                <input id="respondent-email" type="email" className="ml-2 rounded border px-2 py-1" value={respondentEmail} onChange={(e) => setRespondentEmail(e.target.value)} />
              </label>
              <label htmlFor="claimant-name">
                Your name (optional, for the neutral conflict check)
                <input id="claimant-name" type="text" className="ml-2 rounded border px-2 py-1" value={claimantName} onChange={(e) => setClaimantName(e.target.value)} />
              </label>
              <label htmlFor="claimant-company">
                Your company (optional)
                <input id="claimant-company" type="text" className="ml-2 rounded border px-2 py-1" value={claimantCompany} onChange={(e) => setClaimantCompany(e.target.value)} />
              </label>
              <label htmlFor="respondent-company">
                Other party&apos;s company (optional)
                <input id="respondent-company" type="text" className="ml-2 rounded border px-2 py-1" value={respondentCompany} onChange={(e) => setRespondentCompany(e.target.value)} />
              </label>
              <label htmlFor="related-entities">
                Related entities, comma separated (optional)
                <input id="related-entities" type="text" className="ml-2 rounded border px-2 py-1" value={relatedEntities} onChange={(e) => setRelatedEntities(e.target.value)} />
              </label>
              <label htmlFor="claimant-place">
                You are
                <select id="claimant-place" className="ml-2 rounded border px-2 py-1" value={claimantPlace} onChange={(e) => setClaimantPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </label>
              <label htmlFor="respondent-place">
                The other party is
                <select id="respondent-place" className="ml-2 rounded border px-2 py-1" value={respondentPlace} onChange={(e) => setRespondentPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </label>
              <label htmlFor="filing-amount">
                Amount in dispute ($)
                <input id="filing-amount" type="number" min="0" className="ml-2 rounded border px-2 py-1" value={filingAmount} onChange={(e) => setFilingAmount(e.target.value)} />
              </label>
              <label htmlFor="filing-basis">
                Basis
                <select id="filing-basis" className="ml-2 rounded border px-2 py-1" value={filingBasis} onChange={(e) => setFilingBasis(e.target.value === "invitation" ? "invitation" : "clause")}>
                  <option value="clause">The contract contains the clause</option>
                  <option value="invitation">No clause: invite the other party to agree</option>
                </select>
              </label>
            </div>
            {filingBasis === "clause" && (
              <div className="flex flex-wrap items-end gap-3">
                <label htmlFor="contract-file">
                  Contract (upload)
                  <input id="contract-file" type="file" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" className="ml-2" onChange={(e) => setContractFile(e.target.files?.[0])} />
                </label>
                <label htmlFor="clause-reference">
                  Identify the clause (number or words)
                  <input id="clause-reference" type="text" className="ml-2 rounded border px-2 py-1" value={clauseReference} onChange={(e) => setClauseReference(e.target.value)} />
                </label>
                <label htmlFor="filing-mode">
                  The clause&apos;s mode
                  <select id="filing-mode" className="ml-2 rounded border px-2 py-1" value={filingMode} onChange={(e) => setFilingMode(e.target.value === "ModeD" ? "ModeD" : "ModeB")}>
                    <option value="ModeB">Mode B: a proposal, binding when both parties sign</option>
                    <option value="ModeD">Mode D: an award adopted and signed by a human arbitrator</option>
                  </select>
                </label>
                <label className="flex items-start gap-2" htmlFor="filing-cost-penalty">
                  <input
                    id="filing-cost-penalty"
                    type="checkbox"
                    data-testid="filing-cost-penalty"
                    className="mt-1"
                    checked={filingCostPenalty}
                    onChange={(e) => setFilingCostPenalty(e.target.checked)}
                  />
                  <span>The clause opted into the cost penalty</span>
                </label>
                <label htmlFor="filing-fee-allocation">
                  The clause allocates the fee
                  <select id="filing-fee-allocation" className="ml-2 rounded border px-2 py-1" value={filingFeeAllocation} onChange={(e) => setFilingFeeAllocation(e.target.value)}>
                    <option value="50">Split 50/50</option>
                    <option value="100">Claimant pays all of it</option>
                    <option value="0">Respondent pays all of it</option>
                  </select>
                </label>
                <label htmlFor="filing-clause-model">
                  The clause names the model
                  <select id="filing-clause-model" className="ml-2 rounded border px-2 py-1" value={filingClauseModel} onChange={(e) => setFilingClauseModel(e.target.value === "Claude" || e.target.value === "Gemini" ? e.target.value : "DefaultModel")}>
                    <option value="DefaultModel">No model named (the default applies)</option>
                    <option value="Claude">Claude</option>
                    <option value="Gemini">Gemini</option>
                  </select>
                </label>
                <label htmlFor="filing-review">
                  The clause&apos;s review setting
                  <select id="filing-review" className="ml-2 rounded border px-2 py-1" value={filingReview} onChange={(e) => setFilingReview(e.target.value === "ReviewAlways" || e.target.value === "ReviewOff" ? e.target.value : "ReviewAsRequired")}>
                    <option value="ReviewAsRequired">As the Platform Rules require</option>
                    <option value="ReviewAlways">Always required</option>
                    <option value="ReviewOff">Off under the clause</option>
                  </select>
                </label>
                <label htmlFor="filing-seat">
                  Seat / governing law
                  <select id="filing-seat" className="ml-2 rounded border px-2 py-1" value={filingSeat} onChange={(e) => setFilingSeat(e.target.value)}>
                    <option value="New York">New York (the default seat)</option>
                    <option value="California">California (restricted for Mode D)</option>
                  </select>
                </label>
                {filingSeat === "California" && filingMode === "ModeD" && (
                  <label className="flex items-start gap-2" htmlFor="filing-ca-safeguards">
                    <input
                      id="filing-ca-safeguards"
                      type="checkbox"
                      data-testid="filing-ca-safeguards"
                      className="mt-1"
                      checked={filingCaSafeguards}
                      onChange={(e) => setFilingCaSafeguards(e.target.checked)}
                    />
                    <span>California safeguards (SB 574): the arbitrator must confirm they decide personally, and AI use is disclosed to the parties. Without this, a California Mode D filing is refused.</span>
                  </label>
                )}
              </div>
            )}
            <p data-testid="filing-notice">{NOTICE_TEXT}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={filingNoticeSeen} className="rounded border px-3 py-1 disabled:opacity-40" onClick={() => setFilingNoticeSeen(!filingNoticeSeen)}>
                I acknowledge the notice above
              </button>
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || !filingNoticeSeen} onClick={() => void doFile()}>
                File the dispute
              </button>
            </div>
            {filingMessage !== undefined && <p role="status" data-testid="filing-result">{filingMessage}</p>}
          </>
        )}
        {signedIn !== undefined && (
          <div>
            <h3 className="font-semibold">Your dashboard</h3>
            {dashboard.length === 0 ? (
              <p>No disputes filed yet.</p>
            ) : (
              <ul className="list-disc pl-6" data-testid="dashboard">
                {dashboard.map((entry) => (
                  <li key={entry.id}>
                    {entry.role === "respondent" ? `${entry.kind} — you are the respondent (filed against you)` : `${entry.kind} v. ${entry.respondentName}`} — $
                    {entry.amount.toLocaleString("en-US")}, fee per party {entry.fee === QUOTED ? "quoted" : `$${entry.fee}`}, Platform Rules v{entry.rulesVersion}, phase{" "}
                    {entry.phase}
                    {entry.underClause ? `, filed under the clause${entry.clauseReference !== undefined ? ` (${entry.clauseReference})` : ""}` : ", invitation awaiting the respondent's agreement"}
                    {entry.role === "respondent" && entry.respondentPaid === true ? ", your share paid" : ""}
                    {entry.role !== "respondent" && entry.claimantPaid === true ? ", your share paid" : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </>
  );
}
