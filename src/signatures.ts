// spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Release and settlement record the close date"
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
import type { Party } from "./submissions.ts";

/** The statement each signer makes, shown before signing and stored with their signature. */
export const AUTHORITY_STATEMENT = "I have authority to bind my company, and I sign this version on its behalf.";

const ENVELOPE_PREFIX = "esignEnvelope:";

/** One party's e-signature envelope for one delivered proposal version, as the fake provider keeps it. */
export interface SignatureRecord {
  readonly id: string;
  readonly disputeId: string;
  readonly party: Party;
  readonly version: number;
  readonly documentHash: string;
  readonly authorityStatement: string;
  readonly status: "created" | "completed";
  readonly provider: "local-fake";
  readonly devOnly: true;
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

/** The signed settlement agreement both parties can download: the settled proposal, each stored authority statement and signature audit trail, and the close date. */
export interface SettlementAgreement {
  readonly disputeId: string;
  readonly version: number;
  readonly closedOn: number;
  readonly rulesVersion: number;
  readonly text: string;
  readonly hash: string;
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
    "Signatures:",
    `Claimant signed at ${new Date(claimant.signedAtMs ?? 0).toISOString()} (envelope ${claimant.id}, provider ${claimant.provider}, dev only: no real signature was made in this local build), stating: "${claimant.authorityStatement}"`,
    `Respondent signed at ${new Date(respondent.signedAtMs ?? 0).toISOString()} (envelope ${respondent.id}, provider ${respondent.provider}, dev only: no real signature was made in this local build), stating: "${respondent.authorityStatement}"`,
    "",
    "Each signer's statement of authority is stored in the dispute's audit log with their signature on this version.",
  ];
  const text = `${lines.join("\n")}\n`;
  return {
    disputeId: input.disputeId,
    version: state.current.version,
    closedOn: state.closedOn,
    rulesVersion: state.rulesVersion,
    text,
    hash: await sha256Hex(text),
  };
}
