import type { ScreenContext } from "../appContext.ts";
import { loadRoster } from "../api.ts";

export function NeutralChoiceScreen({ context }: { readonly context: ScreenContext }) {
  const { id, dispute, busy, roster, setRoster, rosterMessage, isFiledReal, myRole, run, doViewDisclosures, doChooseNeutral, doStrikeNeutral, doFinishStrikes, doCheckRosterProfile, doRunConflictCheck, doAssignRosterByPlatform, doAssignRosterAfterStrikes } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && (
            <section aria-label="Choose the neutral" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Choose the neutral</h2>
              <p>
                The dev roster holds fictional invented neutrals only, each with a licence and jurisdiction the operator checks.
                A neutral can be assigned only after their profile is checked, they pass a conflict check against both
                parties&apos; filing names and related entities, and their disclosures have been shown to both parties.
                You may jointly choose a neutral with the other party, each strike names, or leave the platform to assign
                one: each path ends with exactly one assigned neutral, and ineligible neutrals cannot be assigned.
              </p>
              {roster === undefined ? (
                <button
                  type="button"
                  className="self-start rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (id !== undefined) setRoster(await loadRoster(id));
                    })
                  }
                >
                  Load the roster for this dispute
                </button>
              ) : (
                <>
                  {roster.assigned !== null ? (
                    <p data-testid="roster-assigned">
                      Assigned neutral: <strong>{roster.assigned.name}</strong> ({roster.assigned.kind}), by {roster.assigned.how}. Exactly one neutral is assigned.
                    </p>
                  ) : (
                    <p>No neutral is assigned yet. Your choice: {roster.claimantChoice >= 0 || roster.respondentChoice >= 0 ? "recorded" : "none"}; strikes done by: {roster.strikesDone.join(", ") || "nobody yet"}.</p>
                  )}
                  <ul className="flex flex-col gap-3" data-testid="roster-neutrals">
                    {roster.neutrals.map((neutral) => (
                      <li key={neutral.id} className="rounded border p-3" data-testid={`roster-neutral-${neutral.id}`}>
                        <p>
                          <strong>{neutral.name}</strong> — {neutral.kind}; licence: {neutral.licence}; jurisdiction: {neutral.jurisdiction}
                        </p>
                        <p>
                          Conflict check: {neutral.conflict === "passed" ? "passed" : neutral.conflict === "failed" ? "did not pass" : "not checked yet"}
                          {neutral.struck ? "; struck (never assigned)" : ""}
                          {neutral.eligible ? "; eligible" : "; not eligible yet"}
                        </p>
                        {neutral.disclosureText !== null ? (
                          <p data-testid={`roster-disclosure-${neutral.id}`}>{neutral.disclosureText}</p>
                        ) : (
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doViewDisclosures(neutral.id)}>
                            View disclosures
                          </button>
                        )}
                        <p className="text-sm">
                          Disclosures shown to you: {neutral.disclosuresShownToYou ? "yes" : "no"}; shown to both parties: {neutral.disclosuresShownToBoth ? "yes" : "no"}.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={busy || roster.assigned !== null || !neutral.eligible || neutral.struck}
                            onClick={() => void doChooseNeutral(neutral.id)}
                          >
                            Choose this neutral
                          </button>
                          <button
                            type="button"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={busy || roster.assigned !== null || neutral.struck || roster.strikesDone.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                            onClick={() => void doStrikeNeutral(neutral.id)}
                          >
                            Strike this neutral
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doCheckRosterProfile(neutral.id)}>
                            Operator: check this profile (local dev)
                          </button>
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunConflictCheck(neutral.id)}>
                            Run conflict check (local dev)
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border px-3 py-1 disabled:opacity-40"
                      disabled={busy || roster.assigned !== null || roster.strikesDone.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                      onClick={() => void doFinishStrikes()}
                    >
                      Done striking
                    </button>
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doAssignRosterByPlatform()}>
                      Platform assigns the first eligible neutral (local dev step)
                    </button>
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doAssignRosterAfterStrikes()}>
                      Assign after strikes (local dev step)
                    </button>
                  </div>
                  <p className="text-sm">
                    The operator and platform buttons are local dev steps on this machine only; production admin
                    authentication and a real recruited roster are blocked on the owner. A party sees only conflict
                    pass/fail and disclosures here, never a neutral&apos;s affiliations.
                  </p>
                </>
              )}
              {rosterMessage !== undefined && <p role="status" data-testid="roster-result">{rosterMessage}</p>}
            </section>
          )}
    </>
  );
}
