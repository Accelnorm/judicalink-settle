import type { ScreenContext } from "../appContext.ts";

export function ServiceScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, busy, serveMessage, isFiledReal, myRole, doServe } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== "respondent" && dispute.phase === "Filed" && dispute.paid.includes("Claimant") && dispute.joinBy < 0 && (
            <section aria-label="Serve the respondent" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">Serve the respondent</h2>
              <p>
                Your share is paid, so the platform now serves notice on the respondent by the method in the contract&apos;s notice clause, by email at
                minimum. In this local dev build the notice goes to the localhost dev inbox and no email is sent anywhere; proof of service (method,
                timestamp, recipient and the dev inbox delivery evidence) goes into the audit log before the joining deadline starts. Setting up a
                production sending domain is blocked on the owner.
              </p>
              <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doServe()}>
                Serve the respondent (local dev transport)
              </button>
              {serveMessage !== undefined && <p role="status" data-testid="serve-result">{serveMessage}</p>}
            </section>
          )}
          {!dispute.demo && dispute.joinBy >= 0 && (
            <p data-testid="service-proof">
              Proof of service is in the audit log below, recorded before the joining deadline started: the respondent may join by day {dispute.joinBy}.
            </p>
          )}
    </>
  );
}
