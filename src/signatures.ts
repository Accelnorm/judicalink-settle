// spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Release and settlement record the close date"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"
// The e-signature boundary, faked locally because a real e-signature provider is a paid production service that
// cannot be reset here (the payments boundary in src/payments.ts is the pattern): the vendor chosen for the real
// service is DocuSign (an established provider with an audit trail, valid under ESIGN and UETA), and its sandbox
// and production accounts are blocked on the owner. Nothing is sent to any outside service in this build: the
// local fake keeps each party's envelope and its audit trail in this dispute's own store, bound to the exact
// delivered proposal bytes by version and SHA-256 hash, and the machine's `sign` event is applied only for a
// completed envelope after the signer states their authority.
import type { Dispute } from "../gen/dispute.ts";
import type { StorageAdapter } from "./documents.ts";
import type { ProposalContent } from "./proposal.ts";
import type { TimestampAuthority, TimestampToken } from "./sealed.ts";
import type { Party } from "./submissions.ts";

/** The statement each signer makes, shown before signing and stored with their signature. */
export const AUTHORITY_STATEMENT = "I have authority to bind my company, and I sign this version on its behalf.";

/** The ESIGN/UETA electronic-transaction consent statement recorded with every native electronic signature. */
export const ESIGN_CONSENT_STATEMENT =
  "I consent to conduct this transaction electronically under the US ESIGN Act and UETA, and I intend my typed name and click to serve as my legally binding electronic signature.";

/** Optional audit metadata captured from the authenticated signing session. */
export interface SignerAuditInput {
  readonly signerName?: string;
  readonly signerTitle?: string;
  readonly signerEmail?: string;
  readonly clientIp?: string;
  readonly userAgent?: string;
}

/** One arbitrator's completed adoption signature for one exact award version. */
export interface AwardSignatureRecord {
  readonly id: string;
  readonly disputeId: string;
  readonly neutralId: number;
  readonly arbitratorEmail: string;
  readonly arbitratorName?: string;
  readonly version: number;
  readonly documentHash: string;
  readonly statement: string;
  readonly consentStatement?: string;
  readonly status: "completed";
  readonly provider: "native-esign" | "local-fake";
  readonly devOnly?: boolean;
  readonly signedAtMs: number;
  readonly clientIp?: string;
  readonly userAgent?: string;
  readonly signatureHash?: string;
  readonly timestamps?: readonly TimestampToken[];
  readonly audit: readonly { readonly atMs: number; readonly action: string }[];
}

/** The statement the arbitrator makes, shown before signing and stored with their adoption signature. */
export const ARBITRATOR_ADOPTION_STATEMENT =
  "I have reviewed the AI-drafted award on the shared record and adopt it as my own reasoned award. I sign it as the arbitrator.";

const awardSignatureKey = (input: { readonly disputeId: string; readonly version: number; readonly documentHash: string }): string =>
  `awardSignature:${input.disputeId}:${input.version}:${input.documentHash}`;

/** The arbitrator's adoption signature stored for this exact award bytes, or undefined where none stands. */
export async function awardSignatureFor(
  store: StorageAdapter,
  input: { readonly disputeId: string; readonly version: number; readonly documentHash: string },
): Promise<AwardSignatureRecord | undefined> {
  const raw = await store.get(awardSignatureKey(input));
  if (raw === undefined) return undefined;
  try {
    const parsed = JSON.parse(raw) as AwardSignatureRecord;
    return parsed.disputeId === input.disputeId &&
      parsed.version === input.version &&
      parsed.documentHash === input.documentHash &&
      parsed.status === "completed" &&
      parsed.statement === ARBITRATOR_ADOPTION_STATEMENT &&
      typeof parsed.id === "string" &&
      typeof parsed.arbitratorEmail === "string" &&
      typeof parsed.signedAtMs === "number" &&
      Array.isArray(parsed.audit)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

async function collectTimestamps(hashHex: string, authorities?: readonly TimestampAuthority[]): Promise<readonly TimestampToken[]> {
  if (authorities === undefined || authorities.length === 0) return [];
  const results = await Promise.all(
    authorities.map(async (authority) => {
      try {
        return await authority.requestTimestamp(hashHex);
      } catch {
        return undefined;
      }
    }),
  );
  return results.filter((token): token is TimestampToken => token !== undefined);
}

/** Signs one exact award text for the named arbitrator; signing the same bytes again returns the same record. */
export async function signAwardEnvelope(
  store: StorageAdapter,
  input: {
    readonly disputeId: string;
    readonly neutralId: number;
    readonly arbitratorEmail: string;
    readonly arbitratorName?: string;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
    readonly provider?: "native-esign" | "local-fake";
    readonly clientIp?: string;
    readonly userAgent?: string;
    readonly authorities?: readonly TimestampAuthority[];
  },
): Promise<AwardSignatureRecord> {
  const existing = await awardSignatureFor(store, input);
  if (existing !== undefined && existing.neutralId === input.neutralId && existing.arbitratorEmail === input.arbitratorEmail) return existing;
  const provider = input.provider ?? "local-fake";
  const signatureHash = await sha256Hex(
    [
      "JUDICALINK_AWARD_SIGNATURE_V1",
      input.disputeId,
      String(input.neutralId),
      input.arbitratorEmail,
      input.arbitratorName ?? "",
      String(input.version),
      input.documentHash,
      String(input.nowMs),
      ARBITRATOR_ADOPTION_STATEMENT,
    ].join("\n"),
  );
  const timestamps = provider === "native-esign" ? await collectTimestamps(signatureHash, input.authorities) : [];
  const record: AwardSignatureRecord = {
    id: provider === "native-esign" ? `jlk-award_${randomHex(12)}` : `dev-award_${randomHex(12)}`,
    disputeId: input.disputeId,
    neutralId: input.neutralId,
    arbitratorEmail: input.arbitratorEmail,
    ...(input.arbitratorName !== undefined && input.arbitratorName.trim() !== "" ? { arbitratorName: input.arbitratorName.trim() } : {}),
    version: input.version,
    documentHash: input.documentHash,
    statement: ARBITRATOR_ADOPTION_STATEMENT,
    ...(provider === "native-esign" ? { consentStatement: ESIGN_CONSENT_STATEMENT } : {}),
    status: "completed",
    provider,
    ...(provider === "local-fake" ? { devOnly: true } : { devOnly: false }),
    signedAtMs: input.nowMs,
    ...(input.clientIp !== undefined && input.clientIp !== "" ? { clientIp: input.clientIp } : {}),
    ...(input.userAgent !== undefined && input.userAgent !== "" ? { userAgent: input.userAgent } : {}),
    signatureHash,
    ...(timestamps.length > 0 ? { timestamps } : {}),
    audit: [
      { atMs: input.nowMs, action: "signed" },
      ...(timestamps.length > 0 ? [{ atMs: input.nowMs, action: `rfc3161-timestamped:${timestamps.map((t) => t.authority).join(",")}` }] : []),
    ],
  };
  await store.put(awardSignatureKey(input), JSON.stringify(record));
  return record;
}

const ENVELOPE_PREFIX = "esignEnvelope:";

/** One party's e-signature envelope for one delivered proposal version. */
export interface SignatureRecord {
  readonly id: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly version: number;
  readonly documentHash: string;
  readonly authorityStatement: string;
  readonly consentStatement?: string;
  readonly signerName?: string;
  readonly signerTitle?: string;
  readonly signerEmail?: string;
  readonly clientIp?: string;
  readonly userAgent?: string;
  readonly signatureHash?: string;
  readonly timestamps?: readonly TimestampToken[];
  readonly status: "created" | "completed";
  readonly provider: "native-esign" | "local-fake";
  readonly devOnly?: boolean;
  readonly createdAtMs: number;
  readonly signedAtMs: number | null;
  readonly audit: readonly { readonly atMs: number; readonly action: string }[];
}

/** The e-signature provider at the boundary: create an envelope for one signer and one document, sign it, read it back. */
export interface ESignProvider {
  createEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
  }): Promise<SignatureRecord>;
  signEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
    readonly signerName?: string;
    readonly signerTitle?: string;
    readonly signerEmail?: string;
    readonly clientIp?: string;
    readonly userAgent?: string;
  }): Promise<SignatureRecord>;
  recordFor(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
  }): Promise<SignatureRecord | undefined>;
}

const randomHex = (bytes: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const envelopeKey = (input: { readonly disputeId: string; readonly party: Party; readonly version: number; readonly documentHash: string }): string =>
  `${ENVELOPE_PREFIX}${input.disputeId}:${input.party}:${input.version}:${input.documentHash}`;

/** A stored envelope read back at the boundary: only this dispute's envelope for this party, version and document, with its audit trail intact. */
const asRecord = (raw: string, input: { readonly disputeId: string; readonly party: Party; readonly version: number; readonly documentHash: string }): SignatureRecord | undefined => {
  try {
    const parsed = JSON.parse(raw) as SignatureRecord;
    return parsed.disputeId === input.disputeId &&
      parsed.party === input.party &&
      parsed.version === input.version &&
      parsed.documentHash === input.documentHash &&
      typeof parsed.id === "string" &&
      parsed.authorityStatement === AUTHORITY_STATEMENT &&
      typeof parsed.createdAtMs === "number" &&
      (parsed.signedAtMs === null || typeof parsed.signedAtMs === "number") &&
      Array.isArray(parsed.audit)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
};

/** The local fake provider: envelopes kept in the dispute's storage, signed in place, never sent anywhere. */
export class LocalFakeESignProvider implements ESignProvider {
  private readonly store: StorageAdapter;

  constructor(store: StorageAdapter) {
    this.store = store;
  }

  private async stored(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
  }): Promise<SignatureRecord | undefined> {
    const raw = await this.store.get(envelopeKey(input));
    return raw === undefined ? undefined : asRecord(raw, input);
  }

  async createEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
  }): Promise<SignatureRecord> {
    const existing = await this.stored(input);
    if (existing !== undefined) return existing;
    const record: SignatureRecord = {
      id: `dev-esign_${randomHex(12)}`,
      disputeId: input.disputeId,
      party: input.party,
      version: input.version,
      documentHash: input.documentHash,
      authorityStatement: AUTHORITY_STATEMENT,
      status: "created",
      provider: "local-fake",
      devOnly: true,
      createdAtMs: input.nowMs,
      signedAtMs: null,
      audit: [{ atMs: input.nowMs, action: "envelope-created" }],
    };
    await this.store.put(envelopeKey(input), JSON.stringify(record));
    return record;
  }

  async signEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
  }): Promise<SignatureRecord> {
    const existing = await this.stored(input);
    if (existing !== undefined && existing.status === "completed") return existing;
    const created = existing ?? (await this.createEnvelope(input));
    const completed: SignatureRecord = {
      ...created,
      status: "completed",
      signedAtMs: input.nowMs,
      audit: [...created.audit, { atMs: input.nowMs, action: "signed" }],
    };
    await this.store.put(envelopeKey(input), JSON.stringify(completed));
    return completed;
  }

  async recordFor(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
  }): Promise<SignatureRecord | undefined> {
    return this.stored(input);
  }
}

/**
 * Native ESIGN/UETA electronic-signature provider: binds each party's typed legal name, verified email,
 * IP/user-agent audit trail, and authority + ESIGN consent statements to the exact proposal SHA-256 hash,
 * and seals the signature receipt with free RFC 3161 trusted timestamps from independent authorities.
 */
export class NativeESignProvider implements ESignProvider {
  private readonly store: StorageAdapter;
  private readonly authorities: readonly TimestampAuthority[];

  constructor(store: StorageAdapter, authorities: readonly TimestampAuthority[] = []) {
    this.store = store;
    this.authorities = authorities;
  }

  private async stored(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
  }): Promise<SignatureRecord | undefined> {
    const raw = await this.store.get(envelopeKey(input));
    return raw === undefined ? undefined : asRecord(raw, input);
  }

  async createEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
  }): Promise<SignatureRecord> {
    const existing = await this.stored(input);
    if (existing !== undefined) return existing;
    const record: SignatureRecord = {
      id: `jlk-esign_${randomHex(12)}`,
      disputeId: input.disputeId,
      party: input.party,
      version: input.version,
      documentHash: input.documentHash,
      authorityStatement: AUTHORITY_STATEMENT,
      consentStatement: ESIGN_CONSENT_STATEMENT,
      status: "created",
      provider: "native-esign",
      devOnly: false,
      createdAtMs: input.nowMs,
      signedAtMs: null,
      audit: [{ atMs: input.nowMs, action: "envelope-created" }],
    };
    await this.store.put(envelopeKey(input), JSON.stringify(record));
    return record;
  }

  async signEnvelope(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
    readonly nowMs: number;
    readonly signerName?: string;
    readonly signerTitle?: string;
    readonly signerEmail?: string;
    readonly clientIp?: string;
    readonly userAgent?: string;
  }): Promise<SignatureRecord> {
    const existing = await this.stored(input);
    if (existing !== undefined && existing.status === "completed") return existing;
    const created = existing ?? (await this.createEnvelope(input));
    const signerName = input.signerName?.trim() || undefined;
    const signerTitle = input.signerTitle?.trim() || undefined;
    const signerEmail = input.signerEmail?.trim() || undefined;
    const clientIp = input.clientIp?.trim() || undefined;
    const userAgent = input.userAgent?.trim() || undefined;
    const signatureHash = await sha256Hex(
      [
        "JUDICALINK_ESIGN_V1",
        input.disputeId,
        input.party,
        String(input.version),
        input.documentHash,
        signerName ?? "",
        signerTitle ?? "",
        signerEmail ?? "",
        String(input.nowMs),
        AUTHORITY_STATEMENT,
        ESIGN_CONSENT_STATEMENT,
      ].join("\n"),
    );
    const timestamps = await collectTimestamps(signatureHash, this.authorities);
    const completed: SignatureRecord = {
      ...created,
      provider: "native-esign",
      devOnly: false,
      consentStatement: ESIGN_CONSENT_STATEMENT,
      ...(signerName !== undefined ? { signerName } : {}),
      ...(signerTitle !== undefined ? { signerTitle } : {}),
      ...(signerEmail !== undefined ? { signerEmail } : {}),
      ...(clientIp !== undefined ? { clientIp } : {}),
      ...(userAgent !== undefined ? { userAgent } : {}),
      signatureHash,
      ...(timestamps.length > 0 ? { timestamps } : {}),
      status: "completed",
      signedAtMs: input.nowMs,
      audit: [
        ...created.audit,
        { atMs: input.nowMs, action: "signed" },
        ...(timestamps.length > 0 ? [{ atMs: input.nowMs, action: `rfc3161-timestamped:${timestamps.map((t) => t.authority).join(",")}` }] : []),
      ],
    };
    await this.store.put(envelopeKey(input), JSON.stringify(completed));
    return completed;
  }

  async recordFor(input: {
    readonly disputeId: string;
    readonly party: Party;
    readonly version: number;
    readonly documentHash: string;
  }): Promise<SignatureRecord | undefined> {
    return this.stored(input);
  }
}

/** Structured ESIGN/UETA Certificate of Completion & RFC 3161 proof bundle for offline verification. */
export interface ExecutionCertificate {
  readonly schemaVersion: 1;
  readonly disputeId: string;
  readonly proposalVersion: number;
  readonly proposalHash: string;
  readonly agreementHash: string;
  readonly rulesVersion: number;
  readonly closedOn: number;
  readonly signatures: readonly {
    readonly party: Party;
    readonly envelopeId: string;
    readonly provider: "native-esign" | "local-fake";
    readonly signerName?: string;
    readonly signerTitle?: string;
    readonly signerEmail?: string;
    readonly signedAtIso: string;
    readonly authorityStatement: string;
    readonly consentStatement?: string;
    readonly clientIp?: string;
    readonly userAgent?: string;
    readonly signatureHash?: string;
    readonly timestamps: readonly TimestampToken[];
  }[];
}

/** The signed settlement agreement both parties can download: the settled proposal, each stored authority statement and signature audit trail, and the close date. */
export interface SettlementAgreement {
  readonly disputeId: string;
  readonly version: number;
  readonly closedOn: number;
  readonly rulesVersion: number;
  readonly text: string;
  readonly hash: string;
  readonly certificate?: ExecutionCertificate;
}

const signedWithAuthority = (state: Dispute, party: Party): boolean =>
  state.log.some((entry) => entry.tag === "SignedEntry" && entry.signer === party && entry.version === state.current.version && entry.authority === true);

/**
 * Builds the agreement from a settled dispute record alone: undefined unless the dispute settled in Mode B on the
 * current version, both parties' audit-log entries store their authority statement for that version, and each
 * party has a completed envelope for exactly the delivered proposal bytes (`documentHash`). The text is the same
 * whichever party downloads it; it carries no tier 3 material and nothing beyond the delivered proposal both
 * parties already received.
 */
export async function buildSettlementAgreement(input: {
  readonly disputeId: string;
  readonly state: Dispute;
  readonly proposal: ProposalContent;
  readonly documentHash: string;
  readonly records: readonly SignatureRecord[];
  readonly companyNames?: { readonly claimant?: string; readonly respondent?: string };
}): Promise<SettlementAgreement | undefined> {
  const { state } = input;
  if (state.phase !== "Settled" || state.terms.mode !== "ModeB" || state.current.version <= 0) return undefined;
  if (!signedWithAuthority(state, "Claimant") || !signedWithAuthority(state, "Respondent")) return undefined;
  const completedFor = (party: Party): SignatureRecord | undefined =>
    input.records.find(
      (record) =>
        record.party === party &&
        record.status === "completed" &&
        record.version === state.current.version &&
        record.documentHash === input.documentHash &&
        record.authorityStatement === AUTHORITY_STATEMENT,
    );
  const claimant = completedFor("Claimant");
  const respondent = completedFor("Respondent");
  if (claimant === undefined || respondent === undefined) return undefined;
  const proposal = input.proposal;
  const formatPartySignature = (label: "Claimant" | "Respondent", record: SignatureRecord): string[] => {
    const signedAtIso = new Date(record.signedAtMs ?? 0).toISOString();
    if (record.provider === "native-esign") {
      const typedSig = record.signerName !== undefined ? `/s/ ${record.signerName}${record.signerTitle ? `, ${record.signerTitle}` : ""}` : `/s/ ${label} Authorized Signer`;
      const tsaNote =
        record.timestamps !== undefined && record.timestamps.length > 0
          ? `RFC 3161 timestamps: ${record.timestamps.map((t) => `${t.authority} (${new Date(t.genTimeMs).toISOString()})`).join("; ")}.`
          : "RFC 3161 timestamps: none recorded.";
      return [
        `${label}: ${typedSig}${record.signerEmail ? ` <${record.signerEmail}>` : ""}`,
        `  Signed at ${signedAtIso} (envelope ${record.id}, ESIGN/UETA native electronic signature${record.clientIp ? `, IP ${record.clientIp}` : ""}).`,
        `  Authority statement: "${record.authorityStatement}"`,
        `  ESIGN/UETA consent: "${record.consentStatement ?? ESIGN_CONSENT_STATEMENT}"`,
        ...(record.signatureHash !== undefined ? [`  Signature receipt SHA-256: ${record.signatureHash}`] : []),
        `  ${tsaNote}`,
      ];
    }
    return [
      `${label} signed at ${signedAtIso} (envelope ${record.id}, preview mode — no binding e-signature was executed), stating: "${record.authorityStatement}"`,
    ];
  };

  const lines = [
    `Settlement agreement for dispute ${input.disputeId}.`,
    "",
    `Proposal version ${state.current.version} (SHA-256 ${input.documentHash}), signed by both parties, is the settlement agreement.`,
    `The dispute settled and closed on day ${state.closedOn}, recorded in its audit log, under Platform Rules version ${state.rulesVersion}.`,
    "",
    "The proposal both parties signed:",
    `Merits number: $${proposal.merits.number} (chance of the claimant prevailing ${proposal.merits.chancePercent}%; damages if the claimant prevails $${proposal.merits.damages}; claimant's expected costs $${proposal.merits.claimantCosts}; respondent's expected costs $${proposal.merits.respondentCosts}; time adjustment $${proposal.merits.timeAdjustment}).`,
    proposal.merits.reasoning,
    `Deal terms: ${proposal.dealTerms}`,
    `Evidence cited: ${proposal.evidence.join(", ")}.`,
    `Review label: ${proposal.reviewLabel}.`,
    `Limits signal: ${proposal.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"}.`,
    `Cross-check: ${proposal.crossCheckRan ? (proposal.escalated ? "a second model checked this proposal and the gap between the two merits numbers escalated it to a human reviewer" : "a second model checked this proposal without escalating it") : "no second-model cross-check ran on this proposal"}.`,
    "",
    "Signatures & ESIGN/UETA Certificate of Completion:",
    ...formatPartySignature("Claimant", claimant),
    ...formatPartySignature("Respondent", respondent),
    "",
    ...(input.companyNames?.claimant && input.companyNames?.respondent
      ? [`Company verification: the companies checked were the claimant's ${input.companyNames.claimant} and the respondent's ${input.companyNames.respondent}.`]
      : []),
    "Each signer's statement of authority is stored in the dispute's audit log with their signature on this version.",
  ];
  const text = `${lines.join("\n")}\n`;
  const agreementHash = await sha256Hex(text);
  const certificate: ExecutionCertificate = {
    schemaVersion: 1,
    disputeId: input.disputeId,
    proposalVersion: state.current.version,
    proposalHash: input.documentHash,
    agreementHash,
    rulesVersion: state.rulesVersion,
    closedOn: state.closedOn,
    signatures: [claimant, respondent].map((record) => ({
      party: record.party,
      envelopeId: record.id,
      provider: record.provider,
      ...(record.signerName !== undefined ? { signerName: record.signerName } : {}),
      ...(record.signerTitle !== undefined ? { signerTitle: record.signerTitle } : {}),
      ...(record.signerEmail !== undefined ? { signerEmail: record.signerEmail } : {}),
      signedAtIso: new Date(record.signedAtMs ?? 0).toISOString(),
      authorityStatement: record.authorityStatement,
      ...(record.consentStatement !== undefined ? { consentStatement: record.consentStatement } : {}),
      ...(record.clientIp !== undefined ? { clientIp: record.clientIp } : {}),
      ...(record.userAgent !== undefined ? { userAgent: record.userAgent } : {}),
      ...(record.signatureHash !== undefined ? { signatureHash: record.signatureHash } : {}),
      timestamps: record.timestamps ?? [],
    })),
  };
  return {
    disputeId: input.disputeId,
    version: state.current.version,
    closedOn: state.closedOn,
    rulesVersion: state.rulesVersion,
    text,
    hash: agreementHash,
    certificate,
  };
}

/** The arbitrator's signed award both parties can read: the AI-drafted award the named arbitrator adopted as their own reasoned award. */
export interface ArbitratorAward {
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

/**
 * Builds the award from an awarded Mode D record alone: undefined unless the dispute was awarded in Mode D on the
 * current version by a named arbitrator (the audit log's close entry), the award rests on cited evidence, outside
 * material was disclosed before reliance, company verification was resolved, a California award carries the
 * arbitrator's personal-decision confirmation, and the arbitrator's completed adoption signature stands for exactly
 * these award bytes. The text is the same whichever party reads it and carries the non-participation label where
 * the respondent took no part: the award was decided on the evidence, never by default.
 */
export async function buildAwardDocument(input: {
  readonly disputeId: string;
  readonly state: Dispute;
  readonly proposal: ProposalContent;
  readonly documentHash: string;
  readonly arbitratorName: string;
  readonly signature: AwardSignatureRecord | undefined;
  readonly outsideMaterial: readonly string[];
  readonly companyNames?: { readonly claimant?: string; readonly respondent?: string };
}): Promise<ArbitratorAward | undefined> {
  const { state } = input;
  if (state.phase !== "Awarded" || state.terms.mode !== "ModeD" || state.current.version <= 0) return undefined;
  if (state.neutral < 0 || state.current.evidence.length === 0 || !state.outsideMaterialDisclosed) return undefined;
  if (!(state.verified.includes("Claimant") && state.verified.includes("Respondent")) && !state.verificationDecided) return undefined;
  if (state.california && !state.personalDecisionConfirmed) return undefined;
  if (!state.log.some((entry) => entry.tag === "ClosedEntry" && entry.phase === "Awarded" && entry.day === state.closedOn)) return undefined;
  const signature = input.signature;
  if (signature === undefined || signature.status !== "completed") return undefined;
  if (signature.disputeId !== input.disputeId || signature.version !== state.current.version || signature.documentHash !== input.documentHash) return undefined;
  if (signature.neutralId !== state.neutral || signature.statement !== ARBITRATOR_ADOPTION_STATEMENT) return undefined;
  const proposal = input.proposal;
  const seat = state.california ? "California (seat or governing law)" : "New York (the default seat)";
  const lines = [
    `Arbitration award for dispute ${input.disputeId}.`,
    "",
    `Award version ${state.current.version} (SHA-256 ${input.documentHash}), adopted and signed by the arbitrator named below.`,
    `Seat: ${seat}. The dispute was awarded and closed on day ${state.closedOn}, recorded in its audit log, under Platform Rules version ${state.rulesVersion}.`,
    ...(state.respondentAbsent
      ? ["Respondent did not participate: this proceeding went ahead on the evidence and this award was decided on the evidence. It is not a default award."]
      : []),
    "",
    "The award the arbitrator adopted:",
    `Merits number: $${proposal.merits.number} (chance of the claimant prevailing ${proposal.merits.chancePercent}%; damages if the claimant prevails $${proposal.merits.damages}; claimant's expected costs $${proposal.merits.claimantCosts}; respondent's expected costs $${proposal.merits.respondentCosts}; time adjustment $${proposal.merits.timeAdjustment}).`,
    proposal.merits.reasoning,
    `Deal terms: ${proposal.dealTerms}`,
    `Evidence cited: ${proposal.evidence.join(", ")}.`,
    `Limits signal: ${proposal.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"}.`,
    `Cross-check: ${proposal.crossCheckRan ? (proposal.escalated ? "a second model checked this draft and the gap between the two merits numbers escalated it to a human reviewer" : "a second model checked this draft without escalating it") : "no second-model cross-check ran on this draft"}.`,
    "",
    "AI use and disclosures:",
    "The AI drafted this award. Before adopting it, the arbitrator disclosed to the parties the AI-generated material from outside the shared record that the draft relies on:",
    ...(input.outsideMaterial.length > 0
      ? input.outsideMaterial.map((item) => `- ${item}`)
      : ["- No AI-generated material from outside the shared record was identified in this draft; the disclosure recorded that check."]),
    "That disclosure was served to each party to read before adoption and is quoted here from the disclosure record for this award version.",
    ...(state.california
      ? ["California (SB 574): the arbitrator confirmed they decide personally; the award is their own decision, not delegated to AI."]
      : []),
    `Company verification: ${state.verified.includes("Claimant") && state.verified.includes("Respondent") ? "both parties' companies were verified" : "resolved by the arbitrator's recorded decision"}.${input.companyNames?.claimant && input.companyNames?.respondent ? ` The companies checked were the claimant's ${input.companyNames.claimant} and the respondent's ${input.companyNames.respondent}.` : ""}`,
    "",
    "Adoption and signature:",
    ...(signature.provider === "native-esign"
      ? [
          `/s/ ${signature.arbitratorName ?? input.arbitratorName} (${signature.arbitratorEmail}), assigned arbitrator (neutral ${state.neutral}).`,
          `Adopted and signed at ${new Date(signature.signedAtMs).toISOString()} (envelope ${signature.id}, ESIGN/UETA native electronic signature${signature.clientIp ? `, IP ${signature.clientIp}` : ""}), stating: "${signature.statement}"`,
          ...(signature.signatureHash !== undefined ? [`Signature receipt SHA-256: ${signature.signatureHash}`] : []),
          ...(signature.timestamps !== undefined && signature.timestamps.length > 0
            ? [`RFC 3161 timestamps: ${signature.timestamps.map((t) => `${t.authority} (${new Date(t.genTimeMs).toISOString()})`).join("; ")}.`]
            : []),
        ]
      : [
          `${input.arbitratorName} (${signature.arbitratorEmail}), the assigned arbitrator (neutral ${state.neutral}), adopted this AI-drafted award as their own reasoned award and signed it at ${new Date(signature.signedAtMs).toISOString()} (envelope ${signature.id}, preview mode — no binding e-signature was executed), stating: "${signature.statement}"`,
        ]),
  ];
  const text = `${lines.join("\n")}\n`;
  return {
    disputeId: input.disputeId,
    version: state.current.version,
    closedOn: state.closedOn,
    rulesVersion: state.rulesVersion,
    arbitratorName: input.arbitratorName,
    arbitratorEmail: signature.arbitratorEmail,
    neutralId: state.neutral,
    seat,
    respondentAbsent: state.respondentAbsent,
    outsideMaterial: [...input.outsideMaterial],
    text,
    hash: await sha256Hex(text),
  };
}
