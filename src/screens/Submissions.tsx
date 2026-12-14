import type { ScreenContext } from "../appContext.ts";
import { tierLabel } from "../helpers.tsx";
import { PRIVILEGE_WARNING_TEXT } from "../uploads.ts";
import type { SubmissionKindName, SubmissionTierName } from "../api.ts";

export function SubmissionsScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, scoped, subTier, setSubTier, subKind, setSubKind, subTitle, setSubTitle, subText, setSubText, subFile, setSubFile, subLimit, setSubLimit, subPrivilegeSeen, setSubPrivilegeSeen, subMessage, isFiledReal, myRole, doSubmitSubmission } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && signedIn?.emailVerified === true && myRole !== undefined && (
            <section aria-label="Submissions in three tiers" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">Submissions in three tiers</h2>
              <p>
                Tier 1 is the shared record both sides see. Tier 2 is confidential to the neutral: you, your own advocate
                when arguing deal terms, the neutral step and the reviewer see it, and the other side never does. Tier 3 is
                a private limit only code sees: no model and no person sees the amount, and the only output is the boolean
                signal whether a proposal falls within both limits. This list is scoped to you as the signed-in party.
              </p>
              <p data-testid="submission-privilege-warning">{scoped?.privilegeWarning ?? PRIVILEGE_WARNING_TEXT}</p>
              <div className="flex flex-wrap items-end gap-3">
                <label htmlFor="submission-tier">
                  Tier
                  <select
                    id="submission-tier"
                    className="ml-2 rounded border px-2 py-1"
                    value={subTier}
                    onChange={(e) => setSubTier(e.target.value as SubmissionTierName)}
                  >
                    <option value="Tier1Shared">Tier 1: shared record</option>
                    <option value="Tier2Confidential">Tier 2: confidential to the neutral</option>
                    <option value="Tier3PrivateLimit">Tier 3: private limit</option>
                  </select>
                </label>
                {subTier !== "Tier3PrivateLimit" && (
                  <>
                    <label htmlFor="submission-kind">
                      Type
                      <select
                        id="submission-kind"
                        className="ml-2 rounded border px-2 py-1"
                        value={subKind}
                        onChange={(e) => setSubKind(e.target.value as SubmissionKindName)}
                      >
                        <option value="document">Document</option>
                        <option value="argument">Argument</option>
                      </select>
                    </label>
                    <label htmlFor="submission-title">
                      Title
                      <input id="submission-title" type="text" className="ml-2 rounded border px-2 py-1" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
                    </label>
                    <label htmlFor="submission-file">
                      Document file
                      <input id="submission-file" type="file" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" className="ml-2" onChange={(e) => setSubFile(e.target.files?.[0])} />
                    </label>
                  </>
                )}
              </div>
              {subTier === "Tier3PrivateLimit" ? (
                <label htmlFor="submission-limit">
                  Private limit amount ($, optional)
                  <input id="submission-limit" type="number" min="0" className="ml-2 rounded border px-2 py-1" value={subLimit} onChange={(e) => setSubLimit(e.target.value)} />
                </label>
              ) : (
                <label htmlFor="submission-text">
                  Document or argument text
                  <textarea id="submission-text" rows={4} className="ml-2 block w-full rounded border px-2 py-1" value={subText} onChange={(e) => setSubText(e.target.value)} />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={subPrivilegeSeen}
                  className="rounded border px-3 py-1 disabled:opacity-40"
                  onClick={() => setSubPrivilegeSeen(!subPrivilegeSeen)}
                >
                  I have read the privilege warning above
                </button>
                <button
                  type="button"
                  className="rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy || !subPrivilegeSeen || (subTier !== "Tier3PrivateLimit" && subText.trim() === "" && subFile === undefined)}
                  onClick={() => void doSubmitSubmission()}
                >
                  Submit
                </button>
              </div>
              {subMessage !== undefined && <p role="status" data-testid="submission-result">{subMessage}</p>}
              {scoped !== undefined ? (
                <>
                  <div>
                    <h3 className="font-semibold">Your submissions</h3>
                    {scoped.submissions.length === 0 ? (
                      <p>No submissions yet.</p>
                    ) : (
                      <ul className="list-disc pl-6" data-testid="submissions-list">
                        {scoped.submissions.map((item) => (
                          <li key={`${item.tier}-${item.id}-${item.owner}`}>
                            {tierLabel(item.tier)} ({item.owner}, {item.kind})
                            {item.kind === "private-limit" ? `: ${item.given === true ? "limit given" : "no limit given"}` : `: ${item.title ?? ""}${item.text !== undefined && item.text !== "" ? ` — ${item.text}` : ""}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold">Submission log (scoped to you; no content)</h3>
                    {scoped.submissionLog.length === 0 ? (
                      <p>Nothing submitted yet.</p>
                    ) : (
                      <ul className="list-disc pl-6" data-testid="submission-log">
                        {scoped.submissionLog.map((entry) => (
                          <li key={entry.seq}>
                            #{entry.seq} {tierLabel(entry.tier)} ({entry.owner}, {entry.kind})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold">Derived outputs visible to both parties</h3>
                    <ul className="list-disc pl-6" data-testid="permitted-outputs">
                      {scoped.permittedDerivedOutputs.map((output) => (
                        <li key={output.id}>{output.label}</li>
                      ))}
                    </ul>
                    {scoped.limitsSignal !== null && (
                      <p data-testid="limits-signal">
                        Limits signal: {scoped.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"} (boolean only; no amount is shown).
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p>Sign in as a party to this dispute to see your scoped submissions.</p>
              )}
            </section>
          )}
    </>
  );
}
