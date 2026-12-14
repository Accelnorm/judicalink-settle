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
                minimum. In this local dev build the notice goes to the localhost dev inbox and no email is sent anywhere; proof of service (method,
                timestamp, recipient and the dev inbox delivery evidence) goes into the audit log before the joining deadline starts. Setting up a
                production sending domain is blocked on the owner.
              </p>
              <Emulated>email delivery to the dev inbox</Emulated>
              <Button variant="primary" className="self-start" type="button" disabled={busy} onClick={() => void doServe()}>
                Serve the respondent (local dev transport)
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
