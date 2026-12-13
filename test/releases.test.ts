// spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "A release is recorded in the log with its close date"; spec/dispute.md, "Release and settlement record the close date"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"
// The release notice at the boundary (src/releases.ts): however a dispute is released, each party is issued a
// notice in the dispute's own store stating that the step required by the clause has been completed, with the
// close date recorded; the notice carries no proposal terms, and each party reads only their own.
import { describe, expect, it } from "vitest";
import {
  acknowledge,
  clock,
  deliver,
  draft,
  giveFailureNotice,
  file,
  initial as disputeInitial,
  join,
  pay,
  recordService,
  startRun,
  type Dispute,
} from "../gen/dispute.ts";
import { memoryAdapter } from "../src/documents.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { buildReleaseNotices, recordReleaseNotices, releaseNoticeFor, releaseReasonOf } from "../src/releases.ts";

const delivered = (): Dispute => {
  let state = file(disputeInitial, "Claimant", sampleFiling, "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)");
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 5, [1], 5);
  return deliver(state, "Platform");
};

describe("release notices", () => {
  // spec/dispute.md, "A release is recorded in the log with its close date"
  it("issues one notice to each party stating the clause step is completed and naming the close date", async () => {
    const store = memoryAdapter();
    const entries = buildReleaseNotices({ disputeId: "d1", closedOn: 31, reason: "deadline", issuedAtMs: 1000 });
    expect(entries.map((entry) => entry.party)).toEqual(["Claimant", "Respondent"]);
    for (const entry of entries) {
      expect(entry.closedOn).toBe(31);
      expect(entry.subject).toContain("released");
      expect(entry.body).toContain("The step required by the clause has been completed");
      expect(entry.body).toContain("day 31");
      expect(entry.body).toContain("free to go to arbitration or court");
      expect(entry.body).toContain("confidential and inadmissible by default");
      expect(entry.body).not.toContain("merits");
      expect(entry.body).not.toContain("$");
    }
    await recordReleaseNotices(store, entries);
    expect((await releaseNoticeFor(store, "d1", "Claimant"))?.party).toBe("Claimant");
    expect((await releaseNoticeFor(store, "d1", "Respondent"))?.party).toBe("Respondent");
    expect(await releaseNoticeFor(store, "d1", "Claimant")).not.toEqual(await releaseNoticeFor(store, "d1", "Respondent"));
    expect(await releaseNoticeFor(store, "other", "Claimant")).toBeUndefined();
  });

  // spec/dispute.md, "A release is recorded in the log with its close date"
  it("records each party's notice once, however often the release is recorded", async () => {
    const store = memoryAdapter();
    const [first] = buildReleaseNotices({ disputeId: "d2", closedOn: 30, reason: "failure-notice", issuedAtMs: 1 });
    const [again] = buildReleaseNotices({ disputeId: "d2", closedOn: 30, reason: "failure-notice", issuedAtMs: 2 });
    await recordReleaseNotices(store, [first]);
    await recordReleaseNotices(store, [again]);
    expect((await releaseNoticeFor(store, "d2", "Claimant"))?.id).toBe(first.id);
  });

  // spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"
  it("names the failure-notice path when a party gave notice, and the deadline path when the deadline passed", () => {
    const byDeadline = clock(delivered(), "Platform", 31);
    expect(byDeadline.phase).toBe("Released");
    expect(byDeadline.closedOn).toBe(31);
    expect(releaseReasonOf(byDeadline)).toBe("deadline");

    const byNotice = giveFailureNotice(delivered(), "Respondent");
    expect(byNotice.phase).toBe("Released");
    expect(byNotice.closedOn).toBe(byNotice.today);
    expect(releaseReasonOf(byNotice)).toBe("failure-notice");
  });
});
