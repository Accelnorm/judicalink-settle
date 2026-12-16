// spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"; spec/fees.md, "Story: Pay a flat fee up front"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
import { describe, expect, it } from "vitest";
import {
  StripePaymentProvider,
  parseStripeCheckoutCompletedEvent,
  signStripeWebhookForTest,
  verifyStripeWebhookSignature,
} from "../src/stripe.ts";

interface RecordedCall {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function mockStripeFetch(options?: {
  readonly status?: number;
  readonly body?: string;
  readonly throwError?: Error;
}): {
  readonly fetchImpl: typeof fetch;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    if (options?.throwError !== undefined) {
      throw options.throwError;
    }
    return new Response(options?.body ?? "{}", {
      status: options?.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

function headerValue(headers: HeadersInit | undefined, name: string): string | null {
  return new Headers(headers).get(name);
}

describe("StripePaymentProvider", () => {
  // spec/dispute.md, "Story: Pay the fee up front"; spec/fees.md, "Story: Pay a flat fee up front"
  it("creates a Stripe Checkout Session with form-encoded line items, metadata, idempotency key, and maps the response", async () => {
    const { fetchImpl, calls } = mockStripeFetch({
      status: 200,
      body: JSON.stringify({
        id: "cs_test_a1b2c3d4",
        url: "https://checkout.stripe.com/c/pay/cs_test_a1b2c3d4",
        payment_status: "unpaid",
        amount_total: 12500,
        currency: "usd",
      }),
    });

    const provider = new StripePaymentProvider({
      secretKey: "sk_test_unit_only_12345",
      publishableKey: "pk_test_unit_only_12345",
      origin: "https://settle.judicalink.test/",
      fetchImpl,
    });

    const checkout = await provider.createCheckout({
      disputeId: "disp-42",
      party: "Claimant",
      amountCents: 12500,
      currency: "USD",
    });

    expect(checkout).toEqual({
      intentId: "cs_test_a1b2c3d4",
      disputeId: "disp-42",
      party: "Claimant",
      amountCents: 12500,
      currency: "usd",
      status: "pending",
      redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_a1b2c3d4",
    });

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(call?.init?.method).toBe("POST");
    expect(headerValue(call?.init?.headers, "authorization")).toBe("Bearer sk_test_unit_only_12345");
    expect(headerValue(call?.init?.headers, "content-type")).toBe("application/x-www-form-urlencoded");
    expect(headerValue(call?.init?.headers, "idempotency-key")).toBe("checkout:disp-42:Claimant:12500:usd");

    const params = new URLSearchParams(String(call?.init?.body ?? ""));
    expect(params.get("mode")).toBe("payment");
    expect(params.get("line_items[0][quantity]")).toBe("1");
    expect(params.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(params.get("line_items[0][price_data][unit_amount]")).toBe("12500");
    expect(params.get("line_items[0][price_data][product_data][name]")).toBe("Judicalink Settle fixed fee (Claimant)");
    expect(params.get("metadata[disputeId]")).toBe("disp-42");
    expect(params.get("metadata[party]")).toBe("Claimant");
    expect(params.get("success_url")).toBe("https://settle.judicalink.test/disputes/disp-42?payment=success&session_id={CHECKOUT_SESSION_ID}");
    expect(params.get("cancel_url")).toBe("https://settle.judicalink.test/disputes/disp-42?payment=cancelled");
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/fees.md, "Story: Pay a flat fee up front"
  it("retrieves a Stripe Checkout Session and normalizes status, amount, currency, and metadata", async () => {
    const { fetchImpl, calls } = mockStripeFetch({
      status: 200,
      body: JSON.stringify({
        id: "cs_test_paid_999",
        status: "complete",
        payment_status: "paid",
        amount_total: 25000,
        currency: "usd",
        url: "https://checkout.stripe.com/c/pay/cs_test_paid_999",
        metadata: {
          disputeId: "disp-99",
          party: "Respondent",
        },
      }),
    });

    const provider = new StripePaymentProvider({
      secretKey: "sk_test_unit_only_12345",
      fetchImpl,
    });

    const session = await provider.retrieveCheckoutSession("cs_test_paid_999");

    expect(session).toEqual({
      id: "cs_test_paid_999",
      status: "succeeded",
      paymentStatus: "paid",
      sessionStatus: "complete",
      amountCents: 25000,
      currency: "usd",
      redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_paid_999",
      disputeId: "disp-99",
      party: "Respondent",
      metadata: {
        disputeId: "disp-99",
        party: "Respondent",
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.stripe.com/v1/checkout/sessions/cs_test_paid_999");
    expect(calls[0]?.init?.method).toBe("GET");
    expect(headerValue(calls[0]?.init?.headers, "authorization")).toBe("Bearer sk_test_unit_only_12345");
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"
  it("refuses direct confirm() because Stripe payments are confirmed via Checkout and signed webhooks", async () => {
    const provider = new StripePaymentProvider({
      secretKey: "sk_test_unit_only_12345",
      fetchImpl: mockStripeFetch().fetchImpl,
    });

    const result = await provider.confirm("cs_test_a1b2c3d4");
    expect(result).toEqual({
      ok: false,
      status: 400,
      message: "Stripe payments are confirmed via Stripe Checkout and signed webhooks.",
    });
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/fees.md, "Story: Pay a flat fee up front"
  it("redacts the secret key from Stripe HTTP error responses and network failures", async () => {
    const secret = "sk_test_super_secret_do_not_leak_987654";

    const httpFailure = mockStripeFetch({
      status: 401,
      body: JSON.stringify({
        error: {
          type: "invalid_request_error",
          code: "api_key_invalid",
          message: `Invalid API Key provided: ${secret}`,
        },
      }),
    });
    const httpProvider = new StripePaymentProvider({ secretKey: secret, fetchImpl: httpFailure.fetchImpl });

    let httpErrorMessage = "";
    try {
      await httpProvider.createCheckout({
        disputeId: "disp-err",
        party: "Claimant",
        amountCents: 12500,
        currency: "usd",
      });
    } catch (error) {
      httpErrorMessage = error instanceof Error ? error.message : String(error);
    }
    expect(httpErrorMessage).toContain("HTTP 401");
    expect(httpErrorMessage).toContain("[REDACTED]");
    expect(httpErrorMessage).not.toContain(secret);

    const networkFailure = mockStripeFetch({
      throwError: new Error(`Connection refused while using ${secret}`),
    });
    const networkProvider = new StripePaymentProvider({ secretKey: secret, fetchImpl: networkFailure.fetchImpl });

    let networkErrorMessage = "";
    try {
      await networkProvider.retrieveCheckoutSession("cs_test_err");
    } catch (error) {
      networkErrorMessage = error instanceof Error ? error.message : String(error);
    }
    expect(networkErrorMessage).toContain("[REDACTED]");
    expect(networkErrorMessage).not.toContain(secret);
  });
});

describe("Stripe webhook signature verification", () => {
  const webhookSecret = "whsec_test_signing_secret_abcdef";
  const rawBody = JSON.stringify({
    id: "evt_test_123",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_123" } },
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"
  it("verifies a valid Stripe-Signature header and supports multiple v1 signatures", async () => {
    const now = 1_765_000_000;
    const header = await signStripeWebhookForTest(rawBody, webhookSecret, now);

    expect(await verifyStripeWebhookSignature(rawBody, header, webhookSecret, now + 60, 300)).toBe(true);
    expect(await verifyStripeWebhookSignature(rawBody, `${header},v1=deadbeef`, webhookSecret, now + 60, 300)).toBe(true);
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"
  it("rejects a tampered body, wrong secret, expired timestamp, or malformed header", async () => {
    const now = 1_765_000_000;
    const header = await signStripeWebhookForTest(rawBody, webhookSecret, now);

    expect(await verifyStripeWebhookSignature(`${rawBody} `, header, webhookSecret, now)).toBe(false);
    expect(await verifyStripeWebhookSignature(rawBody, header, "whsec_wrong_secret", now)).toBe(false);
    expect(await verifyStripeWebhookSignature(rawBody, header, webhookSecret, now + 301, 300)).toBe(false);
    expect(await verifyStripeWebhookSignature(rawBody, header, webhookSecret, now - 301, 300)).toBe(false);
    expect(await verifyStripeWebhookSignature(rawBody, "t=notanumber,v1=abc", webhookSecret, now)).toBe(false);
    expect(await verifyStripeWebhookSignature(rawBody, "", webhookSecret, now)).toBe(false);
  });
});

describe("parseStripeCheckoutCompletedEvent", () => {
  // spec/dispute.md, "Story: Pay the fee up front"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
  it("extracts normalized dispute payment fields from a checkout.session.completed event", () => {
    const rawBody = JSON.stringify({
      id: "evt_1Q2w3e4r",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_completed_1",
          amount_total: 12500,
          currency: "USD",
          payment_status: "paid",
          metadata: {
            disputeId: "disp-100",
            party: "Claimant",
          },
        },
      },
    });

    expect(parseStripeCheckoutCompletedEvent(rawBody)).toEqual({
      eventId: "evt_1Q2w3e4r",
      sessionId: "cs_test_completed_1",
      disputeId: "disp-100",
      party: "Claimant",
      amountCents: 12500,
      currency: "usd",
      paymentStatus: "paid",
    });
  });

  // spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"
  it("returns undefined for non-checkout events, invalid JSON, or missing required metadata", () => {
    expect(parseStripeCheckoutCompletedEvent("not-json")).toBeUndefined();
    expect(
      parseStripeCheckoutCompletedEvent(
        JSON.stringify({
          id: "evt_other",
          type: "payment_intent.succeeded",
          data: { object: { id: "pi_123", amount_total: 12500, currency: "usd", payment_status: "paid", metadata: { disputeId: "d1", party: "Claimant" } } },
        }),
      ),
    ).toBeUndefined();
    expect(
      parseStripeCheckoutCompletedEvent(
        JSON.stringify({
          id: "evt_bad_party",
          type: "checkout.session.completed",
          data: { object: { id: "cs_123", amount_total: 12500, currency: "usd", payment_status: "paid", metadata: { disputeId: "d1", party: "Neutral" } } },
        }),
      ),
    ).toBeUndefined();
    expect(
      parseStripeCheckoutCompletedEvent(
        JSON.stringify({
          id: "evt_zero_amount",
          type: "checkout.session.completed",
          data: { object: { id: "cs_123", amount_total: 0, currency: "usd", payment_status: "paid", metadata: { disputeId: "d1", party: "Claimant" } } },
        }),
      ),
    ).toBeUndefined();
  });
});
