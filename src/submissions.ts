// spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"; spec/submissions.md, "An advocate sees the shared record, plus its own party's confidential material only when arguing deal terms"; spec/submissions.md, "Story: The merits number rests on the shared record alone"; spec/submissions.md, "Story: Private limits"; spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"; spec/submissions.md, "A party withdraws its own submission only while the record is still open"
// Real party submissions at the outside-world boundary: tier 1 and tier 2 documents and arguments stored encrypted
// per dispute, tier 3 private limits stored encrypted and readable only by this dispute's own code for the signal,
// a content-free submission audit log scoped per viewer, and model inputs built only from the generated definitions.
import {
  advocateInput,
  canWithdrawSubmission,
  declassifyProposalSignal,
  meritsInput,
  viewOf,
  withdrawnDocs,
  type Actor,
  type AdvocateInput,
  type Doc,
  type MeritsInput,
  type Purpose,
  type SecretLimit,
  type Signal,
} from "../gen/submissions.ts";
import { base64ToBytes, extractText, textBytes, type DocumentView, type EncryptedDocumentStore } from "./documents.ts";
import type { DemoEvidence } from "./demo.ts";
import { buildAdvocatePrompt, buildNeutralPrompt, type AdvocateOutput } from "./model.ts";
import { PRIVILEGE_WARNING_TEXT } from "./uploads.ts";

export type Party = Extract<Actor, "Claimant" | "Respondent">;

export type SubmissionTier = "Tier1Shared" | "Tier2Confidential" | "Tier3PrivateLimit";
export type SubmissionKind = "document" | "argument" | "private-limit";

export const PERMITTED_DERIVED_OUTPUTS = [
  {
    id: "deal-terms-shaped-by-tier-2",
    label: "Deal terms shaped by tier 2 (confidential to the neutral)",
    visibleTo: "both parties",
  },
  {
    id: "limits-signal-within-both-limits",
    label: "Limits signal: whether the proposal falls within both private limits (boolean only, no amount)",
    visibleTo: "both parties",
  },
] as const;

export type PermittedDerivedOutput = (typeof PERMITTED_DERIVED_OUTPUTS)[number];

const AUDIT_KEY = "submissionAudit";

/** One submission as a named viewer may see it: no tier 3 amount for anyone, and no other party's tier 2 or tier 3 at all. */
export interface SubmissionView {
  readonly id: number;
  readonly owner: Party;
  readonly tier: SubmissionTier;
  readonly kind: SubmissionKind;
  readonly title?: string;
  readonly text?: string;
  readonly translation?: string;
  readonly extraction?: "extracted" | "unavailable";
  readonly language?: string;
  readonly given?: boolean;
}

/** One content-free submission audit entry: tier and owner only, never a title, text, hash or amount. */
export interface SubmissionAuditEntry {
  readonly seq: number;
  readonly submissionId: number;
  readonly owner: Party;
  readonly tier: SubmissionTier;
  readonly kind: SubmissionKind;
  readonly withdrawn?: boolean;
}

/** What one party tells the platform: a tier 1 or tier 2 document or argument, or a tier 3 private limit amount. */
export interface SubmissionInput {
  readonly tier: SubmissionTier;
  readonly kind: SubmissionKind;
  readonly title?: string;
  readonly text?: string;
  readonly contentBase64?: string;
  readonly language?: string;
  readonly amount?: number;
  readonly privilegeWarningSeen: boolean;
  readonly owner?: Party;
}

export type SubmissionVerdict =
  | { readonly ok: true; readonly view: SubmissionView; readonly entry: SubmissionAuditEntry }
  | { readonly ok: false; readonly reason: "privilege-warning-not-seen" | "owner-mismatch" | "invalid"; readonly message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const tierOf = (raw: unknown): SubmissionTier | undefined => {
  if (raw === "Tier1Shared" || raw === "Shared" || raw === "tier1" || raw === "Tier1") return "Tier1Shared";
  if (raw === "Tier2Confidential" || raw === "Confidential" || raw === "tier2" || raw === "Tier2") return "Tier2Confidential";
  if (raw === "Tier3PrivateLimit" || raw === "PrivateLimit" || raw === "tier3" || raw === "Tier3") return "Tier3PrivateLimit";
  return undefined;
};

/** Reads one submission at the boundary: tier 3 takes an amount and no document, tiers 1 and 2 take a document or an argument. */
export function parseSubmissionInput(raw: unknown): { ok: true; input: SubmissionInput } | { ok: false; message: string } {
  if (!isRecord(raw)) return { ok: false, message: "The submission was not readable. Nothing was stored." };
  const tier = tierOf(raw.tier);
  if (tier === undefined) return { ok: false, message: "Choose a visibility level: shared record, confidential to the neutral, or private settlement limit. Nothing was stored." };
  const owner = raw.owner === "Claimant" || raw.owner === "Respondent" ? (raw.owner as Party) : undefined;
  if (raw.owner !== undefined && owner === undefined) return { ok: false, message: "The submission names no party. Nothing was stored." };
  const privilegeWarningSeen = raw.privilegeWarningSeen === true;
  const language = typeof raw.language === "string" && raw.language.trim() !== "" ? raw.language.trim().slice(0, 100) : undefined;
  if (tier === "Tier3PrivateLimit") {
    if (raw.kind !== undefined && raw.kind !== "private-limit" && raw.kind !== "PrivateLimit") {
      return { ok: false, message: "A private settlement limit takes an amount only, not a document. Nothing was stored." };
    }
    if (typeof raw.text === "string" || typeof raw.contentBase64 === "string") {
      return { ok: false, message: "A private settlement limit takes only the limit amount, no document text. Nothing was stored." };
    }
    if (raw.amount !== undefined && (typeof raw.amount !== "number" || !Number.isSafeInteger(raw.amount) || (raw.amount as number) < 0)) {
      return { ok: false, message: "Enter the private limit amount as a whole number of dollars, or leave it out for no limit. Nothing was stored." };
    }
    return {
      ok: true,
      input: {
        tier,
        kind: "private-limit",
        amount: typeof raw.amount === "number" ? raw.amount : undefined,
        privilegeWarningSeen,
        owner,
        language,
      },
    };
  }
  const kind: SubmissionKind = raw.kind === "argument" ? "argument" : raw.kind === "document" || raw.kind === undefined ? "document" : "private-limit";
  if (kind === "private-limit") return { ok: false, message: "A private limit must use the private settlement limit option; shared and confidential submissions take a document or an argument. Nothing was stored." };
  const hasText = typeof raw.text === "string" && raw.text !== "";
  const hasBytes = typeof raw.contentBase64 === "string" && raw.contentBase64 !== "";
  if (!hasText && !hasBytes) return { ok: false, message: "Each shared or confidential submission needs its text or file content. Nothing was stored." };
  const title =
    typeof raw.title === "string" && raw.title.trim() !== ""
      ? raw.title.trim().slice(0, 300)
      : kind === "argument"
        ? "Argument"
        : "Uploaded document";
  return {
    ok: true,
    input: {
      tier,
      kind,
      title,
      text: hasText ? (raw.text as string) : undefined,
      contentBase64: hasBytes ? (raw.contentBase64 as string) : undefined,
      language,
      privilegeWarningSeen,
      owner,
    },
  };
}

/** The dispute's tier 1 and tier 2 documents as the spec's Doc record: tier 3 is not a document and has no Doc path. */
export function docsOf(documents: readonly DocumentView[]): Doc[] {
  return documents.map((doc) => ({ id: doc.id, owner: doc.owner, tier: doc.tier }));
}

function evidenceOf(doc: DocumentView): DemoEvidence {
  return {
    id: doc.id,
    owner: doc.owner,
    tier: doc.tier,
    title: doc.title,
    text:
      doc.extraction === "extracted"
        ? doc.translation === undefined
          ? doc.extractedText
          : `${doc.extractedText}\n[AI translation: ${doc.translation}]`
        : "(text could not be extracted from this scanned or unreadable document)",
  };
}

const documentViewOf = (doc: DocumentView): SubmissionView => ({
  id: doc.id,
  owner: doc.owner as Party,
  tier: doc.tier === "Shared" ? "Tier1Shared" : "Tier2Confidential",
  kind: doc.submissionKind ?? "document",
  title: doc.title,
  text: doc.extractedText,
  ...(doc.translation === undefined ? {} : { translation: doc.translation }),
  extraction: doc.extraction,
  language: doc.language,
});

/** The submissions `viewer` may see, built by the generated view: a party sees the shared record and its own tier 2, plus only its own tier 3 existence; the neutral sees tiers 1 and 2 and no tier 3 entry. */
export function viewSubmissionsFor(
  documents: readonly DocumentView[],
  limits: readonly { readonly owner: Party; readonly given: boolean; readonly id?: number }[],
  viewer: Actor,
): SubmissionView[] {
  const byId = new Map(documents.map((doc) => [doc.id, doc] as const));
  const views: SubmissionView[] = viewOf(docsOf(documents), viewer).flatMap((doc) => {
    const found = byId.get(doc.id);
    return found === undefined || (found.owner !== "Claimant" && found.owner !== "Respondent") ? [] : [documentViewOf(found)];
  });
  for (const limit of limits) {
    if ((viewer === "Claimant" || viewer === "Respondent") && limit.owner === viewer) {
      views.push({ id: limit.id ?? 0, owner: limit.owner, tier: "Tier3PrivateLimit", kind: "private-limit", given: limit.given });
    }
  }
  return views;
}

/** The submission audit entries `viewer` may read: tier 1 for everyone in the dispute, tier 2 only for its owner party or the neutral, tier 3 only for its owner party. */
export function scopedSubmissionLogFor(entries: readonly SubmissionAuditEntry[], viewer: Actor): SubmissionAuditEntry[] {
  return entries.filter((entry) => {
    if (entry.tier === "Tier1Shared") return viewer === "Claimant" || viewer === "Respondent" || viewer === "Neutral";
    if (entry.tier === "Tier2Confidential") return viewer === "Neutral" || entry.owner === viewer;
    return entry.owner === viewer;
  });
}

/** Every submission audit entry in this dispute's store, kept encrypted under the dispute's audit-log key, for the platform's own internal record; entries hold no content. */
export async function submissionAuditEntries(store: EncryptedDocumentStore): Promise<SubmissionAuditEntry[]> {
  const raw = await store.auditLogText(AUDIT_KEY);
  return raw === undefined ? [] : (JSON.parse(raw) as SubmissionAuditEntry[]);
}

const appendAuditEntry = async (
  store: EncryptedDocumentStore,
  entry: { readonly submissionId?: number; readonly owner: Party; readonly tier: SubmissionTier; readonly kind: SubmissionKind; readonly withdrawn?: boolean },
): Promise<SubmissionAuditEntry> => {
  const entries = await submissionAuditEntries(store);
  const full: SubmissionAuditEntry = { seq: entries.length + 1, submissionId: entry.submissionId ?? entries.length + 1, ...entry };
  await store.saveAuditLogText(AUDIT_KEY, JSON.stringify([...entries, full]));
  return full;
};

/** A private limit in the secret type the generated signal reads: the amount never leaves this dispute's code except through that signal's boolean. */
export function secretLimitOf(limit: { readonly given: boolean; readonly amount: number }): SecretLimit {
  return limit as unknown as SecretLimit;
}

/** The one permitted tier 3 output: whether a proposal merits number falls within both private limits, and nothing about either amount. */
export function proposalSignalFor(
  claimantFloor: { readonly given: boolean; readonly amount: number },
  respondentCeiling: { readonly given: boolean; readonly amount: number },
  proposal: number,
): Signal {
  return declassifyProposalSignal(secretLimitOf(claimantFloor), secretLimitOf(respondentCeiling), proposal);
}

/** Takes one verified party's submission into this dispute's encrypted store: the privilege warning must have been seen, the owner is the acting party, and a tier 3 amount is stored for code alone. */
export async function submitSubmission(
  store: EncryptedDocumentStore,
  actor: Party,
  input: SubmissionInput,
): Promise<SubmissionVerdict> {
  if (input.owner !== undefined && input.owner !== actor) {
    return { ok: false, reason: "owner-mismatch", message: "You can submit only as your own party in this dispute. Nothing was stored." };
  }
  if (!input.privilegeWarningSeen) {
    return {
      ok: false,
      reason: "privilege-warning-not-seen",
      message: `Read the privilege warning first: ${PRIVILEGE_WARNING_TEXT} Nothing was stored.`,
    };
  }
  if (input.tier === "Tier3PrivateLimit") {
    const given = input.amount !== undefined;
    await store.setPrivateLimit(actor, { given, amount: given ? (input.amount as number) : 0 });
    const entry = await appendAuditEntry(store, { owner: actor, tier: input.tier, kind: input.kind });
    return { ok: true, view: { id: entry.seq, owner: actor, tier: input.tier, kind: input.kind, given }, entry };
  }
  let bytes: Uint8Array;
  try {
    bytes = input.text !== undefined ? textBytes(input.text) : base64ToBytes(input.contentBase64 as string);
  } catch {
    return { ok: false, reason: "invalid", message: "The submission's file content was not readable. Nothing was stored." };
  }
  const title = input.title ?? (input.kind === "argument" ? "Argument" : "Uploaded document");
  const extraction = await extractText(bytes, title);
  const [stored] = await store.addSubmissionDocuments([
    {
      title,
      owner: actor,
      tier: input.tier === "Tier1Shared" ? "Shared" : "Confidential",
      language: input.language ?? "en",
      bytes,
      extractedText: extraction.text,
      extraction: extraction.extracted ? "extracted" : "unavailable",
      submissionKind: input.kind as "document" | "argument",
    },
  ]);
  if (stored === undefined) return { ok: false, reason: "invalid", message: "The submission could not be stored. Nothing was stored." };
  const entry = await appendAuditEntry(store, { submissionId: stored.id, owner: actor, tier: input.tier, kind: input.kind });
  return { ok: true, view: documentViewOf(stored), entry };
}

export type WithdrawVerdict =
  | { readonly ok: true; readonly view: SubmissionView; readonly entry: SubmissionAuditEntry }
  | { readonly ok: false; readonly reason: "not-open" | "run-in-flight" | "not-found" | "already-cited"; readonly message: string };

// spec/submissions.md, "A party withdraws its own submission only while the record is still open"
/** Withdraws one of the acting party's own tier 1 or tier 2 documents while submissions are open, no run is under way over the record, and no proposal cites or quotes it, by the generated guard, recording a withdrawn entry in the submission log: another party's document is answered as not found, so its existence and tier are never confirmed. */
export async function withdrawSubmission(
  store: EncryptedDocumentStore,
  actor: Party,
  id: number,
  opts: { readonly submissionsOpen: boolean; readonly citedIds: readonly number[]; readonly runInFlight?: boolean },
): Promise<WithdrawVerdict> {
  if (!opts.submissionsOpen) {
    return { ok: false, reason: "not-open", message: "Submissions are open for a filed dispute before it closes; withdrawal is no longer allowed. Nothing was withdrawn." };
  }
  const drafting = opts.runInFlight === true;
  if (drafting) {
    return { ok: false, reason: "run-in-flight", message: "A round is under way over this record, so withdrawing a submission could change material already in use. Withdrawal is allowed again once the round has drafted. Nothing was withdrawn." };
  }
  const documents = await store.listDocuments();
  const withdrawal = {
    docs: docsOf(documents),
    id,
    by: actor,
    open: opts.submissionsOpen,
    drafting,
    citedOrQuoted: [...opts.citedIds],
  };
  if (!canWithdrawSubmission(withdrawal)) {
    const found = documents.find((doc) => doc.id === id);
    if (found === undefined || found.owner !== actor) {
      return { ok: false, reason: "not-found", message: "There is no such submission of yours in this dispute. Nothing was withdrawn." };
    }
    return { ok: false, reason: "already-cited", message: "This document is cited or quoted by a proposal version, so it stays on the record while that version stands. Nothing was withdrawn." };
  }
  if (withdrawnDocs(withdrawal).some((doc) => doc.id === id)) {
    return { ok: false, reason: "already-cited", message: "This document is cited or quoted by a proposal version, so it stays on the record while that version stands. Nothing was withdrawn." };
  }
  const removed = await store.removeDocument(id);
  if (removed === undefined) {
    return { ok: false, reason: "not-found", message: "There is no such submission of yours in this dispute. Nothing was withdrawn." };
  }
  const view = documentViewOf(removed);
  const entry = await appendAuditEntry(store, { submissionId: removed.id, owner: actor, tier: view.tier, kind: view.kind, withdrawn: true });
  return { ok: true, view, entry };
}

/** One advocate's request built by the generated builder from tier 1 and, for deal terms only, this side's own tier 2: no tier 3 parameter exists on this path. */
export function advocateRequest(documents: readonly DocumentView[], side: Actor, purpose: Purpose): { input: AdvocateInput; evidence: DemoEvidence[]; prompt: string } {
  const input = advocateInput(docsOf(documents), side, purpose);
  const allowed = new Set([...input.record, ...input.confidential].map((doc) => doc.id));
  const evidence = documents.filter((doc) => allowed.has(doc.id)).map(evidenceOf);
  return { input, evidence, prompt: buildAdvocatePrompt(input, evidence) };
}

/** The neutral merits request built by the generated builder from the shared record alone: neither side's tier 2 nor any tier 3 reaches it. */
export function meritsRequest(
  documents: readonly DocumentView[],
  claimantCase: AdvocateOutput,
  respondentCase: AdvocateOutput,
): { input: MeritsInput; evidence: DemoEvidence[]; prompt: string } {
  const input = meritsInput(docsOf(documents));
  const allowed = new Set(input.record.map((doc) => doc.id));
  const evidence = documents.filter((doc) => allowed.has(doc.id)).map(evidenceOf);
  return { input, evidence, prompt: buildNeutralPrompt(input, claimantCase, respondentCase, evidence) };
}

/** What a viewer is served for a dispute: their scoped submissions and log, the permitted derived outputs, and the limits signal for a proposal where one exists. */
export interface ScopedSubmissionsPayload {
  readonly submissions: SubmissionView[];
  readonly submissionLog: SubmissionAuditEntry[];
  readonly limitsSignal: Signal | null;
  readonly permittedDerivedOutputs: readonly PermittedDerivedOutput[];
  readonly privilegeWarning: string;
}

/** Builds one viewer's scoped payload inside this dispute: the other party's tier 2 and tier 3 never enter it, and no tier 3 amount ever leaves. */
export async function scopedPayload(
  store: EncryptedDocumentStore,
  viewer: Actor,
  proposalMerits: number | null,
): Promise<ScopedSubmissionsPayload> {
  const documents = await store.listDocuments();
  const entries = await submissionAuditEntries(store);
  const limits: { owner: Party; given: boolean; id?: number }[] = [];
  for (const owner of ["Claimant", "Respondent"] as const) {
    const limit = await store.privateLimitOf(owner);
    if (limit !== undefined) {
      const latest = [...entries].reverse().find((entry) => entry.tier === "Tier3PrivateLimit" && entry.owner === owner);
      limits.push({ owner, given: limit.given, id: latest?.seq ?? 0 });
    }
  }
  const both = await store.privateLimits();
  return {
    submissions: viewSubmissionsFor(documents, limits, viewer),
    submissionLog: scopedSubmissionLogFor(entries, viewer),
    limitsSignal: proposalMerits === null ? null : proposalSignalFor(both.claimant, both.respondent, proposalMerits),
    permittedDerivedOutputs: PERMITTED_DERIVED_OUTPUTS,
    privilegeWarning: PRIVILEGE_WARNING_TEXT,
  };
}
