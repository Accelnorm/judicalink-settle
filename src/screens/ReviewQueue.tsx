import type { ScreenContext } from "../appContext.ts";
import { money } from "../helpers.tsx";
import { ModeDStepScreen as ModeDStep } from "./ModeDStep.tsx";
import { Badge, Card, Button, Section, Field } from "../components.tsx";
import type { CitationCheck } from "../citations.ts";
import { Authorities, BigNumber, DealTerms, DocHeader, DocSection, ProposalDoc, Reasoning, StatusBadge } from "../proposalDocument.tsx";

export function ReviewQueueScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, reviewQueue, reviewDetail, reviewEditDealTerms, setReviewEditDealTerms, reviewEditReasoning, setReviewEditReasoning, reviewMessage, doLoadReview, doApproveReview, doSendBackReview } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {signedIn?.role === "reviewer" && (
            <Section label="Reviewer queue" id="review-queue" className="flex flex-col gap-3" title="Human review queue (local dev reviewer)">
              <p>
                Proposals that need review wait here — $50k and over unless both parties or the clause turned review off, a
                sampled or flagged case below $50k, an escalated cross-check, or a leak-held candidate — and none is
                delivered until you approve it. Approve, edit, or send it back. The neutral for a dispute comes from
                roster selection, and only the assigned neutral&apos;s reviewer account may decide a dispute; parties never see this queue.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={busy} onClick={() => void doLoadReview()}>
                  Load the review queue and this dispute&apos;s detail
                </Button>
              </div>
              {reviewQueue.length === 0 ? (
                <p data-testid="review-queue-empty">No proposals are waiting for review.</p>
              ) : (
                <ul className="list-disc pl-6" data-testid="review-queue">
                  {reviewQueue.map((entry) => (
                    <li key={entry.disputeId}>
                      Dispute <code>{entry.disputeId}</code> — proposal version {entry.version}, ${entry.amount.toLocaleString("en-US")}, {entry.reason}
                      {entry.heldForReviewer ? " (leak-held, no draft yet)" : ""}, phase {entry.phase}
                      {entry.neutralName !== null ? `, assigned neutral ${entry.neutralName} (${entry.assignedVia})` : ""}
                    </li>
                  ))}
                </ul>
              )}
              {reviewDetail !== undefined && (
                <Card as="article" data-testid="review-detail" className="flex flex-col gap-2 p-3">
                  <h3 className="font-semibold">This dispute&apos;s queued proposal</h3>
                  {reviewDetail.entry === null ? (
                    <p>Nothing on this dispute is waiting for review right now.</p>
                  ) : (
                    <p>
                      Waiting because: {reviewDetail.entry.reason}; version {reviewDetail.entry.version}
                      {reviewDetail.sampleDrawn ? `; sample drawn: ${reviewDetail.sampled ? "sampled for review" : "not sampled"}` : ""}.
                    </p>
                  )}
                  {reviewDetail.crossCheck !== null && (
                    <p data-testid="review-cross-check">
                      Cross-check (reviewer only): the second model {reviewDetail.crossCheck.provider} ({reviewDetail.crossCheck.model}) produced merits {money(reviewDetail.crossCheck.merits)} beside the first model&apos;s {money(reviewDetail.crossCheck.firstMerits)}
                      {reviewDetail.crossCheck.escalated ? "; the gap above 10% escalated this proposal to you before approval" : "; the gap did not exceed 10%"}. The second number is shown only here, never in the parties&apos; proposal.
                    </p>
                  )}
                  {reviewDetail.original !== null && (
                    <>
                      <ProposalDoc>
                        <DocHeader eyebrow={`Proposed settlement · version ${reviewDetail.original.version}`} title="The AI original (preserved in the audit record)">
                          <StatusBadge status="awaiting human review" version={reviewDetail.original.version} />
                          <Badge>{reviewDetail.original.reviewLabel}</Badge>
                        </DocHeader>
                        <BigNumber label="Merits number" value={reviewDetail.original.merits.number} />
                        <Reasoning text={reviewDetail.original.merits.reasoning} />
                        <DocSection title="Deal terms">
                          <DealTerms text={reviewDetail.original.dealTerms} testId="review-original-deal-terms" />
                        </DocSection>
                        <DocSection title="Authorities cited">
                          <Authorities
                            checks={reviewDetail.original.citations.map((check) => ({
                              citation: check.citation,
                              source: "neutral" as CitationCheck["source"],
                              result: check.result as CitationCheck["result"],
                              shown: check.shown as CitationCheck["shown"],
                            }))}
                          />
                        </DocSection>
                        <p className="border-t border-line pt-4 text-[13px] text-muted">Original bytes hash: <code className="break-all">{reviewDetail.originalHash}</code></p>
                      </ProposalDoc>
                      <Field htmlFor="review-edit-deal-terms" label="Edited deal terms (optional; blank keeps the original)"><textarea id="review-edit-deal-terms" rows={3} className="block w-full rounded border px-2 py-1" value={reviewEditDealTerms} onChange={(e) => setReviewEditDealTerms(e.target.value)} />
                      </Field>
                      <Field htmlFor="review-edit-reasoning" label="Edited reasoning (optional; blank keeps the original)"><textarea id="review-edit-reasoning" rows={3} className="block w-full rounded border px-2 py-1" value={reviewEditReasoning} onChange={(e) => setReviewEditReasoning(e.target.value)} />
                      </Field>
                      <p className="text-sm">An edit is recorded beside the AI original, is leak-checked again before it can be approved, and cannot change the merits number or the cited evidence. The edited version is the one delivered.</p>
                    </>
                  )}
                  {reviewDetail.heldCandidateDealTerms !== null && reviewDetail.original === null && (
                    <p className="whitespace-pre-wrap" data-testid="review-held-candidate">
                      Leak-held candidate (reviewer only): {reviewDetail.heldCandidateDealTerms}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {dispute?.terms.mode === "ModeD" ? (
                      <p data-testid="mode-d-no-approve">
                        In Mode D this draft is not approved for delivery: adopt it as your own award with the Mode D steps below, or send it back.
                      </p>
                    ) : (
                      <Button type="button" disabled={busy} onClick={() => void doApproveReview()}>
                        Approve{reviewEditDealTerms.trim() !== "" || reviewEditReasoning.trim() !== "" ? " with my edits" : ""}
                      </Button>
                    )}
                    <Button type="button" disabled={busy} onClick={() => void doSendBackReview()}>
                      Send back to the run
                    </Button>
                  </div>
                  <ModeDStep context={context} />
                  {reviewDetail.assignedNeutralName !== null && (
                    <p>
                      Assigned neutral (roster): {reviewDetail.assignedNeutralName} — {reviewDetail.assignedReviewerEmail}
                    </p>
                  )}
                </Card>
              )}
              {reviewMessage !== undefined && <p role="status" data-testid="review-result">{reviewMessage}</p>}
            </Section>
          )}
    </>
  );
}
