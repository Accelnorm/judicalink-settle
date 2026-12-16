import type { Dispute, Entry } from "../gen/dispute.ts";
import type { Actor as submissions_Actor } from "../gen/submissions.ts";
import { isClosed } from "../gen/dispute.ts";
import type { DemoRun, LiveRun } from "./api.ts";
import { citationLabel, type CitationCheck } from "./citations.ts";
import type { StepState } from "./components.tsx";

/** One audit log entry, as a line of text. */
export function describe(entry: Entry): string {
  const { tag, ...fields } = entry;
  const details = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return details.length > 0 ? `${tag} (${details.join(", ")})` : tag;
}

export const tierLabel = (tier: string): string =>
  tier === "Tier1Shared" ? "Shared record" : tier === "Tier2Confidential" ? "Confidential to the neutral" : "Private settlement limit";

/** What the page calls the phase: filed, proposal pending or closed, with the spec's own phase beside it. */
export function stage(d: Dispute): string {
  if (d.phase === "Draft") return "not filed yet";
  if (isClosed(d.phase)) return "closed";
  if (d.phase === "Proposed" || d.phase === "Delivered") return "proposal pending";
  return "filed";
}

export const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

export const fileBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};

/** What the page says while the advocates and the neutral step run, one step at a time. */
export function runLabel(run: DemoRun): string {
  if (run.stage === "claimant") return "Building the claimant's case\u2026";
  if (run.stage === "respondent") return "Building the respondent's case\u2026";
  if (run.stage === "neutral") return "Running the neutral step and checking its citations\u2026";
  return "Demo complete \u2014 demo, not a proposal";
}

/** What the page says while a live run works through its steps, one step at a time. */
export function liveRunLabel(run: LiveRun): string {
  if (run.stage === "claimant-merits") return "Next step: build the claimant's merits case from the shared record only.";
  if (run.stage === "respondent-merits") return "Next step: build the respondent's merits case from the shared record only.";
  if (run.stage === "neutral-merits") return "Next step: run the neutral merits step from the shared record and both merits cases.";
  if (run.stage === "deal-terms") return "Next step: draft deal terms using each side's confidential material, then run the leak check before anything is drafted.";
  if (run.stage === "delivery") return "Next step: deliver the proposal if the rules allow delivery now.";
  if (run.stage === "awaiting-review") return "Proposal drafted and waiting: delivery follows only when the rules allow it (human review may be required).";
  if (run.stage === "held-for-reviewer") return "Held for a human reviewer and not delivered: the leak check flagged the candidate twice.";
  return "Live run complete.";
}

/** One step's legal citations, each with the checker's answer beside it: checked only when verified. */
export function citationList(checks: readonly CitationCheck[]) {
  if (checks.length === 0) return null;
  return (
    <ul className="flex flex-col" data-testid="legal-citation-list">
      {checks.map((check) => (
        <li key={`${check.source}:${check.citation}`} className="flex flex-col items-start gap-2 border-b border-line py-3 last:border-b-0">
          <cite className="font-doc text-[15px] not-italic">{check.citation}</cite>
          <span className="sr-only"> — </span>
          <strong
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${citationLabel(check) === "checked" ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}
          >
            {citationLabel(check)}
          </strong>
        </li>
      ))}
    </ul>
  );
}

/** Where a real dispute stands, for the progress tracker: filed, your share paid, served, joined, proposal delivered, signed by both. */
export function disputeSteps(d: Dispute, me: submissions_Actor): { readonly label: string; readonly state: StepState }[] {
  const reached = [
    d.phase !== "Draft",
    d.paid.includes(me),
    d.joinBy >= 0 || d.joined || d.respondentAbsent,
    d.joined || d.respondentAbsent,
    d.log.some((entry) => entry.tag === "DeliveredEntry"),
    d.phase === "Settled" || d.phase === "Awarded",
  ];
  const labels = ["Filed", "Your share paid", "Respondent served", "Joined", "Proposal delivered", "Signed or awarded"];
  const now = d.phase === "Released" ? -1 : reached.indexOf(false);
  return labels.map((label, index) => ({ label, state: reached[index] ? "done" : index === now ? "now" : "todo" }));
}
