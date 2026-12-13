// spec/dispute.md, "Story: File a dispute"
// The events the skeleton's page offers, in the order a dispute usually meets them: filed, proposal pending, closed.
// Which of them the rules allow now is the generated `enabled`, never decided here.
import { defaultTerms } from "../gen/clause.ts";
import type { Event, Filing } from "../gen/dispute.ts";
import type { Actor } from "../gen/submissions.ts";

/** A sample filing: a SAFE dispute over $1,000 between US parties, under the clause, with its default terms. */
export const sampleFiling: Filing = {
  kind: "Safe",
  claimantInUs: true,
  respondentInUs: true,
  underClause: true,
  terms: defaultTerms,
  amount: 1000,
  emailVerified: true,
  noticeAcknowledged: true,
  rulesVersion: 1,
  california: false,
  californiaSafeguards: false,
};

export interface Step {
  readonly label: string;
  readonly by: Actor;
  readonly event: Event;
}

export const steps: readonly Step[] = [
  { label: "File the dispute", by: "Claimant", event: { type: "file", channel: "PersonSession", filing: sampleFiling } },
  { label: "Pay the claimant's share", by: "Claimant", event: { type: "pay", channel: "PersonSession" } },
  {
    label: "Record proof of service",
    by: "Platform",
    event: {
      type: "recordService",
      method: "email",
      recipient: "respondent@example.test",
      servedAtMs: 0,
      deliveryEvidence: "dev-localhost inbox entry dev-notice_skeleton (dev only)",
    },
  },
  { label: "Acknowledge the notice", by: "Respondent", event: { type: "acknowledge", channel: "PersonSession" } },
  { label: "Pay the respondent's share", by: "Respondent", event: { type: "pay", channel: "PersonSession" } },
  { label: "Join the dispute", by: "Respondent", event: { type: "join" } },
  { label: "Start a round", by: "Platform", event: { type: "startRun" } },
  { label: "Draft a proposal", by: "Platform", event: { type: "draft", merits: 5, evidence: [1], second: 5 } },
  { label: "Deliver the proposal", by: "Platform", event: { type: "deliver" } },
  { label: "Sign as claimant", by: "Claimant", event: { type: "sign", authority: true, channel: "PersonSession" } },
  { label: "Sign as respondent", by: "Respondent", event: { type: "sign", authority: true, channel: "PersonSession" } },
  { label: "Give written notice of failure", by: "Claimant", event: { type: "giveFailureNotice" } },
];
