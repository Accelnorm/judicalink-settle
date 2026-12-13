// spec/dispute.md, "A binding act comes from a verified person, never from an API token"; spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "Story: Mode D award"; spec/submissions.md, "Story: Private limits"; spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"
import { describe, expect, it } from "vitest";
import {
  canPay,
  canSign,
  draft,
  deliver,
  file,
  initial as disputeInitial,
  join,
  openDemo,
  pay,
  recordService,
  acknowledge,
  startRun,
  tokenMay,
  type Dispute,
} from "../gen/dispute.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { memoryAdapter } from "../src/documents.ts";
import {
  authenticateApiToken,
  consumeRateLimit,
  createApiToken,
  humanStepOf,
  idemGet,
  idemPut,
  listApiTokens,
  markHumanStepUsed,
  mintHumanStep,
  revokeApiToken,
  tokenAllowsDispute,
  HUMAN_STEP_MS,
} from "../src/apitokens.ts";
import { allowedActionsFor, humanStepsFor, isBindingApiAction, mergeEvents, type TokenAuditEntry } from "../src/partyapi.ts";
import { partyApiOpenApi, PARTY_API_ROUTES } from "../src/openapi.ts";
import { viewSubmissionsFor } from "../src/submissions.ts";

const filed = (): Dispute => file(disputeInitial, "Claimant", sampleFiling, "PersonSession");

const delivered = (): Dispute => {
  let state = filed();
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)");
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 5, [1], 5);
  return deliver(state, "Platform");
};

describe("tokens", () => {
  it("a token is shown once, stored only as a hash, scoped, and revocable", async () => {
    const store = memoryAdapter();
    const created = await createApiToken(store, { id: "u1", email: "alice@example.test" }, { name: "Agent", access: "read-write", scope: "chosen", disputeIds: ["a".repeat(64)] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.token).toMatch(/^jlk_pat_[0-9a-f]{64}$/);
    const allKeys = await store.keysWithPrefix("");
    const storedRaw = JSON.stringify(await Promise.all(allKeys.map((key) => store.get(key))));
    expect(storedRaw).not.toContain(created.token);
    const auth = await authenticateApiToken(store, created.token);
    expect(auth).toMatchObject({ userId: "u1", email: "alice@example.test", access: "read-write", scope: "chosen", demo: false });
    expect(auth !== undefined && tokenAllowsDispute(auth, "a".repeat(64))).toBe(true);
    expect(auth !== undefined && tokenAllowsDispute(auth, "b".repeat(64))).toBe(false);
    const listed = await listApiTokens(store, "u1");
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ name: "Agent", revoked: false });
    expect(JSON.stringify(listed)).not.toContain(created.token);
    expect(JSON.stringify(listed)).not.toContain(created.record.hash);
    expect(await revokeApiToken(store, "u1", created.record.id)).toBe(true);
    expect(await authenticateApiToken(store, created.token)).toBeUndefined();
    expect(await revokeApiToken(store, "someone-else", created.record.id)).toBe(false);
  });

  it("rate limits are per token and idempotency records replay", async () => {
    const store = memoryAdapter();
    const first = await consumeRateLimit(store, "tok-a", 1_700_000_000_000);
    expect(first.ok).toBe(true);
    expect(first.limit).toBe(120);
    let last = first;
    for (let i = 0; i < 130; i++) last = await consumeRateLimit(store, "tok-a", 1_700_000_000_000);
    expect(last.ok).toBe(false);
    expect((await consumeRateLimit(store, "tok-b", 1_700_000_000_000)).ok).toBe(true);
    await idemPut(store, "tok-a", "k1", { fingerprint: "fp", status: 201, body: "{\"ok\":true}" });
    expect(await idemGet(store, "tok-a", "k1")).toEqual({ fingerprint: "fp", status: 201, body: "{\"ok\":true}" });
    expect(await idemGet(store, "tok-a", "other")).toBeUndefined();
  });

  it("human-step links are single-use, expiring, and superseded by a fresh link", async () => {
    const store = memoryAdapter();
    const now = 1_700_000_000_000;
    const first = await mintHumanStep(store, { disputeId: "d".repeat(64), kind: "pay-fee", party: "Claimant", expiresAtMs: now + HUMAN_STEP_MS });
    expect(await humanStepOf(store, first.token, now)).toMatchObject({ kind: "pay-fee", party: "Claimant" });
    const second = await mintHumanStep(store, { disputeId: "d".repeat(64), kind: "pay-fee", party: "Claimant", expiresAtMs: now + HUMAN_STEP_MS });
    expect(await humanStepOf(store, first.token, now)).toBeUndefined();
    expect(await humanStepOf(store, second.token, now + HUMAN_STEP_MS + 1)).toBeUndefined();
    expect(await humanStepOf(store, second.token, now)).toMatchObject({ kind: "pay-fee" });
    await markHumanStepUsed(store, second.token);
    expect(await humanStepOf(store, second.token, now)).toBeUndefined();
  });
});

describe("spec/dispute.md, \"A binding act comes from a verified person, never from an API token\"", () => {
  it("the machine's own guards refuse binding acts by token and allow them by person", () => {
    const state = filed();
    expect(canPay(state, "Claimant", "ApiToken")).toBe(false);
    expect(canPay(state, "Claimant", "PersonSession")).toBe(true);
    const done = delivered();
    expect(canSign(done, "Claimant", true, "ApiToken")).toBe(false);
    expect(canSign(done, "Claimant", true, "PersonSession")).toBe(true);
    expect(tokenMay("sign", "ApiToken")).toBe(false);
    expect(tokenMay("respond", "ApiToken")).toBe(true);
    expect(isBindingApiAction("sign", { authority: true })).toBe(true);
    expect(isBindingApiAction("submit", { tier: "Tier3PrivateLimit" })).toBe(true);
    expect(isBindingApiAction("submit", { tier: "Tier1Shared" })).toBe(false);
    expect(isBindingApiAction("respond", {})).toBe(false);
  });

  it("allowedActions come from the can guards and human steps name the person's binding acts", () => {
    const state = filed();
    expect(allowedActionsFor(state, "Claimant")).toContain("submit");
    expect(allowedActionsFor(state, "Claimant")).not.toContain("pay");
    expect(humanStepsFor(state, "Claimant").map((step) => step.kind)).toContain("pay-fee");
    const done = delivered();
    expect(allowedActionsFor(done, "Claimant")).toContain("respond");
    expect(humanStepsFor(done, "Claimant").map((step) => step.kind)).toContain("sign");
    expect(humanStepsFor(done, "Claimant").find((step) => step.kind === "sign")?.party).toBe("Claimant");
  });

  it("a demo dispute's human steps are completed by the demo itself and it can never bind", () => {
    let state = openDemo(disputeInitial, "Platform", 1000);
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 5, [1], 5);
    state = deliver(state, "Platform");
    expect(state.demo).toBe(true);
    const steps = humanStepsFor(state, "Claimant");
    expect(steps).toEqual([expect.objectContaining({ kind: "sign", demoCompleted: true })]);
    expect(allowedActionsFor(state, "Claimant")).not.toContain("submit");
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(false);
  });

  it("events merge dispute entries and token actions behind a cursor with no miss or repeat", () => {
    const done = delivered();
    const audit: TokenAuditEntry[] = [
      { tokenId: "tok", personId: "u1", personEmail: "a@example.test", party: "Claimant", action: "respond", channel: "ApiToken", accepted: true, beforeLogLength: 3, afterLogLength: 3, atMs: 5 },
    ];
    const all = mergeEvents(done.log, audit, 0);
    expect(all.nextCursor).toBe(all.events.length);
    expect(all.events.map((event) => event.seq)).toEqual(all.events.map((_, i) => i + 1));
    expect(all.events.some((event) => event.source === "token" && event.tokenId === "tok" && event.personId === "u1")).toBe(true);
    const firstPage = mergeEvents(done.log, audit, 0).events.slice(0, 2);
    const rest = mergeEvents(done.log, audit, firstPage.length);
    expect(rest.events.map((event) => event.seq)[0]).toBe(3);
    expect([...firstPage, ...rest.events].map((event) => event.seq)).toEqual(all.events.map((event) => event.seq));
  });

  it("a token's party view never contains the other party's tier 2 or any tier 3 amount", () => {
    const docs = [
      { id: 1, owner: "Claimant" as const, tier: "Shared" as const, title: "contract", extractedText: "shared", extraction: "extracted" as const, language: "en" },
      { id: 2, owner: "Respondent" as const, tier: "Confidential" as const, title: "secret", extractedText: "respondent tier2 canary", extraction: "extracted" as const, language: "en" },
    ];
    const views = viewSubmissionsFor(docs as never, [{ owner: "Respondent", given: true }], "Claimant");
    expect(JSON.stringify(views)).not.toContain("respondent tier2 canary");
    expect(views.some((view) => view.tier === "Tier3PrivateLimit")).toBe(false);
  });

  it("the OpenAPI document is generated from the route table and names the error shape", () => {
    const doc = partyApiOpenApi() as { paths: Record<string, Record<string, { parameters?: { name: string }[] }>>; components: { schemas: Record<string, unknown> } };
    expect(Object.keys(doc.paths).sort()).toEqual([...new Set(PARTY_API_ROUTES.map((route) => route.path))].sort());
    for (const route of PARTY_API_ROUTES.filter((item) => item.method === "post")) {
      const operation = doc.paths[route.path]?.[route.method];
      expect(operation?.parameters?.some((parameter) => parameter.name === "Idempotency-Key")).toBe(true);
    }
    expect(JSON.stringify(doc.components.schemas.Error)).toContain("code");
    expect(JSON.stringify(doc.components.schemas.Error)).toContain("rule");
  });
});
