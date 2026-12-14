import type { Entry } from "../../gen/dispute.ts";
import type { ScreenContext } from "../appContext.ts";
import { Card, PartyDot, Section } from "../components.tsx";
import { describe } from "../helpers.tsx";

type Actor = "Claimant" | "Respondent" | "Neutral" | "Platform" | "Operator" | "Reviewer" | "Not recorded";

function actorOf(entry: Entry): Actor {
  if (entry.tag === "PaidEntry" || entry.tag === "FailureNoticeEntry") return entry.party;
  if (entry.tag === "SignedEntry") return entry.signer;
  if (entry.tag === "CompanyVerifiedEntry") return "Platform";
  if (entry.tag === "FiledEntry") return "Claimant";
  if (entry.tag === "AgreedEntry" || entry.tag === "JoinedEntry") return "Respondent";
  if (entry.tag === "ReviewEntry" || entry.tag === "SentBackEntry") return "Reviewer";
  if (entry.tag === "ServiceProofEntry") return "Platform";
  return "Not recorded";
}

const when = (entry: Entry): string => ("day" in entry ? `day ${entry.day}` : "");

export function AuditLogScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute } = context;
  if (dispute === undefined) return null;
  return (
    <>
          <Section label="Audit log" title="Audit log" className="flex flex-col gap-4">
            {dispute.log.length === 0 ? (
              <p className="text-muted">Nothing has happened yet.</p>
            ) : (
              <Card className="overflow-hidden">
                <div aria-hidden="true" className="hidden grid-cols-[4rem_8.5rem_minmax(0,1fr)] gap-4 border-b border-line bg-[#f8f9fb] px-[18px] py-3 text-xs font-semibold text-muted md:grid">
                  <span>No. / day</span>
                  <span>Actor</span>
                  <span>Action</span>
                </div>
                <ol data-testid="audit-log" className="flex flex-col">
                  {dispute.log.map((entry, index) => {
                    const actor = actorOf(entry);
                    return (
                      <li
                        key={index}
                        className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line px-[18px] py-3 text-sm last:border-b-0 md:grid-cols-[4rem_8.5rem_minmax(0,1fr)] md:items-baseline"
                      >
                        <span className="text-muted tabular-nums">
                          #{index + 1}
                          {when(entry) !== "" && <span className="block text-xs">{when(entry)}</span>}
                        </span>
                        <span className="flex items-center gap-2 font-semibold">
                          <PartyDot party={actor === "Claimant" ? "claimant" : actor === "Respondent" ? "respondent" : "neutral"} />
                          <span className={actor === "Claimant" ? "text-claimant" : actor === "Respondent" ? "text-[#9c430a]" : "text-ink-2"}>{actor}</span>
                        </span>
                        <span className="col-span-2 min-w-0 break-words text-ink-2 md:col-span-1">{describe(entry)}</span>
                      </li>
                    );
                  })}
                </ol>
              </Card>
            )}
          </Section>
    </>
  );
}
