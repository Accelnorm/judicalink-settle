// spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"; spec/fees.md, "Story: Pay a flat fee up front"; spec/fees.md, "The clause allocates the fee, 50/50 by default, and the shares add up to the total"
// The payment boundary, faked locally because Stripe is a service that costs money and cannot be reset here (ticket
// 06): a provider interface with a fake checkout and a signed webhook simulation. The HMAC secret is generated at
// runtime and kept in the dispute's own storage, never in code. Live Stripe wiring is blocked on the owner.
import { canPay, type Dispute } from "../gen/dispute.ts";
import { QUOTED, claimantShare, respondentShare } from "../gen/fees.ts";
import type { Actor } from "../gen/submissions.ts";
import type { StorageAdapter } from "./documents.ts";

export type Party = Extract<Actor, "Claimant" | "Respondent">;

export const PAYMENT_CURRENCY = "usd";

const SECRET_KEY = "paymentSecret";
const INTENT_PREFIX = "paymentIntent:";
const EVENT_PREFIX = "paymentEvent:";

/** One fake checkout intent: a party's fixed share of one dispute's fee, in cents, awaiting the provider's word. */
export interface PaymentIntent {
  readonly id: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly amountCents: number;
  readonly currency: string;
  readonly status: "pending" | "succeeded";
}

/** What starting a payment hands back: the intent, its amount, and the local fake checkout handle to confirm it by. */
export interface Checkout {
  readonly intentId: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly amountCents: number;
  readonly currency: string;
  readonly status: "pending" | "succeeded";
  readonly redirectUrl: string;
}

/** A signed webhook as the fake provider sends it after a test payment: the exact body and its signature. */
export interface SignedWebhook {
  readonly rawBody: string;
  readonly signature: string;
}

export type ProviderResult =
  | { readonly ok: true; readonly signed: SignedWebhook }
  | { readonly ok: false; readonly message: string; readonly status: number };

/** The payment provider at the boundary: create a checkout, confirm a test payment into a signed webhook, nothing more. */
export interface PaymentProvider {
  createCheckout(input: { readonly disputeId: string; readonly party: Party; readonly amountCents: number; readonly currency: string }): Promise<Checkout>;
  confirm(intentId: string): Promise<ProviderResult>;
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const randomHex = (bytes: number): string => hex(crypto.getRandomValues(new Uint8Array(bytes)));

const secretOf = async (store: StorageAdapter): Promise<string> => {
  const stored = await store.get(SECRET_KEY);
  if (stored !== undefined && stored !== "") return stored;
  const made = randomHex(32);
  await store.put(SECRET_KEY, made);
  return made;
};

const hmacHex = async (secret: string, rawBody: string): Promise<string> => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return hex(new Uint8Array(digest));
};

/** Signs one webhook body with this dispute's runtime-generated secret: the fake provider's side of the simulation. */
export async function signWebhookBody(store: StorageAdapter, rawBody: string): Promise<string> {
  return hmacHex(await secretOf(store), rawBody);
}

const signaturesMatch = (expected: string, given: string): boolean => {
  if (expected.length !== given.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ given.charCodeAt(index);
  return diff === 0;
};

const intentKey = (id: string): string => `${INTENT_PREFIX}${id}`;
const eventKey = (id: string): string => `${EVENT_PREFIX}${id}`;

const intentOf = async (store: StorageAdapter, id: string): Promise<PaymentIntent | undefined> => {
  const raw = await store.get(intentKey(id));
  return raw === undefined ? undefined : (JSON.parse(raw) as PaymentIntent);
};

/** The stored checkout intent with this id, where this dispute's storage holds one. */
export async function paymentIntentOf(store: StorageAdapter, id: string): Promise<PaymentIntent | undefined> {
  return intentOf(store, id);
}

const saveIntent = async (store: StorageAdapter, intent: PaymentIntent): Promise<void> => {
  await store.put(intentKey(intent.id), JSON.stringify(intent));
};

const checkoutOf = (intent: PaymentIntent): Checkout => ({
  intentId: intent.id,
  disputeId: intent.disputeId,
  party: intent.party,
  amountCents: intent.amountCents,
  currency: intent.currency,
  status: intent.status,
  redirectUrl: `/api/disputes/${intent.disputeId}/payments/fake-checkout/${intent.id}`,
});

/** The local fake provider: checkout intents kept in the dispute's storage, and a test-card confirmation signed as a webhook. */
export class FakePaymentProvider implements PaymentProvider {
  private readonly store: StorageAdapter;

  constructor(store: StorageAdapter) {
    this.store = store;
  }

  async createCheckout(input: { readonly disputeId: string; readonly party: Party; readonly amountCents: number; readonly currency: string }): Promise<Checkout> {
    for (const key of await this.store.keysWithPrefix(INTENT_PREFIX)) {
      const raw = await this.store.get(key);
      if (raw === undefined) continue;
      const existing = JSON.parse(raw) as PaymentIntent;
      if (
        existing.disputeId === input.disputeId &&
        existing.party === input.party &&
        existing.amountCents === input.amountCents &&
        existing.currency === input.currency &&
        existing.status === "pending"
      ) {
        return checkoutOf(existing);
      }
    }
    const intent: PaymentIntent = {
      id: `fake_${randomHex(12)}`,
      disputeId: input.disputeId,
      party: input.party,
      amountCents: input.amountCents,
      currency: input.currency,
      status: "pending",
    };
    await saveIntent(this.store, intent);
    return checkoutOf(intent);
  }

  async confirm(intentId: string): Promise<ProviderResult> {
    const intent = await intentOf(this.store, intentId);
    if (intent === undefined) return { ok: false, message: "No such payment intent for this dispute. Nothing was paid.", status: 404 };
    const payload = {
      id: `evt_fake_${randomHex(12)}`,
      type: "payment.succeeded",
      intentId: intent.id,
      disputeId: intent.disputeId,
      party: intent.party,
      amountCents: intent.amountCents,
      currency: intent.currency,
      status: "succeeded",
    };
    const rawBody = JSON.stringify(payload);
    return { ok: true, signed: { rawBody, signature: await signWebhookBody(this.store, rawBody) } };
  }
}

/** A party's share of the dispute's fixed fee, in dollars, under the allocation the terms carry: the spec's own split. */
export function shareFor(state: Dispute, party: Party): number {
  return party === "Claimant" ? claimantShare(state.fee, state.terms.claimantPercent) : respondentShare(state.fee, state.terms.claimantPercent);
}

export type CheckoutVerdict =
  | { readonly ok: true; readonly checkout: Checkout }
  | { readonly ok: false; readonly message: string; readonly status: number };

/**
 * Starts payment of one party's share of the fixed fee: refused on a guessed amount where the fee is quoted and
 * unset, refused wherever the spec's own payment guard refuses, and refused for a $0 share, where there is no
 * payment to take — so no checkout exists for anyone but the party who still owes a positive share.
 */
export async function createCheckoutFor(
  store: StorageAdapter,
  disputeId: string,
  state: Dispute,
  party: Party,
  provider: PaymentProvider = new FakePaymentProvider(store),
): Promise<CheckoutVerdict> {
  if (state.fee === QUOTED) {
    return {
      ok: false,
      message:
        "This dispute's fee is quoted because the amount is over $5M, and the operator has not set the quote yet, so no payment can be taken on a guessed amount. Nothing was charged and nothing runs until the quoted fee is set.",
      status: 409,
    };
  }
  if (!canPay(state, party, "PersonSession")) {
    return {
      ok: false,
      message: state.paid.includes(party)
        ? "Your share of the fee is already paid; a second payment is refused and nothing was charged."
        : "The rules do not allow this party to pay now, so no checkout was started and nothing was charged.",
      status: 409,
    };
  }
  const amountCents = shareFor(state, party) * 100;
  if (amountCents <= 0) {
    return {
      ok: false,
      message:
        "Your share of the fee is $0 under the clause allocation in force, so there is no payment to take: no checkout was started and nothing was charged. A $0 share needs no payment, and no AI run starts on this dispute until a positive amount has actually been paid by a party.",
      status: 409,
    };
  }
  const checkout = await provider.createCheckout({
    disputeId,
    party,
    amountCents,
    currency: PAYMENT_CURRENCY,
  });
  return { ok: true, checkout };
}

interface WebhookPayload {
  readonly id: string;
  readonly type: string;
  readonly intentId: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly amountCents: number;
  readonly currency: string;
  readonly status: string;
}

const payloadOf = (rawBody: string): WebhookPayload | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  const body = parsed as Record<string, unknown>;
  if (typeof body.id !== "string" || body.id === "" || body.id.length > 256) return undefined;
  if (typeof body.intentId !== "string" || body.intentId === "" || body.intentId.length > 256) return undefined;
  if (typeof body.disputeId !== "string" || body.disputeId === "" || body.disputeId.length > 256) return undefined;
  if (body.party !== "Claimant" && body.party !== "Respondent") return undefined;
  if (typeof body.amountCents !== "number" || !Number.isSafeInteger(body.amountCents) || body.amountCents <= 0) return undefined;
  if (typeof body.currency !== "string" || typeof body.type !== "string" || typeof body.status !== "string") return undefined;
  return { id: body.id, type: body.type, intentId: body.intentId, disputeId: body.disputeId, party: body.party, amountCents: body.amountCents, currency: body.currency, status: body.status };
};

export type WebhookOutcome =
  | { readonly outcome: "paid"; readonly party: Party; readonly intentId: string; readonly eventId: string; readonly state: Dispute }
  | { readonly outcome: "duplicate"; readonly state: Dispute }
  | { readonly outcome: "refused"; readonly message: string; readonly state: Dispute };

/**
 * The webhook, verified before anything is recorded: signature first, then the stored intent, the fixed share for
 * this party, the currency and the dispute itself must all agree, and a repeated event records no second payment.
 * Only then is the party's `pay` applied, through the spec's machine, exactly once.
 */
export async function handlePaymentWebhook(
  store: StorageAdapter,
  input: {
    readonly disputeId: string;
    readonly rawBody: string;
    readonly signature: string | null;
    readonly state: Dispute;
    readonly applyPay: (party: Party) => Promise<{ readonly ok: boolean; readonly state: Dispute }>;
  },
): Promise<WebhookOutcome> {
  const refused = (message: string): WebhookOutcome => ({ outcome: "refused", message, state: input.state });
  if (input.signature === null || input.signature === "") return refused("The payment webhook arrived without a signature and was refused. Nothing was recorded as paid.");
  const expected = await signWebhookBody(store, input.rawBody);
  if (!signaturesMatch(expected, input.signature.toLowerCase())) {
    return refused("The payment webhook signature does not verify and was refused. Nothing was recorded as paid.");
  }
  const payload = payloadOf(input.rawBody);
  if (payload === undefined || payload.type !== "payment.succeeded" || payload.status !== "succeeded") {
    return refused("The payment webhook was not a readable succeeded payment and was refused. Nothing was recorded as paid.");
  }
  if (payload.disputeId !== input.disputeId) {
    return refused("The payment webhook names another dispute and was refused. Nothing was recorded as paid.");
  }
  if ((await store.get(eventKey(payload.id))) !== undefined) return { outcome: "duplicate", state: input.state };
  const intent = await intentOf(store, payload.intentId);
  if (intent === undefined || intent.disputeId !== payload.disputeId) {
    return refused("The payment webhook names no checkout started for this dispute and was refused. Nothing was recorded as paid.");
  }
  if (intent.party !== payload.party) {
    return refused("The payment webhook names a different party than the checkout it confirms and was refused. Nothing was recorded as paid.");
  }
  if (payload.currency !== PAYMENT_CURRENCY || intent.currency !== PAYMENT_CURRENCY) {
    return refused("The payment webhook is not in US dollars and was refused. Nothing was recorded as paid.");
  }
  if (intent.status === "succeeded") return { outcome: "duplicate", state: input.state };
  if (input.state.fee === QUOTED) {
    return refused("This dispute's fee is quoted and unset, so no payment amount can agree with it and the webhook was refused. Nothing was recorded as paid.");
  }
  if (shareFor(input.state, payload.party) <= 0) {
    return refused("This party's share of the fee is $0 under the clause allocation, so no payment is taken for it and the webhook was refused. Nothing was recorded as paid.");
  }
  if (payload.amountCents !== intent.amountCents || payload.amountCents !== shareFor(input.state, payload.party) * 100) {
    return refused("The payment webhook amount does not equal this party's fixed share of the fee and was refused. Nothing was recorded as paid.");
  }
  if (!canPay(input.state, payload.party, "PersonSession")) {
    if (input.state.paid.includes(payload.party)) return { outcome: "duplicate", state: input.state };
    return refused("The rules do not allow this party to pay now, so the webhook was refused and nothing was recorded as paid.");
  }
  await store.put(eventKey(payload.id), JSON.stringify({ intentId: intent.id, party: payload.party, amountCents: payload.amountCents, currency: payload.currency }));
  await saveIntent(store, { ...intent, status: "succeeded" });
  let applied: Awaited<ReturnType<typeof input.applyPay>>;
  try {
    applied = await input.applyPay(payload.party);
  } catch {
    await store.delete(eventKey(payload.id));
    await saveIntent(store, intent);
    return refused("The payment verified but recording it failed, so nothing is recorded as paid; the provider may retry.");
  }
  if (applied.ok) return { outcome: "paid", party: payload.party, intentId: intent.id, eventId: payload.id, state: applied.state };
  if (applied.state.paid.includes(payload.party)) return { outcome: "duplicate", state: applied.state };
  await store.delete(eventKey(payload.id));
  await saveIntent(store, intent);
  return { outcome: "refused", message: "The payment verified but the rules would not record it, so nothing is recorded as paid; the provider may retry.", state: applied.state };
}
