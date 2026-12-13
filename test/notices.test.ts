// spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Pay the fee up front"
// The respondent notice at the local dev transport boundary (src/notices.ts): the machine's serve effect emits
// SendNotice and RequestPayment(Respondent) only after the claimant is paid, the dev inbox entry carries the
// process, the joining deadline and the pinned Platform Rules link, and recordService puts the proof of service in
// the audit log before the joining deadline starts. No email is sent anywhere; delivery evidence is the dev entry.
import { describe, expect, it } from "vitest";
import {
  JOIN_DAYS,
  acknowledge,
  alwaysJoinDeadlineFollowsProofOfService,
  canAcknowledge,
  canJoin,
  canPay,
  canRecordService,
  canServe,
  file,
  initial as disputeInitial,
  join,
  pay,
  recordService,
  serve,
  type Dispute,
} from "../gen/dispute.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { memoryAdapter } from "../src/documents.ts";
import { buildDevNotice, devNoticesFor, parseNoticeMethod, recordDevNotice } from "../src/notices.ts";
import { NOTICE_TEXT } from "../src/uploads.ts";
import { FakePaymentProvider, createCheckoutFor, handlePaymentWebhook, type Party } from "../src/payments.ts";

const filed = (): Dispute => file(disputeInitial, "Claimant", sampleFiling, "PersonSession");

describe("serving the respondent", () => {
  // spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"
  it("emits SendNotice only after the claimant has paid, and recording service starts the deadline after the proof", () => {
    const unpaid = filed();
    expect(canServe(unpaid, "Platform")).toBe(false);
    expect(canRecordService(unpaid, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)")).toBe(false);

    const claimed = pay(unpaid, "Claimant", "PersonSession");
    expect(canServe(claimed, "Platform")).toBe(true);
    expect(canServe(claimed, "Claimant")).toBe(false);
    const served = serve(claimed, "Platform");
    expect(served.out).toEqual([{ tag: "SendNotice" }, { tag: "RequestPayment", party: "Respondent" }]);
    expect(served.state).toEqual(claimed);
    expect(served.state.joinBy).toBe(-1);
    expect(served.state.log.some((entry) => entry.tag === "ServiceProofEntry")).toBe(false);

    expect(canRecordService(claimed, "Platform", "", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)")).toBe(false);
    expect(canRecordService(claimed, "Platform", "email", "", 0, "dev-localhost inbox entry x (dev only)")).toBe(false);
    expect(canRecordService(claimed, "Platform", "email", "respondent@example.test", -1, "dev-localhost inbox entry x (dev only)")).toBe(false);
    expect(canRecordService(claimed, "Platform", "email", "respondent@example.test", 0, "")).toBe(false);
    const notice = buildDevNotice({
      disputeId: "dispute-ticket-07",
      respondentName: "Example Respondent Ltd",
      recipient: "respondent@example.test",
      method: "courier",
      rulesVersion: 1,
      servedDay: claimed.today,
      servedAtMs: Date.parse("2026-12-11T10:30:00.000Z"),
    });
    const recorded = recordService(served.state, "Platform", notice.method, notice.recipient, notice.servedAtMs, notice.deliveryEvidence);
    expect(recorded.phase).toBe("Served");
    expect(recorded.joinBy).toBe(recorded.today + JOIN_DAYS);
    expect(recorded.joinBy).toBe(JOIN_DAYS);
    expect(recorded.log[recorded.log.length - 1]).toEqual({
      tag: "ServiceProofEntry",
      day: recorded.today,
      method: "courier",
      recipient: "respondent@example.test",
      servedAtMs: Date.parse("2026-12-11T10:30:00.000Z"),
      evidence: notice.deliveryEvidence,
    });
    expect(recorded.log[recorded.log.length - 1]).toMatchObject({
      method: notice.method,
      recipient: notice.recipient,
      servedAtMs: notice.servedAtMs,
      evidence: notice.deliveryEvidence,
    });
    expect(alwaysJoinDeadlineFollowsProofOfService(recorded)).toBe(true);
    expect(canServe(recorded, "Platform")).toBe(false);
    expect(canRecordService(recorded, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)")).toBe(false);
  });

  // spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"
  it("builds a dev notice naming the process, the joining deadline, the pinned Rules version and dev-only delivery evidence", async () => {
    const entry = buildDevNotice({
      disputeId: "dispute-ticket-07",
      respondentName: "Example Respondent Ltd",
      recipient: "respondent@example.test",
      method: "email",
      rulesVersion: 3,
      servedDay: 5,
      respondentShare: 500,
      clauseSettings: "Mode B, cost penalty on, fee allocation 0% claimant / 100% respondent, model Gemini",
      servedAtMs: Date.parse("2026-12-11T00:00:00.000Z"),
    });
    expect(entry.joinDeadlineDay).toBe(5 + JOIN_DAYS);
    expect(entry.body).toContain(`Deadline to join: day ${5 + JOIN_DAYS}`);
    expect(entry.body).toContain(`${JOIN_DAYS} days from service`);
    expect(entry.body).toContain("Platform Rules version pinned");
    expect(entry.body).toContain("v3");
    expect(entry.body).toContain("/api/rules");
    expect(entry.body).toContain(NOTICE_TEXT);
    expect(entry.body).toContain("Pay your allocated share of the fixed fee, $500, then join");
    expect(entry.body).toContain("clause settings declared at filing are: Mode B, cost penalty on, fee allocation 0% claimant / 100% respondent, model Gemini");
    expect(entry.body).toContain("no email was sent anywhere");
    expect(entry.deliveryEvidence).toContain(entry.id);
    expect(entry.deliveryEvidence).toContain("2026-12-11T00:00:00.000Z");
    expect(entry.deliveryEvidence).toContain("dev only");
    expect(entry.method).toBe("email");
    expect(entry.manualCompletion).toBe(false);
    expect(entry.devOnly).toBe(true);

    const store = memoryAdapter();
    await recordDevNotice(store, entry);
    expect(await devNoticesFor(store, "dispute-ticket-07")).toEqual([entry]);
    expect(await devNoticesFor(store, "another-dispute")).toEqual([]);
  });

  // spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The audit log is append-only"
  it("keeps every dev notice for a dispute under its own key, oldest first, with no shared index to lose an entry", async () => {
    const later = buildDevNotice({
      disputeId: "dispute-ticket-07",
      respondentName: "Example Respondent Ltd",
      recipient: "respondent@example.test",
      method: "email",
      rulesVersion: 1,
      servedDay: 2,
      servedAtMs: Date.parse("2026-12-13T10:30:00.000Z"),
    });
    const earlier = buildDevNotice({
      disputeId: "dispute-ticket-07",
      respondentName: "Example Respondent Ltd",
      recipient: "respondent@example.test",
      method: "courier",
      rulesVersion: 1,
      servedDay: 1,
      servedAtMs: Date.parse("2026-12-12T10:30:00.000Z"),
    });
    const store = memoryAdapter();
    await Promise.all([recordDevNotice(store, later), recordDevNotice(store, earlier)]);
    expect(await devNoticesFor(store, "dispute-ticket-07")).toEqual([earlier, later]);
    expect(await devNoticesFor(store, "another-dispute")).toEqual([]);
  });

  // spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"
  it("records methods beyond email as metadata with a dev/manual completion path, and refuses unknown methods", () => {
    expect(parseNoticeMethod("courier")).toBe("courier");
    expect(parseNoticeMethod("postal")).toBe("postal");
    expect(parseNoticeMethod("hand-delivery")).toBe("hand-delivery");
    expect(parseNoticeMethod("pigeon")).toBeUndefined();
    expect(parseNoticeMethod(undefined)).toBeUndefined();
    const entry = buildDevNotice({
      disputeId: "dispute-ticket-07",
      respondentName: "Example Respondent Ltd",
      recipient: "Example Respondent Ltd at the contract notice address (dev/manual completion)",
      method: "courier",
      rulesVersion: 1,
      servedDay: 0,
      servedAtMs: Date.parse("2026-12-11T00:00:00.000Z"),
    });
    expect(entry.manualCompletion).toBe(true);
    expect(entry.body).toContain("Served by courier");
    expect(entry.body).toContain("completed manually");
    expect(entry.joinDeadlineDay).toBe(JOIN_DAYS);
  });

  // spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"
  it("refuses the join before acknowledgement and before the respondent's share, then opens on both", () => {
    let state = pay(filed(), "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", Date.parse("2026-12-11T10:30:00.000Z"), "dev-localhost inbox entry dev-notice_witness (dev only)");
    expect(canJoin(state, "Respondent")).toBe(false);
    state = acknowledge(state, "Respondent", "PersonSession");
    expect(state.noticeAcknowledged).toContain("Respondent");
    expect(canJoin(state, "Respondent")).toBe(false);
    state = pay(state, "Respondent", "PersonSession");
    expect(canJoin(state, "Respondent")).toBe(true);
    expect(canJoin(state, "Claimant")).toBe(false);
    const joined = join(state, "Respondent");
    expect(joined.phase).toBe("Open");
    expect(joined.joined).toBe(true);
    expect(joined.log[joined.log.length - 1]).toEqual({ tag: "JoinedEntry" });
    expect(canAcknowledge(joined, "Respondent", "PersonSession")).toBe(false);
  });
});

describe("the respondent's share through the fake provider", () => {
  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"
  it("charges the respondent's fixed share in the Served phase and refuses a webhook for any other amount", async () => {
    const store = memoryAdapter();
    let state = recordService(pay(filed(), "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", Date.parse("2026-12-11T10:30:00.000Z"), "dev-localhost inbox entry dev-notice_witness (dev only)");
    const applyPay = async (party: Party) => {
      if (!canPay(state, party, "PersonSession")) return { ok: false, state };
      state = pay(state, party, "PersonSession");
      return { ok: true, state };
    };
    const checkout = await createCheckoutFor(store, "dispute-ticket-07", state, "Respondent");
    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    expect(checkout.checkout.party).toBe("Respondent");
    expect(checkout.checkout.amountCents).toBe(3000);
    const confirmed = await new FakePaymentProvider(store).confirm(checkout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const wrongAmount = await handlePaymentWebhook(store, {
      disputeId: "dispute-ticket-07",
      rawBody: confirmed.signed.rawBody.replace("3000", "1"),
      signature: confirmed.signed.signature,
      state,
      applyPay,
    });
    expect(wrongAmount.outcome).toBe("refused");
    expect(state.paid).toEqual(["Claimant"]);
    const paid = await handlePaymentWebhook(store, {
      disputeId: "dispute-ticket-07",
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state,
      applyPay,
    });
    expect(paid.outcome).toBe("paid");
    expect(state.paid).toEqual(["Claimant", "Respondent"]);
    expect(state.log.filter((entry) => entry.tag === "PaidEntry")).toEqual([
      { tag: "PaidEntry", party: "Claimant" },
      { tag: "PaidEntry", party: "Respondent" },
    ]);
  });
});
