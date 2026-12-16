import type { ScreenContext } from "../appContext.ts";
import { Button, Section, panel } from "../components.tsx";

export function ServiceScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, serveMessage, isFiledReal, myRole, doServe } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== "respondent" && dispute.phase === "Filed" && dispute.paid.includes("Claimant") && dispute.joinBy < 0 && (
            <Section label="Serve the respondent" className={panel} title="Serve the respondent">
              <p>
                Your share is paid. Serve formal notice on the respondent by the method specified in the contract&apos;s notice clause (by email at
                minimum). Proof of service — including method, timestamp, recipient, and delivery record — is recorded in the audit log before the
                joining deadline begins.
              </p>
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
