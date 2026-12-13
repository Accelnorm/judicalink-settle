// spec/dispute.md, "A binding act comes from a verified person, never from an API token"; spec/dispute.md, "Story: Act for a party through its own software"; spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Story: Private limits"
import { describe, expect, it } from "vitest";
import { MCP_TOOLS, PARTY_MATERIAL_TOOL_NOTE } from "../src/mcp.ts";
import {
  consumeAuthorizationCode,
  isAllowedRedirectUri,
  issueAuthorizationCode,
  parseRequestedScopes,
  pkceChallengeOf,
  registerOAuthClient,
} from "../src/mcpauth.ts";
import { memoryAdapter } from "../src/documents.ts";

describe("the MCP tool surface (ticket 33)", () => {
  it("maps one to one to the party API operations the ticket names, and offers no binding act", () => {
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual([
      "get_clause",
      "file_dispute",
      "create_demo_dispute",
      "get_dispute_status",
      "list_dispute_events",
      "upload_submission",
      "get_proposal",
      "send_round_response",
      "list_pending_human_steps",
    ]);
    const names = MCP_TOOLS.map((tool) => tool.name).join(" ");
    for (const forbidden of ["sign", "consent", "pay", "set_private_limit", "setPrivateLimit", "acknowledge", "agree", "adopt"]) {
      expect(names).not.toContain(forbidden);
    }
    for (const tool of MCP_TOOLS) {
      expect(tool.description).toContain(PARTY_MATERIAL_TOOL_NOTE);
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.inputSchema.properties).not.toHaveProperty("channel");
    }
    const upload = MCP_TOOLS.find((tool) => tool.name === "upload_submission");
    const tier = (upload?.inputSchema.properties as { tier?: { enum?: string[] } }).tier;
    expect(tier?.enum).toEqual(["Tier1Shared", "Tier2Confidential"]);
    const round = MCP_TOOLS.find((tool) => tool.name === "send_round_response");
    expect(round?.description).toContain("no-response");
  });
});

describe("MCP OAuth sign-in against the ticket 31 token machinery", () => {
  it("registers a client, issues a single-use PKCE code, and refuses reuse, wrong verifier and unregistered redirects", async () => {
    const store = memoryAdapter();
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:6274/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://evil.example/callback")).toBe(false);
    expect(isAllowedRedirectUri("https://example.test/cb#fragment")).toBe(false);
    expect(parseRequestedScopes("disputes:write disputes:read")).toEqual({ ok: true, scopes: ["disputes:write", "disputes:read"] });
    expect(parseRequestedScopes("disputes:delete").ok).toBe(false);
    expect(parseRequestedScopes(null)).toEqual({ ok: true, scopes: ["disputes:read"] });

    const registered = await registerOAuthClient(store, { clientName: "Test assistant", redirectUris: ["http://localhost:6274/callback"], scope: "disputes:read disputes:write" });
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const challenge = await pkceChallengeOf(verifier);
    const offList = await issueAuthorizationCode(store, {
      client: registered.client,
      user: { id: "u1", email: "alice@example.test" },
      redirectUri: "http://localhost:9999/other",
      access: "read-write",
      tokenScope: "all",
      disputeIds: [],
      codeChallenge: challenge,
      nowMs: 1_000,
    });
    expect(offList.ok).toBe(false);

    const issued = await issueAuthorizationCode(store, {
      client: registered.client,
      user: { id: "u1", email: "alice@example.test" },
      redirectUri: "http://localhost:6274/callback",
      access: "read-write",
      tokenScope: "all",
      disputeIds: [],
      codeChallenge: challenge,
      nowMs: 1_000,
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    const wrongVerifier = await consumeAuthorizationCode(store, {
      code: issued.code,
      clientId: registered.client.clientId,
      redirectUri: "http://localhost:6274/callback",
      codeVerifier: "a".repeat(43),
      nowMs: 2_000,
    });
    expect(wrongVerifier.ok).toBe(false);
    const burnedRetry = await consumeAuthorizationCode(store, {
      code: issued.code,
      clientId: registered.client.clientId,
      redirectUri: "http://localhost:6274/callback",
      codeVerifier: verifier,
      nowMs: 2_000,
    });
    expect(burnedRetry.ok).toBe(false);
    const second = await issueAuthorizationCode(store, {
      client: registered.client,
      user: { id: "u1", email: "alice@example.test" },
      redirectUri: "http://localhost:6274/callback",
      access: "read-write",
      tokenScope: "all",
      disputeIds: [],
      codeChallenge: challenge,
      nowMs: 1_000,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const consumed = await consumeAuthorizationCode(store, {
      code: second.code,
      clientId: registered.client.clientId,
      redirectUri: "http://localhost:6274/callback",
      codeVerifier: verifier,
      nowMs: 2_000,
    });
    expect(consumed.ok).toBe(true);
    if (consumed.ok) {
      expect(consumed.record.access).toBe("read-write");
      expect(consumed.record.grantedScope).toBe("disputes:read disputes:write");
      expect(consumed.record.userId).toBe("u1");
    }
    const reuse = await consumeAuthorizationCode(store, {
      code: second.code,
      clientId: registered.client.clientId,
      redirectUri: "http://localhost:6274/callback",
      codeVerifier: verifier,
      nowMs: 2_000,
    });
    expect(reuse.ok).toBe(false);
    if (!reuse.ok) expect(reuse.message).toContain("already used");
  });

  it("caps a long client name so the ticket 31 token name built from it still fits its limit", async () => {
    const store = memoryAdapter();
    const registered = await registerOAuthClient(store, { clientName: "A".repeat(100), redirectUris: ["https://assistant.example/callback"] });
    expect(registered.ok).toBe(true);
    if (registered.ok) expect(registered.client.clientName.length).toBe(84);
  });

  it("refuses read-write approval for a client that asked only to read", async () => {
    const store = memoryAdapter();
    const registered = await registerOAuthClient(store, { redirectUris: ["https://assistant.example/callback"], scope: "disputes:read" });
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;
    const issued = await issueAuthorizationCode(store, {
      client: registered.client,
      user: { id: "u1", email: "alice@example.test" },
      redirectUri: "https://assistant.example/callback",
      access: "read-write",
      tokenScope: "all",
      disputeIds: [],
      codeChallenge: await pkceChallengeOf("v".repeat(43)),
      nowMs: 1_000,
    });
    expect(issued.ok).toBe(false);
    if (!issued.ok) expect(issued.message).toContain("read-only");
  });
});
