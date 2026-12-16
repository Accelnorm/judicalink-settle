import type { ScreenContext } from "../appContext.ts";
import { tierLabel } from "../helpers.tsx";
import { PRIVILEGE_WARNING_TEXT } from "../uploads.ts";
import type { SubmissionKindName, SubmissionTierName } from "../api.ts";
import { Badge, Button, Section, Field, PartyDot } from "../components.tsx";

const tiers: readonly { readonly tier: SubmissionTierName; readonly eyebrow: string; readonly title: string; readonly who: string }[] = [
  { tier: "Tier1Shared", eyebrow: "Shared", title: "Shared record", who: "Seen by both parties, both advocates, the neutral step and the reviewer." },
  { tier: "Tier2Confidential", eyebrow: "Confidential", title: "Confidential to the neutral", who: "Seen by you, your own advocate for deal terms, the neutral step and the reviewer. Never by the other side." },
  { tier: "Tier3PrivateLimit", eyebrow: "Private", title: "Your private limit", who: "Only code sees it: no person and no AI model sees the amount. Both sides learn only whether a proposal falls within both limits." },
];

const inputClass = "rounded-btn border border-line-2 bg-white px-3 py-2.5 text-sm font-normal text-ink";

export function SubmissionsScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, scoped, subTier, setSubTier, subKind, setSubKind, subTitle, setSubTitle, subText, setSubText, subFile, setSubFile, subLimit, setSubLimit, subPrivilegeSeen, setSubPrivilegeSeen, subMessage, isFiledReal, myRole, doSubmitSubmission } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && signedIn?.emailVerified === true && myRole !== undefined && (
            <Section label="Submissions" id="submissions" className="flex flex-col gap-5" title="Submissions &amp; confidentiality">
              <p className="max-w-[780px] text-base leading-relaxed text-ink-2">
                Choose who can see each submission. The shared record is visible to both sides. Confidential-to-neutral
                material is seen only by you, your own advocate when arguing deal terms, the neutral step and the reviewer —
                never the other side. Your private settlement limit is seen only by code: no model and no person sees the
                amount, and the only output is whether a proposal falls within both limits.
              </p>
              <p data-testid="submission-privilege-warning" className="rounded-xl bg-warn-bg px-[18px] py-3.5 text-sm leading-relaxed text-warn-ink">
                {scoped?.privilegeWarning ?? PRIVILEGE_WARNING_TEXT}
              </p>
              <div className="grid items-stretch gap-6 lg:grid-cols-3">
                {tiers.map((tier) => {
                  const night = tier.tier === "Tier3PrivateLimit";
                  const items = scoped?.submissions.filter((item) => item.tier === tier.tier) ?? [];
                  return (
                    <section
                      key={tier.tier}
                      aria-label={tier.title}
                      data-testid={`tier-card-${tier.tier}`}
                      className={`flex flex-col gap-4 rounded-card p-6 ${night ? "bg-ink text-white" : "border border-line bg-card shadow-card"} ${subTier === tier.tier ? (night ? "ring-2 ring-claimant-hi" : "ring-2 ring-claimant") : ""}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-eyebrow font-semibold uppercase tracking-[0.08em] ${night ? "text-faint" : "text-muted"}`}>{tier.eyebrow}</span>
                        {night && <Badge variant="night" className="border-night-line">Never shown to the other side</Badge>}
                      </div>
                      <h3 className="font-display text-[30px] leading-[1.1] font-normal">{tier.title}</h3>
                      <p className={`text-[13px] leading-normal ${night ? "text-soft" : "text-muted"}`}>{tier.who}</p>
                      {scoped !== undefined && (
                        <ul className="flex flex-col gap-2">
                          {items.length === 0 ? (
                            <li className={`text-[13px] ${night ? "text-soft" : "text-muted"}`}>Nothing submitted here from you yet.</li>
                          ) : (
                            items.map((item) => (
                              <li
                                key={`${item.tier}-${item.id}-${item.owner}`}
                                className={`flex flex-wrap justify-between gap-2 rounded-btn border px-3.5 py-2.5 text-sm ${night ? "border-night-line" : "border-line"}`}
                              >
                                <span className="min-w-0 break-words">
                                  {item.kind === "private-limit" ? (item.given === true ? "Limit given" : "No limit given") : item.title ?? item.text ?? item.kind}
                                </span>
                                <span className={night ? "text-soft" : "text-muted"}>{item.kind === "private-limit" ? "amount hidden" : item.kind}</span>
                              </li>
                            ))
                          )}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
              <div
                className={`flex flex-col gap-4 rounded-card p-6 ${subTier === "Tier3PrivateLimit" ? "on-dark bg-ink text-white [&_label]:text-white!" : "border border-line bg-card shadow-card"}`}
                data-testid="submission-form"
              >
                <h3 className="font-display text-[26px] leading-tight font-normal">Add to {tiers.find((tier) => tier.tier === subTier)?.title.toLowerCase()}</h3>
                <div className="flex flex-wrap items-end gap-3">
                  <Field htmlFor="submission-tier" label="Visibility"><select
                      id="submission-tier"
                      className={inputClass}
                      value={subTier}
                      onChange={(e) => setSubTier(e.target.value as SubmissionTierName)}
                    >
                      <option value="Tier1Shared">Shared record (visible to both parties)</option>
                      <option value="Tier2Confidential">Confidential to the neutral (never shown to the other side)</option>
                      <option value="Tier3PrivateLimit">Private settlement limit (code-only, amount hidden)</option>
                    </select>
                  </Field>
                  {subTier !== "Tier3PrivateLimit" && (
                    <>
                      <Field htmlFor="submission-kind" label="Type"><select
                          id="submission-kind"
                          className={inputClass}
                          value={subKind}
                          onChange={(e) => setSubKind(e.target.value as SubmissionKindName)}
                        >
                          <option value="document">Document</option>
                          <option value="argument">Argument</option>
                        </select>
                      </Field>
                      <Field htmlFor="submission-title" label="Title"><input id="submission-title" type="text" className={inputClass} value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
                      </Field>
                      <Field htmlFor="submission-file" label="Document file" className="rounded-btn border-2 border-dashed border-line-2 px-4 py-3"><input id="submission-file" type="file" className="text-sm font-normal" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" onChange={(e) => setSubFile(e.target.files?.[0])} />
                      </Field>
                    </>
                  )}
                </div>
                {subTier === "Tier3PrivateLimit" ? (
                  <Field htmlFor="submission-limit" label="Private limit amount ($, optional)"><input id="submission-limit" type="number" min="0" className="max-w-xs rounded-btn border border-night-line bg-night-2 px-3.5 py-3 text-[30px] font-semibold text-white" value={subLimit} onChange={(e) => setSubLimit(e.target.value)} />
                  </Field>
                ) : (
                  <Field htmlFor="submission-text" label="Document or argument text"><textarea id="submission-text" rows={4} className={`block w-full ${inputClass}`} value={subText} onChange={(e) => setSubText(e.target.value)} />
                  </Field>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-card px-6 py-[18px] shadow-card">
                <p className="flex items-center gap-2 text-sm text-ink-2" data-testid="submission-round">
                  <PartyDot party={myRole === "respondent" ? "respondent" : "claimant"} />
                  Round {dispute.round} of at most 3
                  {dispute.deadline >= 0 ? ` · the deadline is day ${dispute.deadline}` : " · no deadline is running yet, because no proposal has been delivered"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    aria-pressed={subPrivilegeSeen}
                    className={subPrivilegeSeen ? "border-ok bg-ok-bg text-ok" : ""}
                    onClick={() => setSubPrivilegeSeen(!subPrivilegeSeen)}
                  >
                    {subPrivilegeSeen && <span aria-hidden="true">{"\u2713 "}</span>}I have read the privilege warning above
                  </Button>
                  <Button
                    variant="primary"
                    type="button"
                    disabled={busy || !subPrivilegeSeen || (subTier !== "Tier3PrivateLimit" && subText.trim() === "" && subFile === undefined)}
                    onClick={() => void doSubmitSubmission()}
                  >
                    Submit
                  </Button>
                </div>
              </div>
              {subMessage !== undefined && (
                <p role="status" data-testid="submission-result" className="flex items-start gap-2 rounded-xl bg-ok-bg px-[18px] py-3.5 text-sm leading-relaxed text-ok">
                  <span aria-hidden="true" className="font-semibold">{"\u2713"}</span>
                  <span>{subMessage}</span>
                </p>
              )}
              {scoped !== undefined ? (
                <div className="grid gap-6 md:grid-cols-3">
                  <div className="flex flex-col gap-2">
                    <h3 className="font-semibold">Your submissions</h3>
                    {scoped.submissions.length === 0 ? (
                      <p className="text-sm text-muted">No submissions yet.</p>
                    ) : (
                      <ul className="flex flex-col gap-1.5 text-sm text-ink-2" data-testid="submissions-list">
                        {scoped.submissions.map((item) => (
                          <li key={`${item.tier}-${item.id}-${item.owner}`}>
                            {tierLabel(item.tier)} ({item.owner}, {item.kind})
                            {item.kind === "private-limit" ? `: ${item.given === true ? "limit given" : "no limit given"}` : `: ${item.title ?? ""}${item.text !== undefined && item.text !== "" ? ` — ${item.text}` : ""}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <h3 className="font-semibold">Submission log (scoped to you; no content)</h3>
                    {scoped.submissionLog.length === 0 ? (
                      <p className="text-sm text-muted">Nothing submitted yet.</p>
                    ) : (
                      <ul className="flex flex-col gap-1.5 text-sm text-ink-2" data-testid="submission-log">
                        {scoped.submissionLog.map((entry) => (
                          <li key={entry.seq}>
                            #{entry.seq} {tierLabel(entry.tier)} ({entry.owner}, {entry.kind})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <h3 className="font-semibold">Derived outputs visible to both parties</h3>
                    <ul className="flex flex-col gap-1.5 text-sm text-ink-2" data-testid="permitted-outputs">
                      {scoped.permittedDerivedOutputs.map((output) => (
                        <li key={output.id}>{output.label}</li>
                      ))}
                    </ul>
                    {scoped.limitsSignal !== null && (
                      <p data-testid="limits-signal" className="text-sm">
                        Limits signal: {scoped.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"} (boolean only; no amount is shown).
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p>Sign in as a party to this dispute to see your scoped submissions.</p>
              )}
            </Section>
          )}
    </>
  );
}
