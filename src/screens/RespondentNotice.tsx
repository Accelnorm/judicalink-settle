import type { ScreenContext } from "../appContext.ts";
import { NOTICE_TEXT } from "../uploads.ts";

export function RespondentNoticeScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, respondentMessage, myRole, latestNotice, doRespondentStep, doShowNotice } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && myRole === "respondent" && (
            <section aria-label="Respondent notice and joining" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">The notice served on you</h2>
              <p>
                You are the respondent in this dispute. {NOTICE_TEXT} After the notice is served you acknowledge it, pay your allocated share, and then
                join — in that order.
              </p>
              <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doShowNotice()}>
                Show the notice served on you
              </button>
              {latestNotice !== undefined && (
                <article data-testid="respondent-notice">
                  <h3 className="font-semibold">{latestNotice.subject}</h3>
                  <p className="whitespace-pre-wrap">{latestNotice.body}</p>
                  <p className="text-sm">Delivery evidence: {latestNotice.deliveryEvidence}</p>
                </article>
              )}
              <div className="flex flex-wrap gap-2">
                {dispute.phase === "Invited" && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("agree")}>
                    Agree to the process
                  </button>
                )}
                {(dispute.phase === "Served" || dispute.phase === "Filed") && !dispute.noticeAcknowledged.includes("Respondent") && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("acknowledge")}>
                    I acknowledge: {NOTICE_TEXT}
                  </button>
                )}
                {(dispute.phase === "Served" || (dispute.phase === "Filed" && !dispute.underClause)) && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("join")}>
                    Join the dispute
                  </button>
                )}
              </div>
              {respondentMessage !== undefined && <p role="status" data-testid="respondent-result">{respondentMessage}</p>}
            </section>
          )}
    </>
  );
}
