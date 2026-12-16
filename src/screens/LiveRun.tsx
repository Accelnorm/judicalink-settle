import type { ScreenContext } from "../appContext.ts";
import { canAskCrossCheck, canChooseModel, canWithdrawCrossCheck, isClosed } from "../../gen/dispute.ts";
import { modelVersion } from "../../gen/models.ts";
import { modelConfigFor } from "../model.ts";
import type { CitationCheck } from "../citations.ts";
import { money, liveRunLabel } from "../helpers.tsx";
import { Button, Section, panel } from "../components.tsx";
import { AiRunReceipt, Authorities, BigNumber, BothSides, DealTerms, DocHeader, DocSection, docStatus, Figures, ProposalDoc, Reasoning, StatusBadge } from "../proposalDocument.tsx";

export function LiveRunScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, scoped, liveRun, geminiAllowed, liveProposal, liveMessage, isFiledReal, myRole, doStartLive, doStepLive, doFlagForReview, doAskReviewOff, doChooseModel, doAskCrossCheck, doWithdrawCrossCheck } = context;
  if (dispute === undefined) return null;
  const previousRoundOnly = liveRun?.stage === "claimant-merits" || liveRun?.stage === "respondent-merits" || liveRun?.stage === "neutral-merits" || liveRun?.stage === "deal-terms";
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <Section label="Live proposal run" className={panel} title="Live proposal run on the real submissions">
              <p>
                Once this dispute is open, the required fee shares are paid and both sides have submitted, the merits
                advocates and the neutral step run on the shared record and advocate output built from it alone. A later deal-terms
                step may use each side&apos;s confidential material and cannot change the merits number. In preview mode, model responses are
                simulated deterministically without calling an external AI provider, and every citation is checked before it is shown.
              </p>
              <p data-testid="live-leak-note">
                Before delivery, a leak check compares the proposal text and reasoning with each party&apos;s confidential material:
                normalised passages of 5 or more tokens flag verbatim, 30% or more of a confidential text&apos;s normalised
                3-token passages flags near-verbatim, and a confidential text shorter than 5 tokens flags when its whole
                normalised text appears verbatim. A flagged candidate is regenerated once without confidential inputs, or held
                for a human reviewer and not delivered. This is a check, not a proof: it cannot catch every paraphrase,
                partial short phrase or other leak.
              </p>
              {liveRun === undefined ? (
                <p data-testid="live-progress">No live run yet. It starts only when the dispute is open, the required shares are paid and both sides have submitted.</p>
              ) : (
                <p role="status" data-testid="live-progress">
                  {liveRunLabel(liveRun)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {liveRun === undefined && (
                  <Button type="button" disabled={busy} onClick={() => void doStartLive()}>
                    Start the live run
                  </Button>
                )}
                {liveRun !== undefined &&
                  liveRun.stage !== "done" &&
                  liveRun.stage !== "held-for-reviewer" && (
                    <Button type="button" disabled={busy} onClick={() => void doStepLive()}>
                      Run the next step
                    </Button>
                  )}
                {liveRun?.stage === "done" && dispute.phase === "Open" && (
                  <Button type="button" disabled={busy} onClick={() => void doStartLive()}>
                    Start the next round
                  </Button>
                )}
              </div>
              {liveMessage !== undefined && <p role="status" data-testid="live-result">{liveMessage}</p>}
              <p data-testid="review-status">
                Human review:{" "}
                {liveRun?.review?.status === "awaiting-review"
                  ? "this proposal is waiting for a reviewer and will not be delivered until they approve it."
                  : liveRun?.review?.status === "held-for-reviewer"
                    ? "this candidate is held for a human reviewer and has not been delivered."
                    : liveRun?.review?.status === "approved"
                      ? "a reviewer has approved this proposal; the run's delivery step delivers it next."
                      : liveRun?.review?.label !== null && liveRun?.review?.label !== undefined
                        ? `${liveRun.review.label}.`
                        : "no proposal is waiting for review on this dispute."}
              </p>
              {!dispute.demo && dispute.phase !== "Delivered" && !isClosed(dispute.phase) && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" disabled={busy || dispute.flagged} onClick={() => void doFlagForReview()}>
                    Flag this case for human review
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || dispute.reviewOffAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                    onClick={() => void doAskReviewOff()}
                  >
                    Ask to turn review off (needs both parties)
                  </Button>
                </div>
              )}
              {dispute.reviewOffAsks.length > 0 && (
                <p data-testid="review-off-asks">Turn review off asks recorded from: {dispute.reviewOffAsks.join(", ")}. It takes both parties or the clause; neither party can do it alone.</p>
              )}
              <p data-testid="model-choice">
                Model for every run of this dispute: {dispute.model} ({modelVersion(dispute.model)}). Both advocates and the neutral step use that same model and
                settings.{" "}
                {dispute.terms.model.tag === "Pick" ? (
                  <>
                    The clause named {dispute.model} ({modelVersion(dispute.model)}), so that model is in place for this dispute and neither party can return to Claude alone or change the model by their own ask: a party&apos;s
                    model choice cannot override the clause.
                  </>
                ) : (
                  <>
                    Choosing Gemini instead of the default Claude takes both parties or the clause, and is recorded in the audit log with its version; asking for Claude, the default, before the first run takes effect at once, so
                    either party can return to Claude alone then.
                  </>
                )}{" "}
                {geminiAllowed
                  ? "Gemini is switched on for real disputes by the operator."
                  : "Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on, so it is not offered here yet."}
              </p>
              {geminiAllowed && canChooseModel(dispute, myRole === "respondent" ? "Respondent" : "Claimant", "Gemini") && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={busy || (dispute.askedModel === "Gemini" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                    onClick={() => void doChooseModel("Gemini")}
                  >
                    Choose Gemini (needs both parties)
                  </Button>
                </div>
              )}
              {(dispute.model === "Gemini" || dispute.askedModel === "Gemini") &&
                canChooseModel(dispute, myRole === "respondent" ? "Respondent" : "Claimant", "Claude") && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={busy || (dispute.askedModel === "Claude" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                      onClick={() => void doChooseModel("Claude")}
                    >
                      Choose Claude, the default (takes effect at once)
                    </Button>
                  </div>
                )}
              {dispute.modelAsks.length > 0 && (dispute.askedModel !== dispute.model || dispute.modelAsks.length < 2) && (
                <p data-testid="model-asks">Model asks (for {dispute.askedModel}) recorded from: {dispute.modelAsks.join(", ")}. {dispute.terms.model.tag === "Pick" ? "The clause named the model, so a party's ask cannot change it or return this dispute to Claude alone." : dispute.askedModel === "Claude" ? "Asking for Claude, the default, takes effect at once, so Claude is already the model in place and either party can choose it alone." : "Choosing Gemini takes both parties or the clause; neither party can choose Gemini alone."}</p>
              )}
              {!dispute.demo && (
                <p data-testid="cross-check-choice">
                  Cross-check for disputes over $1M: {dispute.amount > 1000000 ? (dispute.terms.crossCheck ? "the clause turned it on, so the other provider runs as a second model beside this dispute's model" : dispute.crossCheckAsks.length > 0 ? `a party asked for it (recorded from: ${dispute.crossCheckAsks.join(", ")}), so the other provider will run as a second model beside this dispute's model` : "neither the clause nor a party has turned it on, so only this dispute's model runs") : "this dispute is not over $1M, so no cross-check runs on it"}
                  {dispute.amount > 1000000 && dispute.crossCheckAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant") ? ", and you can withdraw your own ask before the first run — neither party can withdraw the other's" : ""}
                  {dispute.amount > 1000000 ? `. If the two merits numbers differ by more than 10%, the proposal escalates to a human reviewer, who sees both numbers before approving; the one proposal both parties receive states whether the cross-check ran and whether it escalated, and carries no second number.` : ""}
                </p>
              )}
              {!dispute.demo && canAskCrossCheck(dispute, myRole === "respondent" ? "Respondent" : "Claimant") && !dispute.crossCheckAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant") && !dispute.terms.crossCheck && (
                <Button type="button" disabled={busy} onClick={() => void doAskCrossCheck()}>
                  Ask for a cross-check (second model)
                </Button>
              )}
              {!dispute.demo && canWithdrawCrossCheck(dispute, myRole === "respondent" ? "Respondent" : "Claimant") && (
                <Button type="button" disabled={busy} onClick={() => void doWithdrawCrossCheck()}>
                  Withdraw my cross-check ask (before the first run)
                </Button>
              )}
              {liveRun?.stage === "held-for-reviewer" && (
                <p data-testid="live-held">
                  Held for a human reviewer (visible here as a flag only, with no confidential text or passage): no proposal was
                  drafted from the flagged candidate and nothing was delivered.
                </p>
              )}
              {liveRun?.leakStatus !== undefined && liveRun.stage !== "held-for-reviewer" && (
                <p data-testid="live-leak-status">
                  Leak check: {liveRun.leakStatus === "passed" ? "passed on the first candidate." : "flagged the first candidate; the regenerated candidate without confidential inputs passed."}{" "}
                  The check is not a proof that no confidential text leaked.
                </p>
              )}
              <BothSides
                claimant={liveRun?.claimantCase}
                respondent={liveRun?.respondentCase}
                claimantHeading="Claimant merits case (built from the shared record only)"
                respondentHeading="Respondent merits case (built from the shared record only)"
              />
              {liveProposal?.proposal !== null && liveProposal?.proposal !== undefined && (
                <ProposalDoc testId="live-proposal">
                  <DocHeader eyebrow={`Proposed settlement · version ${liveProposal.proposal.version}`} title={`Proposal version ${liveProposal.proposal.version} — the same for both parties`}>
                    {!previousRoundOnly && <StatusBadge status={docStatus(liveRun?.review, dispute.phase)} version={liveProposal.proposal.version} />}
                  </DocHeader>
                  {liveProposal.proposal.respondentAbsent && (
                    <p className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-ink">Respondent did not participate: this proposal is labelled accordingly and binds nobody while they are absent.</p>
                  )}
                  <BigNumber label="Merits number" value={liveProposal.proposal.merits.number} testId="live-merits" />
                  <Figures
                    items={[
                      ["Chance of the claimant prevailing", `${liveProposal.proposal.merits.chancePercent}%`],
                      ["Damages if the claimant prevails", money(liveProposal.proposal.merits.damages)],
                      ["Claimant's expected costs", money(liveProposal.proposal.merits.claimantCosts)],
                      ["Respondent's expected costs", money(liveProposal.proposal.merits.respondentCosts)],
                      [
                        "Time adjustment",
                        liveProposal.proposal.merits.timeAdjustment < 0
                          ? `less ${money(-liveProposal.proposal.merits.timeAdjustment)}`
                          : money(liveProposal.proposal.merits.timeAdjustment),
                      ],
                    ]}
                  />
                  <Reasoning text={liveProposal.proposal.merits.reasoning} testId="live-reasoning" />
                  <p data-testid="live-limits-signal" className="rounded-xl bg-ink px-4 py-3 text-sm text-soft">
                    Limits signal:{" "}
                    <strong className="text-white">{liveProposal.proposal.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"}</strong> — boolean
                    only, no amount is shown to either party, and both parties see this same wording.
                  </p>
                  <DocSection title="Deal terms">
                    <DealTerms text={liveProposal.proposal.dealTerms} testId="live-deal-terms" />
                  </DocSection>
                  <DocSection title="Evidence the merits number cites (all on the shared record)">
                    <ul className="flex flex-col gap-1.5 text-[15px] text-ink-2" data-testid="live-evidence">
                      {liveProposal.proposal.evidence.map((evidenceId) => {
                        const item = scoped?.submissions.find((entry) => entry.id === evidenceId && entry.tier === "Tier1Shared");
                        return (
                          <li key={evidenceId}>
                            Evidence {evidenceId}
                            {item === undefined ? "" : ` (${item.title ?? "shared record"}, submitted by ${item.owner})`}
                          </li>
                        );
                      })}
                    </ul>
                  </DocSection>
                  <DocSection title="Authorities cited" aside="Legal citations in this proposal, checked before it was shown">
                    <Authorities
                      testId="live-citations"
                      checks={liveProposal.proposal.citations.map((check) => ({
                        citation: check.citation,
                        source: "neutral" as CitationCheck["source"],
                        result: check.result as CitationCheck["result"],
                        shown: check.shown as CitationCheck["shown"],
                      }))}
                    />
                  </DocSection>
                  <footer className="flex flex-col gap-2 border-t border-line pt-4 text-[13px] leading-normal text-muted">
                    <p data-testid="review-label">
                      Review label: <strong className="text-ink">{liveProposal.proposal.reviewLabel}</strong> — this label is inside the canonical proposal bytes, so both parties receive the same one.
                    </p>
                    <p data-testid="cross-check-statement">
                      Cross-check:{" "}
                      <strong className="text-ink">
                        {liveProposal.proposal.crossCheckRan
                          ? liveProposal.proposal.escalated
                            ? "a second model checked this proposal and the gap between the two merits numbers escalated it to a human reviewer before approval"
                            : "a second model checked this proposal and did not escalate it"
                          : "no second-model cross-check ran on this proposal"}
                      </strong>{" "}
                      — this statement is inside the canonical proposal bytes, so both parties receive the same one, and no second merits number is in it.
                    </p>
                    <p>
                      This proposal content is stored once and served byte-identically to both parties. Its SHA-256 hash:{" "}
                      <code data-testid="proposal-hash" className="break-all">{liveProposal.hash}</code>
                    </p>
                  </footer>
                  <AiRunReceipt
                    args={{
                      mode: "live",
                      config: liveRun?.config ?? modelConfigFor(dispute.model),
                      sharedDocuments: (scoped?.submissions ?? [])
                        .filter((entry) => entry.tier === "Tier1Shared")
                        .map((entry) => ({
                          id: entry.id,
                          owner: entry.owner === "Respondent" ? "Respondent" : "Claimant",
                          title: entry.title ?? `Shared submission ${entry.id}`,
                          text: entry.text ?? "",
                        })),
                      claimantCase: liveRun?.claimantCase,
                      respondentCase: liveRun?.respondentCase,
                      amountInDispute: dispute.amount,
                      citations: liveProposal.proposal.citations.map((check) => ({
                        citation: check.citation,
                        source: "neutral" as CitationCheck["source"],
                        result: check.result as CitationCheck["result"],
                        shown: check.shown as CitationCheck["shown"],
                      })),
                      proposalVersion: liveProposal.proposal.version,
                      proposalHash: liveProposal.hash ?? undefined,
                      regenerated: liveRun?.regenerated,
                      leakStatus: liveRun?.leakStatus,
                      crossCheckRan: liveProposal.proposal.crossCheckRan,
                      escalated: liveProposal.proposal.escalated,
                    }}
                  />
                </ProposalDoc>
              )}
            </Section>
          )}
    </>
  );
}
