import type { ScreenContext } from "../appContext.ts";
import { NOTICE_TEXT } from "../uploads.ts";
import { Button, Section, panel, Emulated, Card } from "../components.tsx";

export function RespondentNoticeScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, respondentMessage, myRole, latestNotice, doRespondentStep, doShowNotice } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && myRole === "respondent" && (
            <Section label="Respondent notice and joining" className={panel} title="The notice served on you">
              <p>
                You are the respondent in this dispute. {NOTICE_TEXT} After the notice is served you acknowledge it, pay your allocated share, and then
                join — in that order.
              </p>
              <Button className="self-start" type="button" disabled={busy} onClick={() => void doShowNotice()}>
                Show the notice served on you
              </Button>
              {latestNotice !== undefined && (
                <Card as="article" data-testid="respondent-notice" className="flex flex-col gap-3 p-6">
                  <Emulated>email inbox</Emulated>
                  <h3 className="font-display text-[26px] leading-tight font-normal">{latestNotice.subject}</h3>
                  <p className="font-doc text-[16px] leading-[1.65] whitespace-pre-wrap">{latestNotice.body}</p>
                  <p className="text-[13px] break-all text-muted">Delivery evidence: {latestNotice.deliveryEvidence}</p>
                </Card>
              )}
              <div className="flex flex-wrap gap-2">
                {dispute.phase === "Invited" && (
                  <Button type="button" disabled={busy} onClick={() => void doRespondentStep("agree")}>
                    Agree to the process
                  </Button>
                )}
                {(dispute.phase === "Served" || dispute.phase === "Filed") && !dispute.noticeAcknowledged.includes("Respondent") && (
                  <Button type="button" disabled={busy} onClick={() => void doRespondentStep("acknowledge")}>
                    I acknowledge: {NOTICE_TEXT}
                  </Button>
                )}
                {(dispute.phase === "Served" || (dispute.phase === "Filed" && !dispute.underClause)) && (
                  <Button type="button" disabled={busy} onClick={() => void doRespondentStep("join")}>
                    Join the dispute
                  </Button>
                )}
              </div>
              {respondentMessage !== undefined && <p role="status" data-testid="respondent-result">{respondentMessage}</p>}
            </Section>
          )}
    </>
  );
}
