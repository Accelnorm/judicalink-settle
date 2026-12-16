// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Story: Private limits"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"
// The page's client of the Worker in deploy/worker.ts. What comes back is read through the generated parseState.
import { shownAs } from "../gen/citations.ts";
import type { CheckResult } from "../gen/citations.ts";
import type { Dispute, Event } from "../gen/dispute.ts";
import { parseState } from "../gen/dispute.ts";
import type { Actor } from "../gen/submissions.ts";
import type { SessionUser } from "./acting.auth.ts";
import type { CitationCheck, CitationSource } from "./citations.ts";

export type { SessionUser };
import type { DemoId } from "./demo.ts";
import type { AdvocateOutput, ModelConfig, NeutralOutput } from "./model.ts";
import type { ProposalContent } from "./proposal.ts";
import type { PromptSetCatalog } from "./promptRegistry.ts";
import type { ExecutionCertificate } from "./signatures.ts";
import type { SandboxDispute, SandboxEvidence, SandboxInput, SandboxStatus } from "./sandbox.ts";

export type { ExecutionCertificate, PromptSetCatalog, ProposalContent, SandboxDispute, SandboxEvidence, SandboxInput, SandboxStatus };

export interface Opened {
  readonly id: string;
  readonly state: Dispute;
}

const stateOf = (body: unknown): Dispute => {
  const state = parseState((body as { state?: unknown } | null)?.state);
  if (state === undefined) throw new Error("The server answered something that is not a dispute");
  return state;
};

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const body: unknown = await response.json();
  if (!response.ok) throw new Error((body as { error?: string } | null)?.error ?? `HTTP ${response.status}`);
  return body;
}

/** A new dispute, in its own durable object. */
export async function create(): Promise<Opened> {
  const body = await call("/api/disputes", { method: "POST" });
  return { id: String((body as { id?: unknown }).id), state: stateOf(body) };
}

/** The dispute as its durable object keeps it. */
export async function load(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}`));
}

/** Sends `event` as `by`; the state it led to. Binding events from the web app carry the person's channel. */
export async function send(id: string, event: Event, by: Actor): Promise<Dispute> {
  const binding = new Set(["file", "agree", "acknowledge", "pay", "sign", "adopt"]);
  const body = binding.has(event.type) && !("channel" in event) ? { ...event, channel: "PersonSession" as const } : event;
  return stateOf(
    await call(`/api/disputes/${id}/events`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": by },
      body: JSON.stringify(body),
    }),
  );
}

export interface ApiTokenView {
  readonly id: string;
  readonly name: string;
  readonly access: string;
  readonly scope: string;
  readonly disputeIds: readonly string[];
  readonly revoked: boolean;
  readonly createdAtMs: number;
}

/** The signed-in person's own access tokens. */
export async function loadApiTokens(): Promise<readonly ApiTokenView[]> {
  const body = await call("/api/tokens");
  return isRecord(body) && Array.isArray(body.tokens) ? (body.tokens as ApiTokenView[]) : [];
}

/** Creates a token; the secret is returned once and never again. */
export async function createApiToken(input: { readonly name: string; readonly access: "read-only" | "read-write"; readonly scope: "all" | "chosen"; readonly disputeIds?: readonly string[] }): Promise<{ readonly token: string; readonly record: ApiTokenView }> {
  const outcome = await call("/api/tokens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  return outcome as { readonly token: string; readonly record: ApiTokenView };
}

/** Approves an MCP assistant (ticket 33): issues a single-use authorization code for the assistant's redirect URI, scoped exactly as the person chose; the code is exchanged at /oauth/token for that same scoped token as any other. */
export async function approveMcpAssistant(input: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state?: string;
  readonly codeChallenge: string;
  readonly scope?: string;
  readonly access: "read-only" | "read-write";
  readonly tokenScope: "all" | "chosen";
  readonly disputeIds?: readonly string[];
}): Promise<string> {
  const outcome = await call("/api/mcp/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  const redirectUrl = (outcome as { redirectUrl?: unknown }).redirectUrl;
  if (typeof redirectUrl !== "string") throw new Error("The server answered without a redirect for the assistant. Nothing was approved.");
  return redirectUrl;
}

/** Denies an MCP assistant (ticket 33): the server validates the client's registered redirect URI before answering, so the page never navigates to an unchecked address from its own URL. */
export async function denyMcpAssistant(input: { readonly clientId: string; readonly redirectUri: string; readonly state?: string }): Promise<string> {
  const outcome = await call("/api/mcp/deny", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  const redirectUrl = (outcome as { redirectUrl?: unknown }).redirectUrl;
  if (typeof redirectUrl !== "string") throw new Error("The server answered without a safe redirect for the denial. Nothing was sent.");
  return redirectUrl;
}

/** The registered name and redirect URIs of an MCP assistant, shown on the approval screen signed in. */
export async function loadMcpClientInfo(clientId: string): Promise<{ readonly clientName: string; readonly redirectUris: readonly string[] } | undefined> {
  const response = await fetch(`/api/mcp/client-info?clientId=${encodeURIComponent(clientId)}`, { credentials: "same-origin" });
  if (!response.ok) return undefined;
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body.clientName !== "string" || !Array.isArray(body.redirectUris)) return undefined;
  return { clientName: body.clientName, redirectUris: body.redirectUris.filter((uri): uri is string => typeof uri === "string") };
}

/** Revokes one of the signed-in person's tokens. */
export async function revokeApiToken(id: string): Promise<void> {
  await call(`/api/tokens/${id}/revoke`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
}

/** What a human-step link asks of its person, read signed in as that person; the link alone grants nothing and is not used up by reading it. */
export async function loadHumanStep(token: string): Promise<Record<string, unknown>> {
  const body = await call(`/api/human-steps/${token}`);
  return isRecord(body) ? body : {};
}

/** Completes a human step signed in as the person it belongs to; the answer says truthfully what was or was not recorded. */
export async function completeHumanStep(token: string, input?: { readonly authority?: boolean }): Promise<Record<string, unknown>> {
  const body = await call(`/api/human-steps/${token}/complete`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input ?? {}) });
  return isRecord(body) ? body : {};
}

/** Opens a human-step link signed in as the person it belongs to; the link alone grants nothing and is not used up by opening it. */
export async function consumeHumanStep(token: string): Promise<Record<string, unknown>> {
  const body = await call(`/api/human-steps/${token}/consume`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  return isRecord(body) ? body : {};
}

/** One step of a demo run, as the Worker keeps it between requests: which step runs next, what has come back so far, and the logged citation checks. */
export interface DemoRun {
  readonly demoId: DemoId | "upload" | "sandbox";
  readonly stage: "claimant" | "respondent" | "neutral" | "done";
  readonly sandbox?: SandboxDispute;
  readonly claimantCase?: AdvocateOutput;
  readonly respondentCase?: AdvocateOutput;
  readonly neutral?: NeutralOutput;
  readonly citationLog: readonly CitationCheck[];
  readonly config: ModelConfig;
}

export interface DemoProgress {
  readonly state: Dispute;
  readonly run: DemoRun;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const numbers = (value: unknown): number[] | undefined =>
  Array.isArray(value) && value.every((item) => typeof item === "number") ? (value as number[]) : undefined;

const strings = (value: unknown): string[] | undefined =>
  value === undefined ? [] : Array.isArray(value) && value.every((item) => typeof item === "string") ? (value as string[]) : undefined;

const advocateOf = (value: unknown): AdvocateOutput | undefined => {
  if (!isRecord(value)) return undefined;
  const evidence = numbers(value.evidence);
  const citations = strings(value.citations);
  if (typeof value.text !== "string" || evidence === undefined || citations === undefined) return undefined;
  if (value.side !== "Claimant" && value.side !== "Respondent") return undefined;
  return { side: value.side, text: value.text, evidence, citations };
};

const neutralOf = (value: unknown): NeutralOutput | undefined => {
  if (!isRecord(value)) return undefined;
  const evidence = numbers(value.evidence);
  const citations = strings(value.citations);
  const fields = ["merits", "chancePercent", "damages", "claimantCosts", "respondentCosts", "timeAdjustment"] as const;
  if (evidence === undefined || citations === undefined || typeof value.reasoning !== "string") return undefined;
  if (!fields.every((field) => typeof value[field] === "number")) return undefined;
  const pick = (field: (typeof fields)[number]) => value[field] as number;
  return {
    merits: pick("merits"),
    chancePercent: pick("chancePercent"),
    damages: pick("damages"),
    claimantCosts: pick("claimantCosts"),
    respondentCosts: pick("respondentCosts"),
    timeAdjustment: pick("timeAdjustment"),
    reasoning: value.reasoning,
    evidence,
    citations,
  };
};

const checkResultOf = (value: unknown): CheckResult | undefined =>
  value === "Verified" || value === "NotFound" || value === "CheckFailed" ? value : undefined;

const citationCheckOf = (value: unknown): CitationCheck | undefined => {
  if (!isRecord(value) || typeof value.citation !== "string") return undefined;
  const result = checkResultOf(value.result);
  const source: CitationSource | undefined =
    value.source === "claimant" || value.source === "respondent" || value.source === "neutral" ? value.source : undefined;
  if (result === undefined || source === undefined) return undefined;
  return { citation: value.citation, source, result, shown: shownAs(result) };
};

const citationLogOf = (value: unknown): CitationCheck[] | undefined => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return undefined;
  const checks = value.map(citationCheckOf);
  return checks.every((check) => check !== undefined) ? (checks as CitationCheck[]) : undefined;
};

const sandboxEvidenceOf = (value: unknown): SandboxEvidence | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "number" || typeof value.title !== "string" || typeof value.text !== "string") return undefined;
  if (value.owner !== "Claimant" && value.owner !== "Respondent") return undefined;
  if (value.tier !== "Shared") return undefined;
  return { id: value.id, owner: value.owner, tier: "Shared", title: value.title, text: value.text };
};

const sandboxOf = (value: unknown): SandboxDispute | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.title !== "string" ||
    typeof value.amount !== "number" ||
    typeof value.governingLaw !== "string" ||
    typeof value.claimant !== "string" ||
    typeof value.respondent !== "string" ||
    !Array.isArray(value.evidence)
  ) {
    return undefined;
  }
  const evidence = value.evidence.map(sandboxEvidenceOf);
  if (evidence.some((item) => item === undefined)) return undefined;
  return {
    title: value.title,
    amount: value.amount,
    governingLaw: value.governingLaw,
    claimant: value.claimant,
    respondent: value.respondent,
    evidence: evidence as SandboxEvidence[],
  };
};

const runOf = (body: unknown): DemoRun => {
  const raw = isRecord(body) ? body.run : undefined;
  const config = isRecord(body) ? body.config : undefined;
  if (!isRecord(raw) || !isRecord(config)) throw new Error("The server answered something that is not a demo run");
  const stage = raw.stage;
  if (stage !== "claimant" && stage !== "respondent" && stage !== "neutral" && stage !== "done") {
    throw new Error("The server answered something that is not a demo run");
  }
  if (raw.demoId !== "safe" && raw.demoId !== "saas" && raw.demoId !== "services" && raw.demoId !== "upload" && raw.demoId !== "sandbox") {
    throw new Error("The server answered something that is not a demo run");
  }
  if (typeof config.model !== "string" || typeof config.inferenceGeo !== "string" || typeof config.termsConfirmed !== "boolean") {
    throw new Error("The server answered something that is not a demo run");
  }
  if (config.provider !== "Claude" && config.provider !== "Gemini") {
    throw new Error("The server answered something that is not a demo run");
  }
  const sandbox = raw.sandbox === undefined ? undefined : sandboxOf(raw.sandbox);
  const claimantCase = raw.claimantCase === undefined ? undefined : advocateOf(raw.claimantCase);
  const respondentCase = raw.respondentCase === undefined ? undefined : advocateOf(raw.respondentCase);
  const neutral = raw.neutral === undefined ? undefined : neutralOf(raw.neutral);
  const citationLog = citationLogOf(raw.citationLog);
  if (
    (raw.sandbox !== undefined && sandbox === undefined) ||
    (raw.claimantCase !== undefined && claimantCase === undefined) ||
    (raw.respondentCase !== undefined && respondentCase === undefined) ||
    (raw.neutral !== undefined && neutral === undefined) ||
    citationLog === undefined
  ) {
    throw new Error("The server answered something that is not a demo run");
  }
  return {
    demoId: raw.demoId,
    stage,
    sandbox,
    claimantCase,
    respondentCase,
    neutral,
    citationLog,
    config: {
      provider: config.provider,
      model: config.model,
      inferenceGeo: "us",
      termsConfirmed: config.termsConfirmed,
    },
  };
};

const progressOf = (body: unknown): DemoProgress => ({ state: stateOf(body), run: runOf(body) });

/** Whether the live sandbox is backed by live OpenRouter and CourtListener providers, or offline simulation. */
export async function loadSandboxStatus(): Promise<SandboxStatus> {
  const body = await call("/api/sandbox/status");
  if (
    !isRecord(body) ||
    typeof body.liveModel !== "boolean" ||
    typeof body.modelName !== "string" ||
    typeof body.liveCitations !== "boolean" ||
    typeof body.citationsProvider !== "string"
  ) {
    throw new Error("The server answered something that is not a sandbox status");
  }
  return {
    liveModel: body.liveModel,
    modelName: body.modelName,
    liveCitations: body.liveCitations,
    citationsProvider: body.citationsProvider,
  };
}

/** Opens a custom sandbox dispute on this dispute, as the platform; the run's first step is next. */
export async function startSandboxDemo(id: string, sandbox: SandboxInput): Promise<DemoProgress> {
  return progressOf(
    await call(`/api/disputes/${id}/demo-run/start`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": "Platform" },
      body: JSON.stringify({ sandbox }),
    }),
  );
}

/** Opens the demo dispute `demoId` on this dispute, as the platform; the run's first step is next. */
export async function startDemo(id: string, demoId: DemoId): Promise<DemoProgress> {
  return progressOf(
    await call(`/api/disputes/${id}/demo-run/start`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": "Platform" },
      body: JSON.stringify({ demoId }),
    }),
  );
}

/** Runs the demo run's next step (one advocate, or the neutral step); the stage it led to and the dispute state. */
export async function stepDemo(id: string): Promise<DemoProgress> {
  return progressOf(
    await call(`/api/disputes/${id}/demo-run/step`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": "Platform" },
      body: JSON.stringify({}),
    }),
  );
}

export interface UploadSwitch {
  readonly provider: "Claude" | "Gemini";
  readonly termsConfirmed: boolean;
  readonly usOnly: boolean;
  readonly uploadsOn: boolean;
}

export interface UploadStatus {
  readonly uploads: UploadSwitch;
  readonly notice: string;
  readonly privilegeWarning: string;
}

export interface UploadedDocument {
  readonly id: number;
  readonly title: string;
  readonly owner: Actor;
  readonly tier: "Shared" | "Confidential";
  readonly language: string;
  readonly extractedText: string;
  readonly extraction: "extracted" | "unavailable";
  readonly translation?: string;
  readonly authoritativeText: "original";
}

export interface DemoUpload {
  readonly uploads: UploadSwitch;
  readonly notice: string;
  readonly privilegeWarning: string;
  readonly documents: readonly UploadedDocument[];
  readonly deletionLog: readonly unknown[];
  readonly amount: number | null;
}

const switchOf = (value: unknown): UploadSwitch | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.provider !== "Claude" && value.provider !== "Gemini") return undefined;
  if (typeof value.termsConfirmed !== "boolean" || typeof value.usOnly !== "boolean" || typeof value.uploadsOn !== "boolean") return undefined;
  return { provider: value.provider, termsConfirmed: value.termsConfirmed, usOnly: value.usOnly, uploadsOn: value.uploadsOn };
};

const uploadedDocumentOf = (value: unknown): UploadedDocument | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "number" || typeof value.title !== "string" || typeof value.language !== "string") return undefined;
  if (value.owner !== "Claimant" && value.owner !== "Respondent" && value.owner !== "Neutral" && value.owner !== "Platform" && value.owner !== "Operator") return undefined;
  if (value.tier !== "Shared" && value.tier !== "Confidential") return undefined;
  if (typeof value.extractedText !== "string" || (value.extraction !== "extracted" && value.extraction !== "unavailable")) return undefined;
  return {
    id: value.id,
    title: value.title,
    owner: value.owner,
    tier: value.tier,
    language: value.language,
    extractedText: value.extractedText,
    extraction: value.extraction,
    translation: typeof value.translation === "string" ? value.translation : undefined,
    authoritativeText: "original",
  };
};

const uploadStatusOf = (body: unknown): UploadStatus => {
  const uploads = isRecord(body) ? switchOf(body.uploads) : undefined;
  if (uploads === undefined || !isRecord(body) || typeof body.notice !== "string" || typeof body.privilegeWarning !== "string") {
    throw new Error("The server answered something that is not an upload status");
  }
  return { uploads, notice: body.notice, privilegeWarning: body.privilegeWarning };
};

const demoUploadOf = (body: unknown): DemoUpload => {
  const status = uploadStatusOf(body);
  const rawDocuments = isRecord(body) ? body.documents : undefined;
  const documents = Array.isArray(rawDocuments) ? rawDocuments.map(uploadedDocumentOf) : undefined;
  if (documents === undefined || documents.some((doc) => doc === undefined) || !isRecord(body)) {
    throw new Error("The server answered something that is not a demo upload");
  }
  return {
    ...status,
    documents: documents as UploadedDocument[],
    deletionLog: Array.isArray(body.deletionLog) ? body.deletionLog : [],
    amount: typeof body.amount === "number" ? body.amount : null,
  };
};

/** The upload switch state, with the notice and the privilege warning shown before any upload. */
export async function loadUploadStatus(): Promise<UploadStatus> {
  return uploadStatusOf(await call("/api/uploads/status"));
}

/** This dispute's uploaded demo documents and the switch state, for the page that comes back to them. */
export async function loadDemoUpload(id: string): Promise<DemoUpload> {
  return demoUploadOf(await call(`/api/disputes/${id}/demo-upload`));
}

/** One file to upload, as base64 bytes beside its name. */
export interface UploadFile {
  readonly title: string;
  readonly contentBase64: string;
}

/** Uploads a visitor's own documents to this dispute, as the uploading party; the server refuses while the switch is off and stores nothing. */
export async function uploadDemoDocuments(
  id: string,
  owner: Actor,
  input: {
    readonly amount: number;
    readonly language: string;
    readonly noticeAcknowledged: boolean;
    readonly privilegeWarningSeen: boolean;
    readonly documents: readonly UploadFile[];
  },
): Promise<DemoUpload> {
  return demoUploadOf(
    await call(`/api/disputes/${id}/demo-upload`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": owner },
      body: JSON.stringify(input),
    }),
  );
}

/** Opens the demo run over this dispute's uploaded documents, stamped demo like every demo run. */
export async function startUploadDemo(id: string): Promise<DemoProgress> {
  return progressOf(
    await call(`/api/disputes/${id}/demo-run/start`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": "Platform" },
      body: JSON.stringify({ upload: true }),
    }),
  );
}

/** One verified-account answer from the local-first emulator. */
export interface AccountAnswer {
  readonly user: SessionUser;
}

const accountOf = (body: unknown): AccountAnswer => {
  const user = isRecord(body) && isRecord(body.user) ? body.user : undefined;
  if (user === undefined || typeof user.id !== "string" || typeof user.email !== "string" || typeof user.emailVerified !== "boolean") {
    throw new Error("The server answered something that is not an account");
  }
  return { user: { id: user.id, email: user.email, emailVerified: user.emailVerified, role: user.role === "reviewer" ? "reviewer" : "party" } };
};

/** Creates an unverified account; its verification link waits in the local dev inbox. */
export async function signUp(email: string, password: string): Promise<AccountAnswer> {
  return accountOf(await call("/api/auth/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) }));
}

/** Signs in: the server sets the HttpOnly session cookie this page then carries. */
export async function logIn(email: string, password: string): Promise<AccountAnswer> {
  return accountOf(await call("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) }));
}

/** Spends a dev-inbox verification token: the account's email is verified from then on. */
export async function verifyEmail(token: string): Promise<AccountAnswer> {
  return accountOf(await call("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }));
}

/** Ends this page's session. */
export async function logOut(): Promise<void> {
  await call("/api/auth/logout", { method: "POST" });
}

/** The signed-in user this page's cookie names, or undefined where nobody is signed in. */
export async function loadMe(): Promise<SessionUser | undefined> {
  const response = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (response.status === 401) return undefined;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return accountOf(await response.json()).user;
}

/** One local dev-inbox entry: the verification link a real provider would email, displayed on localhost only. */
export interface DevInboxEntry {
  readonly email: string;
  readonly token: string;
  readonly expiresAtMs: number;
}

/** The local dev inbox (localhost only): no email is sent anywhere. */
export async function loadDevInbox(): Promise<readonly DevInboxEntry[]> {
  const body = await call("/api/dev-inbox");
  const inbox = isRecord(body) && Array.isArray(body.inbox) ? body.inbox : undefined;
  if (inbox === undefined) throw new Error("The server answered something that is not a dev inbox");
  const entries: DevInboxEntry[] = [];
  for (const raw of inbox) {
    if (!isRecord(raw) || typeof raw.email !== "string" || typeof raw.token !== "string" || typeof raw.expiresAtMs !== "number") {
      throw new Error("The server answered something that is not a dev inbox");
    }
    entries.push({ email: raw.email, token: raw.token, expiresAtMs: raw.expiresAtMs });
  }
  return entries;
}

/** The Platform Rules version in force now, which a filing pins. */
export async function loadRulesVersion(): Promise<number> {
  const body = await call("/api/rules");
  return isRecord(body) && typeof body.version === "number" ? body.version : 0;
}

/** One published Platform Rules version as published: its number, effective date, hash, and readable text. */
export interface PublishedRulesText {
  readonly version: number;
  readonly effectiveDate?: string;
  readonly textHash?: number;
  readonly text?: string;
}

/** All published Platform Rules versions and which version is currently in force. */
export interface PlatformRulesCatalog {
  readonly inForceVersion: number;
  readonly versions: readonly PublishedRulesText[];
}

/** Reads every published Platform Rules version with its effective date, hash, and text. */
export async function loadRulesCatalog(): Promise<PlatformRulesCatalog | undefined> {
  const body = await call("/api/rules");
  if (!isRecord(body) || typeof body.version !== "number") return undefined;
  const rawVersions = Array.isArray(body.versions) ? body.versions.filter(isRecord) : [];
  const versions: PublishedRulesText[] = [];
  for (const item of rawVersions) {
    if (typeof item.number !== "number") continue;
    versions.push({
      version: item.number,
      effectiveDate: typeof item.effectiveDate === "string" ? item.effectiveDate : undefined,
      textHash: typeof item.textHash === "number" ? item.textHash : undefined,
      text: typeof item.text === "string" ? item.text : undefined,
    });
  }
  return { inForceVersion: body.version, versions };
}

/** Reads every published AI Prompt Template version with its effective date, SHA-256 hashes, and verbatim templates. */
export async function loadPromptsCatalog(): Promise<PromptSetCatalog | undefined> {
  const body = await call("/api/prompts");
  if (!isRecord(body) || typeof body.inForceVersion !== "number" || !Array.isArray(body.versions)) return undefined;
  return body as unknown as PromptSetCatalog;
}

/** Reads one published Platform Rules version (the in-force one by default), so earlier versions stay readable after a later one is published. */
export async function loadRulesText(version?: number): Promise<PublishedRulesText | undefined> {
  const body = await call(version === undefined ? "/api/rules" : `/api/rules?version=${version}`);
  if (!isRecord(body) || typeof body.version !== "number") return undefined;
  if (version !== undefined) {
    return {
      version: body.version,
      effectiveDate: typeof body.effectiveDate === "string" ? body.effectiveDate : undefined,
      textHash: typeof body.textHash === "number" ? body.textHash : undefined,
      text: typeof body.text === "string" ? body.text : undefined,
    };
  }
  const versions = Array.isArray(body.versions) ? body.versions.filter(isRecord) : [];
  const current = versions.find((item) => item.number === body.version);
  return {
    version: body.version,
    effectiveDate: current !== undefined && typeof current.effectiveDate === "string" ? current.effectiveDate : undefined,
    textHash: current !== undefined && typeof current.textHash === "number" ? current.textHash : undefined,
    text: current !== undefined && typeof current.text === "string" ? current.text : undefined,
  };
}

/** One dispute on the signed-in user's dashboard, as the registry index keeps it: filed by them, or served on them. */
export interface DashboardEntry {
  readonly id: string;
  readonly respondentName: string;
  readonly kind: string;
  readonly amount: number;
  readonly fee: number;
  readonly rulesVersion: number;
  readonly phase: string;
  readonly underClause: boolean;
  readonly role?: string;
  readonly claimantPaid?: boolean;
  readonly respondentPaid?: boolean;
  readonly clauseReference?: string;
}

/** The signed-in user's filed disputes. */
export async function loadDashboard(): Promise<readonly DashboardEntry[]> {
  const body = await call("/api/dashboard");
  const raw = isRecord(body) && Array.isArray(body.disputes) ? body.disputes : undefined;
  if (raw === undefined) throw new Error("The server answered something that is not a dashboard");
  const entries: DashboardEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.respondentName !== "string" || typeof item.kind !== "string") {
      throw new Error("The server answered something that is not a dashboard");
    }
    entries.push({
      id: item.id,
      respondentName: item.respondentName,
      kind: item.kind,
      amount: typeof item.amount === "number" ? item.amount : 0,
      fee: typeof item.fee === "number" ? item.fee : 0,
      rulesVersion: typeof item.rulesVersion === "number" ? item.rulesVersion : 0,
      phase: typeof item.phase === "string" ? item.phase : "",
      underClause: item.underClause === true,
      role: typeof item.role === "string" ? item.role : undefined,
      claimantPaid: typeof item.claimantPaid === "boolean" ? item.claimantPaid : undefined,
      respondentPaid: typeof item.respondentPaid === "boolean" ? item.respondentPaid : undefined,
      clauseReference: typeof item.clauseReference === "string" ? item.clauseReference : undefined,
    });
  }
  return entries;
}

/** What the filing form sends: the other party, their places, the amount, and the basis (the uploaded contract and its clause, or no clause). */
export interface FilingForm {
  readonly kind: string;
  readonly respondentName: string;
  readonly respondentEmail?: string;
  readonly claimantName?: string;
  readonly claimantCompany?: string;
  readonly respondentCompany?: string;
  readonly relatedEntities?: string[];
  readonly claimantInUs: boolean;
  readonly respondentInUs: boolean;
  readonly amount: number;
  readonly underClause: boolean;
  readonly clauseReference?: string;
  readonly noticeAcknowledged: boolean;
  readonly contract?: { readonly title: string; readonly contentBase64: string };
  readonly mode?: "ModeB" | "ModeD";
  readonly costPenalty?: boolean;
  readonly claimantPercent?: number;
  readonly model?: "DefaultModel" | "Claude" | "Gemini";
  readonly review?: "ReviewAsRequired" | "ReviewAlways" | "ReviewOff";
  readonly crossCheck?: boolean;
  readonly seat?: string;
  readonly governingLaw?: string;
  readonly california?: boolean;
  readonly californiaSafeguards?: boolean;
}

/** A filed real dispute as the filing answered: its state, its fixed fee and tier, and the Rules version it pinned. */
export interface FiledDispute {
  readonly id: string;
  readonly state: Dispute;
  readonly fee: number;
  readonly tier: string;
  readonly rulesVersion: number;
  readonly phase: string;
}

/** Files a real dispute as the signed-in claimant; the server refuses with the reason where the Rules or eligibility require it. */
export async function fileDispute(input: FilingForm): Promise<FiledDispute> {
  const body = await call("/api/filings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const item = isRecord(body) ? body : undefined;
  if (item === undefined || typeof item.id !== "string" || typeof item.tier !== "string") {
    throw new Error("The server answered something that is not a filing");
  }
  return {
    id: item.id,
    state: stateOf(body),
    fee: typeof item.fee === "number" ? item.fee : 0,
    tier: item.tier,
    rulesVersion: typeof item.rulesVersion === "number" ? item.rulesVersion : 0,
    phase: typeof item.phase === "string" ? item.phase : "",
  };
}

/** One started fee payment as the checkout answered: the fake intent, the fixed share in cents, and its confirm handle. */
export interface PaymentCheckout {
  readonly intentId: string;
  readonly disputeId: string;
  readonly party: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly status: string;
  readonly redirectUrl: string;
  readonly state?: Dispute;
}

const checkoutOf = (body: unknown): PaymentCheckout => {
  const payment = isRecord(body) && isRecord(body.payment) ? body.payment : undefined;
  if (
    payment === undefined ||
    typeof payment.intentId !== "string" ||
    typeof payment.disputeId !== "string" ||
    typeof payment.party !== "string" ||
    typeof payment.amountCents !== "number" ||
    typeof payment.currency !== "string" ||
    typeof payment.status !== "string" ||
    typeof payment.redirectUrl !== "string"
  ) {
    throw new Error("The server answered something that is not a payment checkout");
  }
  return {
    intentId: payment.intentId,
    disputeId: payment.disputeId,
    party: payment.party,
    amountCents: payment.amountCents,
    currency: payment.currency,
    status: payment.status,
    redirectUrl: payment.redirectUrl,
    state: isRecord(body) && body.state !== undefined ? stateOf(body) : undefined,
  };
};

/** Starts paying the signed-in party's share of this dispute's fixed fee at the local fake checkout; no charge is made anywhere yet. */
export async function startPaymentCheckout(id: string): Promise<PaymentCheckout> {
  return checkoutOf(await call(`/api/disputes/${id}/payments/checkout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }));
}

export interface PaymentConfirmation {
  readonly state: Dispute;
  readonly duplicate: boolean;
}

/** One notice served on a respondent, as the local dev inbox keeps it: its content, method and delivery evidence. */
export interface RespondentNotice {
  readonly id: string;
  readonly method: string;
  readonly manualCompletion: boolean;
  readonly recipient: string;
  readonly rulesVersion: number;
  readonly servedDay: number;
  readonly joinDeadlineDay: number;
  readonly deliveryEvidence: string;
  readonly devOnly: boolean;
  readonly subject: string;
  readonly body: string;
}

const noticeOf = (value: unknown): RespondentNotice | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.id !== "string" ||
    typeof value.method !== "string" ||
    typeof value.recipient !== "string" ||
    typeof value.rulesVersion !== "number" ||
    typeof value.servedDay !== "number" ||
    typeof value.joinDeadlineDay !== "number" ||
    typeof value.deliveryEvidence !== "string" ||
    typeof value.subject !== "string" ||
    typeof value.body !== "string"
  ) {
    return undefined;
  }
  return {
    id: value.id,
    method: value.method,
    manualCompletion: value.manualCompletion === true,
    recipient: value.recipient,
    rulesVersion: value.rulesVersion,
    servedDay: value.servedDay,
    joinDeadlineDay: value.joinDeadlineDay,
    deliveryEvidence: value.deliveryEvidence,
    devOnly: value.devOnly === true,
    subject: value.subject,
    body: value.body,
  };
};

/** The notices served on this dispute's respondent: for the verified respondent's session, or the localhost dev inbox. */
export async function loadRespondentNotices(id: string): Promise<readonly RespondentNotice[]> {
  const body = await call(`/api/disputes/${id}/respondent-notice`);
  const raw = isRecord(body) && Array.isArray(body.notices) ? body.notices : undefined;
  if (raw === undefined) throw new Error("The server answered something that is not a notice list");
  const notices = raw.map(noticeOf);
  if (notices.some((notice) => notice === undefined)) throw new Error("The server answered something that is not a notice list");
  return notices as RespondentNotice[];
}

export interface ServedNotice {
  readonly state: Dispute;
  readonly notice: RespondentNotice;
}

/** Serves the respondent through the local dev transport: the machine's serve effect, the dev inbox entry, then proof of service. */
export async function serveRespondentNotice(id: string, method?: string): Promise<ServedNotice> {
  const body = await call(`/api/disputes/${id}/respondent-notice/serve`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(method === undefined ? {} : { method }),
  });
  const notice = noticeOf(isRecord(body) ? body.notice : undefined);
  if (notice === undefined) throw new Error("The server answered something that is not a served notice");
  return { state: stateOf(body), notice };
}

/** One of the respondent's own session-gated steps (acknowledge, agree or join), as the signed-in respondent. */
export async function respondentStep(id: string, action: "acknowledge" | "join" | "agree"): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/respondent/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }));
}

/** Confirms a test payment at the local fake checkout: the signed webhook is verified, and the payment recorded once. */
export async function confirmFakePayment(id: string, intentId: string): Promise<PaymentConfirmation> {
  const body = await call(`/api/disputes/${id}/payments/fake-confirm`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ intentId }),
  });
  return { state: stateOf(body), duplicate: isRecord(body) && body.duplicate === true };
}

export type SubmissionTierName = "Tier1Shared" | "Tier2Confidential" | "Tier3PrivateLimit";
export type SubmissionKindName = "document" | "argument" | "private-limit";

export interface SubmissionEntry {
  readonly id: number;
  readonly owner: string;
  readonly tier: SubmissionTierName;
  readonly kind: SubmissionKindName;
  readonly title?: string;
  readonly text?: string;
  readonly extraction?: string;
  readonly language?: string;
  readonly given?: boolean;
}

export interface SubmissionLogEntry {
  readonly seq: number;
  readonly submissionId: number;
  readonly owner: string;
  readonly tier: SubmissionTierName;
  readonly kind: SubmissionKindName;
}

export interface PermittedOutput {
  readonly id: string;
  readonly label: string;
  readonly visibleTo: string;
}

export interface SubmissionsView {
  readonly submissions: readonly SubmissionEntry[];
  readonly submissionLog: readonly SubmissionLogEntry[];
  readonly limitsSignal: string | null;
  readonly permittedDerivedOutputs: readonly PermittedOutput[];
  readonly privilegeWarning: string;
}

const submissionOf = (value: unknown): SubmissionEntry | undefined => {
  if (!isRecord(value) || typeof value.id !== "number" || typeof value.owner !== "string") return undefined;
  if (value.tier !== "Tier1Shared" && value.tier !== "Tier2Confidential" && value.tier !== "Tier3PrivateLimit") return undefined;
  if (value.kind !== "document" && value.kind !== "argument" && value.kind !== "private-limit") return undefined;
  return {
    id: value.id,
    owner: value.owner,
    tier: value.tier,
    kind: value.kind,
    title: typeof value.title === "string" ? value.title : undefined,
    text: typeof value.text === "string" ? value.text : undefined,
    extraction: typeof value.extraction === "string" ? value.extraction : undefined,
    language: typeof value.language === "string" ? value.language : undefined,
    given: typeof value.given === "boolean" ? value.given : undefined,
  };
};

const submissionLogOf = (value: unknown): SubmissionLogEntry | undefined => {
  if (!isRecord(value) || typeof value.seq !== "number" || typeof value.submissionId !== "number" || typeof value.owner !== "string") return undefined;
  if (value.tier !== "Tier1Shared" && value.tier !== "Tier2Confidential" && value.tier !== "Tier3PrivateLimit") return undefined;
  if (value.kind !== "document" && value.kind !== "argument" && value.kind !== "private-limit") return undefined;
  return { seq: value.seq, submissionId: value.submissionId, owner: value.owner, tier: value.tier, kind: value.kind };
};

const permittedOf = (value: unknown): PermittedOutput | undefined =>
  isRecord(value) && typeof value.id === "string" && typeof value.label === "string" && typeof value.visibleTo === "string"
    ? { id: value.id, label: value.label, visibleTo: value.visibleTo }
    : undefined;

const submissionsViewOf = (body: unknown): SubmissionsView => {
  const rawSubmissions = isRecord(body) && Array.isArray(body.submissions) ? body.submissions.map(submissionOf) : undefined;
  const rawLog = isRecord(body) && Array.isArray(body.submissionLog) ? body.submissionLog.map(submissionLogOf) : undefined;
  const rawPermitted = isRecord(body) && Array.isArray(body.permittedDerivedOutputs) ? body.permittedDerivedOutputs.map(permittedOf) : undefined;
  if (rawSubmissions === undefined || rawLog === undefined || rawPermitted === undefined || rawSubmissions.some((v) => v === undefined) || rawLog.some((v) => v === undefined) || rawPermitted.some((v) => v === undefined)) {
    throw new Error("The server answered something that is not a submissions view");
  }
  return {
    submissions: rawSubmissions as SubmissionEntry[],
    submissionLog: rawLog as SubmissionLogEntry[],
    limitsSignal: isRecord(body) && typeof body.limitsSignal === "string" ? body.limitsSignal : null,
    permittedDerivedOutputs: rawPermitted as PermittedOutput[],
    privilegeWarning: isRecord(body) && typeof body.privilegeWarning === "string" ? body.privilegeWarning : "",
  };
};

/** This signed-in party's scoped submissions for a filed dispute: tier 1, their own tier 2, and only their own tier 3 existence. */
export async function loadSubmissions(id: string): Promise<SubmissionsView> {
  return submissionsViewOf(await call(`/api/disputes/${id}/submissions`));
}

export interface SubmissionForm {
  readonly tier: SubmissionTierName;
  readonly kind: SubmissionKindName;
  readonly title?: string;
  readonly text?: string;
  readonly contentBase64?: string;
  readonly amount?: number;
  readonly privilegeWarningSeen: boolean;
}

/** Submits one tier 1, tier 2 or tier 3 item as the signed-in party; the server refuses until the privilege warning was seen. */
export async function submitOneSubmission(id: string, input: SubmissionForm): Promise<SubmissionsView> {
  return submissionsViewOf(await call(`/api/disputes/${id}/submissions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) }));
}

/** One step of a live run, as the Worker keeps it between requests: which step runs next and what has come back so far. */
/** The review gate's status and label as a party may see them: no queue internals, no sample draw beyond the recorded outcome in the state. */
export interface ReviewStatusView {
  readonly status: "in-progress" | "not-required" | "awaiting-review" | "approved" | "delivered-reviewed" | "delivered-unreviewed" | "held-for-reviewer" | "sent-back";
  readonly label: string | null;
  readonly sampleDrawn: boolean;
}

export interface LiveRun {
  readonly stage:
    | "claimant-merits"
    | "respondent-merits"
    | "neutral-merits"
    | "deal-terms"
    | "delivery"
    | "done"
    | "awaiting-review"
    | "held-for-reviewer";
  readonly review?: ReviewStatusView;
  readonly claimantCase?: AdvocateOutput;
  readonly respondentCase?: AdvocateOutput;
  readonly neutral?: NeutralOutput;
  readonly dealTerms?: string;
  readonly regenerated?: boolean;
  readonly leakStatus?: "passed" | "regenerated-passed" | "held-for-reviewer";
  readonly limitsSignal?: string;
  readonly proposalHash?: string;
  readonly proposalVersion?: number;
  readonly citationLog: readonly CitationCheck[];
  readonly config: ModelConfig;
}

export interface LiveProgress {
  readonly state: Dispute;
  readonly run: LiveRun;
}

export interface ProposalView {
  readonly proposal: ProposalContent | null;
  readonly proposalBytes: string | null;
  readonly hash: string | null;
  readonly version: number;
}

const liveStages = [
  "claimant-merits",
  "respondent-merits",
  "neutral-merits",
  "deal-terms",
  "delivery",
  "done",
  "awaiting-review",
  "held-for-reviewer",
] as const;

const liveRunOf = (body: unknown): LiveRun => {
  const raw = isRecord(body) ? body.run : undefined;
  const config = isRecord(body) ? body.config : undefined;
  if (!isRecord(raw) || !isRecord(config)) throw new Error("The server answered something that is not a live run");
  if (!(liveStages as readonly string[]).includes(raw.stage as string)) throw new Error("The server answered something that is not a live run");
  if (typeof config.model !== "string" || typeof config.inferenceGeo !== "string" || typeof config.termsConfirmed !== "boolean") {
    throw new Error("The server answered something that is not a live run");
  }
  if (config.provider !== "Claude" && config.provider !== "Gemini") throw new Error("The server answered something that is not a live run");
  const claimantCase = raw.claimantCase === undefined ? undefined : advocateOf(raw.claimantCase);
  const respondentCase = raw.respondentCase === undefined ? undefined : advocateOf(raw.respondentCase);
  const neutral = raw.neutral === undefined ? undefined : neutralOf(raw.neutral);
  const citationLog = citationLogOf(raw.citationLog);
  if (
    (raw.claimantCase !== undefined && claimantCase === undefined) ||
    (raw.respondentCase !== undefined && respondentCase === undefined) ||
    (raw.neutral !== undefined && neutral === undefined) ||
    citationLog === undefined
  ) {
    throw new Error("The server answered something that is not a live run");
  }
  const reviewRaw = isRecord(body) && isRecord(body.review) ? body.review : undefined;
  return {
    stage: raw.stage as LiveRun["stage"],
    review:
      reviewRaw !== undefined && typeof reviewRaw.status === "string"
        ? {
            status: reviewRaw.status as ReviewStatusView["status"],
            label: typeof reviewRaw.label === "string" ? reviewRaw.label : null,
            sampleDrawn: reviewRaw.sampleDrawn === true,
          }
        : undefined,
    claimantCase,
    respondentCase,
    neutral,
    dealTerms: typeof raw.dealTerms === "string" ? raw.dealTerms : undefined,
    regenerated: typeof raw.regenerated === "boolean" ? raw.regenerated : undefined,
    leakStatus:
      raw.leakStatus === "passed" || raw.leakStatus === "regenerated-passed" || raw.leakStatus === "held-for-reviewer" ? raw.leakStatus : undefined,
    limitsSignal: typeof raw.limitsSignal === "string" ? raw.limitsSignal : undefined,
    proposalHash: typeof raw.proposalHash === "string" ? raw.proposalHash : undefined,
    proposalVersion: typeof raw.proposalVersion === "number" ? raw.proposalVersion : undefined,
    citationLog,
    config: {
      provider: config.provider,
      model: config.model,
      inferenceGeo: "us",
      termsConfirmed: config.termsConfirmed,
    },
  };
};

const liveProgressOf = (body: unknown): LiveProgress => ({ state: stateOf(body), run: liveRunOf(body) });

/** Whether Gemini is switched on for real disputes by the operator, read from the live-run answer (present even before any run starts). */
export async function loadGeminiRealAllowed(id: string): Promise<boolean> {
  const response = await fetch(`/api/disputes/${id}/live-run`, { credentials: "same-origin" });
  const body: unknown = await response.json();
  return response.ok && isRecord(body) && body.geminiRealAllowed === true;
}

/** Starts the live run on this dispute, as the signed-in party; the server refuses until the dispute is open, paid and both sides have submitted. */
export async function startLiveRun(id: string): Promise<LiveProgress> {
  return liveProgressOf(await call(`/api/disputes/${id}/live-run/start`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** Runs the live run's next step (one advocate, the neutral step, deal terms with its leak check, or delivery); the stage it led to and the dispute state. */
export async function stepLiveRun(id: string): Promise<LiveProgress> {
  return liveProgressOf(await call(`/api/disputes/${id}/live-run/step`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** The live run kept for this dispute for the signed-in party, if one was started; a dispute with no run answers undefined. */
export async function loadLiveRun(id: string): Promise<LiveRun | undefined> {
  const response = await fetch(`/api/disputes/${id}/live-run`, { credentials: "same-origin" });
  const body: unknown = await response.json();
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error((body as { error?: string } | null)?.error ?? `HTTP ${response.status}`);
  return isRecord(body) && body.run == null ? undefined : liveRunOf(body);
}

const canonicalCitationOf = (value: unknown): ProposalContent["citations"][number] | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.citation !== "string" || typeof value.source !== "string" || typeof value.result !== "string" || typeof value.shown !== "string") {
    return undefined;
  }
  return { citation: value.citation, source: value.source, result: value.result, shown: value.shown };
};

const proposalContentOf = (value: unknown): ProposalContent | undefined => {
  if (!isRecord(value) || typeof value.version !== "number" || typeof value.dealTerms !== "string") return undefined;
  if (!isRecord(value.merits) || typeof value.merits.reasoning !== "string") return undefined;
  const meritsRecord = value.merits;
  const figures = ["number", "chancePercent", "damages", "claimantCosts", "respondentCosts", "timeAdjustment"] as const;
  if (!figures.every((field) => typeof meritsRecord[field] === "number")) return undefined;
  const evidence = numbers(value.evidence);
  if (evidence === undefined || !Array.isArray(value.citations)) return undefined;
  const citations = value.citations.map(canonicalCitationOf);
  if (citations.some((citation) => citation === undefined)) return undefined;
  if (value.limitsSignal !== "WithinBothLimits" && value.limitsSignal !== "NotWithinBothLimits") return undefined;
  const pick = (field: (typeof figures)[number]) => meritsRecord[field] as number;
  return {
    version: value.version,
    merits: {
      number: pick("number"),
      chancePercent: pick("chancePercent"),
      damages: pick("damages"),
      claimantCosts: pick("claimantCosts"),
      respondentCosts: pick("respondentCosts"),
      timeAdjustment: pick("timeAdjustment"),
      reasoning: meritsRecord.reasoning as string,
    },
    dealTerms: value.dealTerms,
    evidence,
    citations: citations as ProposalContent["citations"],
    limitsSignal: value.limitsSignal,
    respondentAbsent: value.respondentAbsent === true,
    demoStamp: value.demoStamp === true,
    reviewLabel: typeof value.reviewLabel === "string" ? value.reviewLabel : "not reviewed by a person",
    crossCheckRan: value.crossCheckRan === true,
    escalated: value.escalated === true,
  };
};

/** The one stored proposal for this dispute, as the signed-in party: the same canonical bytes whichever party asks. */
export async function loadProposal(id: string): Promise<ProposalView> {
  const body = await call(`/api/disputes/${id}/proposal`);
  if (!isRecord(body)) throw new Error("The server answered something that is not a proposal");
  if (body.proposal === null) return { proposal: null, proposalBytes: null, hash: null, version: 0 };
  const proposal = proposalContentOf(body.proposal);
  if (proposal === undefined || typeof body.proposalBytes !== "string" || typeof body.hash !== "string") {
    throw new Error("The server answered something that is not a proposal");
  }
  return { proposal, proposalBytes: body.proposalBytes, hash: body.hash, version: typeof body.version === "number" ? body.version : proposal.version };
}

/** One proposal waiting in the reviewer queue, as the reviewer sees it. */
export interface ReviewQueueEntryView {
  readonly disputeId: string;
  readonly version: number;
  readonly amount: number;
  readonly phase: string;
  readonly reason: string;
  readonly heldForReviewer: boolean;
  readonly neutral: number;
  readonly neutralName: string | null;
  readonly neutralEmail: string | null;
  readonly assignedVia: string | null;
  readonly sampleDrawn: boolean;
  readonly sampled: boolean;
  readonly flagged: boolean;
}

const queueEntryOf = (value: unknown): ReviewQueueEntryView | undefined => {
  if (!isRecord(value) || typeof value.disputeId !== "string") return undefined;
  return {
    disputeId: value.disputeId,
    version: typeof value.version === "number" ? value.version : 0,
    amount: typeof value.amount === "number" ? value.amount : 0,
    phase: typeof value.phase === "string" ? value.phase : "",
    reason: typeof value.reason === "string" ? value.reason : "",
    heldForReviewer: value.heldForReviewer === true,
    neutral: typeof value.neutral === "number" ? value.neutral : -1,
    neutralName: typeof value.neutralName === "string" ? value.neutralName : null,
    neutralEmail: typeof value.neutralEmail === "string" ? value.neutralEmail : null,
    assignedVia: typeof value.assignedVia === "string" ? value.assignedVia : null,
    sampleDrawn: value.sampleDrawn === true,
    sampled: value.sampled === true,
    flagged: value.flagged === true,
  };
};

/** The proposals awaiting a reviewer, for the signed-in dev reviewer only; a party or stranger is refused. */
export async function loadReviewQueue(): Promise<readonly ReviewQueueEntryView[]> {
  const body = await call("/api/review-queue");
  const raw = isRecord(body) && Array.isArray(body.queue) ? body.queue.map(queueEntryOf) : undefined;
  if (raw === undefined || raw.some((entry) => entry === undefined)) throw new Error("The server answered something that is not a review queue");
  return raw as ReviewQueueEntryView[];
}

/** The reviewer-only cross-check record: the second model's number beside the first model's, never part of the parties' proposal. */
export interface CrossCheckView {
  readonly provider: string;
  readonly model: string;
  readonly merits: number;
  readonly escalated: boolean;
  readonly firstMerits: number;
}

/** One queued proposal in full for the reviewer: the AI original (bytes preserved), any edit, and the recorded sample outcome. */
export interface ReviewDetailView {
  readonly entry: ReviewQueueEntryView | null;
  readonly state: Dispute;
  readonly original: ProposalContent | null;
  readonly originalBytes: string | null;
  readonly originalHash: string | null;
  readonly editedBytes: string | null;
  readonly heldCandidateDealTerms: string | null;
  readonly sampleDrawn: boolean;
  readonly sampled: boolean;
  readonly assignedReviewerEmail: string | null;
  readonly assignedNeutralName: string | null;
  readonly assignedVia: string | null;
  readonly crossCheck: CrossCheckView | null;
}

const crossCheckViewOf = (value: unknown): CrossCheckView | null => {
  if (!isRecord(value) || typeof value.provider !== "string" || typeof value.model !== "string" || typeof value.merits !== "number" || typeof value.firstMerits !== "number") {
    return null;
  }
  return { provider: value.provider, model: value.model, merits: value.merits, escalated: value.escalated === true, firstMerits: value.firstMerits };
};

export interface ReviewActionResult {
  readonly state: Dispute;
  readonly review: ReviewStatusView | undefined;
}

const reviewActionOf = (body: unknown): ReviewActionResult => {
  const raw = isRecord(body) && isRecord(body.review) ? body.review : undefined;
  return {
    state: stateOf(body),
    review:
      raw !== undefined && typeof raw.status === "string"
        ? { status: raw.status as ReviewStatusView["status"], label: typeof raw.label === "string" ? raw.label : null, sampleDrawn: raw.sampleDrawn === true }
        : undefined,
  };
};

/** The full review detail for this dispute, for the signed-in dev reviewer only. */
export async function loadReviewDetail(id: string): Promise<ReviewDetailView> {
  const body = await call(`/api/disputes/${id}/review`);
  if (!isRecord(body)) throw new Error("The server answered something that is not a review detail");
  return {
    entry: queueEntryOf(body.entry) ?? null,
    state: stateOf(body),
    original: body.original === null || body.original === undefined ? null : (proposalContentOf(body.original) ?? null),
    originalBytes: typeof body.originalBytes === "string" ? body.originalBytes : null,
    originalHash: typeof body.originalHash === "string" ? body.originalHash : null,
    editedBytes: typeof body.editedBytes === "string" ? body.editedBytes : null,
    heldCandidateDealTerms: typeof body.heldCandidateDealTerms === "string" ? body.heldCandidateDealTerms : null,
    sampleDrawn: body.sampleDrawn === true,
    sampled: body.sampled === true,
    assignedReviewerEmail: typeof body.assignedReviewerEmail === "string" ? body.assignedReviewerEmail : null,
    assignedNeutralName: typeof body.assignedNeutralName === "string" ? body.assignedNeutralName : null,
    assignedVia: typeof body.assignedVia === "string" ? body.assignedVia : null,
    crossCheck: crossCheckViewOf(body.crossCheck),
  };
}

/** Approves this queued proposal, with the reviewer's edits when given, as the signed-in dev reviewer. */
export async function approveReview(id: string, edit: { readonly editedDealTerms?: string; readonly editedReasoning?: string }): Promise<ReviewActionResult> {
  return reviewActionOf(
    await call(`/api/disputes/${id}/review/approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(edit) }),
  );
}

/** Sends this queued proposal back to the run, as the signed-in dev reviewer; the proposal is not delivered. */
export async function sendBackReview(id: string): Promise<ReviewActionResult> {
  return reviewActionOf(await call(`/api/disputes/${id}/review/send-back`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** Flags this dispute into human review, as the signed-in party. */
export async function flagForReview(id: string): Promise<ReviewActionResult> {
  return reviewActionOf(await call(`/api/disputes/${id}/review/flag`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** Asks to turn review off, as the signed-in party; it takes effect only when both parties have asked (or the clause did). */
export async function askReviewOff(id: string): Promise<ReviewActionResult> {
  return reviewActionOf(await call(`/api/disputes/${id}/review/ask-off`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** Chooses a model provider for this dispute, as the signed-in party; a choice other than the default takes effect only when both parties have chosen it (or the clause named it). */
export async function chooseModel(id: string, provider: "Claude" | "Gemini"): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/model`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider }) }));
}

/** Asks for a second-model cross-check on this dispute, as the signed-in party; it runs only above $1M, before the first run. */
export async function askCrossCheck(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/cross-check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "ask" }) }));
}

/** Withdraws this party's cross-check ask before the first run, as the signed-in party; a clause-turned-on cross-check still runs. */
export async function withdrawCrossCheck(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/cross-check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "withdraw" }) }));
}

/** Responds to the delivered proposal as the signed-in party, opening the next round within the rounds limit. */
export async function respondToProposal(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/rounds/respond`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** Asks to extend the deadline to `until` as the signed-in party; the extension takes effect only when both parties ask for the same day. */
export async function askExtension(id: string, until: number): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/rounds/extension`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ until }) }));
}

/** Gives written notice that the step has failed, as the signed-in party; the notice is recorded and releases the dispute. */
export async function giveFailureNotice(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}/release/failure-notice`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** The release notice issued to the signed-in party of this dispute, when it was released. */
export interface ReleaseNotice {
  readonly id: string;
  readonly party: string;
  readonly recipient: string;
  readonly closedOn: number;
  readonly reason: string;
  readonly devOnly: boolean;
  readonly subject: string;
  readonly body: string;
}

const releaseNoticeOf = (value: unknown): ReleaseNotice | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.id !== "string" ||
    typeof value.party !== "string" ||
    typeof value.recipient !== "string" ||
    typeof value.closedOn !== "number" ||
    typeof value.reason !== "string" ||
    typeof value.subject !== "string" ||
    typeof value.body !== "string"
  ) {
    return undefined;
  }
  return {
    id: value.id,
    party: value.party,
    recipient: value.recipient,
    closedOn: value.closedOn,
    reason: value.reason,
    devOnly: value.devOnly === true,
    subject: value.subject,
    body: value.body,
  };
};

/** This signed-in party's own release notice for this dispute, or none where it was not released to them. */
export async function loadReleaseNotices(id: string): Promise<readonly ReleaseNotice[]> {
  const body = await call(`/api/disputes/${id}/release/notices`);
  const raw = isRecord(body) && Array.isArray(body.notices) ? body.notices : undefined;
  if (raw === undefined) throw new Error("The server answered something that is not a release notice list");
  const notices = raw.map(releaseNoticeOf);
  if (notices.some((notice) => notice === undefined)) throw new Error("The server answered something that is not a release notice list");
  return notices as ReleaseNotice[];
}

/** One party's signature record, as the signing provider keeps it: envelope, document hash and the stored authority statement. */
export interface SignatureRecordView {
  readonly id: string;
  readonly party: string;
  readonly version: number;
  readonly documentHash: string;
  readonly authorityStatement: string;
  readonly status: string;
  readonly signedAtMs: number | null;
}

const signatureRecordOf = (value: unknown): SignatureRecordView | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.id !== "string" ||
    typeof value.party !== "string" ||
    typeof value.version !== "number" ||
    typeof value.documentHash !== "string" ||
    typeof value.authorityStatement !== "string" ||
    typeof value.status !== "string" ||
    (value.signedAtMs !== null && typeof value.signedAtMs !== "number")
  ) {
    return undefined;
  }
  return {
    id: value.id,
    party: value.party,
    version: value.version,
    documentHash: value.documentHash,
    authorityStatement: value.authorityStatement,
    status: value.status,
    signedAtMs: value.signedAtMs,
  };
};

/** The signed settlement agreement either party can download once the dispute settles: same text for both parties. */
export interface SettlementAgreementView {
  readonly disputeId: string;
  readonly version: number;
  readonly closedOn: number;
  readonly rulesVersion: number;
  readonly text: string;
  readonly hash: string;
  readonly certificate?: ExecutionCertificate;
}

const settlementAgreementOf = (value: unknown): SettlementAgreementView | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.disputeId !== "string" ||
    typeof value.version !== "number" ||
    typeof value.closedOn !== "number" ||
    typeof value.rulesVersion !== "number" ||
    typeof value.text !== "string" ||
    typeof value.hash !== "string"
  ) {
    return undefined;
  }
  return {
    disputeId: value.disputeId,
    version: value.version,
    closedOn: value.closedOn,
    rulesVersion: value.rulesVersion,
    text: value.text,
    hash: value.hash,
    ...(isRecord(value.certificate) ? { certificate: value.certificate as unknown as ExecutionCertificate } : {}),
  };
};

/** What signing back answers: the state it led to, this party's signature record, and the agreement when this signature settled the dispute. */
export interface SigningResult {
  readonly state: Dispute;
  readonly signature: SignatureRecordView;
  readonly agreement: SettlementAgreementView | null;
}

/** Signs the delivered proposal version as the signed-in party, stating their authority; the statement is stored with the signature. */
export async function signProposal(
  id: string,
  details?: { readonly signerName?: string; readonly signerTitle?: string; readonly signerEmail?: string },
): Promise<SigningResult> {
  const body = await call(`/api/disputes/${id}/sign`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      authority: true,
      ...(details?.signerName !== undefined ? { signerName: details.signerName } : {}),
      ...(details?.signerTitle !== undefined ? { signerTitle: details.signerTitle } : {}),
      ...(details?.signerEmail !== undefined ? { signerEmail: details.signerEmail } : {}),
    }),
  });
  const signature = signatureRecordOf((body as { signature?: unknown } | null)?.signature);
  if (signature === undefined) throw new Error("The server answered something that is not a signature record");
  const rawAgreement = (body as { agreement?: unknown } | null)?.agreement;
  const agreement = rawAgreement === undefined || rawAgreement === null ? null : settlementAgreementOf(rawAgreement);
  if (rawAgreement !== undefined && rawAgreement !== null && agreement === undefined) {
    throw new Error("The server answered something that is not a settlement agreement");
  }
  return { state: stateOf(body), signature, agreement: agreement ?? null };
}

/** One company check's answer, as the registry boundary returned it: pass or fail, how to fix a failure, and which company was checked. */
export interface CompanyCheckView {
  readonly party: "Claimant" | "Respondent";
  readonly status: "passed" | "failed" | "unresolved";
  readonly passed: boolean;
  readonly reason: string;
  readonly fixMessage: string;
  readonly companyName: string;
}

/** What a company check back answers: the state it recorded, and the check's result. */
export interface CompanyCheckResult {
  readonly state: Dispute;
  readonly verification: CompanyCheckView;
}

const companyCheckOf = (value: unknown): CompanyCheckView | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    (value.party !== "Claimant" && value.party !== "Respondent") ||
    (value.status !== "passed" && value.status !== "failed" && value.status !== "unresolved") ||
    typeof value.passed !== "boolean" ||
    typeof value.reason !== "string" ||
    typeof value.fixMessage !== "string"
  ) {
    return undefined;
  }
  return { party: value.party, status: value.status, passed: value.passed, reason: value.reason, fixMessage: value.fixMessage, companyName: typeof value.companyName === "string" ? value.companyName : "" };
};

/** Runs the platform's company check: a party on their own company (setting or correcting their company's legal name with it when given), the assigned Mode D arbitrator on either party's; the result is recorded in the audit log either way. */
export async function runCompanyCheck(id: string, party: "Claimant" | "Respondent", companyName?: string): Promise<CompanyCheckResult> {
  const body = await call(`/api/disputes/${id}/company-verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(companyName === undefined || companyName.trim() === "" ? { party } : { party, companyName: companyName.trim() }),
  });
  const verification = companyCheckOf((body as { verification?: unknown } | null)?.verification);
  if (verification === undefined) throw new Error("The server answered something that is not a company check result");
  return { state: stateOf(body), verification };
}

/** The signed settlement agreement for this dispute, as either party downloads it once settled. */
export async function loadSettlementAgreement(id: string): Promise<SettlementAgreementView> {
  const body = await call(`/api/disputes/${id}/settlement-agreement`);
  const agreement = settlementAgreementOf((body as { agreement?: unknown } | null)?.agreement);
  if (agreement === undefined) throw new Error("The server answered something that is not a settlement agreement");
  return agreement;
}

/** The signed Mode D award either party can read once the named arbitrator adopted it: same text for both parties. */
export interface AwardView {
  readonly disputeId: string;
  readonly version: number;
  readonly closedOn: number;
  readonly rulesVersion: number;
  readonly arbitratorName: string;
  readonly arbitratorEmail: string;
  readonly neutralId: number;
  readonly seat: string;
  readonly respondentAbsent: boolean;
  readonly outsideMaterial: readonly string[];
  readonly text: string;
  readonly hash: string;
}

const awardOf = (value: unknown): AwardView | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.disputeId !== "string" ||
    typeof value.version !== "number" ||
    typeof value.closedOn !== "number" ||
    typeof value.rulesVersion !== "number" ||
    typeof value.arbitratorName !== "string" ||
    typeof value.arbitratorEmail !== "string" ||
    typeof value.neutralId !== "number" ||
    typeof value.seat !== "string" ||
    typeof value.text !== "string" ||
    typeof value.hash !== "string"
  ) {
    return undefined;
  }
  return {
    disputeId: value.disputeId,
    version: value.version,
    closedOn: value.closedOn,
    rulesVersion: value.rulesVersion,
    arbitratorName: value.arbitratorName,
    arbitratorEmail: value.arbitratorEmail,
    neutralId: value.neutralId,
    seat: value.seat,
    respondentAbsent: value.respondentAbsent === true,
    outsideMaterial: Array.isArray(value.outsideMaterial) ? (value.outsideMaterial.filter((item) => typeof item === "string") as string[]) : [],
    text: value.text,
    hash: value.hash,
  };
};

/** The signed award for this dispute, as either party reads it once the arbitrator adopted it. */
export async function loadAward(id: string): Promise<AwardView> {
  const body = await call(`/api/disputes/${id}/award`);
  const award = awardOf((body as { award?: unknown } | null)?.award);
  if (award === undefined) throw new Error("The server answered something that is not an award");
  return award;
}

/** A Mode D award step's answer: the state it led to, and the signed award where adoption completed it. */
export interface AwardActionResult {
  readonly state: Dispute;
  readonly award: AwardView | null;
}

const awardActionOf = (body: unknown): AwardActionResult => {
  const rawAward = (body as { award?: unknown } | null)?.award;
  const award = rawAward === undefined || rawAward === null ? null : awardOf(rawAward);
  if (rawAward !== undefined && rawAward !== null && award === undefined) throw new Error("The server answered something that is not an award");
  return { state: stateOf(body), award: award ?? null };
};

const awardStep = async (id: string, action: string): Promise<AwardActionResult> =>
  awardActionOf(await call(`/api/disputes/${id}/award/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));

/** Discloses AI-generated material from outside the record to the parties, as the assigned arbitrator, before relying on it. */
export async function discloseOutsideMaterial(id: string): Promise<AwardActionResult> {
  return awardStep(id, "disclose-outside-material");
}

/** Confirms, as the assigned arbitrator in a California case, that they decide personally (SB 574). */
export async function confirmPersonalDecision(id: string): Promise<AwardActionResult> {
  return awardStep(id, "confirm-personal-decision");
}

/** Records the arbitrator's verification decision where a company check is unresolved, as the assigned arbitrator. */
export async function decideVerification(id: string): Promise<AwardActionResult> {
  return awardStep(id, "decide-verification");
}

/** Adopts the AI-drafted award as the arbitrator's own reasoned award and signs it, as the assigned arbitrator. */
export async function adoptAward(id: string): Promise<AwardActionResult> {
  return awardStep(id, "adopt");
}

/** The arbitrator's outside-material disclosure for this award version, as a party reads it before adoption. */
export interface AwardDisclosureView {
  readonly version: number;
  readonly items: readonly string[];
  readonly arbitratorEmail: string;
  readonly disclosedAtMs: number;
}

/** The disclosure record for this dispute's current award version, or null where none stands yet. */
export async function loadAwardDisclosure(id: string): Promise<AwardDisclosureView | null> {
  const body = await call(`/api/disputes/${id}/award-disclosure`);
  const raw = (body as { disclosure?: unknown } | null)?.disclosure;
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw) || typeof raw.version !== "number" || !Array.isArray(raw.items)) {
    throw new Error("The server answered something that is not an award disclosure");
  }
  return {
    version: raw.version,
    items: raw.items.filter((item): item is string => typeof item === "string"),
    arbitratorEmail: typeof raw.arbitratorEmail === "string" ? raw.arbitratorEmail : "",
    disclosedAtMs: typeof raw.disclosedAtMs === "number" ? raw.disclosedAtMs : 0,
  };
}

/** One neutral as a party sees them on the roster: pass/fail and disclosures only, never affiliations. */
export interface RosterNeutralView {
  readonly id: number;
  readonly name: string;
  readonly kind: string;
  readonly licence: string;
  readonly jurisdiction: string;
  readonly conflict: string;
  readonly eligible: boolean;
  readonly struck: boolean;
  readonly disclosuresShownToYou: boolean;
  readonly disclosuresShownToBoth: boolean;
  readonly disclosureText: string | null;
}

/** One dispute's roster selection as a party sees it. */
export interface RosterView {
  readonly neutrals: readonly RosterNeutralView[];
  readonly chosen: number;
  readonly how: string;
  readonly claimantChoice: number;
  readonly respondentChoice: number;
  readonly struck: readonly number[];
  readonly strikesDone: readonly string[];
  readonly assigned: { readonly id: number; readonly name: string; readonly kind: string; readonly how: string } | null;
}

const rosterNeutralOf = (value: unknown): RosterNeutralView | undefined => {
  if (!isRecord(value) || typeof value.id !== "number" || typeof value.name !== "string") return undefined;
  return {
    id: value.id,
    name: value.name,
    kind: typeof value.kind === "string" ? value.kind : "",
    licence: typeof value.licence === "string" ? value.licence : "",
    jurisdiction: typeof value.jurisdiction === "string" ? value.jurisdiction : "",
    conflict: typeof value.conflict === "string" ? value.conflict : "not-checked",
    eligible: value.eligible === true,
    struck: value.struck === true,
    disclosuresShownToYou: value.disclosuresShownToYou === true,
    disclosuresShownToBoth: value.disclosuresShownToBoth === true,
    disclosureText: typeof value.disclosureText === "string" ? value.disclosureText : null,
  };
};

/** Reads one roster action answer into the party view and the dispute state it carries. */
export interface RosterActionResult {
  readonly roster: RosterView | undefined;
  readonly state: Dispute | undefined;
}

const rosterActionOf = (body: unknown): RosterActionResult => {
  const rosterRaw = isRecord(body) && isRecord(body.roster) ? body.roster : undefined;
  const selection = rosterRaw !== undefined && isRecord(rosterRaw.selection) ? rosterRaw.selection : isRecord(body) && isRecord(body.selection) ? body.selection : undefined;
  const neutralsRaw = rosterRaw !== undefined && Array.isArray(rosterRaw.neutrals) ? rosterRaw.neutrals.map(rosterNeutralOf) : undefined;
  const fromRoster = rosterRaw !== undefined && selection !== undefined && neutralsRaw !== undefined && !neutralsRaw.some((item) => item === undefined);
  let roster: RosterView | undefined;
  if (fromRoster) {
    const assignedRaw = isRecord(rosterRaw.assigned) ? rosterRaw.assigned : undefined;
    roster = {
      neutrals: neutralsRaw as RosterNeutralView[],
      chosen: typeof selection.chosen === "number" ? selection.chosen : -1,
      how: typeof selection.how === "string" ? selection.how : "NotYet",
      claimantChoice: typeof selection.claimantChoice === "number" ? selection.claimantChoice : -1,
      respondentChoice: typeof selection.respondentChoice === "number" ? selection.respondentChoice : -1,
      struck: Array.isArray(selection.struck) ? (selection.struck.filter((item) => typeof item === "number") as number[]) : [],
      strikesDone: Array.isArray(selection.strikesDone) ? (selection.strikesDone.filter((item) => typeof item === "string") as string[]) : [],
      assigned:
        assignedRaw !== undefined && typeof assignedRaw.id === "number"
          ? {
              id: assignedRaw.id,
              name: typeof assignedRaw.name === "string" ? assignedRaw.name : "",
              kind: typeof assignedRaw.kind === "string" ? assignedRaw.kind : "",
              how: typeof assignedRaw.how === "string" ? assignedRaw.how : "",
            }
          : null,
    };
  }
  return { roster, state: isRecord(body) && isRecord(body.state) ? stateOf(body) : undefined };
};

const rosterPost = async (id: string, suffix: string, bodyValue: unknown): Promise<RosterActionResult> =>
  rosterActionOf(
    await call(`/api/disputes/${id}/roster/${suffix}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(bodyValue),
    }),
  );

/** This dispute's roster selection, as the signed-in party sees it. */
export async function loadRoster(id: string): Promise<RosterView | undefined> {
  const body = await call(`/api/disputes/${id}/roster`);
  return rosterActionOf(body).roster;
}

/** Records that this party was shown one neutral's disclosures; the disclosure counts as shown to both only once both parties view it. */
export async function viewDisclosures(id: string, neutral: number): Promise<RosterActionResult> {
  return rosterPost(id, "disclose-view", { neutral });
}

/** Chooses a neutral jointly with the other party: assignment happens only when both parties choose the same eligible neutral. */
export async function chooseNeutral(id: string, neutral: number): Promise<RosterActionResult> {
  return rosterPost(id, "choose", { neutral });
}

/** Strikes a neutral from this dispute; a struck neutral is never assigned. */
export async function strikeNeutral(id: string, neutral: number): Promise<RosterActionResult> {
  return rosterPost(id, "strike", { neutral });
}

/** Finishes this party's strikes; assignment after strikes needs both parties to finish. */
export async function finishStrikes(id: string): Promise<RosterActionResult> {
  return rosterPost(id, "finish-strikes", {});
}

/** The local operator-dev profile check for one neutral (localhost only; production admin authentication is blocked on the owner). */
export async function checkRosterProfile(id: string, neutral: number): Promise<RosterActionResult> {
  const body = await call(`/api/disputes/${id}/roster/check-profile`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-acting-as": "Operator" },
    body: JSON.stringify({ neutral }),
  });
  return rosterActionOf(body);
}

/** Runs the platform's local conflict check for one neutral against both parties' filing names and related entities (localhost dev step). */
export async function runRosterConflictCheck(id: string, neutral: number): Promise<RosterActionResult> {
  const body = await call(`/api/disputes/${id}/roster/conflict-check`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-acting-as": "Platform" },
    body: JSON.stringify({ neutral }),
  });
  return rosterActionOf(body);
}

/** Platform assignment with no strikes begun: the first eligible neutral, or the named one where given (localhost dev step). */
export async function assignRosterByPlatform(id: string, neutral?: number): Promise<RosterActionResult> {
  const body = await call(`/api/disputes/${id}/roster/assign-by-platform`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-acting-as": "Platform" },
    body: JSON.stringify(neutral === undefined ? {} : { neutral }),
  });
  return rosterActionOf(body);
}

/** Platform assignment after both parties finished striking: an eligible neutral neither struck, or the named one where given (localhost dev step). */
export async function assignRosterAfterStrikes(id: string, neutral?: number): Promise<RosterActionResult> {
  const body = await call(`/api/disputes/${id}/roster/assign-after-strikes`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-acting-as": "Platform" },
    body: JSON.stringify(neutral === undefined ? {} : { neutral }),
  });
  return rosterActionOf(body);
}

/** The cost-penalty seal as a party sees it: the public salted hash, the two timestamping authorities, recorded anchors and release asks. Never the sealed proposal or its salt. */
export interface SealedRecordView {
  readonly exists: boolean;
  readonly released: boolean;
  readonly releaseReason: string | undefined;
  readonly hashHex: string;
  readonly tsaAuthorities: readonly string[];
  readonly tokenGenTimesMs: readonly number[];
  readonly devFakeTsa: boolean;
  readonly anchors: readonly { readonly chain: string; readonly party: string; readonly tx: string; readonly hash: string }[];
  readonly unsealAsks: readonly string[];
  readonly proposalBytes: string | undefined;
}

const sealedViewOf = (value: unknown): SealedRecordView | undefined => {
  if (!isRecord(value) || typeof value.exists !== "boolean" || typeof value.hashHex !== "string") return undefined;
  const anchorsRaw = Array.isArray(value.anchors) ? value.anchors : [];
  const anchors = anchorsRaw
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => ({
      chain: typeof item.chain === "string" ? item.chain : "",
      party: typeof item.party === "string" ? item.party : "",
      tx: typeof item.tx === "string" ? item.tx : "",
      hash: typeof item.hash === "string" ? item.hash : "",
    }));
  return {
    exists: value.exists,
    released: value.released === true,
    releaseReason: typeof value.releaseReason === "string" ? value.releaseReason : undefined,
    hashHex: value.hashHex,
    tsaAuthorities: Array.isArray(value.tsaAuthorities) ? (value.tsaAuthorities.filter((item) => typeof item === "string") as string[]) : [],
    tokenGenTimesMs: Array.isArray(value.tokenGenTimesMs)
      ? (value.tokenGenTimesMs.filter((item) => typeof item === "number") as number[])
      : [],
    devFakeTsa: value.devFakeTsa === true,
    anchors,
    unsealAsks: Array.isArray(value.unsealAsks) ? (value.unsealAsks.filter((item) => typeof item === "string") as string[]) : [],
    proposalBytes: typeof value.proposalBytes === "string" ? value.proposalBytes : undefined,
  };
};

const sealedBodyOf = (body: unknown): SealedRecordView | undefined =>
  isRecord(body) ? sealedViewOf(body.sealed) : undefined;

/** This dispute's sealed-record view, as the signed-in party: the salted hash is public, the sealed proposal is not in it. */
export async function loadSealedRecord(id: string): Promise<SealedRecordView> {
  const view = sealedBodyOf(await call(`/api/disputes/${id}/sealed-record`));
  if (view === undefined) throw new Error("The server answered something that is not a sealed record");
  return view;
}

/** One built anchor transaction as the server built it for this party's own wallet to sign: the salted hash and nothing else. */
export interface AnchorBuildView {
  readonly tx: unknown;
  readonly walletRoutes: readonly string[];
  readonly suggestion: string;
}

/** Builds this party's anchor transaction on one chain, naming the wallet address it will be sent from (stored server-side for the signer check at record time): the platform builds it, the party signs and pays in its own wallet, and the platform pays nothing. */
export async function buildChainAnchor(id: string, chain: "Ethereum" | "Solana", fromAddress?: string): Promise<AnchorBuildView> {
  const body = await call(`/api/disputes/${id}/sealed-record/anchor-build`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      fromAddress === undefined || fromAddress === ""
        ? { chain }
        : chain === "Ethereum"
          ? { chain, ethereumFromAddress: fromAddress }
          : { chain, solanaFromPubkey: fromAddress },
    ),
  });
  if (!isRecord(body) || body.tx === undefined) throw new Error("The server answered something that is not a built anchor transaction");
  return {
    tx: body.tx,
    walletRoutes: Array.isArray(body.walletRoutes) ? (body.walletRoutes.filter((item) => typeof item === "string") as string[]) : [],
    suggestion: typeof body.suggestion === "string" ? body.suggestion : "",
  };
}

/** The dev fake wallet's answer: a fake transaction id, the way the fake payment checkout confirms a test payment. No real transaction is signed or sent. */
export async function fakeWalletAnchor(id: string, chain: "Ethereum" | "Solana", ethereumFromAddress?: string): Promise<string> {
  const body = await call(`/api/disputes/${id}/sealed-record/fake-wallet`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ethereumFromAddress === undefined ? { chain } : { chain, ethereumFromAddress }),
  });
  if (!isRecord(body) || typeof body.txId !== "string") throw new Error("The server answered something that is not a fake wallet transaction");
  return body.txId;
}

/** Records one party's anchor transaction id, naming the wallet address it was built for: the server records it only once its own read-only query shows it finalized, carrying exactly the seal hash, and sent by that wallet. */
export async function recordChainAnchor(id: string, chain: "Ethereum" | "Solana", txId: string, signer?: string): Promise<SealedRecordView> {
  const view = sealedBodyOf(
    await call(`/api/disputes/${id}/sealed-record/anchor-record`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(signer === undefined || signer === "" ? { chain, txId } : { chain, txId, signer }),
    }),
  );
  if (view === undefined) throw new Error("The server answered something that is not a sealed record");
  return view;
}

/** What an unseal ask answers: the seal view after the ask, and the released proposal bytes where both parties' asks released it. */
export interface AskUnsealResult {
  readonly sealed: SealedRecordView;
  readonly releasedProposalBytes: string | undefined;
}

/** Asks, as the signed-in party, to release the sealed record: it is released only once both parties have asked (or a tribunal orders it after the merits). */
export async function askToUnseal(id: string): Promise<AskUnsealResult> {
  const body = await call(`/api/disputes/${id}/sealed-record/ask-unseal`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  const sealed = sealedBodyOf(body);
  if (sealed === undefined) throw new Error("The server answered something that is not a sealed record");
  return { sealed, releasedProposalBytes: isRecord(body) && typeof body.releasedProposalBytes === "string" ? body.releasedProposalBytes : undefined };
}

/** The demo run kept for this dispute, if one was started; a dispute with no run answers undefined. */
export async function loadDemoRun(id: string): Promise<DemoRun | undefined> {
  const response = await fetch(`/api/disputes/${id}/demo-run`);
  const body: unknown = await response.json();
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error((body as { error?: string } | null)?.error ?? `HTTP ${response.status}`);
  return isRecord(body) && body.run == null ? undefined : runOf(body);
}
