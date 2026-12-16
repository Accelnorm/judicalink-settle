// spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"; spec/fees.md, "Story: Pay a flat fee up front"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
// Live Stripe Checkout payment provider and webhook verification at the outside-world boundary.
// Cloudflare Workers compatible: uses standard Web fetch and crypto.subtle only, with no Node-only imports.
import type { Checkout, Party, PaymentProvider, ProviderResult } from "./payments.ts";

export const DEFAULT_STRIPE_BASE_URL = "https://api.stripe.com";
export const DEFAULT_STRIPE_ORIGIN = "http://localhost:1337";
export const DEFAULT_STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;

/** Configuration for the Stripe Checkout payment provider. */
export interface StripeOptions {
  readonly secretKey: string;
  readonly publishableKey?: string;
  readonly webhookSecret?: string;
  readonly origin?: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

/** Normalized Stripe Checkout Session returned when retrieving a session from Stripe's API. */
export interface StripeCheckoutSession {
  readonly id: string;
  readonly status: "pending" | "succeeded";
  readonly paymentStatus: string;
  readonly sessionStatus: string | undefined;
  readonly amountCents: number;
  readonly currency: string;
  readonly redirectUrl: string | undefined;
  readonly disputeId: string | undefined;
  readonly party: Party | undefined;
  readonly metadata: Readonly<Record<string, string>>;
}

/** Parsed fields from a Stripe `checkout.session.completed` webhook event. */
export interface StripeCheckoutCompletedEvent {
  readonly eventId: string;
  readonly sessionId: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly amountCents: number;
  readonly currency: string;
  readonly paymentStatus: string;
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const hmacSha256Hex = async (secret: string, payload: string): Promise<string> => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return hex(new Uint8Array(digest));
};

const constantTimeEqual = (expected: string, given: string): boolean => {
  if (expected.length !== given.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= expected.charCodeAt(index) ^ given.charCodeAt(index);
  }
  return diff === 0;
};

const redactSecret = (text: string, secret: string): string => {
  if (secret === "") return text;
  return text.split(secret).join("[REDACTED]");
};

const normalizeBaseUrl = (url: string): string => url.trim().replace(/\/+$/, "");

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const parseParty = (value: unknown): Party | undefined => (value === "Claimant" || value === "Respondent" ? value : undefined);

const parseMetadata = (value: unknown): Record<string, string> => {
  if (!isPlainObject(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") result[key] = entry;
  }
  return result;
};

const buildIdempotencyKey = (disputeId: string, party: Party, amountCents: number, currency: string): string => {
  const raw = `checkout:${disputeId}:${party}:${amountCents}:${currency.toLowerCase()}`;
  return raw.slice(0, 255);
};

const extractStripeErrorDetail = (rawBody: string, secretKey: string): string => {
  const trimmed = rawBody.trim();
  if (trimmed === "") return "empty response body";
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (isPlainObject(parsed) && isPlainObject(parsed.error)) {
      const err = parsed.error;
      const parts: string[] = [];
      if (typeof err.type === "string" && err.type !== "") parts.push(err.type);
      if (typeof err.code === "string" && err.code !== "") parts.push(err.code);
      if (typeof err.message === "string" && err.message !== "") parts.push(err.message);
      if (parts.length > 0) return redactSecret(parts.join(": "), secretKey);
    }
  } catch {
    // Fall through to redacted text snippet.
  }
  return redactSecret(trimmed.slice(0, 300), secretKey);
};

/**
 * Stripe Checkout payment provider using Web fetch only (Cloudflare Workers compatible).
 * Creates Stripe Checkout Sessions via `POST /v1/checkout/sessions` and retrieves them via `GET /v1/checkout/sessions/:id`.
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly publishableKey: string | undefined;
  readonly webhookSecret: string | undefined;
  readonly origin: string;
  readonly baseUrl: string;
  private readonly secretKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: StripeOptions) {
    const secretKey = options.secretKey.trim();
    if (secretKey === "") {
      throw new Error("Stripe secret key is required.");
    }
    this.secretKey = secretKey;
    const publishableKey = options.publishableKey?.trim() ?? "";
    this.publishableKey = publishableKey !== "" ? publishableKey : undefined;
    const webhookSecret = options.webhookSecret?.trim() ?? "";
    this.webhookSecret = webhookSecret !== "" ? webhookSecret : undefined;
    const origin = options.origin?.trim() ?? "";
    this.origin = normalizeBaseUrl(origin !== "" ? origin : DEFAULT_STRIPE_ORIGIN);
    const baseUrl = options.baseUrl?.trim() ?? "";
    this.baseUrl = normalizeBaseUrl(baseUrl !== "" ? baseUrl : DEFAULT_STRIPE_BASE_URL);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async createCheckout(input: { readonly disputeId: string; readonly party: Party; readonly amountCents: number; readonly currency: string }): Promise<Checkout> {
    if (input.disputeId.trim() === "") {
      throw new Error("Stripe checkout requires a non-empty disputeId.");
    }
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw new Error("Stripe checkout requires a positive integer amountCents.");
    }
    const currency = input.currency.trim().toLowerCase();
    if (currency === "") {
      throw new Error("Stripe checkout requires a non-empty currency.");
    }

    const encodedDisputeId = encodeURIComponent(input.disputeId);
    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("line_items[0][quantity]", "1");
    params.set("line_items[0][price_data][currency]", currency);
    params.set("line_items[0][price_data][unit_amount]", String(input.amountCents));
    params.set("line_items[0][price_data][product_data][name]", `Judicalink Settle fixed fee (${input.party})`);
    params.set("metadata[disputeId]", input.disputeId);
    params.set("metadata[party]", input.party);
    params.set("success_url", `${this.origin}/disputes/${encodedDisputeId}?payment=success&session_id={CHECKOUT_SESSION_ID}`);
    params.set("cancel_url", `${this.origin}/disputes/${encodedDisputeId}?payment=cancelled`);

    const response = await this.request(`${this.baseUrl}/v1/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": buildIdempotencyKey(input.disputeId, input.party, input.amountCents, currency),
      },
      body: params.toString(),
    });

    const data = await this.parseJsonResponse(response, "create Stripe Checkout Session");
    if (typeof data.id !== "string" || data.id === "") {
      throw new Error("Stripe Checkout Session response did not include a session id.");
    }
    if (typeof data.url !== "string" || data.url === "") {
      throw new Error("Stripe Checkout Session response did not include a redirect url.");
    }

    const amountCents = typeof data.amount_total === "number" && Number.isSafeInteger(data.amount_total) ? data.amount_total : input.amountCents;
    const resolvedCurrency = typeof data.currency === "string" && data.currency !== "" ? data.currency.toLowerCase() : currency;
    const status = data.payment_status === "paid" ? "succeeded" : "pending";

    return {
      intentId: data.id,
      disputeId: input.disputeId,
      party: input.party,
      amountCents,
      currency: resolvedCurrency,
      status,
      redirectUrl: data.url,
    };
  }

  async retrieveCheckoutSession(sessionId: string): Promise<StripeCheckoutSession> {
    const trimmedId = sessionId.trim();
    if (trimmedId === "") {
      throw new Error("Stripe sessionId is required.");
    }

    const response = await this.request(`${this.baseUrl}/v1/checkout/sessions/${encodeURIComponent(trimmedId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
      },
    });

    const data = await this.parseJsonResponse(response, "retrieve Stripe Checkout Session");
    if (typeof data.id !== "string" || data.id === "") {
      throw new Error("Stripe Checkout Session response did not include a session id.");
    }

    const metadata = parseMetadata(data.metadata);
    const paymentStatus = typeof data.payment_status === "string" ? data.payment_status : "unpaid";
    const sessionStatus = typeof data.status === "string" ? data.status : undefined;
    const amountCents = typeof data.amount_total === "number" && Number.isSafeInteger(data.amount_total) ? data.amount_total : 0;
    const currency = typeof data.currency === "string" ? data.currency.toLowerCase() : "";
    const redirectUrl = typeof data.url === "string" && data.url !== "" ? data.url : undefined;

    return {
      id: data.id,
      status: paymentStatus === "paid" ? "succeeded" : "pending",
      paymentStatus,
      sessionStatus,
      amountCents,
      currency,
      redirectUrl,
      disputeId: metadata.disputeId,
      party: parseParty(metadata.party),
      metadata,
    };
  }

  async confirm(_intentId: string): Promise<ProviderResult> {
    return {
      ok: false,
      status: 400,
      message: "Stripe payments are confirmed via Stripe Checkout and signed webhooks.",
    };
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const doFetch = this.fetchImpl;
    try {
      return await doFetch(url, init);
    } catch (error) {
      const detail = error instanceof Error ? redactSecret(error.message, this.secretKey) : "network error";
      throw new Error(`Stripe API request failed: ${detail}`);
    }
  }

  private async parseJsonResponse(response: Response, action: string): Promise<Record<string, unknown>> {
    const rawText = await response.text();
    if (!response.ok) {
      const detail = extractStripeErrorDetail(rawText, this.secretKey);
      throw new Error(`Stripe API failed to ${action} (HTTP ${response.status}): ${detail}`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText) as unknown;
    } catch {
      throw new Error(`Stripe API returned invalid JSON while attempting to ${action}.`);
    }
    if (!isPlainObject(parsed)) {
      throw new Error(`Stripe API returned an unexpected payload while attempting to ${action}.`);
    }
    return parsed;
  }
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<ts>,v1=<hmac_sha256>`) using Web `crypto.subtle`,
 * constant-time comparison, and timestamp replay tolerance (default 300s).
 */
export async function verifyStripeWebhookSignature(
  rawBody: string,
  header: string,
  webhookSecret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds: number = DEFAULT_STRIPE_WEBHOOK_TOLERANCE_SECONDS,
): Promise<boolean> {
  if (header.trim() === "" || webhookSecret === "" || toleranceSeconds < 0) return false;

  let timestampRaw: string | undefined;
  const signatures: string[] = [];

  for (const segment of header.split(",")) {
    const trimmed = segment.trim();
    if (trimmed === "") continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (key === "t" && timestampRaw === undefined) {
      timestampRaw = value;
    } else if (key === "v1" && value !== "") {
      signatures.push(value.toLowerCase());
    }
  }

  if (timestampRaw === undefined || !/^\d+$/.test(timestampRaw) || signatures.length === 0) {
    return false;
  }

  const timestamp = Number(timestampRaw);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const expected = await hmacSha256Hex(webhookSecret, `${timestampRaw}.${rawBody}`);
  let matched = false;
  for (const candidate of signatures) {
    if (constantTimeEqual(expected, candidate)) matched = true;
  }
  return matched;
}

/** Generates a valid Stripe `Stripe-Signature` header (`t=<ts>,v1=<hmac_sha256>`) for unit testing. */
export async function signStripeWebhookForTest(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const ts = Math.trunc(timestampSeconds);
  const signature = await hmacSha256Hex(webhookSecret, `${ts}.${rawBody}`);
  return `t=${ts},v1=${signature}`;
}

/**
 * Parses a verified Stripe `checkout.session.completed` event payload and extracts the normalized
 * dispute payment fields. Returns `undefined` for unrelated or malformed events.
 */
export function parseStripeCheckoutCompletedEvent(rawBody: string): StripeCheckoutCompletedEvent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    return undefined;
  }
  if (!isPlainObject(parsed)) return undefined;
  if (parsed.type !== "checkout.session.completed") return undefined;
  if (typeof parsed.id !== "string" || parsed.id === "" || parsed.id.length > 256) return undefined;

  const data = parsed.data;
  if (!isPlainObject(data) || !isPlainObject(data.object)) return undefined;
  const session = data.object;

  if (typeof session.id !== "string" || session.id === "" || session.id.length > 256) return undefined;
  const metadata = parseMetadata(session.metadata);
  const disputeId = metadata.disputeId;
  if (typeof disputeId !== "string" || disputeId === "" || disputeId.length > 256) return undefined;
  const party = parseParty(metadata.party);
  if (party === undefined) return undefined;

  if (typeof session.amount_total !== "number" || !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0) return undefined;
  if (typeof session.currency !== "string" || session.currency.trim() === "") return undefined;
  if (typeof session.payment_status !== "string" || session.payment_status.trim() === "") return undefined;

  return {
    eventId: parsed.id,
    sessionId: session.id,
    disputeId,
    party,
    amountCents: session.amount_total,
    currency: session.currency.toLowerCase(),
    paymentStatus: session.payment_status,
  };
}
