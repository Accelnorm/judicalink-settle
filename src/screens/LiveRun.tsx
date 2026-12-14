import type { ScreenContext } from "../appContext.ts";
import { canAskCrossCheck, canChooseModel, canWithdrawCrossCheck, isClosed } from "../../gen/dispute.ts";
import { modelVersion } from "../../gen/models.ts";
import { presentsAsEstablished, type CitationCheck } from "../citations.ts";
import { money, liveRunLabel, citationList } from "../helpers.tsx";

export function LiveRunScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, scoped, liveRun, geminiAllowed, liveProposal, liveMessage, isFiledReal, myRole, doStartLive, doStepLive, doFlagForReview, doAskReviewOff, doChooseModel, doAskCrossCheck, doWithdrawCrossCheck } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <section aria-label="Live proposal run" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Live proposal run on the real submissions</h2>
              <p>
                Once this dispute is open, the required fee shares are paid and both sides have submitted, the merits
                advocates and the neutral step run on tier 1 and advocate output built from tier 1 alone. A later deal-terms
                step may use each side&apos;s own tier 2 and cannot change the merits number. In this build the model calls are
                the recorded fake provider at the model boundary (deterministic, in-process; nothing leaves this machine and
                a live model is blocked on the owner), and every citation is checked before it is shown.
              </p>
              <p data-testid="live-leak-note">
                Before delivery, a leak check compares the proposal text and reasoning with each party&apos;s tier 2 text:
                normalised passages of 5 or more tokens flag verbatim, 30% or more of a tier 2 text&apos;s normalised
                3-token passages flags near-verbatim, and a tier 2 text shorter than 5 tokens flags when its whole
                normalised text appears verbatim. A flagged candidate is regenerated once with tier-2-free inputs, or held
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
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStartLive()}>
                    Start the live run
                  </button>
                )}
                {liveRun !== undefined &&
                  liveRun.stage !== "done" &&
                  liveRun.stage !== "held-for-reviewer" && (
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStepLive()}>
                      Run the next step
                    </button>
                  )}
                {liveRun?.stage === "done" && dispute.phase === "Open" && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStartLive()}>
                    Start the next round
                  </button>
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
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.flagged} onClick={() => void doFlagForReview()}>
                    Flag this case for human review
                  </button>
                  <button
                    type="button"
                    className="rounded border px-3 py-1 disabled:opacity-40"
                    disabled={busy || dispute.reviewOffAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                    onClick={() => void doAskReviewOff()}
                  >
                    Ask to turn review off (needs both parties)
                  </button>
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
                  <button
                    type="button"
                    className="rounded border px-3 py-1 disabled:opacity-40"
                    disabled={busy || (dispute.askedModel === "Gemini" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                    onClick={() => void doChooseModel("Gemini")}
                  >
                    Choose Gemini (needs both parties)
                  </button>
                </div>
              )}
              {(dispute.model === "Gemini" || dispute.askedModel === "Gemini") &&
                canChooseModel(dispute, myRole === "respondent" ? "Respondent" : "Claimant", "Claude") && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border px-3 py-1 disabled:opacity-40"
                      disabled={busy || (dispute.askedModel === "Claude" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                      onClick={() => void doChooseModel("Claude")}
                    >
                      Choose Claude, the default (takes effect at once)
                    </button>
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
                <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAskCrossCheck()}>
                  Ask for a cross-check (second model)
                </button>
              )}
              {!dispute.demo && canWithdrawCrossCheck(dispute, myRole === "respondent" ? "Respondent" : "Claimant") && (
                <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doWithdrawCrossCheck()}>
                  Withdraw my cross-check ask (before the first run)
                </button>
              )}
              {liveRun?.stage === "held-for-reviewer" && (
                <p data-testid="live-held">
                  Held for a human reviewer (visible here as a flag only, with no tier 2 text or passage): no proposal was
                  drafted from the flagged candidate and nothing was delivered.
                </p>
              )}
              {liveRun?.leakStatus !== undefined && liveRun.stage !== "held-for-reviewer" && (
                <p data-testid="live-leak-status">
                  Leak check: {liveRun.leakStatus === "passed" ? "passed on the first candidate." : "flagged the first candidate; the regenerated tier-2-free candidate passed."}{" "}
                  The check is not a proof that no tier 2 text leaked.
                </p>
              )}
              {liveRun?.claimantCase !== undefined && (
                <article>
                  <h3 className="font-semibold">Claimant merits case (built from tier 1 only)</h3>
                  <p>{liveRun.claimantCase.text}</p>
                  <p>Cites evidence: {liveRun.claimantCase.evidence.join(", ")}</p>
                </article>
              )}
              {liveRun?.respondentCase !== undefined && (
                <article>
                  <h3 className="font-semibold">Respondent merits case (built from tier 1 only)</h3>
                  <p>{liveRun.respondentCase.text}</p>
                  <p>Cites evidence: {liveRun.respondentCase.evidence.join(", ")}</p>
                </article>
              )}
              {liveProposal?.proposal !== null && liveProposal?.proposal !== undefined && (
                <article data-testid="live-proposal" className="flex flex-col gap-2 rounded border p-3">
                  <h3 className="font-semibold">Proposal version {liveProposal.proposal.version} — the same for both parties</h3>
                  <p>
                    This proposal content is stored once and served byte-identically to both parties. Its SHA-256 hash:{" "}
                    <code data-testid="proposal-hash">{liveProposal.hash}</code>
                  </p>
                  {liveProposal.proposal.respondentAbsent && <p>Respondent did not participate: this proposal is labelled accordingly and binds nobody while they are absent.</p>}
                  <p data-testid="review-label">
                    Review label: <strong>{liveProposal.proposal.reviewLabel}</strong> — this label is inside the canonical proposal bytes, so both parties receive the same one.
                  </p>
                  <p data-testid="cross-check-statement">
                    Cross-check:{" "}
                    <strong>
                      {liveProposal.proposal.crossCheckRan
                        ? liveProposal.proposal.escalated
                          ? "a second model checked this proposal and the gap between the two merits numbers escalated it to a human reviewer before approval"
                          : "a second model checked this proposal and did not escalate it"
                        : "no second-model cross-check ran on this proposal"}
                    </strong>{" "}
                    — this statement is inside the canonical proposal bytes, so both parties receive the same one, and no second merits number is in it.
                  </p>
                  <p>
                    Merits number: <strong data-testid="live-merits">{money(liveProposal.proposal.merits.number)}</strong>
                  </p>
                  <ul className="list-disc pl-6">
                    <li>Chance of the claimant prevailing: {liveProposal.proposal.merits.chancePercent}%</li>
                    <li>Damages if the claimant prevails: {money(liveProposal.proposal.merits.damages)}</li>
                    <li>Claimant&apos;s expected costs: {money(liveProposal.proposal.merits.claimantCosts)}</li>
                    <li>Respondent&apos;s expected costs: {money(liveProposal.proposal.merits.respondentCosts)}</li>
                    <li>
                      Time adjustment:{" "}
                      {liveProposal.proposal.merits.timeAdjustment < 0
                        ? `less ${money(-liveProposal.proposal.merits.timeAdjustment)}`
                        : money(liveProposal.proposal.merits.timeAdjustment)}
                    </li>
                  </ul>
                  <div data-testid="live-reasoning">
                    {liveProposal.proposal.merits.reasoning.split("\n").map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                  <div>
                    <h4 className="font-semibold">Deal terms</h4>
                    <p className="whitespace-pre-wrap" data-testid="live-deal-terms">
                      {liveProposal.proposal.dealTerms}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Evidence the merits number cites (all on the shared record)</h4>
                    <ul className="list-disc pl-6" data-testid="live-evidence">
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
                  </div>
                  <div data-testid="live-citations">
                    <h4 className="font-semibold">Legal citations in this proposal, checked before it was shown</h4>
                    {liveProposal.proposal.citations.length === 0 ? (
                      <p>No legal citations were cited.</p>
                    ) : (
                      citationList(
                        liveProposal.proposal.citations.map((check) => ({
                          citation: check.citation,
                          source: "neutral" as CitationCheck["source"],
                          result: check.result as CitationCheck["result"],
                          shown: check.shown as CitationCheck["shown"],
                        })),
                      )
                    )}
                    {liveProposal.proposal.citations.length > 0 &&
                      (presentsAsEstablished(
                        liveProposal.proposal.citations.map((check) => ({
                          citation: check.citation,
                          source: "neutral" as CitationCheck["source"],
                          result: check.result as CitationCheck["result"],
                          shown: check.shown as CitationCheck["shown"],
                        })),
                      ) ? (
                        <p>Every legal citation above was verified, so this proposal presents them as established law.</p>
                      ) : (
                        <p>Not every legal citation was verified. Unverified citations are flagged above and are not presented as established law.</p>
                      ))}
                  </div>
                  <p data-testid="live-limits-signal">
                    Limits signal:{" "}
                    {liveProposal.proposal.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"} — boolean
                    only, no amount is shown to either party, and both parties see this same wording.
                  </p>
                </article>
              )}
            </section>
          )}
    </>
  );
}
