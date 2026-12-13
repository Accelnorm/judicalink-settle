// spec/dispute.md, "A binding act comes from a verified person, never from an API token"
// Personal access tokens at the outside-world boundary: a verified person creates, names, lists and revokes tokens in
// the web app; a token is shown once, stored only as a SHA-256 hash, acts only as its owner, is scoped to chosen
// disputes or all of the owner's disputes, and is read-only or read-write. Per-token rate limits, idempotency records
// and single-use expiring human-step links live here too, in the registry store beside accounts and sessions.
import type { StorageAdapter } from "./documents.ts";

export type TokenAccess = "read-only" | "read-write";
export type TokenScope = "all" | "chosen";

export interface ApiTokenRecord {
  readonly id: string;
  readonly name: string;
  readonly userId: string;
  readonly email: string;
  readonly access: TokenAccess;
  readonly scope: TokenScope;
  readonly disputeIds: readonly string[];
  readonly hash: string;
  readonly revoked: boolean;
  readonly createdAtMs: number;
}

export interface TokenView {
  readonly id: string;
  readonly name: string;
  readonly access: TokenAccess;
  readonly scope: TokenScope;
  readonly disputeIds: readonly string[];
  readonly revoked: boolean;
  readonly createdAtMs: number;
}

export interface TokenAuth {
  readonly tokenId: string;
  readonly name: string;
  readonly userId: string;
  readonly email: string;
  readonly access: TokenAccess;
  readonly scope: TokenScope;
  readonly disputeIds: readonly string[];
  readonly demo: boolean;
}

export const DEMO_TOKEN_ID = "demo-token";
export const DEMO_TOKEN_SECRET = "jlk_demo_token_local_builder";
export const RATE_LIMIT_PER_MINUTE = 120;
export const HUMAN_STEP_MS = 24 * 60 * 60 * 1000;

const tokenKey = (id: string): string => `apitoken:${id}`;
const tokenHashKey = (hash: string): string => `apitoken-hash:${hash}`;
const userTokensKey = (userId: string): string => `apitokens-by-user:${userId}`;
const pendingKey = (disputeId: string): string => `apipending:${disputeId}`;
const humanStepKey = (hash: string): string => `humanstep:${hash}`;
const humanStepCurrentKey = (disputeId: string, kind: string, party: string): string => `humanstep-current:${disputeId}:${kind}:${party}`;
const rateKey = (tokenId: string, windowStart: number): string => `apirate:${tokenId}:${windowStart}`;
const idemKey = (tokenId: string, keyHash: string): string => `apiidem:${tokenId}:${keyHash}`;

function sha256Hex(text: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const tokenViewOf = (record: ApiTokenRecord): TokenView => ({
  id: record.id,
  name: record.name,
  access: record.access,
  scope: record.scope,
  disputeIds: record.disputeIds,
  revoked: record.revoked,
  createdAtMs: record.createdAtMs,
});

const DISPUTE_ID = /^[0-9a-f]{64}$/;

export type CreateTokenVerdict =
  | { readonly ok: true; readonly token: string; readonly record: ApiTokenRecord }
  | { readonly ok: false; readonly message: string };

export async function createApiToken(
  store: StorageAdapter,
  user: { readonly id: string; readonly email: string },
  input: { readonly name?: unknown; readonly access?: unknown; readonly scope?: unknown; readonly disputeIds?: unknown },
): Promise<CreateTokenVerdict> {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name === "" || name.length > 100) return { ok: false, message: "Name the token (at most 100 characters). Nothing was created." };
  const access: TokenAccess = input.access === "read-only" ? "read-only" : input.access === "read-write" ? "read-write" : "read-only";
  if (input.access !== undefined && input.access !== "read-only" && input.access !== "read-write") {
    return { ok: false, message: "A token is read-only or read-write. Nothing was created." };
  }
  const scope: TokenScope = input.scope === "all" ? "all" : input.scope === "chosen" ? "chosen" : "all";
  if (input.scope !== undefined && input.scope !== "all" && input.scope !== "chosen") {
    return { ok: false, message: "A token is scoped to all your disputes or to chosen disputes. Nothing was created." };
  }
  let disputeIds: string[] = [];
  if (scope === "chosen") {
    if (!Array.isArray(input.disputeIds) || input.disputeIds.length === 0 || input.disputeIds.length > 100 || !input.disputeIds.every((id) => typeof id === "string" && DISPUTE_ID.test(id))) {
      return { ok: false, message: "A token scoped to chosen disputes names those disputes' ids (at most 100). Nothing was created." };
    }
    disputeIds = [...new Set(input.disputeIds as string[])];
  }
  const secret = `jlk_pat_${randomHex(32)}`;
  const record: ApiTokenRecord = {
    id: randomHex(16),
    name,
    userId: user.id,
    email: user.email,
    access,
    scope,
    disputeIds,
    hash: await sha256Hex(secret),
    revoked: false,
    createdAtMs: Date.now(),
  };
  await store.put(tokenKey(record.id), JSON.stringify(record));
  await store.put(tokenHashKey(record.hash), record.id);
  const index = JSON.parse((await store.get(userTokensKey(user.id))) ?? "[]") as string[];
  await store.put(userTokensKey(user.id), JSON.stringify([...index, record.id]));
  return { ok: true, token: secret, record };
}

async function tokenRecord(store: StorageAdapter, id: string): Promise<ApiTokenRecord | undefined> {
  const raw = await store.get(tokenKey(id));
  return raw === undefined ? undefined : (JSON.parse(raw) as ApiTokenRecord);
}

export async function listApiTokens(store: StorageAdapter, userId: string): Promise<TokenView[]> {
  const index = JSON.parse((await store.get(userTokensKey(userId))) ?? "[]") as string[];
  const views: TokenView[] = [];
  for (const id of index) {
    const record = await tokenRecord(store, id);
    if (record !== undefined) views.push(tokenViewOf(record));
  }
  return views;
}

export async function revokeApiToken(store: StorageAdapter, userId: string, id: string): Promise<boolean> {
  const record = await tokenRecord(store, id);
  if (record === undefined || record.userId !== userId) return false;
  await store.put(tokenKey(id), JSON.stringify({ ...record, revoked: true }));
  return true;
}

export async function authenticateApiToken(store: StorageAdapter, presented: string | null | undefined): Promise<TokenAuth | undefined> {
  if (presented === null || presented === undefined || presented === "" || presented.length > 512) return undefined;
  if (presented === DEMO_TOKEN_SECRET) {
    return { tokenId: DEMO_TOKEN_ID, name: "Demo token", userId: "demo", email: "demo@example.invalid", access: "read-write", scope: "all", disputeIds: [], demo: true };
  }
  const id = await store.get(tokenHashKey(await sha256Hex(presented)));
  if (id === undefined) return undefined;
  const record = await tokenRecord(store, id);
  if (record === undefined || record.revoked) return undefined;
  return {
    tokenId: record.id,
    name: record.name,
    userId: record.userId,
    email: record.email,
    access: record.access,
    scope: record.scope,
    disputeIds: record.disputeIds,
    demo: false,
  };
}

export const tokenAllowsDispute = (auth: TokenAuth, disputeId: string): boolean =>
  auth.demo || auth.scope === "all" || auth.disputeIds.includes(disputeId);

export interface RateVerdict {
  readonly ok: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly resetAtMs: number;
}

export async function consumeRateLimit(store: StorageAdapter, tokenId: string, nowMs: number): Promise<RateVerdict> {
  const windowMs = 60_000;
  const windowStart = Math.floor(nowMs / windowMs) * windowMs;
  const key = rateKey(tokenId, windowStart);
  const count = Number((await store.get(key)) ?? "0");
  const next = count + 1;
  await store.put(key, String(next));
  return { ok: next <= RATE_LIMIT_PER_MINUTE, limit: RATE_LIMIT_PER_MINUTE, remaining: Math.max(0, RATE_LIMIT_PER_MINUTE - next), resetAtMs: windowStart + windowMs };
}

export interface IdempotencyRecord {
  readonly fingerprint: string;
  readonly status: number;
  readonly body: string;
}

export const idempotencyKeyOf = (header: string | null): string | undefined =>
  header !== null && header.trim() !== "" && header.length <= 255 ? header.trim() : undefined;

export async function idemGet(store: StorageAdapter, tokenId: string, key: string): Promise<IdempotencyRecord | undefined> {
  const raw = await store.get(idemKey(tokenId, await sha256Hex(key)));
  return raw === undefined ? undefined : (JSON.parse(raw) as IdempotencyRecord);
}

export async function idemPut(store: StorageAdapter, tokenId: string, key: string, record: IdempotencyRecord): Promise<void> {
  await store.put(idemKey(tokenId, await sha256Hex(key)), JSON.stringify(record));
}

export const fingerprintOf = (method: string, path: string, bodyText: string): Promise<string> => sha256Hex(`${method} ${path} ${bodyText}`);

export interface PendingFiling {
  readonly disputeId: string;
  readonly userId: string;
  readonly email: string;
  readonly raw: unknown;
  readonly createdAtMs: number;
}

export async function putPendingFiling(store: StorageAdapter, pending: PendingFiling): Promise<void> {
  await store.put(pendingKey(pending.disputeId), JSON.stringify(pending));
}

export async function pendingFilingOf(store: StorageAdapter, disputeId: string): Promise<PendingFiling | undefined> {
  const raw = await store.get(pendingKey(disputeId));
  return raw === undefined ? undefined : (JSON.parse(raw) as PendingFiling);
}

export async function deletePendingFiling(store: StorageAdapter, disputeId: string): Promise<void> {
  await store.delete(pendingKey(disputeId));
}

export interface HumanStepRecord {
  readonly disputeId: string;
  readonly kind: string;
  readonly party: string;
  readonly expiresAtMs: number;
  readonly used: boolean;
  readonly superseded: boolean;
}

export async function mintHumanStep(
  store: StorageAdapter,
  step: { readonly disputeId: string; readonly kind: string; readonly party: string; readonly expiresAtMs: number },
): Promise<{ readonly token: string; readonly record: HumanStepRecord }> {
  const currentKey = humanStepCurrentKey(step.disputeId, step.kind, step.party);
  const previousHash = await store.get(currentKey);
  if (previousHash !== undefined) {
    const previousRaw = await store.get(humanStepKey(previousHash));
    if (previousRaw !== undefined) {
      const previous = JSON.parse(previousRaw) as HumanStepRecord;
      await store.put(humanStepKey(previousHash), JSON.stringify({ ...previous, superseded: true }));
    }
  }
  const token = randomHex(32);
  const record: HumanStepRecord = { ...step, used: false, superseded: false };
  const hash = await sha256Hex(token);
  await store.put(humanStepKey(hash), JSON.stringify(record));
  await store.put(currentKey, hash);
  return { token, record };
}

export async function humanStepOf(store: StorageAdapter, token: string, nowMs: number): Promise<HumanStepRecord | undefined> {
  if (token === "" || token.length > 256) return undefined;
  const raw = await store.get(humanStepKey(await sha256Hex(token)));
  if (raw === undefined) return undefined;
  const record = JSON.parse(raw) as HumanStepRecord;
  if (record.used || record.superseded || record.expiresAtMs <= nowMs) return undefined;
  return record;
}

export async function markHumanStepUsed(store: StorageAdapter, token: string): Promise<void> {
  const hash = await sha256Hex(token);
  const raw = await store.get(humanStepKey(hash));
  if (raw === undefined) return;
  const record = JSON.parse(raw) as HumanStepRecord;
  await store.put(humanStepKey(hash), JSON.stringify({ ...record, used: true }));
}
