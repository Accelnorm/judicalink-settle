import type { ScreenContext } from "../appContext.ts";
import { tierLabel } from "../helpers.tsx";
import { PRIVILEGE_WARNING_TEXT } from "../uploads.ts";
import type { SubmissionKindName, SubmissionTierName } from "../api.ts";
import { Button, Section, Field } from "../components.tsx";

export function SubmissionsScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, scoped, subTier, setSubTier, subKind, setSubKind, subTitle, setSubTitle, subText, setSubText, subFile, setSubFile, subLimit, setSubLimit, subPrivilegeSeen, setSubPrivilegeSeen, subMessage, isFiledReal, myRole, doSubmitSubmission } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && signedIn?.emailVerified === true && myRole !== undefined && (
            <Section label="Submissions in three tiers" id="submissions" className="flex flex-col gap-2" title="Submissions in three tiers">
              <p>
                Tier 1 is the shared record both sides see. Tier 2 is confidential to the neutral: you, your own advocate
                when arguing deal terms, the neutral step and the reviewer see it, and the other side never does. Tier 3 is
                a private limit only code sees: no model and no person sees the amount, and the only output is the boolean
                signal whether a proposal falls within both limits. This list is scoped to you as the signed-in party.
              </p>
              <p data-testid="submission-privilege-warning">{scoped?.privilegeWarning ?? PRIVILEGE_WARNING_TEXT}</p>
              <div className="flex flex-wrap items-end gap-3">
                <Field htmlFor="submission-tier" label="Tier"><select
                    id="submission-tier"
                    className="rounded border px-2 py-1"
                    value={subTier}
                    onChange={(e) => setSubTier(e.target.value as SubmissionTierName)}
                  >
                    <option value="Tier1Shared">Tier 1: shared record</option>
                    <option value="Tier2Confidential">Tier 2: confidential to the neutral</option>
                    <option value="Tier3PrivateLimit">Tier 3: private limit</option>
                  </select>
                </Field>
                {subTier !== "Tier3PrivateLimit" && (
                  <>
                    <Field htmlFor="submission-kind" label="Type"><select
                        id="submission-kind"
                        className="rounded border px-2 py-1"
                        value={subKind}
                        onChange={(e) => setSubKind(e.target.value as SubmissionKindName)}
                      >
                        <option value="document">Document</option>
                        <option value="argument">Argument</option>
                      </select>
                    </Field>
                    <Field htmlFor="submission-title" label="Title"><input id="submission-title" type="text" className="rounded border px-2 py-1" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
                    </Field>
                    <Field htmlFor="submission-file" label="Document file"><input id="submission-file" type="file" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" onChange={(e) => setSubFile(e.target.files?.[0])} />
                    </Field>
                  </>
                )}
              </div>
              {subTier === "Tier3PrivateLimit" ? (
                <Field htmlFor="submission-limit" label="Private limit amount ($, optional)"><input id="submission-limit" type="number" min="0" className="rounded border px-2 py-1" value={subLimit} onChange={(e) => setSubLimit(e.target.value)} />
                </Field>
              ) : (
                <Field htmlFor="submission-text" label="Document or argument text"><textarea id="submission-text" rows={4} className="block w-full rounded border px-2 py-1" value={subText} onChange={(e) => setSubText(e.target.value)} />
                </Field>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  aria-pressed={subPrivilegeSeen}
                  onClick={() => setSubPrivilegeSeen(!subPrivilegeSeen)}
                >
                  I have read the privilege warning above
                </Button>
                <Button
                  type="button"
                  disabled={busy || !subPrivilegeSeen || (subTier !== "Tier3PrivateLimit" && subText.trim() === "" && subFile === undefined)}
                  onClick={() => void doSubmitSubmission()}
                >
                  Submit
                </Button>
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
            </Section>
          )}
    </>
  );
}
