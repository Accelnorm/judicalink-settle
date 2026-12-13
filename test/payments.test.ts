// spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"; spec/fees.md, "Story: Pay a flat fee up front"; spec/fees.md, "The fee tier is set by the amount in dispute"; spec/fees.md, "The small-claims fee is 3% with a $29 minimum when that is below $49"; spec/fees.md, "The fee depends only on the amount in dispute, the mode and the allocation"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
// The claimant's up-front payment at the local fake boundary (src/payments.ts): the tier and small-claims fee from
// the amount alone, the allocation's shares adding up to the total, a quoted fee that takes no guessed payment, and
// a signed webhook recorded once — tampered, mismatched, wrong-party and duplicate webhooks refused or deduped,
// and no AI run on an unpaid real dispute. Test payments are the fake provider's; no real charge is made anywhere.
import { describe, expect, it } from "vitest";
import { defaultTerms } from "../gen/clause.ts";
import {
  acknowledge,
  alwaysRealRunsArePaid,
  canGoAheadWithout,
  canPay,
  canSetQuote,
  canStartRun,
  clock,
  draft,
  feesPaid,
  goAheadWithout,
  file,
  initial as disputeInitial,
  join,
  openDemo,
  paidPositive,
  pay,
  recordService,
  setQuote,
  startRun,
  stepFeeFixedAtFiling,
  type Dispute,
  type Filing,
} from "../gen/dispute.ts";
import {
  QUOTED,
  claimantShare,
  feeTier,
  lawDefaultSplitIsEven,
  lawSharesAddUp,
  perPartyFee,
  respondentShare,
  smallClaimFee,
} from "../gen/fees.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { memoryAdapter } from "../src/documents.ts";
import {
  FakePaymentProvider,
  createCheckoutFor,
  handlePaymentWebhook,
  shareFor,
  signWebhookBody,
  type Party,
  type SignedWebhook,
} from "../src/payments.ts";

const DISPUTE_ID = "dispute-ticket-06";

const filedAt = (amount: number, terms: Filing["terms"] = defaultTerms): Dispute => file(disputeInitial, "Claimant", { ...sampleFiling, amount, terms }, "PersonSession");

const paidLogCount = (state: Dispute): number => state.log.filter((entry) => entry.tag === "PaidEntry").length;

describe("the fee tier and the small-claims fee", () => {
  // spec/fees.md, "The fee tier is set by the amount in dispute"; spec/fees.md, "The small-claims fee is 3% with a $29 minimum when that is below $49"
  it("holds the design doc tiers at every boundary, with the small-claims 3%/$29 fee below $10k and $149 at $10k", () => {
    const cases: [number, string, number][] = [
      [0, "Under10k", 29],
      [200, "Under10k", 29],
      [966, "Under10k", 29],
      [967, "Under10k", 29],
      [1000, "Under10k", 30],
      [1633, "Under10k", 48],
      [1634, "Under10k", 49],
      [5000, "Under10k", 49],
      [9999, "Under10k", 49],
      [10000, "From10k", 149],
      [49999, "From10k", 149],
      [50000, "From50k", 500],
      [249999, "From50k", 500],
      [250000, "From250k", 1500],
      [999999, "From250k", 1500],
      [1000000, "From1m", 4000],
      [5000000, "From1m", 4000],
      [5000001, "Over5m", QUOTED],
    ];
    for (const [amount, tier, fee] of cases) {
      expect(feeTier(amount)).toBe(tier);
      expect(perPartyFee(amount, false)).toBe(fee);
      expect(filedAt(amount).fee).toBe(fee);
      if (fee !== QUOTED) expect(shareFor(filedAt(amount), "Claimant")).toBe(fee);
    }
    expect(smallClaimFee(1000)).toBe(30);
    expect(smallClaimFee(9999)).toBe(49);
    // spec/fees.md, "Mode D adds a fixed arbitrator fee for each tier" (the spec field ticket 17 builds on)
    expect(perPartyFee(1000, true)).toBe(530);
    expect(perPartyFee(60000, true)).toBe(1500);
  });

  // spec/fees.md, "The fee depends only on the amount in dispute, the mode and the allocation"
  it("keeps the fee fixed at filing whatever a proposal or outcome later says", async () => {
    let state = filedAt(60000);
    expect(state.fee).toBe(500);
    const steps: Dispute[] = [];
    const advance = (next: Dispute) => {
      expect(stepFeeFixedAtFiling(state, next)).toBe(true);
      steps.push(next);
      state = next;
    };
    const store = memoryAdapter();
    const checkout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(checkout.ok && checkout.checkout.amountCents).toBe(50000);
    if (!checkout.ok) return;
    const confirmed = await new FakePaymentProvider(store).confirm(checkout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const filed = state;
    const paid = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state,
      applyPay: async (party) => {
        if (!canPay(state, party, "PersonSession")) return { ok: false, state };
        state = pay(state, party, "PersonSession");
        return { ok: true, state };
      },
    });
    expect(paid.outcome).toBe("paid");
    expect(stepFeeFixedAtFiling(filed, state)).toBe(true);
    steps.push(state);
    advance(recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"));
    advance(acknowledge(state, "Respondent", "PersonSession"));
    advance(pay(state, "Respondent", "PersonSession"));
    advance(join(state, "Respondent"));
    advance(startRun(state, "Platform"));
    advance(draft(state, "Platform", 12345, [1], 12345));
    for (const step of steps) expect(step.fee).toBe(500);
    expect(perPartyFee(60000, false)).toBe(500);
    expect(shareFor(state, "Claimant")).toBe(500);
  });
});

describe("the allocation", () => {
  // spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
  it("splits 50/50 by default and always adds up to the total, truncating the claimant's odd cent to the respondent", () => {
    for (const perParty of [29, 30, 49, 149, 500, 1500, 4000]) {
      expect(claimantShare(perParty, 50)).toBe(perParty);
      expect(lawDefaultSplitIsEven(perParty)).toBe(true);
    }
    expect(claimantShare(29, 33)).toBe(19);
    expect(respondentShare(29, 33)).toBe(39);
    expect(claimantShare(49, 1)).toBe(0);
    expect(respondentShare(49, 1)).toBe(98);
    expect(claimantShare(149, 75)).toBe(223);
    expect(respondentShare(149, 75)).toBe(75);
    for (const perParty of [29, 30, 49, 149, 500, 4000]) {
      for (const percent of [0, 1, 33, 50, 67, 75, 99, 100]) {
        expect(claimantShare(perParty, percent) + respondentShare(perParty, percent)).toBe(2 * perParty);
        expect(lawSharesAddUp(perParty, percent)).toBe(true);
      }
    }
    expect(shareFor(filedAt(200, { ...defaultTerms, claimantPercent: 33 }), "Claimant")).toBe(19);
    expect(shareFor(filedAt(200, { ...defaultTerms, claimantPercent: 33 }), "Respondent")).toBe(39);
    expect(shareFor(filedAt(5000, { ...defaultTerms, claimantPercent: 1 }), "Claimant")).toBe(0);
    expect(shareFor(filedAt(5000, { ...defaultTerms, claimantPercent: 1 }), "Respondent")).toBe(98);
    expect(shareFor(filedAt(10000, { ...defaultTerms, claimantPercent: 75 }), "Claimant")).toBe(223);
    expect(shareFor(filedAt(10000, { ...defaultTerms, claimantPercent: 75 }), "Respondent")).toBe(75);
  });

  // spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
  it("charges the claimant's share from the clause allocation the terms carry, defaulting to half", () => {
    expect(shareFor(filedAt(60000), "Claimant")).toBe(500);
    expect(shareFor(filedAt(60000), "Respondent")).toBe(500);
    const allocated = filedAt(60000, { ...defaultTerms, claimantPercent: 75 });
    expect(shareFor(allocated, "Claimant")).toBe(750);
    expect(shareFor(allocated, "Respondent")).toBe(250);
    expect(shareFor(filedAt(1000), "Claimant")).toBe(30);
  });
});

describe("paying through the fake checkout and signed webhook", () => {
  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"
  it("records the claimant's fixed share once, and a duplicate webhook records no second payment", async () => {
    const store = memoryAdapter();
    let state = filedAt(60000);
    const applyPay = async (party: Party) => {
      if (!canPay(state, party, "PersonSession")) return { ok: false, state };
      state = pay(state, party, "PersonSession");
      return { ok: true, state };
    };
    const checkout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    expect(checkout.checkout.amountCents).toBe(50000);
    expect(checkout.checkout.currency).toBe("usd");
    expect(checkout.checkout.party).toBe("Claimant");
    const again = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(again.ok && again.checkout.intentId).toBe(checkout.checkout.intentId);

    const confirmed = await new FakePaymentProvider(store).confirm(checkout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const delivered = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state,
      applyPay,
    });
    expect(delivered.outcome).toBe("paid");
    expect(state.paid).toEqual(["Claimant"]);
    expect(paidLogCount(state)).toBe(1);
    expect(state.fee).toBe(500);

    const duplicate = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state,
      applyPay,
    });
    expect(duplicate.outcome).toBe("duplicate");
    expect(paidLogCount(state)).toBe(1);

    const secondCheckout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(secondCheckout.ok).toBe(false);
  });

  // spec/dispute.md, "Story: Pay the fee up front"
  it("refuses a tampered signature and a tampered body with nothing recorded as paid", async () => {
    const store = memoryAdapter();
    let state = filedAt(60000);
    const applyPay = async (party: Party) => {
      if (!canPay(state, party, "PersonSession")) return { ok: false, state };
      state = pay(state, party, "PersonSession");
      return { ok: true, state };
    };
    const checkout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    const confirmed = await new FakePaymentProvider(store).confirm(checkout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const tamperedBody = confirmed.signed.rawBody.replace("50000", "1");
    const tampered = await handlePaymentWebhook(store, { disputeId: DISPUTE_ID, rawBody: tamperedBody, signature: confirmed.signed.signature, state, applyPay });
    expect(tampered.outcome).toBe("refused");
    const badSignature = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: "0".repeat(confirmed.signed.signature.length),
      state,
      applyPay,
    });
    expect(badSignature.outcome).toBe("refused");
    const missing = await handlePaymentWebhook(store, { disputeId: DISPUTE_ID, rawBody: confirmed.signed.rawBody, signature: null, state, applyPay });
    expect(missing.outcome).toBe("refused");
    expect(state.paid).toEqual([]);
    expect(paidLogCount(state)).toBe(0);
    const stillPending = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(stillPending.ok && stillPending.checkout.intentId).toBe(checkout.checkout.intentId);
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"
  it("refuses a signed webhook whose amount, currency, dispute or party does not agree with the fixed share", async () => {
    const store = memoryAdapter();
    let state = filedAt(60000);
    const applyPay = async (party: Party) => {
      if (!canPay(state, party, "PersonSession")) return { ok: false, state };
      state = pay(state, party, "PersonSession");
      return { ok: true, state };
    };
    const checkout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    const base = {
      id: "evt_crafted_1",
      type: "payment.succeeded",
      intentId: checkout.checkout.intentId,
      disputeId: DISPUTE_ID,
      party: "Claimant",
      amountCents: 50000,
      currency: "usd",
      status: "succeeded",
    };
    const signed = async (payload: typeof base): Promise<SignedWebhook> => {
      const rawBody = JSON.stringify(payload);
      return { rawBody, signature: await signWebhookBody(store, rawBody) };
    };
    const attempts: (typeof base)[] = [
      { ...base, id: "evt_zero_amount", amountCents: 0 },
      { ...base, id: "evt_wrong_amount", amountCents: 1 },
      { ...base, id: "evt_wrong_currency", currency: "eur" },
      { ...base, id: "evt_wrong_dispute", disputeId: "another-dispute" },
      { ...base, id: "evt_wrong_party", party: "Respondent" },
      { ...base, id: "evt_unknown_intent", intentId: "fake_unknown" },
    ];
    for (const payload of attempts) {
      const delivery = await signed(payload);
      const outcome = await handlePaymentWebhook(store, {
        disputeId: DISPUTE_ID,
        rawBody: delivery.rawBody,
        signature: delivery.signature,
        state,
        applyPay,
      });
      expect(outcome.outcome).toBe("refused");
    }
    expect(state.paid).toEqual([]);
    expect(paidLogCount(state)).toBe(0);
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/fees.md, "The small-claims fee is 3% with a $29 minimum when that is below $49"
  it("charges the small-claims share automatically below $10k", async () => {
    const store = memoryAdapter();
    const small = await createCheckoutFor(store, DISPUTE_ID, filedAt(1000), "Claimant");
    expect(small.ok && small.checkout.amountCents).toBe(3000);
    const tiny = await createCheckoutFor(memoryAdapter(), DISPUTE_ID, filedAt(200), "Claimant");
    expect(tiny.ok && tiny.checkout.amountCents).toBe(2900);
  });
});

describe("a quoted fee and an unpaid dispute", () => {
  // spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"
  it("takes no payment on a guessed quoted amount, then pays the operator-set quote exactly", async () => {
    const store = memoryAdapter();
    let state = filedAt(6000000);
    expect(state.fee).toBe(QUOTED);
    expect(canPay(state, "Claimant", "PersonSession")).toBe(false);
    expect(canSetQuote(state, "Claimant", 7500)).toBe(false);
    expect(canSetQuote(state, "Operator", 7500)).toBe(true);
    const refused = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.status).toBe(409);
      expect(refused.message).toContain("quoted");
      expect(refused.message).toContain("guessed amount");
    }
    state = setQuote(state, "Operator", 7500);
    expect(canSetQuote(state, "Operator", 9000)).toBe(false);
    const applyPay = async (party: Party) => {
      if (!canPay(state, party, "PersonSession")) return { ok: false, state };
      state = pay(state, party, "PersonSession");
      return { ok: true, state };
    };
    const checkout = await createCheckoutFor(store, DISPUTE_ID, state, "Claimant");
    expect(checkout.ok && checkout.checkout.amountCents).toBe(750000);
    expect(canSetQuote(state, "Operator", 9000)).toBe(false);
    if (!checkout.ok) return;
    const confirmed = await new FakePaymentProvider(store).confirm(checkout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const outcome = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state,
      applyPay,
    });
    expect(outcome.outcome).toBe("paid");
    expect(state.paid).toEqual(["Claimant"]);
    expect(canSetQuote(state, "Operator", 9000)).toBe(false);
  });

  // spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "A demo dispute starts open and needs no payment"
  it("refuses every AI run on an unpaid real dispute while a demo needs no payment", async () => {
    const filed = filedAt(60000);
    expect(canStartRun(filed, "Platform")).toBe(false);
    expect(feesPaid(filed)).toBe(false);
    const claimantOnly = pay(filed, "Claimant", "PersonSession");
    expect(canStartRun(claimantOnly, "Platform")).toBe(false);
    const openUnpaid: Dispute = { ...claimantOnly, phase: "Open" };
    expect(canStartRun(openUnpaid, "Platform")).toBe(false);
    expect(alwaysRealRunsArePaid({ ...openUnpaid, round: 1 })).toBe(false);

    let joined = recordService(claimantOnly, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    joined = acknowledge(joined, "Respondent", "PersonSession");
    joined = pay(joined, "Respondent", "PersonSession");
    joined = join(joined, "Respondent");
    expect(joined.phase).toBe("Open");
    expect(feesPaid(joined)).toBe(true);
    expect(canStartRun(joined, "Platform")).toBe(true);
    expect(alwaysRealRunsArePaid(joined)).toBe(true);

    const demo = openDemo(disputeInitial, "Platform", 60000);
    expect(demo.demo).toBe(true);
    expect(canStartRun(demo, "Platform")).toBe(true);
    expect(canPay(demo, "Claimant", "PersonSession")).toBe(false);
    const demoCheckout = await createCheckoutFor(memoryAdapter(), DISPUTE_ID, demo, "Claimant");
    expect(demoCheckout.ok).toBe(false);
  });

  // spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "The respondent's unpaid share is never a debt"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"
  it("starts no checkout for the absent respondent's share, which stays unpaid and is never pursued, while the claimant's paid share lets the run go ahead", async () => {
    const served = recordService(pay(filedAt(60000), "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    const absent = goAheadWithout(clock(served, "Platform", 15), "Platform");
    expect(absent.respondentAbsent).toBe(true);
    expect(absent.paid).toEqual(["Claimant"]);
    expect(feesPaid(absent)).toBe(true);
    expect(canStartRun(absent, "Platform")).toBe(true);
    expect(canPay(absent, "Respondent", "PersonSession")).toBe(false);
    const store = memoryAdapter();
    const respondentCheckout = await createCheckoutFor(store, DISPUTE_ID, absent, "Respondent");
    expect(respondentCheckout.ok).toBe(false);
    if (!respondentCheckout.ok) {
      expect(respondentCheckout.status).toBe(409);
      expect(respondentCheckout.message).toContain("do not allow this party to pay now");
      expect(respondentCheckout.message).toContain("nothing was charged");
    }
    expect(await store.keysWithPrefix("paymentIntent:")).toEqual([]);
  });

  // spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
  it("takes no $0 checkout for a $0 claimant share, refuses to go ahead without the respondent where nobody paid positive, and lets the run start only once the respondent's positive share is paid and they join", async () => {
    const zeroTerms = { ...defaultTerms, claimantPercent: 0 };
    const filedZero = filedAt(60000, zeroTerms);
    expect(shareFor(filedZero, "Claimant")).toBe(0);
    expect(shareFor(filedZero, "Respondent")).toBe(1000);
    const store = memoryAdapter();
    const refused = await createCheckoutFor(store, DISPUTE_ID, filedZero, "Claimant");
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.status).toBe(409);
      expect(refused.message).toContain("$0");
      expect(refused.message).toContain("no checkout was started");
      expect(refused.message).toContain("nothing was charged");
    }
    expect(await store.keysWithPrefix("paymentIntent:")).toEqual([]);

    const zeroRecorded = pay(filedZero, "Claimant", "PersonSession");
    expect(zeroRecorded.paid).toEqual(["Claimant"]);
    expect(paidPositive(zeroRecorded, "Claimant")).toBe(false);
    expect(feesPaid(zeroRecorded)).toBe(false);

    const servedZero = clock(
      recordService(zeroRecorded, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"),
      "Platform",
      15,
    );
    expect(canGoAheadWithout(servedZero, "Platform")).toBe(false);
    const absentZero = goAheadWithout(servedZero, "Platform");
    expect(feesPaid(absentZero)).toBe(false);
    expect(canStartRun(absentZero, "Platform")).toBe(false);
    expect(alwaysRealRunsArePaid({ ...absentZero, round: 1 })).toBe(false);

    let flow = recordService(zeroRecorded, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)");
    flow = acknowledge(flow, "Respondent", "PersonSession");
    const respondentCheckout = await createCheckoutFor(store, DISPUTE_ID, flow, "Respondent");
    expect(respondentCheckout.ok && respondentCheckout.checkout.amountCents).toBe(100000);
    if (!respondentCheckout.ok) return;
    const confirmed = await new FakePaymentProvider(store).confirm(respondentCheckout.checkout.intentId);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const outcome = await handlePaymentWebhook(store, {
      disputeId: DISPUTE_ID,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state: flow,
      applyPay: async (party) => {
        if (!canPay(flow, party, "PersonSession")) return { ok: false, state: flow };
        flow = pay(flow, party, "PersonSession");
        return { ok: true, state: flow };
      },
    });
    expect(outcome.outcome).toBe("paid");
    expect(paidPositive(flow, "Respondent")).toBe(true);
    flow = join(flow, "Respondent");
    expect(flow.phase).toBe("Open");
    expect(feesPaid(flow)).toBe(true);
    expect(canStartRun(flow, "Platform")).toBe(true);
    expect(alwaysRealRunsArePaid(startRun(flow, "Platform"))).toBe(true);
  });

  // spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"
  it("still lets the claimant-pays-all allocation go ahead without the respondent on the claimant's positive payment alone", async () => {
    const hundred = filedAt(60000, { ...defaultTerms, claimantPercent: 100 });
    expect(shareFor(hundred, "Claimant")).toBe(1000);
    expect(shareFor(hundred, "Respondent")).toBe(0);
    const store = memoryAdapter();
    const respondentRefused = await createCheckoutFor(store, DISPUTE_ID, hundred, "Respondent");
    expect(respondentRefused.ok).toBe(false);
    expect(await store.keysWithPrefix("paymentIntent:")).toEqual([]);
    const served = clock(
      recordService(pay(hundred, "Claimant", "PersonSession"), "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"),
      "Platform",
      15,
    );
    expect(canGoAheadWithout(served, "Platform")).toBe(true);
    const absent = goAheadWithout(served, "Platform");
    expect(paidPositive(absent, "Claimant")).toBe(true);
    expect(feesPaid(absent)).toBe(true);
    expect(canStartRun(absent, "Platform")).toBe(true);
  });
});
