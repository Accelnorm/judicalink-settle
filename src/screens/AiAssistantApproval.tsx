import type { ScreenContext } from "../appContext.ts";
import { Section, panel, controlClass } from "../components.tsx";
import { Button, Field } from "../components.tsx";

export function AiAssistantApprovalScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, signedIn, mcpAccess, setMcpAccess, mcpScopeMode, setMcpScopeMode, mcpDisputes, setMcpDisputes, mcpMessage, mcpClientInfo, mcpAuthorizeParams, doApproveMcp, doDenyMcp } = context;
  return (
    <>
      {mcpAuthorizeParams !== undefined && (
        <Section label="Approve an AI assistant" className={panel} data-testid="mcp-approve" title="Approve an AI assistant" titleLevel={1}>
          <p className="mt-2">
            An assistant sign-in asked to act for you. Client:{" "}
            <code className="break-all">{mcpClientInfo?.clientName ?? mcpAuthorizeParams.get("client_id") ?? ""}</code>
            {mcpClientInfo !== undefined && mcpClientInfo.redirectUris.length > 0 ? (
              <>
                , sending its answer to <code className="break-all">{mcpClientInfo.redirectUris.join(", ")}</code>
              </>
            ) : (
              ""
            )}
            . Requested scope:{" "}
            <code className="break-all">{mcpAuthorizeParams.get("scope") ?? "disputes:read"}</code>. Approving issues the same scoped token as your personal access tokens below —
            read-only or read-write over all your disputes or the disputes you choose — and you revoke it there, in the same list. Signing, consenting,
            setting private limits and paying still need you here; no assistant tool can do them.
          </p>
          {signedIn?.emailVerified ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Field htmlFor="mcp-access" label="Access"><select id="mcp-access" className={controlClass} value={mcpAccess} onChange={(event) => setMcpAccess(event.target.value === "read-only" ? "read-only" : "read-write")}>
                  <option value="read-only">Read-only</option>
                  <option value="read-write">Read-write</option>
                </select>
              </Field>
              <Field htmlFor="mcp-scope" label="Disputes"><select id="mcp-scope" className={controlClass} value={mcpScopeMode} onChange={(event) => setMcpScopeMode(event.target.value === "chosen" ? "chosen" : "all")}>
                  <option value="all">All my disputes</option>
                  <option value="chosen">Chosen disputes</option>
                </select>
              </Field>
              {mcpScopeMode === "chosen" && (
                <Field htmlFor="mcp-disputes" label="Dispute ids (comma separated)"><input id="mcp-disputes" className={controlClass} value={mcpDisputes} onChange={(event) => setMcpDisputes(event.target.value)} />
                </Field>
              )}
              <Button type="button" disabled={busy} onClick={() => void doApproveMcp()}>
                Approve assistant
              </Button>
              <Button type="button" disabled={busy} onClick={() => void doDenyMcp()}>
                Deny
              </Button>
            </div>
          ) : (
            <p className="mt-2">Sign in below with a verified email first; only then can you approve — nobody else&apos;s approval counts.</p>
          )}
          {mcpMessage !== undefined && (
            <p role="status" className="mt-2">
              {mcpMessage}
            </p>
          )}
        </Section>
      )}
    </>
  );
}
