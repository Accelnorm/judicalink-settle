// spec/dispute.md, "A binding act comes from a verified person, never from an API token"; spec/dispute.md, "Story: Act for a party through its own software"
// OAuth-shaped sign-in for MCP assistants at the outside-world boundary (ticket 33): dynamic client registration, a
// person approving the assistant in the web app choosing disputes and read-only/read-write access, and an authorization
// code exchanged (PKCE S256, single-use) for exactly the scoped personal access token of ticket 31, revocable with
// those tokens in the web app. Real identity-provider wiring is blocked on the owner; this reuses the local accounts
// and token machinery, so MCP tools act only as the approving person and never assert a PersonSession channel.
import type { StorageAdapter } from "./documents.ts";
import type { TokenAccess, TokenScope } from "./apitokens.ts";

export const MCP_SCOPES = ["disputes:read", "disputes:write"] as const;
export const MCP_SCOPE_READ = "disputes:read";
export const MCP_SCOPE_WRITE = "disputes:write";
export const AUTHORIZATION_CODE_MS = 10 * 60 * 1000;

export interface OAuthClientRecord {
  readonly clientId: string;
  readonly clientName: string;
  readonly redirectUris: readonly string[];
  readonly scope: string;
  readonly createdAtMs: number;
}

export interface AuthorizationCodeRecord {
  readonly clientId: string;
  readonly userId: string;
  readonly email: string;
  readonly redirectUri: string;
  readonly access: TokenAccess;
  readonly scope: TokenScope;
  readonly disputeIds: readonly string[];
  readonly grantedScope: string;
  readonly codeChallenge: string;
  readonly expiresAtMs: number;
  readonly used: boolean;
}

const clientKey = (clientId: string): string => `oauthclient:${clientId}`;
const codeKey = (codeHash: string): string => `oauthcode:${codeHash}`;

function sha256Hex(text: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The base64url SHA-256 digest PKCE S256 compares against the authorization request's code_challenge. */
export async function pkceChallengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}

export const isValidCodeVerifier = (verifier: string): boolean => /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
export const isValidCodeChallenge = (challenge: string): boolean => /^[A-Za-z0-9\-_]{43,128}$/.test(challenge);

export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.username !== "" || parsed.password !== "" || parsed.hash !== "") return false;
    if (parsed.protocol === "https:") return true;
    return parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]");
  } catch {
    return false;
  }
}

export type ScopeVerdict =
  | { readonly ok: true; readonly scopes: readonly string[] }
  | { readonly ok: false; readonly message: string };

export function parseRequestedScopes(raw: string | null | undefined): ScopeVerdict {
  const scopes = (raw ?? "").split(/\s+/u).filter((scope) => scope !== "");
  const requested = scopes.length === 0 ? [MCP_SCOPE_READ] : scopes;
  if (!requested.every((scope) => (MCP_SCOPES as readonly string[]).includes(scope))) {
    return { ok: false, message: `This server offers only ${MCP_SCOPES.join(" ")}.` };
  }
  return { ok: true, scopes: [...new Set(requested)] };
}

export const grantedScopeOf = (access: TokenAccess): string => (access === "read-write" ? `${MCP_SCOPE_READ} ${MCP_SCOPE_WRITE}` : MCP_SCOPE_READ);

export type RegisterClientVerdict =
  | { readonly ok: true; readonly client: OAuthClientRecord }
  | { readonly ok: false; readonly message: string };

export async function registerOAuthClient(
  store: StorageAdapter,
  input: { readonly clientName?: unknown; readonly redirectUris?: unknown; readonly scope?: unknown },
): Promise<RegisterClientVerdict> {
  const redirectUris = Array.isArray(input.redirectUris) ? input.redirectUris.filter((uri): uri is string => typeof uri === "string") : [];
  if (redirectUris.length === 0 || redirectUris.length > 5 || redirectUris.length !== new Set(redirectUris).size || !redirectUris.every(isAllowedRedirectUri)) {
    return { ok: false, message: "Register one to five https redirect URIs (http on localhost is allowed for local assistants). Nothing was registered." };
  }
  const scopes = parseRequestedScopes(typeof input.scope === "string" ? input.scope : null);
  if (!scopes.ok) return { ok: false, message: `${scopes.message} Nothing was registered.` };
  const clientName = typeof input.clientName === "string" && input.clientName.trim() !== "" ? input.clientName.trim().slice(0, 100) : "MCP assistant";
  const client: OAuthClientRecord = {
    clientId: randomHex(16),
    clientName,
    redirectUris,
    scope: scopes.scopes.join(" "),
    createdAtMs: Date.now(),
  };
  await store.put(clientKey(client.clientId), JSON.stringify(client));
  return { ok: true, client };
}

export async function oauthClientOf(store: StorageAdapter, clientId: string): Promise<OAuthClientRecord | undefined> {
  if (clientId === "" || clientId.length > 128) return undefined;
  const raw = await store.get(clientKey(clientId));
  return raw === undefined ? undefined : (JSON.parse(raw) as OAuthClientRecord);
}

export type IssueCodeVerdict =
  | { readonly ok: true; readonly code: string; readonly record: AuthorizationCodeRecord }
  | { readonly ok: false; readonly message: string };

export async function issueAuthorizationCode(
  store: StorageAdapter,
  input: {
    readonly client: OAuthClientRecord;
    readonly user: { readonly id: string; readonly email: string };
    readonly redirectUri: string;
    readonly access: TokenAccess;
    readonly tokenScope: TokenScope;
    readonly disputeIds: readonly string[];
    readonly codeChallenge: string;
    readonly nowMs: number;
  },
): Promise<IssueCodeVerdict> {
  if (!input.client.redirectUris.includes(input.redirectUri)) {
    return { ok: false, message: "This redirect URI is not one the assistant registered. Nothing was approved." };
  }
  if (!isValidCodeChallenge(input.codeChallenge)) {
    return { ok: false, message: "The assistant's PKCE code challenge is missing or malformed. Nothing was approved." };
  }
  if (input.access === "read-write" && !input.client.scope.split(/\s+/u).includes(MCP_SCOPE_WRITE)) {
    return { ok: false, message: "The assistant did not ask for read-write access, so approve read-only or nothing. Nothing was approved." };
  }
  const code = randomHex(32);
  const record: AuthorizationCodeRecord = {
    clientId: input.client.clientId,
    userId: input.user.id,
    email: input.user.email,
    redirectUri: input.redirectUri,
    access: input.access,
    scope: input.tokenScope,
    disputeIds: input.disputeIds,
    grantedScope: grantedScopeOf(input.access),
    codeChallenge: input.codeChallenge,
    expiresAtMs: input.nowMs + AUTHORIZATION_CODE_MS,
    used: false,
  };
  await store.put(codeKey(await sha256Hex(code)), JSON.stringify(record));
  return { ok: true, code, record };
}

export type ConsumeCodeVerdict =
  | { readonly ok: true; readonly record: AuthorizationCodeRecord }
  | { readonly ok: false; readonly message: string };

export async function consumeAuthorizationCode(
  store: StorageAdapter,
  input: { readonly code: string; readonly clientId: string; readonly redirectUri: string; readonly codeVerifier: string; readonly nowMs: number },
): Promise<ConsumeCodeVerdict> {
  const refuse = (message: string): ConsumeCodeVerdict => ({ ok: false, message });
  if (input.code === "" || input.code.length > 256) return refuse("The authorization code is missing or malformed. No token was issued.");
  const key = codeKey(await sha256Hex(input.code));
  const raw = await store.get(key);
  if (raw === undefined) return refuse("This authorization code is not known. No token was issued.");
  const record = JSON.parse(raw) as AuthorizationCodeRecord;
  if (record.used) return refuse("This authorization code was already used. No token was issued.");
  if (record.expiresAtMs <= input.nowMs) return refuse("This authorization code has expired. Ask the assistant to start sign-in again. No token was issued.");
  if (record.clientId !== input.clientId) return refuse("This authorization code was issued to a different assistant. No token was issued.");
  if (record.redirectUri !== input.redirectUri) return refuse("The redirect URI does not match the authorization request. No token was issued.");
  if (!isValidCodeVerifier(input.codeVerifier)) return refuse("The PKCE code verifier is missing or malformed. No token was issued.");
  await store.put(key, JSON.stringify({ ...record, used: true }));
  if ((await pkceChallengeOf(input.codeVerifier)) !== record.codeChallenge) return refuse("The PKCE code verifier does not match the authorization request. No token was issued. The code is now used up.");
  return { ok: true, record };
}
