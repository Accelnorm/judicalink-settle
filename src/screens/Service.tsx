import type { ScreenContext } from "../appContext.ts";
import { Button, Section, panel, Emulated } from "../components.tsx";

export function ServiceScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, serveMessage, isFiledReal, myRole, doServe } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== "respondent" && dispute.phase === "Filed" && dispute.paid.includes("Claimant") && dispute.joinBy < 0 && (
            <Section label="Serve the respondent" className={panel} title="Serve the respondent">
              <p>
                Your share is paid, so the platform now serves notice on the respondent by the method in the contract&apos;s notice clause, by email at
                minimum. In preview mode, notices are recorded in the in-app preview inbox rather than emailed externally; proof of service (method,
                timestamp, recipient, and delivery record) is logged in the audit log before the joining deadline starts.
              </p>
              <Emulated>email delivery</Emulated>
              <Button variant="primary" className="self-start" type="button" disabled={busy} onClick={() => void doServe()}>
                Serve the respondent
              </Button>
              {serveMessage !== undefined && <p role="status" data-testid="serve-result">{serveMessage}</p>}
            </Section>
          )}
          {!dispute.demo && dispute.joinBy >= 0 && (
            <p data-testid="service-proof">
              Proof of service is in the audit log below, recorded before the joining deadline started: the respondent may join by day {dispute.joinBy}.
            </p>
          )}
    </>
  );
}
