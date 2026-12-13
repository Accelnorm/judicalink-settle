// spec/records.md, "Story: Seal the rejected proposal for a later tribunal"; spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"; spec/records.md, "Its hash is in the audit log"; spec/records.md, "The seal is timestamped by two independent authorities"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
// The cost-penalty seal at the outside-world boundary: salted SHA-256 over the final proposal, an RFC 3161
// timestamp request to two independent authorities carrying only that hash, optional on-chain anchoring the
// platform builds but a party signs in its own wallet, and verification of the stored tokens and every
// recorded anchor before any release. The records machine decides seal, anchor and release; this module
// does the hashing, the network calls and the transaction building the machine cannot.
import { enabled as recordsEnabled, signerBoundTo, type Chain, type Records } from "../gen/records.ts";
import type { Dispute } from "../gen/dispute.ts";
import type { Actor } from "../gen/submissions.ts";
import { bytesToBase64, base64ToBytes, type EncryptedDocumentStore } from "./documents.ts";

export type Party = Extract<Actor, "Claimant" | "Respondent">;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const bytesOfHex = (hex: string): Uint8Array | undefined => {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return undefined;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
};

const sha256Hex = async (bytes: Uint8Array): Promise<string> =>
  hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice().buffer as ArrayBuffer)));

const concatBytes = (...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
};

/** A random salt for one seal: 16 bytes of entropy, hex, kept beside the seal and nowhere public. */
export function generateSaltHex(): string {
  return hexOf(crypto.getRandomValues(new Uint8Array(16)));
}

/** The seal hash: SHA-256 over the salt bytes followed by the sealed record bytes, so a guessed record cannot be confirmed without the salt. */
export async function saltedHashHex(proposalBytes: string, saltHex: string): Promise<string> {
  const salt = bytesOfHex(saltHex);
  if (salt === undefined) throw new Error("the seal salt is not hex");
  return sha256Hex(concatBytes(salt, new TextEncoder().encode(proposalBytes)));
}

/** The public RFC 3161 endpoints the real client boundary defaults to; the owner confirms or replaces them before any live sealing. */
export const PUBLIC_TIMESTAMP_AUTHORITIES = [
  { authority: "DigiCert", url: "https://timestamp.digicert.com" },
  { authority: "Sectigo", url: "https://timestamp.sectigo.com" },
  { authority: "FreeTSA", url: "https://freetsa.org/tsa" },
] as const;

/** One RFC 3161 timestamp token as stored beside the seal: the authority, the raw token bytes in base64, and what its message imprint and generation time say. */
export interface TimestampToken {
  readonly authority: string;
  readonly tokenBase64: string;
  readonly genTimeMs: number;
  readonly imprintHashHex: string;
  readonly nonceHex: string;
}

/** The timestamping boundary: request a token for a hash (only the hash leaves), and verify a stored token against a hash again. */
export interface TimestampAuthority {
  readonly authority: string;
  readonly devFake?: boolean;
  requestTimestamp(hashHex: string): Promise<TimestampToken | undefined>;
  verify(token: TimestampToken, hashHex: string): Promise<boolean>;
}

type FetchLike = (
  url: string,
  init: { readonly method: string; readonly headers: Record<string, string>; readonly body: Uint8Array },
) => Promise<{ readonly ok: boolean; readonly status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

const defaultFetch: FetchLike = async (url, init) => {
  const response = await fetch(url, { method: init.method, headers: init.headers, body: init.body.slice().buffer as ArrayBuffer });
  return { ok: response.ok, status: response.status, arrayBuffer: () => response.arrayBuffer() };
};

interface DerNode {
  readonly tag: number;
  readonly content: Uint8Array;
  readonly children: DerNode[];
  readonly raw: Uint8Array;
}

function parseDerAt(bytes: Uint8Array, start: number, end: number): { node: DerNode; next: number } | undefined {
  if (start + 2 > end) return undefined;
  const tag = bytes[start] ?? -1;
  let pos = start + 1;
  const firstLength = bytes[pos] ?? -1;
  pos++;
  let length = 0;
  if ((firstLength & 0x80) === 0) {
    length = firstLength;
  } else {
    const count = firstLength & 0x7f;
    if (count === 0 || count > 4 || pos + count > end) return undefined;
    for (let index = 0; index < count; index++) length = length * 256 + (bytes[pos++] ?? 0);
  }
  if (length < 0 || pos + length > end) return undefined;
  const content = bytes.subarray(pos, pos + length);
  const constructed = (tag & 0x20) !== 0;
  const children: DerNode[] = [];
  if (constructed) {
    let childPos = pos;
    while (childPos < pos + length) {
      const child = parseDerAt(bytes, childPos, pos + length);
      if (child === undefined) return undefined;
      children.push(child.node);
      childPos = child.next;
    }
    if (childPos !== pos + length) return undefined;
  }
  return { node: { tag, content, children, raw: bytes.subarray(start, pos + length) }, next: pos + length };
}

function parseDer(bytes: Uint8Array): DerNode | undefined {
  const parsed = parseDerAt(bytes, 0, bytes.length);
  return parsed !== undefined && parsed.next === bytes.length ? parsed.node : undefined;
}

function derLength(length: number): Uint8Array {
  if (length < 128) return Uint8Array.from([length]);
  const bytes: number[] = [];
  let rest = length;
  while (rest > 0) {
    bytes.unshift(rest & 0xff);
    rest >>= 8;
  }
  return Uint8Array.from([0x80 | bytes.length, ...bytes]);
}

const tlv = (tag: number, content: Uint8Array): Uint8Array<ArrayBuffer> => concatBytes(Uint8Array.from([tag]), derLength(content.length), content);

const derSeq = (...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => tlv(0x30, concatBytes(...parts));
const derSet = (...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => tlv(0x31, concatBytes(...parts));
const derOctet = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => tlv(0x04, bytes);
const derNull = (): Uint8Array<ArrayBuffer> => tlv(0x05, new Uint8Array(0));
const derBooleanTrue = (): Uint8Array<ArrayBuffer> => tlv(0x01, Uint8Array.from([0xff]));

function derIntegerBytes(value: Uint8Array): Uint8Array<ArrayBuffer> {
  let start = 0;
  while (start + 1 < value.length && (value[start] ?? 0) === 0 && (value[start + 1] ?? 0) < 0x80) start++;
  const body = value.subarray(start);
  const padded = (body[0] ?? 0) >= 0x80 ? concatBytes(Uint8Array.from([0]), body) : body;
  return tlv(0x02, padded.length > 0 ? padded : Uint8Array.from([0]));
}

const derInteger = (value: number): Uint8Array<ArrayBuffer> => {
  const bytes: number[] = [];
  let rest = value;
  if (rest === 0) bytes.push(0);
  while (rest > 0) {
    bytes.unshift(rest & 0xff);
    rest = Math.floor(rest / 256);
  }
  return derIntegerBytes(Uint8Array.from(bytes));
};

function oidContent(oid: string): Uint8Array<ArrayBuffer> {
  const arcs = oid.split(".").map((part) => Number(part));
  const body: number[] = [(arcs[0] ?? 0) * 40 + (arcs[1] ?? 0)];
  for (const arc of arcs.slice(2)) {
    if (arc === 0) {
      body.push(0);
      continue;
    }
    const encoded: number[] = [];
    let rest = arc;
    while (rest > 0) {
      encoded.unshift(rest & 0x7f);
      rest = Math.floor(rest / 128);
    }
    for (let index = 0; index < encoded.length - 1; index++) encoded[index] = (encoded[index] ?? 0) | 0x80;
    body.push(...encoded);
  }
  return Uint8Array.from(body) as Uint8Array<ArrayBuffer>;
}

const derOid = (oid: string): Uint8Array<ArrayBuffer> => tlv(0x06, oidContent(oid));

const OID_SHA256 = "2.16.840.1.101.3.4.2.1";
const OID_RSA_ENCRYPTION = "1.2.840.113549.1.1.1";
const OID_SIGNED_DATA = "1.2.840.113549.1.7.2";
const OID_TST_INFO = "1.2.840.113549.1.9.16.1.4";
const OID_EC_PUBLIC_KEY = "1.2.840.10045.2.1";

type DigestHashName = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

const digestNameByOid: Readonly<Record<string, DigestHashName>> = {
  "1.3.14.3.2.26": "SHA-1",
  "2.16.840.1.101.3.4.2.1": "SHA-256",
  "2.16.840.1.101.3.4.2.2": "SHA-384",
  "2.16.840.1.101.3.4.2.3": "SHA-512",
};

const digestOidByName: Readonly<Record<DigestHashName, string>> = {
  "SHA-1": "1.3.14.3.2.26",
  "SHA-256": OID_SHA256,
  "SHA-384": "2.16.840.1.101.3.4.2.2",
  "SHA-512": "2.16.840.1.101.3.4.2.3",
};

const rsaSignatureHashByOid: Readonly<Record<string, DigestHashName>> = {
  "1.2.840.113549.1.1.5": "SHA-1",
  "1.2.840.113549.1.1.11": "SHA-256",
  "1.2.840.113549.1.1.12": "SHA-384",
  "1.2.840.113549.1.1.13": "SHA-512",
};

const ecdsaSignatureHashByOid: Readonly<Record<string, DigestHashName>> = {
  "1.2.840.10045.4.1": "SHA-1",
  "1.2.840.10045.4.3.2": "SHA-256",
  "1.2.840.10045.4.3.3": "SHA-384",
  "1.2.840.10045.4.3.4": "SHA-512",
};

const ecdsaCurveByOid: Readonly<Record<string, { readonly namedCurve: "P-256" | "P-384" | "P-521"; readonly componentSize: number }>> = {
  "1.2.840.10045.3.1.7": { namedCurve: "P-256", componentSize: 32 },
  "1.3.132.0.34": { namedCurve: "P-384", componentSize: 48 },
  "1.3.132.0.35": { namedCurve: "P-521", componentSize: 66 },
};

const algorithmIdentifier = (oid: string): Uint8Array<ArrayBuffer> => derSeq(derOid(oid), derNull());

const messageImprint = (hashBytes: Uint8Array): Uint8Array<ArrayBuffer> => derSeq(algorithmIdentifier(OID_SHA256), derOctet(hashBytes));

function generalizedTimeContent(ms: number): Uint8Array<ArrayBuffer> {
  const date = new Date(ms);
  const pad = (value: number, width = 2): string => String(value).padStart(width, "0");
  const text = `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return tlv(0x18, new TextEncoder().encode(text));
}

function generalizedTimeMs(text: string): number | undefined {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\.\d+)?(Z|[+-]\d{4})?$/.exec(text);
  if (match === null) return undefined;
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const base = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  let ms = base + (fraction !== undefined ? Math.round(Number(`0${fraction}`) * 1000) : 0);
  if (zone !== undefined && zone !== "Z") {
    const sign = zone.startsWith("-") ? 1 : -1;
    const offset = Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3, 5));
    ms += sign * offset * 60_000;
  }
  return Number.isFinite(ms) ? ms : undefined;
}

function intValueOf(node: DerNode | undefined): number | undefined {
  if (node === undefined || node.tag !== 0x02 || node.content.length === 0 || node.content.length > 6) return undefined;
  let value = 0;
  for (const byte of node.content) value = value * 256 + byte;
  return value;
}

/** What one parsed timestamp token says: the message imprint, the generation time, and whether a signer signature stands on it. */
export interface ParsedTimestampToken {
  readonly status: number;
  readonly imprintHashHex: string;
  readonly genTimeMs: number;
  readonly signaturePresent: boolean;
  readonly nonceHex: string | undefined;
}

/** Parses DER bytes of an RFC 3161 TimeStampResp: granted status, the token's TSTInfo imprint and generation time, and a present signer signature. */
export function parseTimestampTokenBytes(bytes: Uint8Array): ParsedTimestampToken | undefined {
  const root = parseDer(bytes);
  if (root === undefined || root.tag !== 0x30 || root.children.length < 2) return undefined;
  const statusInfo = root.children[0];
  const status = statusInfo?.tag === 0x30 ? intValueOf(statusInfo.children[0]) : undefined;
  if (status === undefined || (status !== 0 && status !== 1)) return undefined;
  const contentInfo = root.children[1];
  const signedDataHolder = contentInfo?.tag === 0x30 ? contentInfo.children[1] : undefined;
  const signedData = signedDataHolder?.tag === 0xa0 ? signedDataHolder.children[0] : undefined;
  if (signedData === undefined || signedData.tag !== 0x30 || signedData.children.length < 3) return undefined;
  const tstHolder = signedData.children[2];
  const tstContent = tstHolder?.tag === 0x30 ? tstHolder.children[1] : undefined;
  const tstOctet = tstContent?.tag === 0xa0 ? tstContent.children[0] : undefined;
  if (tstOctet === undefined || tstOctet.tag !== 0x04) return undefined;
  const tstInfo = parseDer(tstOctet.content);
  if (tstInfo === undefined || tstInfo.tag !== 0x30 || tstInfo.children.length < 5) return undefined;
  const imprint = tstInfo.children[2];
  const hashedMessage = imprint?.tag === 0x30 ? imprint.children[1] : undefined;
  const genTime = tstInfo.children[4];
  if (hashedMessage === undefined || hashedMessage.tag !== 0x04 || genTime?.tag !== 0x18) return undefined;
  const genTimeMs = generalizedTimeMs(new TextDecoder().decode(genTime.content));
  if (genTimeMs === undefined) return undefined;
  const signerInfos = signedData.children[signedData.children.length - 1];
  const signaturePresent =
    signerInfos?.tag === 0x31 &&
    signerInfos.children.some((signer) => signer.tag === 0x30 && signer.children.some((part) => part.tag === 0x04 && part.content.length > 0));
  const nonceNode = tstInfo.children.slice(5).find((child) => child.tag === 0x02);
  return { status, imprintHashHex: hexOf(hashedMessage.content), genTimeMs, signaturePresent, nonceHex: nonceNode !== undefined ? integerHexOf(nonceNode.content) : undefined };
}

function integerHexOf(content: Uint8Array): string {
  const body = content.length > 1 && content[0] === 0 && (content[1] ?? 0) >= 0x80 ? content.subarray(1) : content;
  return hexOf(body);
}

function oidText(content: Uint8Array): string | undefined {
  if (content.length === 0) return undefined;
  const first = content[0] ?? 0;
  const arcs: number[] = [Math.floor(first / 40), first % 40];
  let value = 0;
  let open = false;
  for (const byte of content.subarray(1)) {
    value = value * 128 + (byte & 0x7f);
    open = true;
    if ((byte & 0x80) === 0) {
      arcs.push(value);
      value = 0;
      open = false;
    }
  }
  return open ? undefined : arcs.join(".");
}

function asn1TimeMs(node: DerNode): number | undefined {
  const text = new TextDecoder().decode(node.content);
  if (node.tag === 0x18) return generalizedTimeMs(text);
  if (node.tag !== 0x17) return undefined;
  const match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{4})?$/.exec(text);
  if (match === null) return undefined;
  const [, yy, mo, dd, hh, mm, ss, zone] = match;
  let ms = Date.UTC(2000 + Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mm), Number(ss ?? 0));
  if (zone !== undefined && zone !== "Z") {
    const sign = zone.startsWith("-") ? 1 : -1;
    ms += sign * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3, 5))) * 60_000;
  }
  return ms;
}

function certSpkiAndValidity(cert: DerNode): { readonly spki: Uint8Array; readonly notBeforeMs: number; readonly notAfterMs: number; readonly subjectCn: string } | undefined {
  const tbs = cert.children[0];
  if (tbs?.tag !== 0x30) return undefined;
  let spki: Uint8Array | undefined;
  let notBeforeMs: number | undefined;
  let notAfterMs: number | undefined;
  let subjectCn = "";
  for (const child of tbs.children) {
    if (child.tag === 0x30 && child.children.length === 2 && (child.children[0]?.tag === 0x17 || child.children[0]?.tag === 0x18)) {
      notBeforeMs = asn1TimeMs(child.children[0]);
      notAfterMs = asn1TimeMs(child.children[1]);
    }
    if (
      child.tag === 0x30 &&
      child.children.length === 2 &&
      child.children[0]?.tag === 0x30 &&
      child.children[1]?.tag === 0x03
    ) {
      spki = child.raw;
    }
    if (child.tag === 0x30) {
      for (const rdn of child.children) {
        const pair = rdn.tag === 0x31 ? rdn.children[0] : undefined;
        if (pair?.tag === 0x30 && oidText(pair.children[0]?.content ?? new Uint8Array(0)) === "2.5.4.3") {
          subjectCn = new TextDecoder().decode(pair.children[1]?.content ?? new Uint8Array(0));
        }
      }
    }
  }
  return spki !== undefined && notBeforeMs !== undefined && notAfterMs !== undefined ? { spki, notBeforeMs, notAfterMs, subjectCn } : undefined;
}

function spkiNamedCurve(spki: Uint8Array): { readonly namedCurve: "P-256" | "P-384" | "P-521"; readonly componentSize: number } | undefined {
  const root = parseDer(spki);
  const alg = root?.tag === 0x30 ? root.children[0] : undefined;
  if (alg?.tag !== 0x30 || oidText(alg.children[0]?.content ?? new Uint8Array(0)) !== OID_EC_PUBLIC_KEY) return undefined;
  const curveOid = alg.children[1] !== undefined && alg.children[1].tag === 0x06 ? oidText(alg.children[1].content) : undefined;
  return curveOid !== undefined ? ecdsaCurveByOid[curveOid] : undefined;
}

function ecdsaRawSignature(derSignature: Uint8Array, componentSize: number): Uint8Array<ArrayBuffer> | undefined {
  const root = parseDer(derSignature);
  if (root?.tag !== 0x30 || root.children.length !== 2) return undefined;
  const raw = new Uint8Array(componentSize * 2);
  for (const [index, part] of root.children.entries()) {
    if (part?.tag !== 0x02) return undefined;
    const body = part.content.length > 1 && part.content[0] === 0 ? part.content.subarray(1) : part.content;
    if (body.length > componentSize) return undefined;
    raw.set(body, index * componentSize + (componentSize - body.length));
  }
  return raw;
}

function derEcdsaSignature(rawSignature: Uint8Array): Uint8Array<ArrayBuffer> | undefined {
  if (rawSignature.length === 0 || rawSignature.length % 2 !== 0) return undefined;
  const half = rawSignature.length / 2;
  return derSeq(derIntegerBytes(rawSignature.subarray(0, half)), derIntegerBytes(rawSignature.subarray(half)));
}

/**
 * Verifies a token's CMS signature cryptographically, in any signature shape RFC 5652/5754 allow a
 * timestamping authority to use: the signed attributes must name the TSTInfo content type and the
 * digest of the exact eContent bytes under the SignerInfo's digestAlgorithm, and the signature over
 * them must verify under a certificate carried in the token whose validity window covers the
 * generation time. RSA signers may name `rsaEncryption` (hash from the digestAlgorithm) or a
 * `sha*WithRSAEncryption` algorithm (signature hash implied by the OID); ECDSA signers may name
 * `ecdsa-with-SHA*` or the `ecPublicKey` OID with the digestAlgorithm carrying the hash, the curve
 * read from the certificate's key. The messageDigest is always computed with the digestAlgorithm,
 * which RFC 5652 does not require to match the signature algorithm's implied hash. The echoed nonce
 * must be the nonce sent, and the certificate's subject must name the authority. (Chaining that
 * certificate to a pinned authority root is the owner's live trust-anchor setup; the signature
 * itself is always checked.)
 */
async function verifyTokenSignature(bytes: Uint8Array, parsed: ParsedTimestampToken, authority: string): Promise<boolean> {
  const root = parseDer(bytes);
  const contentInfo = root?.tag === 0x30 ? root.children[1] : undefined;
  const signedDataHolder = contentInfo?.tag === 0x30 ? contentInfo.children[1] : undefined;
  const signedData = signedDataHolder?.tag === 0xa0 ? signedDataHolder.children[0] : undefined;
  if (signedData?.tag !== 0x30 || signedData.children.length < 3) return false;
  const tstHolder = signedData.children[2];
  const tstContent = tstHolder?.tag === 0x30 ? tstHolder.children[1] : undefined;
  const tstOctet = tstContent?.tag === 0xa0 ? tstContent.children[0] : undefined;
  if (tstOctet?.tag !== 0x04) return false;
  const certsHolder = signedData.children.slice(3, -1).find((child) => child.tag === 0xa0);
  const signerInfos = signedData.children[signedData.children.length - 1];
  const signerInfo = signerInfos?.tag === 0x31 ? signerInfos.children[0] : undefined;
  if (signerInfo?.tag !== 0x30) return false;
  const signedAttrsIndex = signerInfo.children.findIndex((child) => child.tag === 0xa0);
  const signedAttrs = signedAttrsIndex >= 0 ? signerInfo.children[signedAttrsIndex] : undefined;
  if (signedAttrs === undefined) return false;
  const signatureAlg = signerInfo.children[signedAttrsIndex + 1];
  const signatureNode = signerInfo.children.slice(signedAttrsIndex + 1).find((child) => child.tag === 0x04);
  if (signatureNode === undefined || signatureNode.content.length === 0) return false;
  const algOid = signatureAlg?.tag === 0x30 ? oidText(signatureAlg.children[0]?.content ?? new Uint8Array(0)) : undefined;
  const digestAlgNode = signedAttrsIndex >= 1 ? signerInfo.children[signedAttrsIndex - 1] : undefined;
  const digestOid = digestAlgNode?.tag === 0x30 ? oidText(digestAlgNode.children[0]?.content ?? new Uint8Array(0)) : undefined;
  const digestName = digestOid !== undefined ? digestNameByOid[digestOid] : undefined;
  let scheme: { readonly kind: "rsa"; readonly hash: DigestHashName; readonly digestHash: DigestHashName } | { readonly kind: "ecdsa"; readonly hash: DigestHashName; readonly digestHash: DigestHashName } | undefined;
  if (algOid !== undefined && algOid === OID_RSA_ENCRYPTION) {
    scheme = digestName !== undefined ? { kind: "rsa", hash: digestName, digestHash: digestName } : undefined;
  } else if (algOid !== undefined && rsaSignatureHashByOid[algOid] !== undefined) {
    const hash = rsaSignatureHashByOid[algOid] as DigestHashName;
    scheme = digestName !== undefined ? { kind: "rsa", hash, digestHash: digestName } : undefined;
  } else if (algOid !== undefined && ecdsaSignatureHashByOid[algOid] !== undefined) {
    const hash = ecdsaSignatureHashByOid[algOid] as DigestHashName;
    scheme = digestName !== undefined ? { kind: "ecdsa", hash, digestHash: digestName } : undefined;
  } else if (algOid !== undefined && algOid === OID_EC_PUBLIC_KEY) {
    scheme = digestName !== undefined ? { kind: "ecdsa", hash: digestName, digestHash: digestName } : undefined;
  }
  if (scheme === undefined) return false;
  let digestMatches = false;
  let contentTypeMatches = false;
  const eContentDigest = new Uint8Array(await crypto.subtle.digest(scheme.digestHash, tstOctet.content.slice().buffer as ArrayBuffer));
  for (const attr of signedAttrs.children) {
    if (attr.tag !== 0x30) continue;
    const attrOid = oidText(attr.children[0]?.content ?? new Uint8Array(0));
    const valueSet = attr.children[1];
    const value = valueSet?.tag === 0x31 ? valueSet.children[0] : undefined;
    if (attrOid === "1.2.840.113549.1.9.3" && value?.tag === 0x06 && oidText(value.content) === OID_TST_INFO) contentTypeMatches = true;
    if (attrOid === "1.2.840.113549.1.9.4" && value?.tag === 0x04 && hexOf(value.content) === hexOf(eContentDigest)) digestMatches = true;
  }
  if (!contentTypeMatches || !digestMatches) return false;
  const signatureInput = tlv(0x31, signedAttrs.content);
  const certs = (certsHolder?.children ?? []).filter((cert) => cert.tag === 0x30);
  for (const cert of certs) {
    const identified = certSpkiAndValidity(cert);
    if (identified === undefined) continue;
    if (!identified.subjectCn.toLowerCase().includes(authority.toLowerCase())) continue;
    if (parsed.genTimeMs < identified.notBeforeMs || parsed.genTimeMs > identified.notAfterMs) continue;
    if (scheme.kind === "rsa") {
      let key: CryptoKey;
      try {
        key = await crypto.subtle.importKey("spki", identified.spki.slice().buffer as ArrayBuffer, { name: "RSASSA-PKCS1-v1_5", hash: scheme.hash }, false, ["verify"]);
      } catch {
        continue;
      }
      const ok = await crypto.subtle
        .verify("RSASSA-PKCS1-v1_5", key, signatureNode.content.slice().buffer as ArrayBuffer, signatureInput.slice().buffer as ArrayBuffer)
        .catch(() => false);
      if (ok) return true;
      continue;
    }
    const curve = spkiNamedCurve(identified.spki);
    if (curve === undefined) continue;
    const rawSignature = ecdsaRawSignature(signatureNode.content, curve.componentSize);
    if (rawSignature === undefined) continue;
    let key: CryptoKey;
    try {
      key = await crypto.subtle.importKey("spki", identified.spki.slice().buffer as ArrayBuffer, { name: "ECDSA", namedCurve: curve.namedCurve }, false, ["verify"]);
    } catch {
      continue;
    }
    const ok = await crypto.subtle
      .verify({ name: "ECDSA", hash: scheme.hash }, key, rawSignature.slice().buffer as ArrayBuffer, signatureInput.slice().buffer as ArrayBuffer)
      .catch(() => false);
    if (ok) return true;
  }
  return false;
}

const utcTimeContent = (ms: number): Uint8Array<ArrayBuffer> => {
  const date = new Date(ms);
  const pad = (value: number): string => String(value).padStart(2, "0");
  const text = `${pad(date.getUTCFullYear() % 100)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return tlv(0x17, new TextEncoder().encode(text));
};

/** Builds one X.509 certificate DER carrying the given SPKI and issuer/subject name, for a signing authority's token (its own signature field is a placeholder the verifier never reads). */
export function buildSignerCertificateDer(spkiRaw: Uint8Array, authorityName: string, genTimeMs: number): Uint8Array<ArrayBuffer> {
  const name = derSeq(derSet(derSeq(derOid("2.5.4.3"), tlv(0x0c, new TextEncoder().encode(authorityName)))));
  const sha256WithRsa = algorithmIdentifier("1.2.840.113549.1.1.11");
  const validity = derSeq(utcTimeContent(genTimeMs - 86_400_000), utcTimeContent(genTimeMs + 315_576_000_000));
  const keyUsage = derSeq(derOid("2.5.29.15"), derOctet(tlv(0x03, concatBytes(Uint8Array.from([7]), Uint8Array.from([0x80])))));
  const extensions = tlv(0xa3, derSeq(keyUsage));
  const tbs = derSeq(tlv(0xa0, derInteger(2)), derInteger(1), sha256WithRsa, name, validity, name, spkiRaw, extensions);
  return derSeq(tbs, sha256WithRsa, tlv(0x03, concatBytes(Uint8Array.from([0]), new Uint8Array(8))));
}

/**
 * Mints a granted, properly CMS-signed TimeStampResp DER for one hash: signed attributes over the exact
 * TSTInfo bytes, signed with the authority key whose certificate (carrying `publicSpki`) rides along.
 * `digestHash` and `signatureAlgorithmOid` select the signer shape minted — `rsaEncryption` with the
 * digest carried separately (the default), a `sha*WithRSAEncryption` OID, or an ECDSA OID — so tests
 * can serve recorded-format responses in the shapes real authorities use through the real client.
 * Used by the local fake authority and by those tests.
 */
export async function mintSignedTimestampToken(input: {
  readonly hashBytes: Uint8Array;
  readonly genTimeMs: number;
  readonly authorityName: string;
  readonly privateKey: CryptoKey;
  readonly publicSpki: Uint8Array;
  readonly nonceBytes?: Uint8Array;
  readonly digestHash?: DigestHashName;
  readonly signatureAlgorithmOid?: string;
  readonly realFormatExtras?: boolean;
  readonly chainPublicSpki?: Uint8Array;
  readonly chainAuthorityName?: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const tstParts: Uint8Array[] = [
    derInteger(1),
    derOid("1.3.6.1.4.1.99999.1"),
    messageImprint(input.hashBytes),
    derInteger(Math.max(1, Math.floor(input.genTimeMs / 1000))),
    generalizedTimeContent(input.genTimeMs),
  ];
  if (input.nonceBytes !== undefined) tstParts.push(derIntegerBytes(input.nonceBytes));
  const tstInfo = derSeq(...tstParts);
  const digestHash = input.digestHash ?? "SHA-256";
  const digestOid = digestOidByName[digestHash];
  const signatureAlgorithmOid = input.signatureAlgorithmOid ?? OID_RSA_ENCRYPTION;
  const cert = buildSignerCertificateDer(input.publicSpki, input.authorityName, input.genTimeMs);
  const digest = await crypto.subtle.digest(digestHash, tstInfo.slice().buffer as ArrayBuffer);
  const signedAttrParts = [
    derSeq(derOid("1.2.840.113549.1.9.3"), derSet(derOid(OID_TST_INFO))),
    derSeq(derOid("1.2.840.113549.1.9.4"), derSet(derOctet(new Uint8Array(digest)))),
  ];
  if (input.realFormatExtras === true) {
    const certHash = new Uint8Array(await crypto.subtle.digest("SHA-256", cert.slice().buffer as ArrayBuffer));
    signedAttrParts.push(
      derSeq(derOid("1.2.840.113549.1.9.5"), derSet(utcTimeContent(input.genTimeMs))),
      derSeq(derOid("1.2.840.113549.1.9.16.2.47"), derSet(derSeq(derSeq(algorithmIdentifier(OID_SHA256), derOctet(certHash))))),
    );
  }
  const signedAttrsContent = concatBytes(...signedAttrParts);
  const signedAttrsDer = tlv(0x31, signedAttrsContent);
  let signatureDer: Uint8Array<ArrayBuffer>;
  if (ecdsaSignatureHashByOid[signatureAlgorithmOid] !== undefined || signatureAlgorithmOid === OID_EC_PUBLIC_KEY) {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: digestHash }, input.privateKey, signedAttrsDer.slice().buffer as ArrayBuffer));
    const encoded = derEcdsaSignature(raw);
    if (encoded === undefined) throw new Error("the ECDSA signature is not even-length");
    signatureDer = encoded;
  } else {
    signatureDer = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", input.privateKey, signedAttrsDer.slice().buffer as ArrayBuffer)) as Uint8Array<ArrayBuffer>;
  }
  const issuerName = derSeq(derSet(derSeq(derOid("2.5.4.3"), tlv(0x0c, new TextEncoder().encode(input.authorityName)))));
  const signerInfo = derSeq(
    derInteger(1),
    derSeq(issuerName, derInteger(1)),
    algorithmIdentifier(digestOid),
    tlv(0xa0, signedAttrsContent),
    algorithmIdentifier(signatureAlgorithmOid),
    derOctet(signatureDer),
  );
  const contentInfo = derSeq(derOid(OID_TST_INFO), tlv(0xa0, derOctet(tstInfo)));
  const certs =
    input.realFormatExtras === true
      ? concatBytes(buildSignerCertificateDer(input.chainPublicSpki ?? input.publicSpki, input.chainAuthorityName ?? "Example Root CA", input.genTimeMs), cert)
      : cert;
  const signedData = derSeq(derInteger(1), derSet(algorithmIdentifier(digestOid)), contentInfo, tlv(0xa0, certs), derSet(signerInfo));
  return derSeq(derSeq(derInteger(0)), derSeq(derOid(OID_SIGNED_DATA), tlv(0xa0, signedData)));
}

/** The nonce inside DER bytes of a TimeStampReq built here, so a recorded response can echo the nonce the client actually sent. */
export function timestampRequestNonceHex(bytes: Uint8Array): string | undefined {
  const root = parseDer(bytes);
  if (root?.tag !== 0x30) return undefined;
  const nonce = root.children.slice(2).find((child) => child.tag === 0x02);
  return nonce !== undefined ? integerHexOf(nonce.content) : undefined;
}

/** The imprint hash inside DER bytes of an RFC 3161 TimeStampReq built here: only that hash is in the request. */
export function timestampRequestImprintHex(bytes: Uint8Array): string | undefined {
  const root = parseDer(bytes);
  if (root === undefined || root.tag !== 0x30 || root.children.length < 2) return undefined;
  const imprint = root.children[1];
  const hashedMessage = imprint?.tag === 0x30 ? imprint.children[1] : undefined;
  return hashedMessage?.tag === 0x04 ? hexOf(hashedMessage.content) : undefined;
}

/** Builds an RFC 3161 TimeStampReq DER for one SHA-256 hash and a random nonce: the request carries the hash and nothing else. */
export function buildTimestampRequestBytes(hashBytes: Uint8Array, nonceBytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return derSeq(derInteger(1), messageImprint(hashBytes), derIntegerBytes(nonceBytes), derBooleanTrue());
}

/**
 * Builds a granted TimeStampResp DER whose TSTInfo carries `hashBytes`, for the fake authority and for
 * recorded responses in tests: the signature bytes are the caller's (a dev fake's stand-in signature,
 * or bytes recorded from a real authority in a fixture).
 */
export function buildTimestampTokenBytes(hashBytes: Uint8Array, genTimeMs: number, signatureBytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const tstInfo = derSeq(
    derInteger(1),
    derOid("1.3.6.1.4.1.99999.1"),
    messageImprint(hashBytes),
    derInteger(Math.max(1, Math.floor(genTimeMs / 1000))),
    generalizedTimeContent(genTimeMs),
  );
  const digestAlgorithms = derSet(algorithmIdentifier(OID_SHA256));
  const contentInfo = derSeq(derOid(OID_TST_INFO), tlv(0xa0, derOctet(tstInfo)));
  const issuerName = derSeq(derSet(derSeq(derOid("2.5.4.3"), tlv(0x0c, new TextEncoder().encode("timestamp")))));
  const signerInfo = derSeq(
    derInteger(1),
    derSeq(issuerName, derInteger(1)),
    algorithmIdentifier(OID_SHA256),
    algorithmIdentifier(OID_RSA_ENCRYPTION),
    derOctet(signatureBytes),
  );
  const signedData = derSeq(derInteger(1), digestAlgorithms, contentInfo, derSet(signerInfo));
  return derSeq(derSeq(derInteger(0)), derSeq(derOid(OID_SIGNED_DATA), tlv(0xa0, signedData)));
}

/** Verifies a stored token against the seal hash: a granted token carrying exactly that imprint, the nonce that was sent, and a CMS signature that cryptographically verifies under a certificate in the token covering the generation time. */
export async function verifyTimestampToken(token: TimestampToken, hashHex: string): Promise<boolean> {
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(token.tokenBase64);
  } catch {
    return false;
  }
  const parsed = parseTimestampTokenBytes(bytes);
  if (parsed === undefined || parsed.imprintHashHex !== hashHex.toLowerCase() || parsed.imprintHashHex.length !== 64) return false;
  if (parsed.nonceHex === undefined || parsed.nonceHex !== token.nonceHex.toLowerCase()) return false;
  return verifyTokenSignature(bytes, parsed, token.authority);
}

/**
 * The real RFC 3161 client boundary: POSTs a TimeStampReq carrying only the SHA-256 seal hash to one
 * public timestamping authority and parses its granted token. Nothing but the hash (and a random nonce)
 * is sent. Cryptographic chain verification against the authority's root is the owner's live setup.
 */
export class HttpTimestampAuthority implements TimestampAuthority {
  readonly authority: string;
  private readonly url: string;
  private readonly fetchFn: FetchLike;

  constructor(authority: string, url: string, fetchFn: FetchLike = defaultFetch) {
    this.authority = authority;
    this.url = url;
    this.fetchFn = fetchFn;
  }

  async requestTimestamp(hashHex: string): Promise<TimestampToken | undefined> {
    const hashBytes = bytesOfHex(hashHex);
    if (hashBytes === undefined || hashBytes.length !== 32) return undefined;
    const nonce = crypto.getRandomValues(new Uint8Array(8));
    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await this.fetchFn(this.url, {
        method: "POST",
        headers: { "content-type": "application/timestamp-query", accept: "application/timestamp-reply" },
        body: buildTimestampRequestBytes(hashBytes, nonce),
      });
    } catch {
      return undefined;
    }
    if (!response.ok) return undefined;
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      return undefined;
    }
    const parsed = parseTimestampTokenBytes(bytes);
    const nonceHex = integerHexOf(nonce);
    if (parsed === undefined || parsed.imprintHashHex !== hashHex.toLowerCase() || parsed.nonceHex !== nonceHex) return undefined;
    return { authority: this.authority, tokenBase64: bytesToBase64(bytes), genTimeMs: parsed.genTimeMs, imprintHashHex: parsed.imprintHashHex, nonceHex };
  }

  async verify(token: TimestampToken, hashHex: string): Promise<boolean> {
    return token.authority === this.authority && verifyTimestampToken(token, hashHex);
  }
}

/**
 * The local fake authority for dev runs and tests: mints a genuinely CMS-signed token for the hash it
 * is handed (its own RSA keypair, generated here, signing the real signed attributes), at the injected
 * clock, and says so. The signature verifies exactly as a real authority's does; only the trust chain
 * to a public root is absent, as it is for any token until the owner pins the roots.
 */
export class LocalFakeTimestampAuthority implements TimestampAuthority {
  readonly authority: string;
  readonly devFake = true;
  private readonly clockMs: () => number;
  readonly requests: string[] = [];
  private keyMaterialPromise: Promise<{ readonly privateKey: CryptoKey; readonly spki: Uint8Array }> | undefined;

  constructor(authority: string, clockMs: () => number = () => Date.now()) {
    this.authority = authority;
    this.clockMs = clockMs;
  }

  private keyMaterial(): Promise<{ readonly privateKey: CryptoKey; readonly spki: Uint8Array }> {
    this.keyMaterialPromise ??= (async () => {
      const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, false, [
        "sign",
        "verify",
      ])) as CryptoKeyPair;
      return { privateKey: pair.privateKey, spki: new Uint8Array((await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer) };
    })();
    return this.keyMaterialPromise;
  }

  async requestTimestamp(hashHex: string): Promise<TimestampToken | undefined> {
    const hashBytes = bytesOfHex(hashHex);
    if (hashBytes === undefined || hashBytes.length !== 32) return undefined;
    this.requests.push(hashHex.toLowerCase());
    const genTimeMs = this.clockMs();
    const nonceBytes = crypto.getRandomValues(new Uint8Array(8));
    const { privateKey, spki } = await this.keyMaterial();
    const bytes = await mintSignedTimestampToken({
      hashBytes,
      genTimeMs,
      authorityName: this.authority,
      privateKey,
      publicSpki: spki,
      nonceBytes,
    });
    const parsed = parseTimestampTokenBytes(bytes);
    if (parsed === undefined) return undefined;
    return { authority: this.authority, tokenBase64: bytesToBase64(bytes), genTimeMs: parsed.genTimeMs, imprintHashHex: parsed.imprintHashHex, nonceHex: integerHexOf(nonceBytes) };
  }

  async verify(token: TimestampToken, hashHex: string): Promise<boolean> {
    return token.authority === this.authority && verifyTimestampToken(token, hashHex);
  }
}

/** The sealed-record payload kept beside the seal, encrypted in the dispute's store: the record, its salt, its hash, and both timestamp tokens. */
export interface SealedRecordPayload {
  readonly proposalVersion: number;
  readonly proposalBytes: string;
  readonly saltHex: string;
  readonly hashHex: string;
  readonly tokens: readonly [TimestampToken, TimestampToken];
  readonly devFakeTsa: boolean;
}

const asTimestampToken = (value: unknown): TimestampToken | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value.authority !== "string" || value.authority === "") return undefined;
  if (typeof value.tokenBase64 !== "string" || typeof value.imprintHashHex !== "string") return undefined;
  if (typeof value.genTimeMs !== "number" || !Number.isSafeInteger(value.genTimeMs)) return undefined;
  if (typeof value.nonceHex !== "string" || !/^[0-9a-f]*$/i.test(value.nonceHex)) return undefined;
  return { authority: value.authority, tokenBase64: value.tokenBase64, genTimeMs: value.genTimeMs, imprintHashHex: value.imprintHashHex, nonceHex: value.nonceHex.toLowerCase() };
};

const asPayload = (value: unknown): SealedRecordPayload | undefined => {
  if (!isRecord(value) || typeof value.proposalBytes !== "string" || typeof value.saltHex !== "string" || typeof value.hashHex !== "string") return undefined;
  if (typeof value.proposalVersion !== "number" || !Array.isArray(value.tokens) || value.tokens.length !== 2) return undefined;
  const first = asTimestampToken(value.tokens[0]);
  const second = asTimestampToken(value.tokens[1]);
  if (first === undefined || second === undefined) return undefined;
  return {
    proposalVersion: value.proposalVersion,
    proposalBytes: value.proposalBytes,
    saltHex: value.saltHex,
    hashHex: value.hashHex,
    tokens: [first, second],
    devFakeTsa: value.devFakeTsa === true,
  };
};

const sealedPayloadOf = async (store: EncryptedDocumentStore): Promise<SealedRecordPayload | undefined> =>
  asPayload(await store.sealedRecord<unknown>());

export type SealOutcome =
  | { readonly ok: true; readonly state: Records; readonly hashHex: string; readonly already: boolean }
  | { readonly ok: false; readonly reason: string; readonly message: string; readonly state: Records };

const isClosedPhase = (phase: Dispute["phase"]): boolean => phase === "Settled" || phase === "Released" || phase === "Awarded";

const sealAttempts = new WeakMap<object, Promise<void>>();

/**
 * Seals a rejected proposal once per dispute storage: concurrent attempts (two parties opening the page at
 * the same moment, say) queue behind the attempt in flight, so a second attempt can never overwrite or
 * unwind the payload of the seal that won. The queue is keyed on the storage itself, not on any one store
 * instance, so attempts made through separate store instances over the same storage — as the deployed
 * worker makes them — still wait their turn.
 */
export async function sealRejectedProposal(input: Parameters<typeof sealRejectedProposalOnce>[0]): Promise<SealOutcome> {
  const queueKey: object = input.store.adapter;
  const prior = sealAttempts.get(queueKey) ?? Promise.resolve();
  let releaseCurrent: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  sealAttempts.set(queueKey, prior.then(() => current, () => current));
  await prior.catch(() => undefined);
  try {
    return await sealRejectedProposalOnce(input);
  } finally {
    releaseCurrent();
  }
}

/**
 * Seals the final proposal of a closed, cost-penalty dispute whose proposal was not accepted: the records
 * close is recorded first where the dispute was never recorded closed, then the salted hash is timestamped
 * by both authorities (only the hash is sent, and only once both tokens verify is anything sealed), the
 * payload is stored beside the seal, and the machine's seal event writes the hash and both authorities to
 * the audit log. Where the clause did not opt in, the proposal was settled, the dispute is still open, or
 * either authority fails, no seal exists and no timestamp is requested.
 */
async function sealRejectedProposalOnce(input: {
  readonly store: EncryptedDocumentStore;
  readonly dispute: Dispute;
  readonly proposalBytes: string;
  readonly proposalVersion?: number;
  readonly day: number;
  readonly authorities: readonly [TimestampAuthority, TimestampAuthority];
  readonly saltHex?: string;
}): Promise<SealOutcome> {
  const { store, dispute } = input;
  const refuse = (reason: string, message: string, state: Records): SealOutcome => ({ ok: false, reason, message, state });
  let records = await store.recordsState();
  if (records.demo) {
    return refuse("demo", "A demo dispute is never closed and is never sealed: nothing was sealed and no timestamp was requested.", records);
  }
  if (!records.started) {
    if (!isClosedPhase(dispute.phase)) {
      return refuse(
        "not-closed",
        `A sealed record exists only once the dispute has closed without acceptance (rejected, or the deadline passed). This dispute is at phase ${dispute.phase}, so nothing was sealed and no timestamp was requested.`,
        records,
      );
    }
    records = await store.applyRecordsEvent(
      { type: "close", day: input.day, accepted: dispute.phase === "Settled", costPenalty: dispute.terms.costPenalty },
      "Platform",
    );
  }
  if (!records.closed) {
    return refuse("not-closed", "This dispute's record is not closed, so nothing was sealed and no timestamp was requested.", records);
  }
  if (!records.costPenalty) {
    return refuse(
      "no-cost-penalty",
      "No sealed record exists: the clause did not opt into the cost penalty, so no timestamp was requested and nothing was sealed.",
      records,
    );
  }
  if (records.accepted) {
    return refuse("accepted", "No sealed record exists: the proposal was accepted, so nothing was sealed and no timestamp was requested.", records);
  }
  if (records.seal.tag !== "NoSeal") {
    const existing = await sealedPayloadOf(store);
    if (records.seal.tag === "Sealed" && existing !== undefined && existing.proposalBytes === input.proposalBytes && existing.hashHex === records.sealHash) {
      return { ok: true, state: records, hashHex: records.sealHash, already: true };
    }
    return refuse("already-sealed", "A sealed record already stands for this dispute, so nothing was sealed again.", records);
  }
  const [first, second] = input.authorities;
  if (first.authority === "" || second.authority === "" || first.authority === second.authority) {
    return refuse("same-authority", "The seal needs timestamp tokens from two independent authorities, so nothing was sealed and no timestamp was requested.", records);
  }
  const saltHex = (input.saltHex ?? generateSaltHex()).toLowerCase();
  if (!/^[0-9a-f]{32,}$/.test(saltHex)) {
    return refuse("bad-salt", "The seal salt must be at least 16 random bytes in hex, so nothing was sealed.", records);
  }
  const hashHex = await saltedHashHex(input.proposalBytes, saltHex);
  const firstToken = await first.requestTimestamp(hashHex);
  if (firstToken === undefined) {
    return refuse("timestamp-failed", `The first timestamping authority (${first.authority}) returned no granted token for the seal hash, so nothing was sealed.`, records);
  }
  const secondToken = await second.requestTimestamp(hashHex);
  if (secondToken === undefined) {
    return refuse("timestamp-failed", `The second timestamping authority (${second.authority}) returned no granted token for the seal hash, so nothing was sealed.`, records);
  }
  const tokens: readonly [TimestampToken, TimestampToken] = [firstToken, secondToken];
  const verified = (await first.verify(firstToken, hashHex)) && (await second.verify(secondToken, hashHex));
  if (!verified || firstToken.authority !== first.authority || secondToken.authority !== second.authority || firstToken.authority === secondToken.authority) {
    return refuse("tokens-unverified", "A timestamp token did not verify against the seal hash, so nothing was sealed.", records);
  }
  const payload: SealedRecordPayload = {
    proposalVersion: input.proposalVersion ?? dispute.current.version,
    proposalBytes: input.proposalBytes,
    saltHex,
    hashHex,
    tokens,
    devFakeTsa: first.devFake === true || second.devFake === true,
  };
  const standing = await store.recordsState();
  if (standing.seal.tag !== "NoSeal") {
    const winner = await sealedPayloadOf(store);
    if (standing.seal.tag === "Sealed" && winner !== undefined && winner.hashHex === standing.sealHash) {
      return { ok: true, state: standing, hashHex: standing.sealHash, already: true };
    }
    return refuse("already-sealed", "A sealed record already stands for this dispute, so nothing was sealed again and its payload was left untouched.", standing);
  }
  await store.putSealedRecord(payload);
  const next = await store.applyRecordsEvent(
    { type: "seal", hash: hashHex, tsa1: firstToken.authority, tsa2: secondToken.authority, tokensVerified: true },
    "Platform",
  );
  if (next.seal.tag !== "Sealed" || next.sealHash !== hashHex) {
    const currentPayload = await sealedPayloadOf(store);
    const winnerSealed = next.seal.tag === "Sealed" && next.sealHash !== hashHex;
    if (!winnerSealed && currentPayload?.hashHex === hashHex) await store.deleteSealedRecord();
    if (winnerSealed && currentPayload?.hashHex === next.sealHash && currentPayload.proposalBytes === input.proposalBytes) {
      return { ok: true, state: next, hashHex: next.sealHash, already: true };
    }
    return refuse("machine-refused", "The records rules refused the seal, so this attempt's stored payload was withdrawn and nothing was sealed by it.", next);
  }
  return { ok: true, state: next, hashHex, already: false };
}

/**
 * What a party may see of the seal while it stands: the public hash, the two authorities and their
 * generation times, the recorded anchors, and whose release asks stand. Never the proposal, the salt,
 * or the token bytes — until the seal is released, when the proposal bytes (the delivered proposal both
 * parties already received) stand in the view for either party to read back afterwards.
 */
export interface SealedRecordView {
  readonly exists: boolean;
  readonly released: boolean;
  readonly releaseReason: string | undefined;
  readonly hashHex: string;
  readonly tsaAuthorities: readonly [string, string];
  readonly tokenGenTimesMs: readonly number[];
  readonly devFakeTsa: boolean;
  readonly anchors: Records["anchors"];
  readonly unsealAsks: Records["unsealAsks"];
  readonly log: Records["log"];
  readonly proposalBytes: string | undefined;
}

/** The party-facing view of this dispute's seal, from the records machine and the stored tokens' public facts. */
export async function sealedRecordView(store: EncryptedDocumentStore): Promise<SealedRecordView> {
  const records = await store.recordsState();
  const payload = await sealedPayloadOf(store);
  return {
    exists: records.seal.tag !== "NoSeal",
    released: records.seal.tag === "Unsealed",
    releaseReason: records.seal.tag === "Unsealed" ? records.seal.reason : undefined,
    hashHex: records.sealHash !== "" ? records.sealHash : (payload?.hashHex ?? ""),
    tsaAuthorities: [records.tsaFirst, records.tsaSecond],
    tokenGenTimesMs: payload?.tokens.map((token) => token.genTimeMs) ?? [],
    devFakeTsa: payload?.devFakeTsa ?? false,
    anchors: records.anchors,
    unsealAsks: records.unsealAsks,
    log: records.log,
    proposalBytes: records.seal.tag === "Unsealed" ? payload?.proposalBytes : undefined,
  };
}

/** Why the anchor screen suggests a fresh wallet: the transaction publicly ties its address to the seal hash's timestamp. */
export const FRESH_WALLET_SUGGESTION =
  "Use a fresh wallet for this anchor: the transaction publicly ties that wallet's address to the seal hash and its timestamp, in plain sight of anyone who learns the hash.";

/** The Ethereum anchor transaction the platform builds: a zero-value self-send whose data is exactly the salted seal hash. It carries no platform name and no dispute id. */
export interface EthereumAnchorTransaction {
  readonly chain: "Ethereum";
  readonly from: string;
  readonly to: string;
  readonly value: "0x0";
  readonly data: string;
}

/** The Solana anchor instruction the platform builds: one Memo program instruction whose data is exactly the salted seal hash as text. It carries no platform name and no dispute id. */
export interface SolanaMemoInstruction {
  readonly chain: "Solana";
  readonly programId: string;
  readonly accounts: readonly [];
  readonly dataBase64: string;
  readonly dataText: string;
}

export const SOLANA_MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

/** Builds the Ethereum anchor transaction for a party's own wallet address, or undefined where the address or hash is not the right shape. */
export function buildEthereumAnchorTransaction(input: { readonly hashHex: string; readonly fromAddress: string }): EthereumAnchorTransaction | undefined {
  if (!/^[0-9a-f]{64}$/.test(input.hashHex) || !/^0x[0-9a-fA-F]{40}$/.test(input.fromAddress)) return undefined;
  return { chain: "Ethereum", from: input.fromAddress, to: input.fromAddress, value: "0x0", data: `0x${input.hashHex}` };
}

/** Builds the Solana Memo instruction carrying exactly the salted seal hash, or undefined where the hash is not a SHA-256 hex digest. */
export function buildSolanaMemoInstruction(hashHex: string): SolanaMemoInstruction | undefined {
  if (!/^[0-9a-f]{64}$/.test(hashHex)) return undefined;
  return {
    chain: "Solana",
    programId: SOLANA_MEMO_PROGRAM_ID,
    accounts: [],
    dataBase64: bytesToBase64(new TextEncoder().encode(hashHex)),
    dataText: hashHex,
  };
}

export type AnchorBuildOutcome =
  | { readonly ok: true; readonly tx: EthereumAnchorTransaction | SolanaMemoInstruction; readonly walletRoutes: readonly string[]; readonly suggestion: string }
  | { readonly ok: false; readonly reason: string; readonly message: string };

/**
 * Builds the anchor transaction for one party while the record is sealed, for that party to sign and pay
 * for in its own wallet (Ethereum: an injected wallet or WalletConnect; Solana: wallet-standard wallets, or
 * Mobile Wallet Adapter in the Expo app). The platform holds no wallet, no keys, and pays no fees, and
 * anchoring is optional: refusing here never blocks sealing, release, or anything else.
 */
export async function buildAnchorTransaction(
  store: EncryptedDocumentStore,
  input: { readonly party: Party; readonly chain: Chain; readonly ethereumFromAddress?: string },
): Promise<AnchorBuildOutcome> {
  const records = await store.recordsState();
  if (records.seal.tag !== "Sealed") {
    return { ok: false, reason: "not-sealed", message: "There is no sealed record standing to anchor: anchoring is offered only while a record is sealed, and it is optional either way." };
  }
  if (input.chain === "Ethereum") {
    const tx = buildEthereumAnchorTransaction({ hashHex: records.sealHash, fromAddress: input.ethereumFromAddress ?? "" });
    if (tx === undefined) {
      return { ok: false, reason: "bad-address", message: "Building the Ethereum anchor needs this party's own wallet address for the zero-value self-send, so nothing was built." };
    }
    return { ok: true, tx, walletRoutes: ["injected wallet", "WalletConnect"], suggestion: FRESH_WALLET_SUGGESTION };
  }
  const tx = buildSolanaMemoInstruction(records.sealHash);
  if (tx === undefined) return { ok: false, reason: "bad-hash", message: "The seal hash is not a SHA-256 digest, so no Solana anchor was built." };
  return { ok: true, tx, walletRoutes: ["wallet-standard wallet", "Mobile Wallet Adapter"], suggestion: FRESH_WALLET_SUGGESTION };
}

/** A party's own Ethereum wallet at the boundary: the platform hands it the built transaction; the wallet alone signs and pays. */
export interface EthereumWallet {
  readonly kind: "injected" | "wallet-connect";
  send(tx: EthereumAnchorTransaction): Promise<string | undefined>;
}

/** A party's own Solana wallet at the boundary: the platform hands it the built Memo instruction; the wallet alone signs and pays. */
export interface SolanaWallet {
  readonly kind: "wallet-standard" | "mobile-wallet-adapter";
  send(ix: SolanaMemoInstruction): Promise<string | undefined>;
}

/** The public read-only RPC endpoints the real reader defaults to; the owner confirms or replaces them before any live anchoring check. */
export const PUBLIC_CHAIN_RPC = {
  ethereum: "https://ethereum-rpc.publicnode.com",
  solana: "https://api.mainnet-beta.solana.com",
} as const;

/**
 * What the platform's own read-only chain query says about one anchor transaction: whether it is finalized,
 * and the data it carries. `unavailable` means the query cannot presently show the transaction — the RPC
 * could not be reached, or the transaction has aged out of the node's lookup window (a Solana signature
 * outside the recent-status cache, an Ethereum hash a pruned node no longer indexes) — as opposed to an
 * answer that the transaction stands there unfinalized. An anchor was verified finalized when it was
 * recorded; one that can no longer be shown either way never blocks a release afterwards.
 */
export interface ChainAnchorStatus {
  readonly finalized: boolean;
  readonly data: string | undefined;
  readonly unavailable?: boolean;
  /** The wallet address that sent the transaction (Ethereum `from`, Solana fee payer), where the query shows it. */
  readonly signer?: string;
}

/** The read-only RPC boundary: finality and carried data, asked of the chain itself, never of the party. */
export interface ChainAnchorReader {
  ethereumStatus(txId: string): Promise<ChainAnchorStatus>;
  solanaStatus(txId: string): Promise<ChainAnchorStatus>;
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 decoding for a Solana memo instruction's data as a read-only RPC returns it. */
export function base58Decode(text: string): Uint8Array | undefined {
  if (text === "") return new Uint8Array(0);
  const bytes: number[] = [0];
  for (const char of text) {
    const value = BASE58_ALPHABET.indexOf(char);
    if (value < 0) return undefined;
    let carry = value;
    for (let index = bytes.length - 1; index >= 0; index--) {
      carry += 58 * (bytes[index] ?? 0);
      bytes[index] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.unshift(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  while (zeros < text.length && text[zeros] === "1") zeros++;
  const body = bytes[0] === 0 ? bytes.slice(1) : bytes;
  return Uint8Array.from([...new Array(zeros).fill(0), ...body]);
}

/** Base58 encoding, for a Solana transaction signature as a wallet returns it. */
export function base58Encode(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits: number[] = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let index = digits.length - 1; index >= 0; index--) {
      carry += 256 * (digits[index] ?? 0);
      digits[index] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.unshift(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const body = digits[0] === 0 ? digits.slice(1) : digits;
  return "1".repeat(zeros) + body.map((digit) => BASE58_ALPHABET[digit] ?? "").join("");
}

/** The fake chain reader behind the fake wallets: a sent fake transaction stands finalized with exactly the data it carried. Dev and tests only. */
export class LocalFakeChainAnchorReader implements ChainAnchorReader {
  private readonly ethereum = new Map<string, ChainAnchorStatus>();
  private readonly solana = new Map<string, ChainAnchorStatus>();

  registerEthereum(txId: string, data: string, signer?: string): void {
    this.ethereum.set(txId, { finalized: true, data, signer });
  }

  registerSolana(txId: string, dataText: string, signer?: string): void {
    this.solana.set(txId, { finalized: true, data: dataText, signer });
  }

  async ethereumStatus(txId: string): Promise<ChainAnchorStatus> {
    return this.ethereum.get(txId) ?? { finalized: false, data: undefined };
  }

  async solanaStatus(txId: string): Promise<ChainAnchorStatus> {
    return this.solana.get(txId) ?? { finalized: false, data: undefined };
  }
}

/** A recorded-responses chain reader for tests: answers from the recorded finality and data per transaction id, and nothing else. */
export class RecordedChainAnchorReader implements ChainAnchorReader {
  private readonly ethereum: Readonly<Record<string, ChainAnchorStatus>>;
  private readonly solana: Readonly<Record<string, ChainAnchorStatus>>;

  constructor(recorded: { readonly ethereum?: Readonly<Record<string, ChainAnchorStatus>>; readonly solana?: Readonly<Record<string, ChainAnchorStatus>> }) {
    this.ethereum = recorded.ethereum ?? {};
    this.solana = recorded.solana ?? {};
  }

  async ethereumStatus(txId: string): Promise<ChainAnchorStatus> {
    return this.ethereum[txId] ?? { finalized: false, data: undefined };
  }

  async solanaStatus(txId: string): Promise<ChainAnchorStatus> {
    return this.solana[txId] ?? { finalized: false, data: undefined };
  }
}

/** The fake Ethereum wallet for dev runs and tests: sends the built transaction into the fake reader and returns its id; no real transaction is signed or sent. */
export class FakeEthereumWallet implements EthereumWallet {
  readonly kind: "injected" | "wallet-connect";
  readonly sent: EthereumAnchorTransaction[] = [];
  private readonly reader: LocalFakeChainAnchorReader | undefined;
  private counter = 0;

  constructor(kind: "injected" | "wallet-connect" = "injected", reader?: LocalFakeChainAnchorReader) {
    this.kind = kind;
    this.reader = reader;
  }

  async send(tx: EthereumAnchorTransaction): Promise<string> {
    this.sent.push(tx);
    const txId = `0x${await sha256Hex(new TextEncoder().encode(`${JSON.stringify(tx)}:${this.counter++}`))}`;
    this.reader?.registerEthereum(txId, tx.data, tx.from);
    return txId;
  }
}

/** The fake Solana wallet for dev runs and tests: sends the built Memo instruction into the fake reader and returns its signature; no real transaction is signed or sent. */
export class FakeSolanaWallet implements SolanaWallet {
  readonly kind: "wallet-standard" | "mobile-wallet-adapter";
  readonly sent: SolanaMemoInstruction[] = [];
  readonly fromPubkey: string | undefined;
  private readonly reader: LocalFakeChainAnchorReader | undefined;
  private counter = 0;

  constructor(kind: "wallet-standard" | "mobile-wallet-adapter" = "wallet-standard", reader?: LocalFakeChainAnchorReader, fromPubkey?: string) {
    this.kind = kind;
    this.reader = reader;
    this.fromPubkey = fromPubkey;
  }

  async send(ix: SolanaMemoInstruction): Promise<string> {
    this.sent.push(ix);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${JSON.stringify(ix)}:${this.counter++}`));
    const txId = base58Encode(new Uint8Array(digest));
    this.reader?.registerSolana(txId, ix.dataText, this.fromPubkey);
    return txId;
  }
}

/** An EIP-1193 injected Ethereum provider as a browser wallet exposes it (window.ethereum). */
export interface EthereumInjectedProvider {
  request(args: { readonly method: string; readonly params?: unknown }): Promise<unknown>;
}

/**
 * The injected-wallet client: asks the party's own browser wallet for its account, then hands it the
 * built zero-value self-send to sign and pay. The platform never sees a key; the wallet alone signs.
 * A WalletConnect wallet in a dApp browser surfaces through this same injected provider.
 */
export class BrowserInjectedWallet implements EthereumWallet {
  readonly kind = "injected" as const;
  address: string | undefined;
  private readonly provider: EthereumInjectedProvider;

  constructor(provider: EthereumInjectedProvider) {
    this.provider = provider;
  }

  async connect(): Promise<string | undefined> {
    const accounts = await this.provider.request({ method: "eth_requestAccounts" }).catch(() => undefined);
    const first = Array.isArray(accounts) ? accounts.find((account) => typeof account === "string") : undefined;
    this.address = typeof first === "string" ? first : undefined;
    return this.address;
  }

  async send(tx: EthereumAnchorTransaction): Promise<string | undefined> {
    const from = this.address ?? (await this.connect());
    if (from === undefined) return undefined;
    const sent = { from, to: from, value: "0x0", data: tx.data };
    const txId = await this.provider.request({ method: "eth_sendTransaction", params: [sent] }).catch(() => undefined);
    return typeof txId === "string" && txId !== "" ? txId : undefined;
  }
}

function shortvec(length: number): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  let rest = length;
  do {
    let byte = rest & 0x7f;
    rest >>= 7;
    if (rest > 0) byte |= 0x80;
    bytes.push(byte);
  } while (rest > 0);
  return Uint8Array.from(bytes) as Uint8Array<ArrayBuffer>;
}

/**
 * Serializes the unsigned legacy Solana transaction carrying one Memo instruction: the fee payer signs
 * in the party's wallet, the Memo program is the only instruction, and the data is exactly the seal
 * hash text. Returns undefined where a key or the blockhash is not 32 bytes.
 */
export function buildSolanaMemoTransaction(input: {
  readonly feePayerPubkey: string;
  readonly dataText: string;
  readonly recentBlockhash: string;
}): Uint8Array<ArrayBuffer> | undefined {
  const feePayer = base58Decode(input.feePayerPubkey);
  const memoProgram = base58Decode(SOLANA_MEMO_PROGRAM_ID);
  const blockhash = base58Decode(input.recentBlockhash);
  if (feePayer?.length !== 32 || memoProgram?.length !== 32 || blockhash?.length !== 32) return undefined;
  const data = new TextEncoder().encode(input.dataText);
  const instruction = concatBytes(Uint8Array.from([1]), shortvec(0), shortvec(data.length), data);
  const message = concatBytes(
    Uint8Array.from([1, 0, 0]),
    shortvec(2),
    feePayer,
    memoProgram,
    blockhash,
    shortvec(1),
    instruction,
  );
  return concatBytes(shortvec(1), new Uint8Array(64), message);
}

/** A wallet-standard wallet as the discovery protocol exposes it: named features over plain inputs and outputs. */
export interface WalletStandardWalletLike {
  readonly name?: string;
  readonly features: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly accounts?: readonly { readonly address: string }[];
}

const walletStandardFeature = (
  wallet: WalletStandardWalletLike,
  feature: string,
  method: string,
): ((input: never) => Promise<unknown>) | undefined => {
  const featureValue = wallet.features[feature];
  if (!isRecord(featureValue)) return undefined;
  const fn = featureValue[method];
  return typeof fn === "function" ? (fn as (input: never) => Promise<unknown>) : undefined;
};

/**
 * Discovers wallet-standard wallets in this browser the standard way: wallets answer the app-ready
 * event by registering themselves. Returns only wallets offering solana:signAndSendTransaction.
 * Mobile Wallet Adapter is the same wallet-standard signing surface inside the Expo app's native shell.
 */
interface WalletStandardWindowLike {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
  dispatchEvent(event: unknown): boolean;
  CustomEvent: new (type: string, init?: { readonly detail?: unknown }) => unknown;
}

export function discoverWalletStandardWallets(): WalletStandardWalletLike[] {
  const win = (globalThis as unknown as { readonly window?: WalletStandardWindowLike }).window;
  if (win === undefined) return [];
  const wallets: WalletStandardWalletLike[] = [];
  const register = (wallet: unknown): void => {
    if (isRecord(wallet) && isRecord(wallet.features) && !wallets.includes(wallet as unknown as WalletStandardWalletLike)) {
      wallets.push(wallet as unknown as WalletStandardWalletLike);
    }
  };
  const onRegister = (event: unknown): void => {
    const detail = isRecord(event) ? event.detail : undefined;
    register(isRecord(detail) ? detail.wallet : undefined);
  };
  win.addEventListener("wallet-standard:register-wallet", onRegister);
  try {
    win.dispatchEvent(new win.CustomEvent("wallet-standard:app-ready", { detail: { register } }));
  } finally {
    win.removeEventListener("wallet-standard:register-wallet", onRegister);
  }
  return wallets.filter((wallet) => walletStandardFeature(wallet, "solana:signAndSendTransaction", "signAndSendTransaction") !== undefined);
}

type BlockhashFetch = (url: string, body: string) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;

const defaultBlockhashFetch: BlockhashFetch = async (url, body) => {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
  return { ok: response.ok, json: () => response.json() as Promise<unknown> };
};

/**
 * The wallet-standard client: connects the party's own Solana wallet, fetches a recent blockhash by
 * read-only RPC, serializes the Memo transaction, and hands it to the wallet to sign and send. The
 * platform holds no keys and pays no fees; it learns only the returned signature and the wallet address.
 */
export class WalletStandardSolanaWallet implements SolanaWallet {
  readonly kind = "wallet-standard" as const;
  address: string | undefined;
  private readonly wallet: WalletStandardWalletLike;
  private readonly rpcUrl: string;
  private readonly fetchFn: BlockhashFetch;

  constructor(wallet: WalletStandardWalletLike, rpcUrl: string = PUBLIC_CHAIN_RPC.solana, fetchFn: BlockhashFetch = defaultBlockhashFetch) {
    this.wallet = wallet;
    this.rpcUrl = rpcUrl;
    this.fetchFn = fetchFn;
  }

  async connect(): Promise<string | undefined> {
    const connect = walletStandardFeature(this.wallet, "standard:connect", "connect");
    if (connect !== undefined) {
      const result = await (connect as (input: { readonly silent: boolean }) => Promise<unknown>)({ silent: false }).catch(() => undefined);
      const accounts = isRecord(result) && Array.isArray(result.accounts) ? result.accounts : undefined;
      const first = accounts?.find((account) => isRecord(account) && typeof account.address === "string");
      if (isRecord(first) && typeof first.address === "string") this.address = first.address;
    }
    if (this.address === undefined) {
      const first = this.wallet.accounts?.find((account) => typeof account.address === "string");
      this.address = first?.address;
    }
    return this.address;
  }

  async send(ix: SolanaMemoInstruction): Promise<string | undefined> {
    const feePayer = this.address ?? (await this.connect());
    const signAndSend = walletStandardFeature(this.wallet, "solana:signAndSendTransaction", "signAndSendTransaction");
    if (feePayer === undefined || signAndSend === undefined) return undefined;
    let blockhash: string | undefined;
    try {
      const response = await this.fetchFn(this.rpcUrl, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "finalized" }] }));
      if (!response.ok) return undefined;
      const body = await response.json();
      const value = isRecord(body) && isRecord(body.result) ? body.result.value : undefined;
      blockhash = isRecord(value) && typeof value.blockhash === "string" ? value.blockhash : undefined;
    } catch {
      return undefined;
    }
    if (blockhash === undefined) return undefined;
    const transaction = buildSolanaMemoTransaction({ feePayerPubkey: feePayer, dataText: ix.dataText, recentBlockhash: blockhash });
    if (transaction === undefined) return undefined;
    const signatures = await (
      signAndSend as (inputs: readonly { readonly transaction: Uint8Array; readonly chain: string }[]) => Promise<unknown>
    )([{ transaction, chain: "solana:mainnet" }]).catch(() => undefined);
    const first = Array.isArray(signatures) ? signatures.find((signature) => signature instanceof Uint8Array) : undefined;
    return first instanceof Uint8Array && first.length > 0 ? base58Encode(first) : undefined;
  }
}

type RpcFetch = (
  url: string,
  init: { readonly method: string; readonly headers: Record<string, string>; readonly body: string },
) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;

const defaultRpcFetch: RpcFetch = async (url, init) => {
  const response = await fetch(url, { method: init.method, headers: init.headers, body: init.body });
  return { ok: response.ok, json: () => response.json() as Promise<unknown> };
};

/**
 * The platform's own read-only RPC reader: Ethereum finality is the tx's block at or before the finalized
 * block with the tx input as its data; Solana finality is the finalized commitment with the Memo
 * instruction's data as its data. Read-only only; it never signs or sends anything.
 */
export class HttpChainAnchorReader implements ChainAnchorReader {
  private readonly ethereumUrl: string;
  private readonly solanaUrl: string;
  private readonly fetchFn: RpcFetch;

  constructor(ethereumRpcUrl: string, solanaRpcUrl: string, fetchFn: RpcFetch = defaultRpcFetch) {
    this.ethereumUrl = ethereumRpcUrl;
    this.solanaUrl = solanaRpcUrl;
    this.fetchFn = fetchFn;
  }

  private async rpc(url: string, method: string, params: unknown): Promise<{ readonly reachable: boolean; readonly result: unknown }> {
    try {
      const response = await this.fetchFn(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!response.ok) return { reachable: false, result: undefined };
      const body = await response.json();
      return isRecord(body) ? { reachable: true, result: body.result } : { reachable: false, result: undefined };
    } catch {
      return { reachable: false, result: undefined };
    }
  }

  async ethereumStatus(txId: string): Promise<ChainAnchorStatus> {
    const txCall = await this.rpc(this.ethereumUrl, "eth_getTransactionByHash", [txId]);
    if (!txCall.reachable) return { finalized: false, data: undefined, unavailable: true };
    const tx = txCall.result;
    if (!isRecord(tx) || typeof tx.input !== "string") return { finalized: false, data: undefined, unavailable: true };
    const data = tx.input.toLowerCase();
    const signer = typeof tx.from === "string" ? tx.from : undefined;
    if (typeof tx.blockNumber !== "string") return { finalized: false, data, signer };
    const blockNumber = parseInt(tx.blockNumber, 16);
    const finalizedCall = await this.rpc(this.ethereumUrl, "eth_getBlockByNumber", ["finalized", false]);
    if (!finalizedCall.reachable) return { finalized: false, data, unavailable: true, signer };
    const finalizedBlock = finalizedCall.result;
    if (!isRecord(finalizedBlock) || typeof finalizedBlock.number !== "string") return { finalized: false, data, signer };
    return { finalized: Number.isSafeInteger(blockNumber) && parseInt(finalizedBlock.number, 16) >= blockNumber, data, signer };
  }

  async solanaStatus(txId: string): Promise<ChainAnchorStatus> {
    const statusesCall = await this.rpc(this.solanaUrl, "getSignatureStatuses", [[txId], { searchTransactionHistory: true }]);
    if (!statusesCall.reachable) return { finalized: false, data: undefined, unavailable: true };
    const statuses = statusesCall.result;
    const first = isRecord(statuses) && Array.isArray(statuses.value) ? statuses.value[0] : undefined;
    if (first === undefined || first === null) return { finalized: false, data: undefined, unavailable: true };
    if (!isRecord(first) || first.confirmationStatus !== "finalized") return { finalized: false, data: undefined };
    const txCall = await this.rpc(this.solanaUrl, "getTransaction", [txId, { commitment: "finalized", encoding: "json", maxSupportedTransactionVersion: 0 }]);
    if (!txCall.reachable) return { finalized: false, data: undefined, unavailable: true };
    const tx = txCall.result;
    if (!isRecord(tx) || !isRecord(tx.transaction) || !isRecord(tx.transaction.message)) return { finalized: false, data: undefined, unavailable: true };
    const message = tx.transaction.message;
    const accountKeys = Array.isArray(message.accountKeys) ? message.accountKeys : [];
    const keyAt = (index: number): string | undefined => {
      const key = accountKeys[index];
      if (typeof key === "string") return key;
      return isRecord(key) && typeof key.pubkey === "string" ? key.pubkey : undefined;
    };
    const signer = keyAt(0);
    const instructions = message.instructions;
    if (!Array.isArray(instructions)) return { finalized: true, data: undefined, signer };
    for (const instruction of instructions) {
      if (!isRecord(instruction)) continue;
      const programId =
        typeof instruction.programId === "string"
          ? instruction.programId
          : typeof instruction.programIdIndex === "number"
            ? keyAt(instruction.programIdIndex)
            : instruction.program === "spl-memo" && typeof instruction.programId === "string"
              ? instruction.programId
              : undefined;
      if (programId !== SOLANA_MEMO_PROGRAM_ID) continue;
      if (typeof instruction.parsed === "string") return { finalized: true, data: instruction.parsed, signer };
      if (typeof instruction.data === "string") {
        const decoded = base58Decode(instruction.data);
        return { finalized: true, data: decoded === undefined ? instruction.data : new TextDecoder().decode(decoded), signer };
      }
      return { finalized: true, data: undefined, signer };
    }
    return { finalized: true, data: undefined, signer };
  }
}

export type AnchorRecordOutcome =
  | { readonly ok: true; readonly state: Records }
  | { readonly ok: false; readonly reason: string; readonly message: string; readonly state: Records };

const expectedAnchorData = (chain: Chain, sealHash: string): string => (chain === "Ethereum" ? `0x${sealHash}` : sealHash);

const anchorStatusOf = async (reader: ChainAnchorReader, chain: Chain, txId: string): Promise<ChainAnchorStatus> =>
  chain === "Ethereum" ? reader.ethereumStatus(txId) : reader.solanaStatus(txId);

const anchorDataMatches = (chain: Chain, data: string | undefined, sealHash: string): boolean =>
  data !== undefined && data.toLowerCase() === expectedAnchorData(chain, sealHash).toLowerCase();

/**
 * Records one party's anchor in the audit log, only after the platform's own read-only query shows the
 * transaction finalized carrying exactly the seal hash and sent by the wallet address bound to this
 * party at build time (`expectedSigner`, always required). An unfinalized, wrong-data, or someone else's
 * transaction records nothing and credits nobody; anchoring stays optional and never blocks anything else.
 */
export async function recordAnchorVerified(
  store: EncryptedDocumentStore,
  input: { readonly party: Party; readonly chain: Chain; readonly txId: string; readonly expectedSigner: string },
  reader: ChainAnchorReader,
): Promise<AnchorRecordOutcome> {
  const refuse = (reason: string, message: string, state: Records): AnchorRecordOutcome => ({ ok: false, reason, message, state });
  let records = await store.recordsState();
  if (records.seal.tag !== "Sealed") {
    return refuse("not-sealed", "An anchor is recorded only while the record stands sealed, so nothing was recorded.", records);
  }
  if (input.txId === "") return refuse("bad-tx", "No transaction id was given, so nothing was recorded.", records);
  const status = await anchorStatusOf(reader, input.chain, input.txId);
  if (status.unavailable === true) {
    return refuse(
      "rpc-unavailable",
      `The platform's own read-only ${input.chain} query could not be answered just now, so nothing was recorded. Anchoring is optional and blocks nothing; it can be recorded once the query answers.`,
      records,
    );
  }
  if (!status.finalized) {
    return refuse(
      "not-finalized",
      `The ${input.chain} anchor is not shown finalized by the platform's own read-only query yet, so nothing was recorded. Anchoring is optional and blocks nothing.`,
      records,
    );
  }
  if (!anchorDataMatches(input.chain, status.data, records.sealHash)) {
    return refuse("data-mismatch", `The ${input.chain} transaction does not carry exactly the seal hash, so nothing was recorded.`, records);
  }
  const signerMatches =
    status.signer !== undefined &&
    (input.chain === "Ethereum" ? status.signer.toLowerCase() === input.expectedSigner.toLowerCase() : status.signer === input.expectedSigner);
  if (!signerMatches) {
    return refuse(
      "signer-mismatch",
      `The ${input.chain} transaction was sent by ${status.signer ?? "another wallet"}, not by the wallet address named for this party's anchor, so nothing was recorded for this party.`,
      records,
    );
  }
  const normalizedSigner = input.chain === "Ethereum" ? input.expectedSigner.toLowerCase() : input.expectedSigner;
  if (!signerBoundTo(records, input.party, input.chain, normalizedSigner)) {
    return refuse(
      "signer-not-bound",
      `The ${input.chain} wallet address named for this party's anchor is not the wallet bound to this party for that chain, so nothing was recorded for this party.`,
      records,
    );
  }
  if (records.anchors.some((anchor) => anchor.chain === input.chain && anchor.tx === input.txId)) {
    return refuse("already-recorded", "This anchor is already recorded for the seal, so it was not recorded twice.", records);
  }
  records = await store.applyRecordsEvent(
    { type: "recordAnchor", party: input.party, chain: input.chain, tx: input.txId, txHash: records.sealHash, finalized: true, signer: normalizedSigner, signerVerified: true },
    "Platform",
  );
  if (!records.anchors.some((anchor) => anchor.chain === input.chain && anchor.tx === input.txId && anchor.party === input.party)) {
    return refuse("machine-refused", "The records rules refused the anchor, so nothing was recorded.", records);
  }
  return { ok: true, state: records };
}

/** The release-time re-verification: both stored tokens against the seal hash, the sealed bytes against the salted hash, and every recorded anchor by fresh read-only query. */
export interface SealVerification {
  readonly tokensVerified: boolean;
  readonly anchorsVerified: boolean;
  readonly hashHex: string;
}

/** Re-verifies the seal at release: the stored record still hashes (with its salt) to the logged seal hash, both timestamp tokens still verify against it, and every recorded anchor still stands finalized with exactly that hash. */
export async function verifySealForRelease(store: EncryptedDocumentStore, reader: ChainAnchorReader): Promise<SealVerification> {
  const records = await store.recordsState();
  const payload = await sealedPayloadOf(store);
  if (payload === undefined || records.sealHash === "" || payload.hashHex !== records.sealHash) {
    return { tokensVerified: false, anchorsVerified: false, hashHex: records.sealHash };
  }
  const recomputed = await saltedHashHex(payload.proposalBytes, payload.saltHex).catch(() => "");
  const tokensVerified =
    recomputed === payload.hashHex &&
    payload.tokens[0].authority !== payload.tokens[1].authority &&
    payload.tokens[0].authority === records.tsaFirst &&
    payload.tokens[1].authority === records.tsaSecond &&
    (await verifyTimestampToken(payload.tokens[0], payload.hashHex)) &&
    (await verifyTimestampToken(payload.tokens[1], payload.hashHex));
  let anchorsVerified = true;
  for (const anchor of records.anchors) {
    const status = await anchorStatusOf(reader, anchor.chain, anchor.tx);
    if (status.unavailable === true) continue;
    if (!status.finalized || !anchorDataMatches(anchor.chain, status.data, records.sealHash)) anchorsVerified = false;
  }
  return { tokensVerified, anchorsVerified, hashHex: records.sealHash };
}

export type ReleaseOutcome =
  | { readonly ok: true; readonly state: Records; readonly proposalBytes: string; readonly reason: "JointRequest" | "TribunalOrder" }
  | { readonly ok: false; readonly reason: string; readonly message: string; readonly state: Records };

/** Records one party's ask to unseal while the record stands sealed; a release still needs both asks, or a tribunal's order. */
export async function askToUnsealRecord(store: EncryptedDocumentStore, party: Party): Promise<AnchorRecordOutcome> {
  const records = await store.recordsState();
  if (records.seal.tag !== "Sealed") {
    return { ok: false, reason: "not-sealed", message: "Only a sealed record can be asked to be released, so no ask was recorded.", state: records };
  }
  if (!recordsEnabled(records, { type: "askToUnseal" }, party)) {
    return { ok: false, reason: "machine-refused", message: "The records rules refused this ask, so no ask was recorded.", state: records };
  }
  return { ok: true, state: await store.applyRecordsEvent({ type: "askToUnseal" }, party) };
}

async function releaseSeal(
  store: EncryptedDocumentStore,
  reader: ChainAnchorReader,
  apply: (tokensVerified: boolean, anchorsVerified: boolean) => Promise<Records>,
  ready: (records: Records) => boolean,
  reason: "JointRequest" | "TribunalOrder",
  notReadyMessage: string,
): Promise<ReleaseOutcome> {
  const records = await store.recordsState();
  if (records.seal.tag !== "Sealed" || !ready(records)) {
    return { ok: false, reason: "not-ready", message: notReadyMessage, state: records };
  }
  const verification = await verifySealForRelease(store, reader);
  if (!verification.tokensVerified) {
    return {
      ok: false,
      reason: "tokens-unverified",
      message: "The seal was not released: a stored timestamp token no longer verifies against the seal hash, or the sealed record no longer matches it. Nothing was released.",
      state: records,
    };
  }
  if (!verification.anchorsVerified) {
    return {
      ok: false,
      reason: "anchors-unverified",
      message: "The seal was not released: a recorded anchor no longer stands finalized carrying exactly the seal hash on re-check. Nothing was released.",
      state: records,
    };
  }
  const next = await apply(true, true);
  if (next.seal.tag !== "Unsealed" || next.seal.reason !== reason) {
    return { ok: false, reason: "machine-refused", message: "The records rules refused the release, so nothing was released.", state: next };
  }
  const payload = await sealedPayloadOf(store);
  return { ok: true, state: next, proposalBytes: payload?.proposalBytes ?? "", reason };
}

/** Releases the sealed record on both parties' joint request, after re-verifying the tokens and every recorded anchor. */
export async function unsealJointly(store: EncryptedDocumentStore, reader: ChainAnchorReader): Promise<ReleaseOutcome> {
  return releaseSeal(
    store,
    reader,
    (tokensVerified, anchorsVerified) => store.applyRecordsEvent({ type: "unsealJointly", tokensVerified, anchorsVerified }, "Platform"),
    (records) => records.unsealAsks.includes("Claimant") && records.unsealAsks.includes("Respondent"),
    "JointRequest",
    "A joint release needs both parties' asks to unseal first, so nothing was released.",
  );
}

/** Releases the sealed record on a tribunal's order recorded only after the merits are decided, after re-verifying the tokens and every recorded anchor. */
export async function unsealByTribunalOrder(
  store: EncryptedDocumentStore,
  reader: ChainAnchorReader,
  meritsDecided: boolean,
): Promise<ReleaseOutcome> {
  if (!meritsDecided) {
    const records = await store.recordsState();
    return {
      ok: false,
      reason: "merits-not-decided",
      message: "A tribunal's order releases the seal only after the tribunal has decided the merits, so nothing was released.",
      state: records,
    };
  }
  return releaseSeal(
    store,
    reader,
    (tokensVerified, anchorsVerified) => store.applyRecordsEvent({ type: "unsealByOrder", meritsDecided: true, tokensVerified, anchorsVerified }, "Operator"),
    () => true,
    "TribunalOrder",
    "Only a sealed record can be released by a tribunal's order, so nothing was released.",
  );
}
