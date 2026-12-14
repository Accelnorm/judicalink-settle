import type { ScreenContext } from "../appContext.ts";

export function AiAssistantApprovalScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, signedIn, mcpAccess, setMcpAccess, mcpScopeMode, setMcpScopeMode, mcpDisputes, setMcpDisputes, mcpMessage, mcpClientInfo, mcpAuthorizeParams, doApproveMcp, doDenyMcp } = context;
  return (
    <>
      {mcpAuthorizeParams !== undefined && (
        <section aria-label="Approve an AI assistant" className="rounded border p-4" data-testid="mcp-approve">
          <h2 className="font-semibold">Approve an AI assistant</h2>
          <p className="mt-2">
            An assistant sign-in asked to act for you. Client:{" "}
            <code>{mcpClientInfo?.clientName ?? mcpAuthorizeParams.get("client_id") ?? ""}</code>
            {mcpClientInfo !== undefined && mcpClientInfo.redirectUris.length > 0 ? (
              <>
                , sending its answer to <code>{mcpClientInfo.redirectUris.join(", ")}</code>
              </>
            ) : (
              ""
            )}
            . Requested scope:{" "}
            <code>{mcpAuthorizeParams.get("scope") ?? "disputes:read"}</code>. Approving issues the same scoped token as your personal access tokens below —
            read-only or read-write over all your disputes or the disputes you choose — and you revoke it there, in the same list. Signing, consenting,
            setting private limits and paying still need you here; no assistant tool can do them.
          </p>
          {signedIn?.emailVerified ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label htmlFor="mcp-access">
                Access
                <select id="mcp-access" className="ml-2 rounded border px-2 py-1" value={mcpAccess} onChange={(event) => setMcpAccess(event.target.value === "read-only" ? "read-only" : "read-write")}>
                  <option value="read-only">Read-only</option>
                  <option value="read-write">Read-write</option>
                </select>
              </label>
              <label htmlFor="mcp-scope">
                Disputes
                <select id="mcp-scope" className="ml-2 rounded border px-2 py-1" value={mcpScopeMode} onChange={(event) => setMcpScopeMode(event.target.value === "chosen" ? "chosen" : "all")}>
                  <option value="all">All my disputes</option>
                  <option value="chosen">Chosen disputes</option>
                </select>
              </label>
              {mcpScopeMode === "chosen" && (
                <label htmlFor="mcp-disputes">
                  Dispute ids (comma separated)
                  <input id="mcp-disputes" className="ml-2 rounded border px-2 py-1" value={mcpDisputes} onChange={(event) => setMcpDisputes(event.target.value)} />
                </label>
              )}
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doApproveMcp()}>
                Approve assistant
              </button>
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doDenyMcp()}>
                Deny
              </button>
            </div>
          ) : (
            <p className="mt-2">Sign in below with a verified email first; only then can you approve — nobody else&apos;s approval counts.</p>
          )}
          {mcpMessage !== undefined && (
            <p role="status" className="mt-2">
              {mcpMessage}
            </p>
          )}
        </section>
      )}
    </>
  );
}
