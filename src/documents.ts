// spec/records.md, "Story: Delete documents after a dispute closes"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"; spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "Real material ends a demo upload"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"; spec/records.md, "Story: Seal the rejected proposal for a later tribunal"; spec/providers.md, "Story: Switch a provider on for customer data"
// Document storage and text extraction at the outside-world boundary: each dispute's documents and the records it keeps for 7 years sit in that dispute's own durable-object storage, encrypted at rest with a per-dispute AES-GCM key that is itself kept only wrapped (AES-KW) under the platform document KEK in that storage under its own key, and the records machine's clock deletes a demo upload within 7 days (or at once when real material arrives in its store, which ends the demo clock before any real material is stored) and a closed dispute's documents 90 days after close (unless both parties asked to keep them), its named records after 7 years, logging only what was deleted and the day. The dispute's audit logs (the records machine's state here, the dispute machine's state through the encrypted store below, and the submission and API-token audit logs through `auditLogText`/`saveAuditLogText`) are kept encrypted under a separate audit-log key, likewise only wrapped under the platform KEK, that the 7-year deletion does not remove, so they remain readable after the named records go.
import { Effect } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import {
  DEMO_DAYS,
  DOCUMENT_DAYS,
  RECORD_DAYS,
  bothKeep,
  enabled as recordsEnabled,
  initial as recordsInitial,
  step as recordsStep,
  type Entry as RecordsEntry,
  type Event as RecordsEvent,
  type Records,
} from "../gen/records.ts";
import type { Actor, Tier } from "../gen/submissions.ts";

export const DAY_MS = 86_400_000;

/** The day number the records machine counts in: whole days since the epoch, from the moment handed in. */
export function epochDay(nowMs: number): number {
  return Math.floor(nowMs / DAY_MS);
}

/** UTF-8 bytes for a text. */
export function textBytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
}

/** Base64 for bytes, in chunks so a large file never overflows the argument limit. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

/** Bytes for base64 text. */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToLatin1(bytes: Uint8Array): string {
  let text = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return text;
}

function latin1ToBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
}

async function inflate(bytes: Uint8Array, format: "deflate" | "deflate-raw" | "gzip"): Promise<Uint8Array | undefined> {
  try {
    const stream = new Blob([bytes.slice().buffer]).stream().pipeThrough(new DecompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return undefined;
  }
}

/** What extraction made of one uploaded file: the text found, or none where the file carries no readable text (a scanned page, say). The file is stored either way. */
export interface Extraction {
  readonly text: string;
  readonly extracted: boolean;
}

function unescapePdfString(raw: string): string {
  return raw.replace(/\\(n|r|t|b|f|\((?:)|\)|\\)|\\([0-7]{1,3})|\\[\r\n]?/g, (_match, esc: string, octal: string | undefined) => {
    if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8) & 0xff);
    return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[esc] ?? esc;
  });
}

function pdfTextFrom(content: string): string {
  const blocks = [...content.matchAll(/BT([\s\S]*?)ET/g)].map((match) => match[1] ?? "");
  const regions = blocks.length > 0 ? blocks.join("\n") : content;
  const parts: string[] = [];
  for (const match of regions.matchAll(/\(((?:\\.|[^()\\])*)\)/g)) {
    parts.push(unescapePdfString(match[1] ?? ""));
  }
  for (const match of regions.matchAll(/<([0-9A-Fa-f\s]{16,})>/g)) {
    const hex = (match[1] ?? "").replace(/\s+/g, "");
    if (hex.length % 2 !== 0) continue;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const text = bytesToLatin1(bytes);
    if (/[ -~]{4,}/.test(text) && !text.includes("\u0000")) parts.push(text);
  }
  return parts.join(" ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

async function pdfExtraction(bytes: Uint8Array): Promise<string> {
  const whole = bytesToLatin1(bytes);
  const candidates = [whole];
  const marker = "stream";
  for (let i = 0; i + marker.length <= whole.length; i++) {
    if (!whole.startsWith(marker, i) || whole.startsWith("endstream", i)) continue;
    let start = i + marker.length;
    if (whole[start] === "\r") start++;
    if (whole[start] === "\n") start++;
    const end = whole.indexOf("endstream", start);
    if (end < 0) break;
    let stop = end;
    if (whole[stop - 1] === "\n") stop--;
    if (whole[stop - 1] === "\r") stop--;
    const inflated = await inflate(bytes.subarray(start, stop), "deflate");
    if (inflated !== undefined) candidates.push(bytesToLatin1(inflated));
    i = end + "endstream".length - 1;
  }
  return candidates.map(pdfTextFrom).sort((a, b) => b.length - a.length)[0] ?? "";
}

function zipEntries(bytes: Uint8Array): { name: string; offset: number; length: number; method: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const entries: { name: string; offset: number; length: number; method: number }[] = [];
  for (let n = 0; n < count && cursor + 46 <= bytes.length; n++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const length = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    if (localOffset + 30 > bytes.length) break;
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    entries.push({ name, offset: localOffset + 30 + localNameLength + localExtraLength, length, method });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function docxExtraction(bytes: Uint8Array): Promise<string> {
  const entry = zipEntries(bytes).find((item) => item.name === "word/document.xml");
  if (entry === undefined) return "";
  const raw = bytes.subarray(entry.offset, entry.offset + entry.length);
  const data = entry.method === 8 ? await inflate(raw, "deflate-raw") : entry.method === 0 ? raw : undefined;
  if (data === undefined) return "";
  const xml = new TextDecoder().decode(data)
    .replace(/<\/w:p\s*>/g, "\n")
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
  return xml.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function htmlText(text: string): string {
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

const TEXT_EXTENSIONS = new Set(["txt", "md", "csv", "json", "log", "html", "htm"]);

/**
 * The readable text of one uploaded file, best effort: plain-text formats directly, a text-bearing PDF from its
 * content streams (uncompressed or flate), a DOCX from its document.xml. A scanned or unreadable file extracts
 * nothing and says so; storing the file never depends on this.
 */
export async function extractText(bytes: Uint8Array, name: string): Promise<Extraction> {
  try {
    const lower = name.toLowerCase();
    const extension = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
    const head = bytesToLatin1(bytes.subarray(0, 5));
    let text = "";
    if (head.startsWith("%PDF-") || extension === "pdf") text = await pdfExtraction(bytes);
    else if (extension === "docx") text = await docxExtraction(bytes);
    else if (TEXT_EXTENSIONS.has(extension) || extension === "") {
      const decoded = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(bytes);
      if (!decoded.includes("\u0000")) text = extension === "html" || extension === "htm" ? htmlText(decoded) : decoded.trim();
    }
    return text.length > 0 ? { text, extracted: true } : { text: "", extracted: false };
  } catch {
    return { text: "", extracted: false };
  }
}

/** The storage one dispute's documents live in, seen as plain key-value puts and gets of strings. */
export interface StorageAdapter {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  keysWithPrefix(prefix: string): Promise<string[]>;
}

/** A plain in-memory adapter, for local runs and tests: one dispute's storage, nothing shared between disputes. */
export function memoryAdapter(): StorageAdapter {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key),
    put: async (key, value) => {
      values.set(key, value);
    },
    delete: async (key) => {
      values.delete(key);
    },
    keysWithPrefix: async (prefix) => [...values.keys()].filter((key) => key.startsWith(prefix)),
  };
}

interface SyncKv {
  get(key: string): string | undefined;
  put(key: string, value: string): void;
  delete(key: string): void;
  list(options: { prefix: string }): Iterable<[string, string]>;
}

const kvAdapters = new WeakMap<SyncKv, StorageAdapter>();

/** A durable object's synchronous key-value storage as the adapter above, so one dispute's encrypted documents live in its own object. One adapter stands for one underlying storage: every caller wrapping the same storage shares the same adapter object, whatever store instance it builds. */
export function kvAdapter(kv: SyncKv): StorageAdapter {
  const cached = kvAdapters.get(kv);
  if (cached !== undefined) return cached;
  const adapter: StorageAdapter = {
    get: async (key) => kv.get(key),
    put: async (key, value) => {
      kv.put(key, value);
    },
    delete: async (key) => {
      kv.delete(key);
    },
    keysWithPrefix: async (prefix) => [...kv.list({ prefix } as { prefix: string })].map(([key]) => key),
  };
  kvAdapters.set(kv, adapter);
  return adapter;
}

const recordsQueues = new WeakMap<object, Promise<void>>();
const keyQueues = new WeakMap<object, Promise<void>>();

/** Runs `task` behind every other task queued on the same storage in `queues`, so concurrent read-modify-writes there cannot interleave. Keyed on the storage adapter, so separate store instances over one storage still queue behind each other. */
function queuedOn<T>(queues: WeakMap<object, Promise<void>>, adapter: object, task: () => Promise<T>): Promise<T> {
  const prior = queues.get(adapter) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(adapter, prior.then(() => current, () => current));
  return prior
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      release();
    });
}

/** Runs `task` behind every other queued records task for the same storage, so concurrent read-modify-writes of the records state cannot interleave: each task reads the state the previous one saved. */
function queuedByAdapter<T>(adapter: object, task: () => Promise<T>): Promise<T> {
  return queuedOn(recordsQueues, adapter, task);
}

/**
 * Runs `task` behind every other key load for the same storage, on a queue separate from the records queue, so a
 * key load's write-backs (rotation rewrap, legacy migration, generation) and the retention sweep's deletion of
 * the wrapped document key serialize against each other and a read cannot resurrect a just-deleted key. Loaders
 * never wait on the records queue, so a queued records task awaiting a load a reader started cannot deadlock
 * against it; the one lock order is records queue, then key queue.
 */
function queuedKeyLoad<T>(adapter: object, task: () => Promise<T>): Promise<T> {
  return queuedOn(keyQueues, adapter, task);
}

/** One document to store: its bytes and the text already extracted and translated for it at the boundary. */
export interface DocumentToStore {
  readonly title: string;
  readonly owner: Actor;
  readonly tier: Tier;
  readonly language: string;
  readonly bytes: Uint8Array;
  readonly extractedText: string;
  readonly extraction: "extracted" | "unavailable";
  readonly translation?: string;
  readonly submissionKind?: "document" | "argument";
}

/** A stored document as its own dispute may read it back: the extracted original text, its translation where there is one, and which of the two is authoritative. */
export interface DocumentView {
  readonly id: number;
  readonly title: string;
  readonly owner: Actor;
  readonly tier: Tier;
  readonly language: string;
  readonly extractedText: string;
  readonly extraction: "extracted" | "unavailable";
  readonly translation?: string;
  readonly authoritativeText: "original";
  readonly submissionKind?: "document" | "argument";
}

interface StoredPayload extends Omit<DocumentToStore, "bytes"> {
  readonly id: number;
  readonly bytesBase64: string;
}

interface DocumentIndex {
  readonly nextId: number;
  readonly amount: number;
  readonly uploadedAtMs: number;
  readonly ids: number[];
}

/**
 * The record keys and key prefixes kept for 7 years under this dispute's encryption key, never as plaintext:
 * the final proposal (live and delivered bytes), the documents it quoted, its review record and award
 * disclosure, the company checks and names, the fake-chain anchor answers, and the signature envelopes,
 * award signatures, legacy anchor-signer keys and release notices. The worker names these same keys for
 * the DeleteRecords effect, so what is encrypted is exactly what that effect deletes.
 */
export const ENCRYPTED_RECORD_KEYS = ["liveProposal", "deliveredProposal", "proposalQuotedDocIds", "reviewRecord", "awardDisclosure", "companyChecks", "fakeChainAnchors"] as const;
export const ENCRYPTED_RECORD_PREFIXES = ["esignEnvelope:", "awardSignature:", "companyName:", "anchorSigner:", "releaseNotice:"] as const;

const isEncryptedRecordKey = (key: string): boolean =>
  (ENCRYPTED_RECORD_KEYS as readonly string[]).includes(key) || ENCRYPTED_RECORD_PREFIXES.some((prefix) => key.startsWith(prefix));

const KEY_STORAGE_KEY = "encryptionKey";
const AUDIT_KEY_STORAGE_KEY = "auditLogKey";
const REAL_CONTRACT_KEY = "realContract";
const REAL_SUBMISSIONS_KEY = "realSubmissions";
const INDEX_STORAGE_KEY = "documentIndex";
const RECORDS_STORAGE_KEY = "records";
const SEALED_RECORD_KEY = "sealedRecord";
const documentKey = (id: number) => `document:${id}`;
const privateLimitKey = (owner: Actor) => `privateLimit:${owner}`;

/**
 * The platform key-encryption keys (KEKs) that wrap every per-dispute document key and audit-log key: the
 * current version wraps new keys and rewraps older ones on access, and each earlier version stays accepted for
 * unwrapping until its wrapped keys have been rewrapped under the current version. A version is `v<n>`, from the
 * worker secret `DOCUMENT_KEK_V<n>_SECRET` holding 32 random bytes, base64 (as `openssl rand -base64 32` prints).
 */
export interface DocumentKekConfig {
  readonly currentVersion: string;
  readonly secrets: Readonly<Record<string, string>>;
}

/**
 * DEV-ONLY document KEK (base64 of the SHA-256 of the labelled string
 * "ai-settlement DEV-ONLY document KEK v1 - local development and tests only, never production"): the known
 * wrapping key of local dev and test stages and of direct in-process use, never of a production stage, whose
 * config must carry a real `DOCUMENT_KEK_V<n>_SECRET` (see `documentKekConfigFromEnv`).
 */
const DEV_DOCUMENT_KEK_BASE64 = "gdiyN4RKXnBf67f56073NuouYOMYVLRiFb9aB0BQIv4=";

const devDocumentKekConfig: DocumentKekConfig = { currentVersion: "dev", secrets: { dev: DEV_DOCUMENT_KEK_BASE64 } };

const DOCUMENT_KEK_ENV_NAME = /^DOCUMENT_KEK_V(\d+)_SECRET$/;

/** Whether a stage must carry a real document KEK secret and never falls back to the dev KEK. The dev KEK is an allowlist, not a deny list: only an explicit local dev or test stage (`dev_<user>_<worktree>` / `test_<user>_<worktree>`, the names resolveStage gives them) may take it, so production, staging, a deployed preview, and any other or unnamed stage fail closed. */
export function documentKekStageRequiresSecret(stage: string | undefined): boolean {
  return !(stage !== undefined && (stage.startsWith("dev_") || stage.startsWith("test_")));
}

/**
 * The document KEK config of a worker `env` at `stage`, from its `DOCUMENT_KEK_V<n>_SECRET` secrets: the highest
 * version present is current and wraps new keys, the rest stay accepted for unwrapping. With no such secret a
 * dev or test stage takes the labelled dev KEK above, and a production-like stage refuses (throws) rather than
 * ever falling back to it, so a deployment without its KEK secret starts no document operation.
 */
export function documentKekConfigFromEnv(stage: string | undefined, env: Readonly<Record<string, unknown>>): DocumentKekConfig {
  const secrets: Record<string, string> = {};
  let current = -1;
  let currentVersion = "";
  for (const [name, value] of Object.entries(env)) {
    const match = DOCUMENT_KEK_ENV_NAME.exec(name);
    if (match === null || match[1] !== String(Number(match[1])) || typeof value !== "string" || value.trim() === "") continue;
    const number = Number(match[1]);
    const version = `v${number}`;
    secrets[version] = value.trim();
    if (number > current) {
      current = number;
      currentVersion = version;
    }
  }
  if (currentVersion !== "") return { currentVersion, secrets };
  if (documentKekStageRequiresSecret(stage)) {
    throw new Error(`the document KEK secret is missing for stage ${stage ?? "(unnamed)"}: set DOCUMENT_KEK_V1_SECRET (the current DOCUMENT_KEK_V<n>_SECRET, 32 random bytes in base64) as a worker secret; refusing to store or read any document`);
  }
  return devDocumentKekConfig;
}

/** The 32 raw bytes of one base64 KEK secret, accepting the standard and the URL-safe alphabets and surrounding whitespace a pasted secret may carry. */
function documentKekBytes(material: string): Uint8Array<ArrayBuffer> {
  const cleaned = material.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  try {
    return base64ToBytes(padded);
  } catch {
    throw new Error("the document KEK secret is not valid base64 key material");
  }
}

/** A per-dispute key at rest: the AES-GCM key itself, wrapped (AES-KW) under one version of the platform KEK, which the record names. */
interface WrappedKeyRecord {
  readonly v: 1;
  readonly kek: string;
  readonly wrapped: string;
}

function parseWrappedKeyRecord(raw: string): WrappedKeyRecord | undefined {
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; kek?: unknown; wrapped?: unknown } | null;
    if (parsed !== null && typeof parsed === "object" && parsed.v === 1 && typeof parsed.kek === "string" && typeof parsed.wrapped === "string") {
      return { v: 1, kek: parsed.kek, wrapped: parsed.wrapped };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isLegacyExportedJwk(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { kty?: unknown; k?: unknown } | null;
    return parsed !== null && typeof parsed === "object" && parsed.kty === "oct" && typeof parsed.k === "string";
  } catch {
    return false;
  }
}

/**
 * One dispute's encrypted document store (spec/records.md, "Records are kept for 7 years"). Every document and the
 * index are AES-GCM ciphertext under a per-dispute key generated here; that key, and the separate audit-log key
 * below, stand in this dispute's storage only wrapped (AES-KW) under the platform KEK (`DocumentKekConfig`), never
 * as plain exported key material, apart from the ciphertext; nothing is readable at rest, and another dispute's
 * key cannot read it. A key is loaded non-extractable once unwrapped. A wrapped key made by an earlier KEK version
 * is unwrapped with that version and rewrapped under the current one on access; a legacy plain JWK written before
 * wrapping existed is imported, wrapped and overwritten on first access, so no unwrapped copy stands persisted.
 * The records machine's clock state is kept beside it encrypted under the separate audit-log key (see
 * `auditLogText`), and its DeleteDocuments effect removes the documents, the index and the (wrapped) document key.
 */
export class EncryptedDocumentStore {
  private keyPromise: Promise<CryptoKey | undefined> | undefined;
  private auditKeyPromise: Promise<CryptoKey | undefined> | undefined;
  private readonly kekPromises = new Map<string, Promise<CryptoKey>>();
  /** The one storage this store reads and writes; two stores over one adapter are one dispute's store, and queue behind each other on it. */
  readonly adapter: StorageAdapter;
  private readonly kekConfig: DocumentKekConfig;

  constructor(adapter: StorageAdapter, kekConfig?: DocumentKekConfig) {
    this.adapter = adapter;
    this.kekConfig = kekConfig ?? devDocumentKekConfig;
  }

  private async kekKey(version: string): Promise<CryptoKey> {
    const cached = this.kekPromises.get(version);
    if (cached !== undefined) return cached;
    const promise = (async (): Promise<CryptoKey> => {
      const material = this.kekConfig.secrets[version];
      if (material === undefined) throw new Error(`no document KEK is configured for version ${version}; the wrapped key cannot be read`);
      const bytes = documentKekBytes(material);
      if (bytes.byteLength !== 32) throw new Error("the document KEK secret must be 32 bytes (256 bits), as generated by openssl rand -base64 32");
      return crypto.subtle.importKey("raw", bytes, { name: "AES-KW" }, false, ["wrapKey", "unwrapKey"]) as Promise<CryptoKey>;
    })();
    this.kekPromises.set(version, promise);
    promise.catch(() => {
      if (this.kekPromises.get(version) === promise) this.kekPromises.delete(version);
    });
    return promise;
  }

  private async wrapDocumentKey(extractableKey: CryptoKey): Promise<WrappedKeyRecord> {
    const kek = await this.kekKey(this.kekConfig.currentVersion);
    const wrapped = await crypto.subtle.wrapKey("raw", extractableKey, kek, "AES-KW");
    return { v: 1, kek: this.kekConfig.currentVersion, wrapped: bytesToBase64(new Uint8Array(wrapped)) };
  }

  private async unwrapDocumentKey(record: WrappedKeyRecord, extractable: boolean): Promise<CryptoKey> {
    const kek = await this.kekKey(record.kek);
    return crypto.subtle.unwrapKey("raw", base64ToBytes(record.wrapped), kek, "AES-KW", { name: "AES-GCM", length: 256 }, extractable, ["encrypt", "decrypt"]) as Promise<CryptoKey>;
  }

  private async loadKey(storageKey: string, create: boolean): Promise<CryptoKey | undefined> {
    return queuedKeyLoad(this.adapter, () => this.loadKeyLocked(storageKey, create));
  }

  private async deleteWrappedKey(): Promise<void> {
    await queuedKeyLoad(this.adapter, async () => {
      await this.adapter.delete(KEY_STORAGE_KEY);
      this.keyPromise = undefined;
    });
  }

  private async loadKeyLocked(storageKey: string, create: boolean): Promise<CryptoKey | undefined> {
    const stored = await this.adapter.get(storageKey);
    if (stored === undefined) {
      if (!create) return undefined;
      const made = (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])) as CryptoKey;
      const record = await this.wrapDocumentKey(made);
      await this.adapter.put(storageKey, JSON.stringify(record));
      return this.unwrapDocumentKey(record, false);
    }
    const record = parseWrappedKeyRecord(stored);
    if (record !== undefined) {
      const loaded = await this.unwrapDocumentKey(record, false);
      if (record.kek !== this.kekConfig.currentVersion) {
        const extractableCopy = await this.unwrapDocumentKey(record, true);
        const rewrapped = await this.wrapDocumentKey(extractableCopy);
        await this.adapter.put(storageKey, JSON.stringify(rewrapped));
      }
      return loaded;
    }
    if (!isLegacyExportedJwk(stored)) throw new Error("the stored key is neither a wrapped key nor a legacy exported key; refusing to read it");
    const imported = (await crypto.subtle.importKey("jwk", JSON.parse(stored) as JsonWebKey, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])) as CryptoKey;
    const wrappedRecord = await this.wrapDocumentKey(imported);
    await this.adapter.put(storageKey, JSON.stringify(wrappedRecord));
    return this.unwrapDocumentKey(wrappedRecord, false);
  }

  private async key(create: boolean): Promise<CryptoKey | undefined> {
    this.keyPromise ??= this.loadKey(KEY_STORAGE_KEY, create);
    try {
      const made = await this.keyPromise;
      if (made === undefined) this.keyPromise = undefined;
      return made;
    } catch (cause) {
      this.keyPromise = undefined;
      throw cause;
    }
  }

  private async auditKey(create: boolean): Promise<CryptoKey | undefined> {
    this.auditKeyPromise ??= this.loadKey(AUDIT_KEY_STORAGE_KEY, create);
    try {
      const made = await this.auditKeyPromise;
      if (made === undefined) this.auditKeyPromise = undefined;
      return made;
    } catch (cause) {
      this.auditKeyPromise = undefined;
      throw cause;
    }
  }

  private async encryptAuditBytes(bytes: Uint8Array): Promise<string> {
    const key = await this.auditKey(true);
    if (key === undefined) throw new Error("the audit log key is missing");
    const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes as BufferSource);
    return JSON.stringify({ iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(data)) });
  }

  private async decryptAuditBytes(raw: string): Promise<Uint8Array | undefined> {
    let envelope = false;
    try {
      const parsed = JSON.parse(raw) as { iv?: unknown; data?: unknown } | null;
      envelope = parsed !== null && typeof parsed === "object" && typeof parsed.iv === "string" && typeof parsed.data === "string";
    } catch {
      envelope = false;
    }
    if (!envelope) return undefined;
    const key = await this.auditKey(false);
    if (key === undefined) return undefined;
    try {
      const parsed = JSON.parse(raw) as { iv: string; data: string };
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(parsed.iv) }, key, base64ToBytes(parsed.data));
      return new Uint8Array(plain);
    } catch {
      return undefined;
    }
  }

  /**
   * The audit-log text stored at `key`: decrypted under this dispute's audit-log key where it was stored
   * encrypted, so the raw storage holds only ciphertext. A legacy plaintext value written before the logs
   * were encrypted is read as-is and rewritten encrypted on this read (migration on read).
   */
  async auditLogText(key: string): Promise<string | undefined> {
    const raw = await this.adapter.get(key);
    if (raw === undefined) return undefined;
    const plain = await this.decryptAuditBytes(raw);
    if (plain !== undefined) return new TextDecoder().decode(plain);
    try {
      await this.saveAuditLogText(key, raw);
    } catch {
      return raw;
    }
    return raw;
  }

  /** Stores audit-log `text` at `key` encrypted under this dispute's audit-log key: the raw storage holds only the AES-GCM envelope. */
  async saveAuditLogText(key: string, text: string): Promise<void> {
    await this.adapter.put(key, await this.encryptAuditBytes(textBytes(text)));
  }

  private async encryptJson(value: unknown): Promise<string> {
    const key = await this.key(true);
    if (key === undefined) throw new Error("the document key is missing");
    const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, textBytes(JSON.stringify(value)));
    return JSON.stringify({ iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(data)) });
  }

  /** The value encrypted under `raw` in this dispute's storage, decrypted with this dispute's key; another dispute's ciphertext does not decrypt here. */
  async decryptJson<T>(raw: string): Promise<T> {
    const key = await this.key(false);
    if (key === undefined) throw new Error("the document key is missing");
    const parsed = JSON.parse(raw) as { iv: string; data: string };
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(parsed.iv) }, key, base64ToBytes(parsed.data));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  }

  /** Stores `text` encrypted under this dispute's key at `key`: the raw storage holds only the AES-GCM envelope, never the text. */
  async putEncryptedText(key: string, text: string): Promise<void> {
    await this.adapter.put(key, await this.encryptJson(text));
  }

  /**
   * The text stored encrypted at `key`, decrypted for this dispute only. A legacy plaintext value written
   * before these records were encrypted is read as-is and rewritten encrypted on this read (migration on
   * read), where this dispute's key already stands; ciphertext that does not decrypt here reads as absent.
   */
  async encryptedText(key: string): Promise<string | undefined> {
    const raw = await this.adapter.get(key);
    if (raw === undefined) return undefined;
    let envelope = false;
    try {
      const parsed = JSON.parse(raw) as { iv?: unknown; data?: unknown } | null;
      envelope = parsed !== null && typeof parsed === "object" && typeof parsed.iv === "string" && typeof parsed.data === "string";
    } catch {
      envelope = false;
    }
    if (envelope) {
      try {
        return await this.decryptJson<string>(raw);
      } catch {
        return undefined;
      }
    }
    if ((await this.key(false)) !== undefined) {
      try {
        await this.putEncryptedText(key, raw);
      } catch {
        return raw;
      }
    }
    return raw;
  }

  /** This dispute's storage as the plain adapter its record writers use, except that every 7-year record key and prefix above is encrypted on the way in and decrypted on the way out, with the legacy plaintext migration of `encryptedText`. Other keys pass through unchanged. */
  encryptedAdapter(): StorageAdapter {
    const base = this.adapter;
    return {
      get: async (key) => (isEncryptedRecordKey(key) ? this.encryptedText(key) : base.get(key)),
      put: async (key, value) => (isEncryptedRecordKey(key) ? this.putEncryptedText(key, value) : base.put(key, value)),
      delete: async (key) => base.delete(key),
      keysWithPrefix: async (prefix) => base.keysWithPrefix(prefix),
    };
  }

  private async records(): Promise<Records> {
    const raw = await this.auditLogText(RECORDS_STORAGE_KEY);
    if (raw === undefined) return recordsInitial;
    const parsed = JSON.parse(raw) as Records;
    if (parsed.anchorSigners !== undefined) return parsed;
    const anchorSigners: Records["anchorSigners"] = [];
    for (const party of ["Claimant", "Respondent"] as const) {
      for (const chain of ["Ethereum", "Solana"] as const) {
        const legacy = await this.encryptedText(`anchorSigner:${party}:${chain}`);
        if (legacy !== undefined && legacy !== "") {
          anchorSigners.push({ party, chain, signer: chain === "Ethereum" ? legacy.toLowerCase() : legacy });
        }
      }
    }
    return { ...parsed, anchorSigners };
  }

  private async saveRecords(records: Records): Promise<void> {
    await this.saveAuditLogText(RECORDS_STORAGE_KEY, JSON.stringify(records));
  }

  /** This dispute's records-machine state, as the seal boundary in src/sealed.ts reads and applies it. */
  async recordsState(): Promise<Records> {
    return this.records();
  }

  /**
   * Applies one records-machine event as `by` where the generated guard allows it, saving the resulting state;
   * where it does not, the state is returned unchanged and nothing is saved. This is the one path the seal
   * steps (close, seal, recordAnchor, askToUnseal, unseal) take through the records machine.
   */
  async applyRecordsEvent(event: RecordsEvent, by: Actor): Promise<Records> {
    return queuedByAdapter(this.adapter, () => this.applyRecordsEventLocked(event, by));
  }

  /** `applyRecordsEvent` without the queue, for a caller already holding the queue for this storage. */
  private async applyRecordsEventLocked(event: RecordsEvent, by: Actor): Promise<Records> {
    const records = await this.records();
    if (!recordsEnabled(records, event, by)) return records;
    const next = recordsStep(records, event, by).state;
    await this.saveRecords(next);
    return next;
  }

  /**
   * Records this dispute's close on the records machine, counting retention from the close day in the dispute
   * machine's own day domain (`closedOn`, as the seal boundary records it): once only, where the guard allows.
   */
  async recordClose(day: number, accepted: boolean, costPenalty: boolean): Promise<Records> {
    return this.applyRecordsEvent({ type: "close", day, accepted, costPenalty }, "Platform");
  }

  /** Records one party's ask to keep the documents past 90 days; the documents stay only once both parties have asked. */
  async askToKeepDocuments(party: Actor): Promise<Records> {
    return this.applyRecordsEvent({ type: "askToKeep" }, party);
  }

  /** This dispute's retention standing: what is still held, when each deletion falls due, who asked to keep, and the content-free deletion log. */
  async retentionView(): Promise<{
    readonly started: boolean;
    readonly demo: boolean;
    readonly closed: boolean;
    readonly since: number;
    readonly today: number;
    readonly documentsDueDay: number | undefined;
    readonly recordsDueDay: number | undefined;
    readonly docsHeld: boolean;
    readonly recordsHeld: boolean;
    readonly keepAsks: readonly Actor[];
    readonly bothPartiesAsked: boolean;
    readonly deletionLog: RecordsEntry[];
  }> {
    const records = await this.records();
    return {
      started: records.started,
      demo: records.demo,
      closed: records.closed,
      since: records.since,
      today: records.today,
      documentsDueDay: records.started ? records.since + (records.demo ? DEMO_DAYS : DOCUMENT_DAYS) : undefined,
      recordsDueDay: records.closed ? records.since + RECORD_DAYS : undefined,
      docsHeld: records.docsHeld,
      recordsHeld: records.recordsHeld,
      keepAsks: [...records.keepAsks],
      bothPartiesAsked: bothKeep(records),
      deletionLog: records.log.filter((entry) => entry.tag === "Deleted"),
    };
  }

  /** Stores the sealed-record payload encrypted under this dispute's key, beside the records machine, never in its audit log. */
  async putSealedRecord(value: unknown): Promise<void> {
    await this.adapter.put(SEALED_RECORD_KEY, await this.encryptJson(value));
  }

  /** The sealed-record payload stored beside the seal, decrypted for this dispute only; undefined where none stands. */
  async sealedRecord<T>(): Promise<T | undefined> {
    const raw = await this.adapter.get(SEALED_RECORD_KEY);
    if (raw === undefined) return undefined;
    try {
      return await this.decryptJson<T>(raw);
    } catch {
      return undefined;
    }
  }

  /** Removes the sealed-record payload, for unwinding a seal attempt the records machine refused. */
  async deleteSealedRecord(): Promise<void> {
    await this.adapter.delete(SEALED_RECORD_KEY);
  }

  /** The content-free deletion log: what was deleted and the day, never any of the deleted content. */
  async deletionLog(): Promise<RecordsEntry[]> {
    return (await this.records()).log.filter((entry) => entry.tag === "Deleted");
  }

  /** When this demo upload comes due for deletion, in the moment handed in by the caller, for the host to schedule. */
  async expiresAtMs(): Promise<number | undefined> {
    const records = await this.records();
    return records.demo && records.started ? (records.since + DEMO_DAYS) * DAY_MS : undefined;
  }

  /**
   * Ends a standing demo upload before real material is stored in this store (spec/records.md, "Real material
   * ends a demo upload"): the demo documents standing in the store are deleted and removed from the index, then
   * the records machine's `clearDemo` ends the demo clock. No-op where no demo stands, so a real store is
   * untouched. Every path that stores real material (contract, submission, private limit) calls this first, so
   * real material and a demo clock never stand together and the demo clock can never delete real material.
   */
  private async clearStandingDemoLocked(): Promise<void> {
    const records = await this.records();
    if (!records.demo) return;
    const index = await this.index(false);
    if (index !== undefined && index.ids.length > 0) {
      for (const id of index.ids) await this.adapter.delete(documentKey(id));
      await this.adapter.put(INDEX_STORAGE_KEY, await this.encryptJson({ ...index, ids: [] }));
    }
    await this.applyRecordsEventLocked({ type: "clearDemo" }, "Platform");
  }

  /** Whether this store holds a real filing's contract, so no demo upload may share it. */
  async hasRealContract(): Promise<boolean> {
    return (await this.adapter.get(REAL_CONTRACT_KEY)) !== undefined;
  }

  /** Whether this store holds a real party submission or private limit, so no demo upload may share it. */
  async hasRealMaterial(): Promise<boolean> {
    return (await this.hasRealContract()) || (await this.adapter.get(REAL_SUBMISSIONS_KEY)) !== undefined;
  }

  /**
   * The records machine's clock, run to the day it is handed (the lazy sweep on access, and the durable-object
   * alarm): a demo upload counts epoch days from `nowMs`; a real closed dispute counts the dispute machine's own
   * `today`, handed in as `disputeToday`, the same day domain as the close day recorded from `closedOn`. A real
   * dispute that has not closed is never swept. Each effect deletes in this dispute's storage what it covers: the
   * DeleteDocuments effect removes every document, the index and the private limits (and, for a demo upload, the
   * encryption key with them, where no records stand); a closed dispute's records stay readable under the kept
   * key until the DeleteRecords effect after 7 years removes the sealed record, the key and the caller's named
   * record keys. A demo clock never deletes real material because real material never stands with a demo
   * clock: the first real material stored ends the demo upload and its clock (`clearStandingDemoLocked`), and a demo
   * upload is refused where real material already stands. The caller names the further keys standing in this
   * same storage that go with each effect — the AI working files with the documents, the final proposal and
   * signature records with the records. Neither audit log is deleted by DeleteRecords: both stay encrypted
   * under the separate audit-log key, which this sweep never deletes, and the named record keys are. The sweep's
   * read-modify-write of the records state queues behind concurrent records events on the same storage,
   * exactly as an applied event does.
   */
  async sweep(
    nowMs: number,
    disputeToday?: number,
    extra?: {
      readonly documentKeys?: readonly string[];
      readonly documentPrefixes?: readonly string[];
      readonly recordKeys?: readonly string[];
      readonly recordPrefixes?: readonly string[];
    },
  ): Promise<{ deleted: boolean; documentsDeleted: boolean; recordsDeleted: boolean; log: RecordsEntry[] }> {
    return queuedByAdapter(this.adapter, () => this.sweepLocked(nowMs, disputeToday, extra));
  }

  private async sweepLocked(
    nowMs: number,
    disputeToday?: number,
    extra?: {
      readonly documentKeys?: readonly string[];
      readonly documentPrefixes?: readonly string[];
      readonly recordKeys?: readonly string[];
      readonly recordPrefixes?: readonly string[];
    },
  ): Promise<{ deleted: boolean; documentsDeleted: boolean; recordsDeleted: boolean; log: RecordsEntry[] }> {
    const records = await this.records();
    const nothing = { deleted: false, documentsDeleted: false, recordsDeleted: false, log: records.log.filter((entry) => entry.tag === "Deleted") };
    const day = records.demo ? epochDay(nowMs) : (disputeToday ?? epochDay(nowMs));
    if (!records.started || day <= records.today || (!records.docsHeld && !records.recordsHeld)) return nothing;
    const event = { type: "clock", day } as const;
    if (!recordsEnabled(records, event, "Platform")) return nothing;
    const outcome = recordsStep(records, event, "Platform");
    await this.saveRecords(outcome.state);
    const documentsDeleted = outcome.out.includes("DeleteDocuments");
    const recordsDeleted = outcome.out.includes("DeleteRecords");
    if (documentsDeleted) {
      for (const key of await this.adapter.keysWithPrefix("document:")) await this.adapter.delete(key);
      for (const key of await this.adapter.keysWithPrefix("privateLimit:")) await this.adapter.delete(key);
      await this.adapter.delete(INDEX_STORAGE_KEY);
      for (const key of extra?.documentKeys ?? []) await this.adapter.delete(key);
      for (const prefix of extra?.documentPrefixes ?? []) {
        for (const key of await this.adapter.keysWithPrefix(prefix)) await this.adapter.delete(key);
      }
      if (recordsDeleted || records.demo) {
        await this.adapter.delete(SEALED_RECORD_KEY);
        await this.deleteWrappedKey();
      }
    }
    if (recordsDeleted) {
      await this.adapter.delete(SEALED_RECORD_KEY);
      await this.deleteWrappedKey();
      for (const key of extra?.recordKeys ?? []) await this.adapter.delete(key);
      for (const prefix of extra?.recordPrefixes ?? []) {
        for (const key of await this.adapter.keysWithPrefix(prefix)) await this.adapter.delete(key);
      }
    }
    return { deleted: documentsDeleted, documentsDeleted, recordsDeleted, log: outcome.state.log.filter((entry) => entry.tag === "Deleted") };
  }

  /** Whether the demo material in this store has already been deleted by the clock. */
  async isDeleted(): Promise<boolean> {
    const records = await this.records();
    return records.started && !records.docsHeld;
  }

  private async index(create: boolean): Promise<DocumentIndex | undefined> {
    const raw = await this.adapter.get(INDEX_STORAGE_KEY);
    if (raw === undefined) return create ? { nextId: 1, amount: 0, uploadedAtMs: 0, ids: [] } : undefined;
    return this.decryptJson<DocumentIndex>(raw);
  }

  /** Stores a real filing's contract encrypted under this dispute's key, without starting the demo retention clock: a real dispute's documents are held until it closes, and retention counts from the recorded close. */
  async addContractDocuments(items: readonly DocumentToStore[], amount: number): Promise<DocumentView[]> {
    return this.storeItems(items, amount, false, 0, REAL_CONTRACT_KEY);
  }

  /** Stores a real party's tier 1 or tier 2 submissions encrypted under this dispute's key, marking the store real so no demo sweep touches it; the recorded amount is kept. */
  async addSubmissionDocuments(items: readonly DocumentToStore[]): Promise<DocumentView[]> {
    const amount = (await this.index(false))?.amount ?? 0;
    return this.storeItems(items, amount, false, 0, REAL_SUBMISSIONS_KEY);
  }

  /** Stores one party's private limit encrypted under this dispute's key; only code in this dispute reads it back, for the signal. Real material: ends a standing demo upload first, in the same queued step as the limit and its real marker. */
  async setPrivateLimit(owner: Actor, limit: { readonly given: boolean; readonly amount: number }): Promise<void> {
    await queuedByAdapter(this.adapter, async () => {
      await this.clearStandingDemoLocked();
      await this.adapter.put(privateLimitKey(owner), await this.encryptJson({ owner, given: limit.given, amount: limit.amount }));
      await this.adapter.put(REAL_SUBMISSIONS_KEY, "1");
    });
  }

  /** One party's private limit as this dispute's code reads it, or undefined where none was given. */
  async privateLimitOf(owner: Actor): Promise<{ readonly given: boolean; readonly amount: number } | undefined> {
    const raw = await this.adapter.get(privateLimitKey(owner));
    if (raw === undefined) return undefined;
    const parsed = await this.decryptJson<{ owner: Actor; given: boolean; amount: number }>(raw);
    return { given: parsed.given, amount: parsed.amount };
  }

  /** Both parties' private limits as this dispute's code reads them: a missing limit is not given, with amount 0. */
  async privateLimits(): Promise<{ claimant: { given: boolean; amount: number }; respondent: { given: boolean; amount: number } }> {
    return {
      claimant: (await this.privateLimitOf("Claimant")) ?? { given: false, amount: 0 },
      respondent: (await this.privateLimitOf("Respondent")) ?? { given: false, amount: 0 },
    };
  }

  /** Stores `items` encrypted under this dispute's key, starting the demo retention clock at `nowMs`; the views read back are this dispute's alone. */
  async addDocuments(items: readonly DocumentToStore[], amount: number, nowMs: number): Promise<DocumentView[]> {
    return this.storeItems(items, amount, true, nowMs);
  }

  private async storeItems(items: readonly DocumentToStore[], amount: number, demo: boolean, nowMs = 0, realMarker?: string): Promise<DocumentView[]> {
    return queuedByAdapter(this.adapter, async () => {
      if (demo && (await this.hasRealMaterial())) throw new Error("this dispute holds real material (a real filing contract, submission or private limit), not a demo upload");
      if (!demo) await this.clearStandingDemoLocked();
      const records = await this.records();
      if (records.started && !records.docsHeld) throw new Error("the demo upload was deleted");
      if (demo && !records.started) {
        const day = epochDay(nowMs);
        const event = { type: "startDemo", day } as const;
        if (recordsEnabled(records, event, "Platform")) await this.saveRecords(recordsStep(records, event, "Platform").state);
      }
      const index = await this.index(true);
      if (index === undefined) throw new Error("the document index is missing");
      const views: DocumentView[] = [];
      let nextId = index.nextId;
      const ids = [...index.ids];
      for (const item of items) {
        const id = nextId++;
        const { bytes, ...rest } = item;
        const payload: StoredPayload = { ...rest, id, bytesBase64: bytesToBase64(bytes) };
        await this.adapter.put(documentKey(id), await this.encryptJson(payload));
        ids.push(id);
        views.push({
          id,
          title: item.title,
          owner: item.owner,
          tier: item.tier,
          language: item.language,
          extractedText: item.extractedText,
          extraction: item.extraction,
          translation: item.translation,
          authoritativeText: "original",
          submissionKind: item.submissionKind,
        });
      }
      const updated: DocumentIndex = {
        nextId,
        amount,
        uploadedAtMs: index.uploadedAtMs === 0 ? nowMs : index.uploadedAtMs,
        ids,
      };
      await this.adapter.put(INDEX_STORAGE_KEY, await this.encryptJson(updated));
      if (realMarker !== undefined) await this.adapter.put(realMarker, "1");
      return views;
    });
  }

  /** The amount in dispute recorded with this dispute's upload, where one was stored. */
  async amount(): Promise<number | undefined> {
    return (await this.index(false))?.amount;
  }

  /** Removes one stored document and its index entry, returning its view; undefined where no such document stands. */
  async removeDocument(id: number): Promise<DocumentView | undefined> {
    const index = await this.index(false);
    if (index === undefined || !index.ids.includes(id)) return undefined;
    const raw = await this.adapter.get(documentKey(id));
    if (raw === undefined) return undefined;
    const payload = await this.decryptJson<StoredPayload>(raw);
    await this.adapter.delete(documentKey(id));
    await this.adapter.put(INDEX_STORAGE_KEY, await this.encryptJson({ ...index, ids: index.ids.filter((existing) => existing !== id) }));
    return {
      id: payload.id,
      title: payload.title,
      owner: payload.owner,
      tier: payload.tier,
      language: payload.language,
      extractedText: payload.extractedText,
      extraction: payload.extraction,
      translation: payload.translation,
      authoritativeText: "original",
      submissionKind: payload.submissionKind,
    };
  }

  /** This dispute's documents, decrypted for this dispute only; an empty list where nothing is stored or the upload was deleted. */
  async listDocuments(): Promise<DocumentView[]> {
    const index = await this.index(false);
    if (index === undefined) return [];
    const views: DocumentView[] = [];
    for (const id of index.ids) {
      const raw = await this.adapter.get(documentKey(id));
      if (raw === undefined) continue;
      const payload = await this.decryptJson<StoredPayload>(raw);
      views.push({
        id: payload.id,
        title: payload.title,
        owner: payload.owner,
        tier: payload.tier,
        language: payload.language,
        extractedText: payload.extractedText,
        extraction: payload.extraction,
        translation: payload.translation,
        authoritativeText: "original",
        submissionKind: payload.submissionKind,
      });
    }
    return views;
  }
}

/**
 * The dispute machine's state held encrypted: an Effect KeyValueStore over this dispute's storage whose string
 * values (the dispute state, audit log included, under `stateKey`) are the AES-GCM envelopes of
 * `EncryptedDocumentStore.auditLogText`/`saveAuditLogText`, so the raw storage for the dispute state holds no
 * log content in plaintext. A legacy plaintext state is read as-is and rewritten encrypted on that read. The
 * audit-log key is separate from the document key and is never deleted with the 7-year records, so the dispute
 * state and its log remain readable after the named records and the document key are gone. Size, keys and
 * clear are scoped to `stateKey`, the one key this store wraps.
 */
export function encryptedDisputeStateStore(store: EncryptedDocumentStore, stateKey: string): KeyValueStore.KeyValueStore {
  const failure = (method: string, key: string | undefined) => (cause: unknown) =>
    key === undefined
      ? new KeyValueStore.KeyValueStoreError({ message: "the encrypted dispute state store failed", method, cause })
      : new KeyValueStore.KeyValueStoreError({ message: "the encrypted dispute state store failed", method, key, cause });
  return KeyValueStore.makeStringOnly({
    get: (key) => Effect.tryPromise({ try: () => store.auditLogText(key), catch: failure("get", key) }),
    set: (key, value) => Effect.tryPromise({ try: () => store.saveAuditLogText(key, value), catch: failure("set", key) }),
    remove: (key) => Effect.tryPromise({ try: () => store.adapter.delete(key), catch: failure("remove", key) }),
    clear: Effect.tryPromise({
      try: async () => {
        await store.adapter.delete(stateKey);
      },
      catch: failure("clear", undefined),
    }),
    size: Effect.tryPromise({
      try: async () => ((await store.adapter.get(stateKey)) === undefined ? 0 : 1),
      catch: failure("size", undefined),
    }),
    keys: Effect.tryPromise({
      try: async () => ((await store.adapter.get(stateKey)) === undefined ? [] : [stateKey]),
      catch: failure("keys", undefined),
    }),
  });
}
