import type { ScreenContext } from "../appContext.ts";
import { QUOTED } from "../../gen/fees.ts";
import { NOTICE_TEXT } from "../uploads.ts";
import { Button, Card, controlClass, Emulated, Section, Field, Eyebrow, PartyDot, Steps } from "../components.tsx";

export function FilingScreen({ context, titleLevel = 2 }: { readonly context: ScreenContext; readonly titleLevel?: 1 | 2 }) {
  const { busy, account, signedIn, accountEmail, setAccountEmail, accountPassword, setAccountPassword, inbox, dashboard, apiTokens, tokenName, setTokenName, tokenAccess, setTokenAccess, tokenScope, setTokenScope, tokenDisputes, setTokenDisputes, tokenSecretOnce, tokenMessage, rulesVersion, accountMessage, filingKind, setFilingKind, claimantName, setClaimantName, claimantCompany, setClaimantCompany, respondentCompany, setRespondentCompany, relatedEntities, setRelatedEntities, respondentName, setRespondentName, respondentEmail, setRespondentEmail, claimantPlace, setClaimantPlace, respondentPlace, setRespondentPlace, filingAmount, setFilingAmount, filingBasis, setFilingBasis, filingMode, setFilingMode, filingCostPenalty, setFilingCostPenalty, filingFeeAllocation, setFilingFeeAllocation, filingClauseModel, setFilingClauseModel, filingReview, setFilingReview, filingSeat, setFilingSeat, filingCaSafeguards, setFilingCaSafeguards, clauseReference, setClauseReference, setContractFile, filingNoticeSeen, setFilingNoticeSeen, filingMessage, openDispute, doSignUp, doLogIn, doLogOut, showInbox, doVerify, doFile, doCreateToken, doRevokeToken } = context;
  return (
    <>
      <Section label="Account and filing" className="flex flex-col gap-4" title="File a real dispute" titleLevel={titleLevel}>
        <Eyebrow>Real dispute</Eyebrow>
        <p>
          {rulesVersion !== undefined ? `Platform Rules v${rulesVersion} are in force; a filing pins the version in force and it never changes. ` : ""}
          Covers term sheet and SAFE disputes as well as B2B commercial contracts (MSA, SaaS, services) between US parties.
        </p>
        <Steps
          label="Filing progress"
          steps={[
            { label: "Account", state: signedIn === undefined ? "now" : "done" },
            { label: "Verify email", state: signedIn === undefined ? "todo" : signedIn.emailVerified ? "done" : "now" },
            { label: "File the dispute", state: signedIn?.emailVerified === true ? "now" : "todo" },
          ]}
        />
        {signedIn === undefined ? (
          <div className="flex flex-wrap items-end gap-3">
            <Field htmlFor="account-email" label="Email"><input id="account-email" type="email" className={controlClass} value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} />
            </Field>
            <Field htmlFor="account-password" label="Password"><input id="account-password" type="password" className={controlClass} value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} />
            </Field>
            <Button type="button" disabled={busy} onClick={() => void doSignUp()}>
              Sign up
            </Button>
            <Button type="button" disabled={busy} onClick={() => void doLogIn()}>
              Sign in
            </Button>
          </div>
        ) : (
          <p className="flex flex-wrap items-center gap-2">
            Signed in as {signedIn.email}
            {signedIn.emailVerified ? " (email verified)" : " (email not verified yet)"}{" "}
            <Button type="button" disabled={busy} onClick={() => void doLogOut()}>
              Sign out
            </Button>
          </p>
        )}
        {account !== undefined && signedIn === undefined && (
          <p>
            Account for {account.email}
            {account.emailVerified ? " (email verified — sign in to file)" : " (email not verified yet — verify your email in the preview inbox below, then sign in)"}
          </p>
        )}
        {accountMessage !== undefined && <p role="status">{accountMessage}</p>}
        {signedIn?.emailVerified === true ? (
          <details className="rounded-card border border-line bg-card px-6 py-4 shadow-card">
            <summary className="cursor-pointer text-sm font-medium text-ink-2">Preview inbox (verification emails)</summary>
            <div className="mt-4 flex flex-col gap-3">
              <Emulated>email inbox</Emulated>
              <Button className="self-start" type="button" disabled={busy} onClick={() => void showInbox()}>
                Show preview inbox
              </Button>
              <p className="text-sm text-ink-2">Preview mode: verification links appear here instead of being sent by email.</p>
              {inbox.length > 0 && (
                <ul className="flex flex-col gap-2 text-sm" data-testid="dev-inbox">
                  {inbox.map((entry) => (
                    <li key={entry.token} className="flex flex-wrap items-center gap-2 break-all">
                      Verification for {entry.email}: <code>{entry.token}</code>{" "}
                      <Button className="min-h-9 px-3 py-1 text-[13px]" disabled={busy} onClick={() => void doVerify(entry.token)}>
                        Verify this email
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        ) : (
          <Card className="flex flex-col gap-3 p-6">
            <Emulated>email inbox</Emulated>
            <Button className="self-start" type="button" disabled={busy} onClick={() => void showInbox()}>
              Show preview inbox
            </Button>
            <p className="text-sm text-ink-2">Preview mode: verification links appear here instead of being sent by email.</p>
            {inbox.length > 0 && (
              <ul className="flex flex-col gap-2 text-sm" data-testid="dev-inbox">
                {inbox.map((entry) => (
                  <li key={entry.token} className="flex flex-wrap items-center gap-2 break-all">
                    Verification for {entry.email}: <code>{entry.token}</code>{" "}
                    <Button className="min-h-9 px-3 py-1 text-[13px]" disabled={busy} onClick={() => void doVerify(entry.token)}>
                      Verify this email
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {signedIn !== undefined && (
          <Card className="flex flex-col gap-5 p-6">
            <h3 className="font-display text-[26px] leading-tight font-normal">The dispute</h3>
            <div className="flex flex-wrap items-end gap-3">
              <Field htmlFor="filing-kind" label="Dispute type"><select id="filing-kind" className={controlClass} value={filingKind} onChange={(e) => setFilingKind(e.target.value)}>
                  <option value="TermSheet">Term sheet</option>
                  <option value="Safe">SAFE</option>
                  <option value="Msa">MSA</option>
                  <option value="Saas">SaaS agreement</option>
                  <option value="Services">Services agreement</option>
                </select>
              </Field>
              <Field htmlFor="respondent-name" label="Other party"><input id="respondent-name" type="text" className={controlClass} value={respondentName} onChange={(e) => setRespondentName(e.target.value)} />
              </Field>
              <Field htmlFor="respondent-email" label="Other party&apos;s email (optional)"><input id="respondent-email" type="email" className={controlClass} value={respondentEmail} onChange={(e) => setRespondentEmail(e.target.value)} />
              </Field>
              <Field htmlFor="claimant-name" label="Your name (optional, for the neutral conflict check)"><input id="claimant-name" type="text" className={controlClass} value={claimantName} onChange={(e) => setClaimantName(e.target.value)} />
              </Field>
              <Field htmlFor="claimant-company" label="Your company (optional)"><input id="claimant-company" type="text" className={controlClass} value={claimantCompany} onChange={(e) => setClaimantCompany(e.target.value)} />
              </Field>
              <Field htmlFor="respondent-company" label="Other party&apos;s company (optional)"><input id="respondent-company" type="text" className={controlClass} value={respondentCompany} onChange={(e) => setRespondentCompany(e.target.value)} />
              </Field>
              <Field htmlFor="related-entities" label="Related entities, comma separated (optional)"><input id="related-entities" type="text" className={controlClass} value={relatedEntities} onChange={(e) => setRelatedEntities(e.target.value)} />
              </Field>
              <Field htmlFor="claimant-place" label="You are"><select id="claimant-place" className={controlClass} value={claimantPlace} onChange={(e) => setClaimantPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </Field>
              <Field htmlFor="respondent-place" label="The other party is"><select id="respondent-place" className={controlClass} value={respondentPlace} onChange={(e) => setRespondentPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </Field>
              <Field htmlFor="filing-amount" label="Amount in dispute ($)"><input id="filing-amount" type="number" min="0" className={controlClass} value={filingAmount} onChange={(e) => setFilingAmount(e.target.value)} />
              </Field>
              <Field htmlFor="filing-basis" label="Basis"><select id="filing-basis" className={controlClass} value={filingBasis} onChange={(e) => setFilingBasis(e.target.value === "invitation" ? "invitation" : "clause")}>
                  <option value="clause">The contract contains the clause</option>
                  <option value="invitation">No clause: invite the other party to agree</option>
                </select>
              </Field>
            </div>
            {filingBasis === "clause" && (
              <div className="flex flex-wrap items-end gap-3">
                <Field htmlFor="contract-file" label="Contract (upload)"><input id="contract-file" type="file" className="text-sm font-normal" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" onChange={(e) => setContractFile(e.target.files?.[0])} />
                </Field>
                <Field htmlFor="clause-reference" label="Identify the clause (number or words)"><input id="clause-reference" type="text" className={controlClass} value={clauseReference} onChange={(e) => setClauseReference(e.target.value)} />
                </Field>
                <Field htmlFor="filing-mode" label="Resolution type"><select id="filing-mode" className={controlClass} value={filingMode} onChange={(e) => setFilingMode(e.target.value === "ModeD" ? "ModeD" : "ModeB")}>
                    <option value="ModeB">Settlement proposal: binding when both parties sign</option>
                    <option value="ModeD">Arbitrator award: adopted and signed by a human arbitrator</option>
                  </select>
                </Field>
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
                <Field htmlFor="filing-fee-allocation" label="The clause allocates the fee"><select id="filing-fee-allocation" className={controlClass} value={filingFeeAllocation} onChange={(e) => setFilingFeeAllocation(e.target.value)}>
                    <option value="50">Split 50/50</option>
                    <option value="100">Claimant pays all of it</option>
                    <option value="0">Respondent pays all of it</option>
                  </select>
                </Field>
                <Field htmlFor="filing-clause-model" label="The clause names the model"><select id="filing-clause-model" className={controlClass} value={filingClauseModel} onChange={(e) => setFilingClauseModel(e.target.value === "Claude" || e.target.value === "Gemini" ? e.target.value : "DefaultModel")}>
                    <option value="DefaultModel">No model named (the default applies)</option>
                    <option value="Claude">Claude</option>
                    <option value="Gemini">Gemini</option>
                  </select>
                </Field>
                <Field htmlFor="filing-review" label="The clause&apos;s review setting"><select id="filing-review" className={controlClass} value={filingReview} onChange={(e) => setFilingReview(e.target.value === "ReviewAlways" || e.target.value === "ReviewOff" ? e.target.value : "ReviewAsRequired")}>
                    <option value="ReviewAsRequired">As the Platform Rules require</option>
                    <option value="ReviewAlways">Always required</option>
                    <option value="ReviewOff">Off under the clause</option>
                  </select>
                </Field>
                <Field htmlFor="filing-seat" label="Seat / governing law"><select id="filing-seat" className={controlClass} value={filingSeat} onChange={(e) => setFilingSeat(e.target.value)}>
                    <option value="New York">New York (the default seat)</option>
                    <option value="California">California (restricted for arbitrator awards)</option>
                  </select>
                </Field>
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
                    <span>California safeguards (SB 574): the arbitrator must confirm they decide personally, and AI use is disclosed to the parties. Without this, a California arbitrator-award filing is refused.</span>
                  </label>
                )}
              </div>
            )}
            <p data-testid="filing-notice" className="rounded-xl bg-warn-bg px-[18px] py-3.5 text-sm leading-relaxed text-warn-ink">{NOTICE_TEXT}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" aria-pressed={filingNoticeSeen} className={filingNoticeSeen ? "border-ok bg-ok-bg text-ok" : ""} onClick={() => setFilingNoticeSeen(!filingNoticeSeen)}>
                I acknowledge the notice above
              </Button>
              <Button variant="primary" type="button" disabled={busy || !filingNoticeSeen} aria-describedby={filingNoticeSeen ? undefined : "filing-hint"} onClick={() => void doFile()}>
                File the dispute
              </Button>
            </div>
            {!filingNoticeSeen && (
              <p id="filing-hint" className="text-[13px] text-warn">
                Acknowledge the notice above to file.
              </p>
            )}
            {filingMessage !== undefined && <p role="status" data-testid="filing-result">{filingMessage}</p>}
          </Card>
        )}
        {signedIn !== undefined && (
          <div className="flex flex-col gap-2">
            <h3 className="font-display text-[26px] leading-tight font-normal">Your dashboard</h3>
            {dashboard.length === 0 ? (
              <p className="text-muted">No disputes filed yet.</p>
            ) : (
              <ul className="flex flex-col gap-2" data-testid="dashboard">
                {dashboard.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-2 rounded-btn border border-line bg-card px-3.5 py-2.5 text-sm">
                    <PartyDot party={entry.role === "respondent" ? "respondent" : "claimant"} />
                    <span>
                    {entry.role === "respondent" ? `${entry.kind} — you are the respondent (filed against you)` : `${entry.kind} v. ${entry.respondentName}`} — $
                    {entry.amount.toLocaleString("en-US")}, fee per party {entry.fee === QUOTED ? "quoted" : `$${entry.fee}`}, Platform Rules v{entry.rulesVersion}, phase{" "}
                    {entry.phase}
                    {entry.underClause ? `, filed under the clause${entry.clauseReference !== undefined ? ` (${entry.clauseReference})` : ""}` : ", invitation awaiting the respondent's agreement"}
                    {entry.role === "respondent" && entry.respondentPaid === true ? ", your share paid" : ""}
                    {entry.role !== "respondent" && entry.claimantPaid === true ? ", your share paid" : ""}
                    </span>
                    <a
                      href={`/disputes/${entry.id}`}
                      className="shrink-0 text-xs font-semibold"
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        openDispute(entry.id);
                      }}
                    >
                      Open
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {signedIn?.emailVerified && (
          <details className="rounded-card border border-line bg-card px-6 py-4 shadow-card">
            <summary className="cursor-pointer text-sm font-medium text-ink-2">Developer &amp; API access (personal access tokens)</summary>
            <div aria-label="Personal access tokens" className="mt-4 flex flex-col gap-3">
              <h3 className="font-display text-[26px] leading-tight font-normal">Personal access tokens for your software</h3>
              <p className="text-sm">
                A token acts only as you, in your party role, scoped to the disputes you choose (or all of yours), read-only or read-write. It is
                shown once and stored only as a hash. Acts that bind you, pay, or set your private limit still need you in the web app. Tokens an AI
                assistant received when you approved it (OAuth) are listed here too and revoked here, in the same place.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <Field htmlFor="token-name" label="Token name"><input id="token-name" className={controlClass} value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
                </Field>
                <Field htmlFor="token-access" label="Access"><select id="token-access" className={controlClass} value={tokenAccess} onChange={(e) => setTokenAccess(e.target.value === "read-only" ? "read-only" : "read-write")}>
                    <option value="read-write">Read-write</option>
                    <option value="read-only">Read-only</option>
                  </select>
                </Field>
                <Field htmlFor="token-scope" label="Disputes"><select id="token-scope" className={controlClass} value={tokenScope} onChange={(e) => setTokenScope(e.target.value === "chosen" ? "chosen" : "all")}>
                    <option value="all">All my disputes</option>
                    <option value="chosen">Chosen disputes</option>
                  </select>
                </Field>
                {tokenScope === "chosen" && (
                  <Field htmlFor="token-disputes" label="Dispute ids (comma separated)"><input id="token-disputes" className={controlClass} value={tokenDisputes} onChange={(e) => setTokenDisputes(e.target.value)} />
                  </Field>
                )}
                <Button type="button" disabled={busy} onClick={() => void doCreateToken()}>
                  Create token
                </Button>
              </div>
              {tokenSecretOnce !== undefined && (
                <p role="status" data-testid="token-secret-once">
                  Your new token (shown once): <code className="break-all">{tokenSecretOnce}</code>
                </p>
              )}
              {tokenMessage !== undefined && <p role="status">{tokenMessage}</p>}
              <ul className="flex flex-col gap-2 text-sm" data-testid="api-tokens">
                {apiTokens.map((token) => (
                  <li key={token.id} className="flex flex-wrap items-center gap-2">
                    {token.name} — {token.access}, {token.scope === "all" ? "all my disputes" : `chosen disputes (${token.disputeIds.length})`}
                    {token.revoked ? " (revoked)" : ""}{" "}
                    {!token.revoked && (
                      <Button className="min-h-9 px-3 py-1 text-[13px]" disabled={busy} onClick={() => void doRevokeToken(token.id)}>
                        Revoke
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
      </Section>
    </>
  );
}
