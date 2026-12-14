import type { ScreenContext } from "../appContext.ts";
import { QUOTED, claimantShare, respondentShare } from "../../gen/fees.ts";
import { money } from "../helpers.tsx";
import { Button, Section, panel, Emulated } from "../components.tsx";

export function PaymentScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, signedIn, paymentCheckout, paymentMessage, isFiledReal, myRole, doStartPayment, doConfirmPayment } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && dispute.phase !== "Draft" && (
            <Section label="Pay the fee" className={panel} title="Pay your share of the fee">
              {dispute.fee === QUOTED ? (
                <p data-testid="fee-quoted">
                  Fee: quoted, because the amount is over $5M. No payment can be taken on a guessed amount: the operator sets the quoted fee once,
                  before anyone pays, and payment opens for yours and the other party&apos;s shares only then. Nothing runs on this dispute meanwhile.
                </p>
              ) : (
                <>
                  <p>
                    The fee was fixed at filing from the amount, the mode and the allocation, and it never depends on a proposal or the outcome: total $
                    {2 * dispute.fee} ({dispute.terms.claimantPercent}% claimant / {100 - dispute.terms.claimantPercent}% respondent under the terms in
                    force)
                    {myRole === "respondent" ? (
                      <>
                        {" "}
                        — your share as respondent is ${respondentShare(dispute.fee, dispute.terms.claimantPercent)}, the claimant&apos;s share is $
                        {claimantShare(dispute.fee, dispute.terms.claimantPercent)}
                      </>
                    ) : (
                      <>
                        {" "}
                        — your share as claimant is ${claimantShare(dispute.fee, dispute.terms.claimantPercent)}, the respondent&apos;s share is $
                        {respondentShare(dispute.fee, dispute.terms.claimantPercent)}
                      </>
                    )}
                    . No AI run starts on this real dispute until the shares the rules require are paid.
                  </p>
                  {dispute.respondentAbsent && !dispute.paid.includes("Respondent") && (
                    <p data-testid="respondent-share-unpaid">
                      This dispute has gone ahead without the respondent on the claimant&apos;s paid share alone, after proper notice and the joining
                      deadline. The respondent&apos;s share
                      {dispute.fee === QUOTED ? "" : ` (${money(respondentShare(dispute.fee, dispute.terms.claimantPercent))})`} is unpaid: it is not a
                      debt and is never pursued for collection; recovering it later is possible only where the clause supports it.
                    </p>
                  )}
                  {dispute.paid.includes(myRole === "respondent" ? "Respondent" : "Claimant") ? (
                    <p data-testid="fee-paid">Your share is paid and recorded in the audit log below.</p>
                  ) : dispute.phase === "Filed" || dispute.phase === "Served" ? (
                    isFiledReal && signedIn?.emailVerified === true ? (
                      <>
                        {paymentCheckout === undefined ? (
                          <Button variant="primary" className="self-start" type="button" disabled={busy} onClick={() => void doStartPayment()}>
                            Start paying your share (local fake checkout)
                          </Button>
                        ) : (
                          <Button className="self-start" type="button" disabled={busy} onClick={() => void doConfirmPayment()}>
                            Confirm the test payment at the fake checkout
                          </Button>
                        )}
                        <Emulated>payment checkout</Emulated>
                        <p className="text-sm text-ink-2">
                          Local fake only in this build: the checkout above makes no real charge anywhere, and confirming sends a signed webhook that
                          is verified against your fixed share before the payment is recorded. Live card payments are not wired up yet.
                        </p>
                      </>
                    ) : (
                      <p>Sign in as the party who owes this share (the claimant who filed, or the respondent named in the filing) to pay it.</p>
                    )
                  ) : dispute.respondentAbsent && myRole === "respondent" ? (
                    <p>Payment of your share does not open on this dispute; see the unpaid-share notice above.</p>
                  ) : (
                    <p>Payment of your share opens when this dispute is filed{dispute.phase === "Invited" ? ", after the respondent agrees to the process" : ""}.</p>
                  )}
                  {paymentMessage !== undefined && <p role="status" data-testid="payment-result">{paymentMessage}</p>}
                </>
              )}
            </Section>
          )}
    </>
  );
}
