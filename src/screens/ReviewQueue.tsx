import type { ScreenContext } from "../appContext.ts";
import { money } from "../helpers.tsx";
import { ModeDStepScreen as ModeDStep } from "./ModeDStep.tsx";
import { Badge, Card, Button, Section, Field } from "../components.tsx";
import { DealTerms, DocHeader, DocSection, ProposalDoc, StatusBadge, type DocStatus } from "../proposalDocument.tsx";

export function ReviewQueueScreen({ context, queueOnly = false }: { readonly context: ScreenContext; readonly queueOnly?: boolean }) {
  const { id, dispute, busy, signedIn, reviewQueue, reviewDetail, reviewEditDealTerms, setReviewEditDealTerms, reviewEditReasoning, setReviewEditReasoning, reviewMessage, openDispute, doLoadReview, doLoadReviewQueue, doApproveReview, doSendBackReview } = context;
  const originalStatus: DocStatus =
    dispute?.phase === "Delivered" || dispute?.phase === "Settled" || dispute?.phase === "Released"
      ? "released"
      : dispute?.phase === "Awarded" || dispute?.approved === true
        ? "reviewed"
        : reviewDetail !== undefined && reviewDetail.entry !== null
          ? "awaiting human review"
          : "draft";
  return (
    <>
          {signedIn?.role === "reviewer" && (
            <Section label="Reviewer queue" id="review-queue" className="flex flex-col gap-5" title="Human review queue (local dev reviewer)">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex max-w-[780px] flex-col gap-3">
                  <Badge variant="warn" data-testid="local-dev-reviewer" className="self-start px-3 py-1.5 text-[13px]">
                    Local dev reviewer · emulated sign-in, not production
                  </Badge>
                  <p className="text-base leading-relaxed text-ink-2">
                    Proposals that need review wait here — $50k and over unless both parties or the clause turned review off, a
                    sampled or flagged case below $50k, an escalated cross-check, or a leak-held candidate — and none is
                    delivered until you approve it. Approve, edit, or send it back. The neutral for a dispute comes from
                    roster selection, and only the assigned neutral&apos;s reviewer account may decide a dispute; parties never see this queue.
                  </p>
                </div>
                <div className="flex flex-col">
                  <span className="font-display text-[40px] leading-none">{reviewQueue.length}</span>
                  <span className="text-xs text-muted">waiting</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={busy} onClick={() => void (queueOnly ? doLoadReviewQueue() : doLoadReview())}>
                  {queueOnly ? "Load the review queue" : "Load the review queue and this dispute's detail"}
                </Button>
              </div>
              {reviewQueue.length === 0 ? (
                <p data-testid="review-queue-empty" className="text-muted">No proposals are waiting for review.</p>
              ) : (
                <div className="overflow-x-auto rounded-[14px] border border-line bg-card">
                  <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm" data-testid="review-queue">
                    <thead>
                      <tr className="bg-[#f8f9fb] text-left text-xs font-semibold text-muted">
                        <th scope="col" className="border-b border-line px-[18px] py-3">Dispute</th>
                        <th scope="col" className="border-b border-line px-[18px] py-3">Amount</th>
                        <th scope="col" className="border-b border-line px-[18px] py-3">Why it&apos;s here</th>
                        <th scope="col" className="border-b border-line px-[18px] py-3">Stage</th>
                        <th scope="col" className="border-b border-line px-[18px] py-3">Neutral</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewQueue.map((entry) => {
                        const selected = !queueOnly && entry.disputeId === id;
                        const cell = `border-b border-line px-[18px] py-3.5 align-middle ${selected ? "bg-claimant-bg" : ""}`;
                        return (
                          <tr key={entry.disputeId} aria-current={selected ? "true" : undefined} className="[&:last-child>*]:border-b-0">
                            <th scope="row" className={`${cell} text-left font-semibold`}>
                              <code className="block max-w-[14rem] truncate font-sans" title={entry.disputeId}>
                                {entry.disputeId}
                              </code>
                              <span className="text-xs font-normal text-muted">
                                Proposal version {entry.version}
                                {selected ? " · this dispute, shown below" : ""}
                              </span>
                              <a
                                href={`/disputes/${entry.disputeId}`}
                                className="mt-1 block text-xs font-semibold"
                                onClick={(event) => {
                                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                                  event.preventDefault();
                                  openDispute(entry.disputeId);
                                }}
                              >
                                Open this dispute
                              </a>
                            </th>
                            <td className={cell}>${entry.amount.toLocaleString("en-US")}</td>
                            <td className={cell}>
                              {entry.reason}
                              {entry.heldForReviewer && (
                                <Badge variant="warn" className="ml-2">
                                  leak-held, no draft yet
                                </Badge>
                              )}
                            </td>
                            <td className={cell}>phase {entry.phase}</td>
                            <td className={cell}>{entry.neutralName !== null ? `${entry.neutralName} (${entry.assignedVia})` : "not assigned yet"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!queueOnly && reviewDetail !== undefined && (
                <Card as="article" data-testid="review-detail" className="flex flex-col gap-4 p-6 sm:p-[30px]">
                  <h3 className="font-display text-[28px] leading-tight font-normal">This dispute&apos;s queued proposal</h3>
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
                          <StatusBadge status={originalStatus} version={reviewDetail.original.version} />
                        </DocHeader>
                        <DocSection title="Deal terms">
                          <DealTerms text={reviewDetail.original.dealTerms} testId="review-original-deal-terms" />
                        </DocSection>
                        <p className="border-t border-line pt-4 text-[13px] text-muted">Original bytes hash: <code className="break-all">{reviewDetail.originalHash}</code></p>
                      </ProposalDoc>
                      <Field htmlFor="review-edit-deal-terms" label="Edited deal terms (optional; blank keeps the original)"><textarea id="review-edit-deal-terms" rows={3} className="block w-full rounded-btn border border-line-2 bg-white px-3 py-2.5 text-sm font-normal text-ink" value={reviewEditDealTerms} onChange={(e) => setReviewEditDealTerms(e.target.value)} />
                      </Field>
                      <Field htmlFor="review-edit-reasoning" label="Edited reasoning (optional; blank keeps the original)"><textarea id="review-edit-reasoning" rows={3} className="block w-full rounded-btn border border-line-2 bg-white px-3 py-2.5 text-sm font-normal text-ink" value={reviewEditReasoning} onChange={(e) => setReviewEditReasoning(e.target.value)} />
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
                      <Button variant="primary" type="button" disabled={busy} onClick={() => void doApproveReview()}>
                        Approve{reviewEditDealTerms.trim() !== "" || reviewEditReasoning.trim() !== "" ? " with my edits" : ""}
                      </Button>
                    )}
                    <Button variant="danger" type="button" disabled={busy} onClick={() => void doSendBackReview()}>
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
              {!queueOnly && reviewMessage !== undefined && <p role="status" data-testid="review-result">{reviewMessage}</p>}
            </Section>
          )}
    </>
  );
}
