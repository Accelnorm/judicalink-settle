// spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Release and settlement record the close date"; spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
// The e-signature boundary (src/signatures.ts): the local fake completes an envelope bound to the exact delivered
// proposal bytes only for the party who states their authority, signing again reuses the same envelope, a signature
// on an old version never carries to a new one, and the signed agreement both parties download is built only from
// a settled record whose audit log stores each party's authority statement for the version signed.
import { describe, expect, it } from "vitest";
import {
  acknowledge,
  canSign,
  deliver,
  draft,
  file,
  initial as disputeInitial,
  join,
  pay,
  recordService,
  respond,
  sign,
  startRun,
  verifyCompany,
  type Dispute,
} from "../gen/dispute.ts";
import { memoryAdapter } from "../src/documents.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import { buildProposalContent, canonicalProposalBytes, proposalHash } from "../src/proposal.ts";
import { LocalFakeTimestampAuthority } from "../src/sealed.ts";
import {
  AUTHORITY_STATEMENT,
  ESIGN_CONSENT_STATEMENT,
  LocalFakeESignProvider,
  NativeESignProvider,
  buildSettlementAgreement,
  type SignatureRecord,
} from "../src/signatures.ts";

const delivered = (): Dispute => {
  let state = file(disputeInitial, "Claimant", sampleFiling, "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)");
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 500, [1], 500);
  return deliver(state, "Platform");
};

const proposalFor = (version: number) =>
  buildProposalContent({
    version,
    merits: {
      merits: 500,
      chancePercent: 50,
      damages: 1000,
      claimantCosts: 0,
      respondentCosts: 0,
      timeAdjustment: 0,
      reasoning: "The shared record shows the sum is due.",
      evidence: [1],
      citations: [],
    },
    dealTerms: "Payable in three monthly instalments after signing.",
    citations: [],
    limitsSignal: "NotWithinBothLimits",
    respondentAbsent: false,
  });

describe("accept and sign", () => {
  // spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
  it("above the verification threshold, a party cannot sign until their company check has passed", () => {
    let state = file(disputeInitial, "Claimant", { ...sampleFiling, amount: 300000 }, "PersonSession");
    state = pay(state, "Claimant", "PersonSession");
    state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)");
    state = acknowledge(state, "Respondent", "PersonSession");
    state = pay(state, "Respondent", "PersonSession");
    state = join(state, "Respondent");
    state = startRun(state, "Platform");
    state = draft(state, "Platform", 500, [1], 500);
    state = deliver(state, "Platform");
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(false);
    expect(canSign(state, "Respondent", true, "PersonSession")).toBe(false);
    state = verifyCompany(state, "Platform", "Claimant", true);
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(true);
    expect(canSign(state, "Respondent", true, "PersonSession")).toBe(false);
    state = verifyCompany(state, "Platform", "Respondent", false);
    expect(canSign(state, "Respondent", true, "PersonSession")).toBe(false);
    state = verifyCompany(state, "Platform", "Respondent", true);
    const settled = sign(sign(state, "Claimant", true, "PersonSession"), "Respondent", true, "PersonSession");
    expect(settled.phase).toBe("Settled");
    expect(settled.verified).toEqual(expect.arrayContaining(["Claimant", "Respondent"]));
  });

  // spec/dispute.md, "A Mode B result binds only when every party signed the same version"
  it("signing needs the authority statement, and the settled log stores it for each signer", () => {
    const state = delivered();
    expect(canSign(state, "Claimant", false, "PersonSession")).toBe(false);
    expect(canSign(state, "Claimant", true, "PersonSession")).toBe(true);
    const half = sign(state, "Claimant", true, "PersonSession");
    expect(half.phase).toBe("Delivered");
    expect(half.signatures).toEqual(["Claimant"]);
    const settled = sign(half, "Respondent", true, "PersonSession");
    expect(settled.phase).toBe("Settled");
    expect(settled.closedOn).toBe(settled.today);
    expect(settled.log.filter((entry) => entry.tag === "SignedEntry")).toEqual([
      { tag: "SignedEntry", signer: "Claimant", version: 1, authority: true },
      { tag: "SignedEntry", signer: "Respondent", version: 1, authority: true },
    ]);
    // A fully signed version never changes: nothing may be signed, responded to or run again.
    expect(canSign(settled, "Claimant", true, "PersonSession")).toBe(false);
  });

  // spec/dispute.md, "A new version cancels partial signatures"
  it("a new version cancels a partial signature, so the old one binds nobody", () => {
    const half = sign(delivered(), "Claimant", true, "PersonSession");
    expect(half.signatures).toEqual(["Claimant"]);
    let next = respond(half, "Claimant");
    next = startRun(next, "Platform");
    next = draft(next, "Platform", 600, [1], 600);
    expect(next.current.version).toBe(2);
    expect(next.signatures).toEqual([]);
    const deliveredSecond = deliver(next, "Platform");
    const settledSecond = sign(sign(deliveredSecond, "Respondent", true, "PersonSession"), "Claimant", true, "PersonSession");
    expect(settledSecond.phase).toBe("Settled");
    expect(settledSecond.log.filter((entry) => entry.tag === "SignedEntry" && entry.authority === true)).toEqual([
      { tag: "SignedEntry", signer: "Claimant", version: 1, authority: true },
      { tag: "SignedEntry", signer: "Respondent", version: 2, authority: true },
      { tag: "SignedEntry", signer: "Claimant", version: 2, authority: true },
    ]);
  });

  // spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
  it("the fake provider completes an envelope bound to the exact bytes, reusing it on a retry", async () => {
    const store = memoryAdapter();
    const provider = new LocalFakeESignProvider(store);
    const hash = await proposalHash(canonicalProposalBytes(proposalFor(1)));
    const input = { disputeId: "d1", party: "Claimant" as const, version: 1, documentHash: hash, nowMs: 1000 };
    const created = await provider.createEnvelope(input);
    expect(created.status).toBe("created");
    expect(created.authorityStatement).toBe(AUTHORITY_STATEMENT);
    const signed = await provider.signEnvelope(input);
    expect(signed.id).toBe(created.id);
    expect(signed.status).toBe("completed");
    expect(signed.signedAtMs).toBe(1000);
    expect(signed.audit.map((event) => event.action)).toEqual(["envelope-created", "signed"]);
    const retry = await provider.signEnvelope({ ...input, nowMs: 2000 });
    expect(retry.id).toBe(signed.id);
    expect(retry.signedAtMs).toBe(1000);
    // Another version, or different bytes, is another envelope: a signature never carries over.
    expect((await provider.signEnvelope({ ...input, version: 2 })).id).not.toBe(signed.id);
    expect(await provider.recordFor({ disputeId: "d1", party: "Respondent", version: 1, documentHash: hash })).toBeUndefined();
    expect(await provider.recordFor({ disputeId: "d1", party: "Claimant", version: 1, documentHash: hash })).toEqual(signed);
    expect(await provider.recordFor({ disputeId: "d1", party: "Claimant", version: 1, documentHash: "0".repeat(64) })).toBeUndefined();
  });

  // spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Release and settlement record the close date"
  it("builds the one signed agreement both parties download, only from a settled record with both stored statements", async () => {
    const store = memoryAdapter();
    const provider = new LocalFakeESignProvider(store);
    const proposal = proposalFor(1);
    const hash = await proposalHash(canonicalProposalBytes(proposal));
    const settled = sign(sign(delivered(), "Claimant", true, "PersonSession"), "Respondent", true, "PersonSession");
    const claimantRecord = await provider.signEnvelope({ disputeId: "d1", party: "Claimant", version: 1, documentHash: hash, nowMs: 10 });
    const respondentRecord = await provider.signEnvelope({ disputeId: "d1", party: "Respondent", version: 1, documentHash: hash, nowMs: 20 });
    const both: readonly SignatureRecord[] = [claimantRecord, respondentRecord];

    const agreement = await buildSettlementAgreement({ disputeId: "d1", state: settled, proposal, documentHash: hash, records: both });
    expect(agreement?.version).toBe(1);
    expect(agreement?.closedOn).toBe(settled.closedOn);
    expect(agreement?.text).toContain("Settlement agreement for dispute d1");
    expect(agreement?.text).toContain(`Proposal version 1 (SHA-256 ${hash})`);
    expect(agreement?.text).toContain("Merits number: $500");
    expect(agreement?.text).toContain("Payable in three monthly instalments after signing.");
    expect(agreement?.text).toContain(`Claimant signed at 1970-01-01T00:00:00.010Z (envelope ${claimantRecord.id}`);
    expect(agreement?.text).toContain(`Respondent signed at 1970-01-01T00:00:00.020Z (envelope ${respondentRecord.id}`);
    expect(agreement?.text.split(AUTHORITY_STATEMENT).length).toBe(3);
    expect(agreement?.text).not.toContain("12345");
    expect(agreement?.hash).toBe(await proposalHash(agreement?.text ?? ""));

    // Not settled yet, one envelope missing, or envelopes for other bytes: no agreement is built.
    const half = sign(delivered(), "Claimant", true, "PersonSession");
    expect(await buildSettlementAgreement({ disputeId: "d1", state: half, proposal, documentHash: hash, records: both })).toBeUndefined();
    expect(await buildSettlementAgreement({ disputeId: "d1", state: settled, proposal, documentHash: hash, records: [claimantRecord] })).toBeUndefined();
    expect(
      await buildSettlementAgreement({ disputeId: "d1", state: settled, proposal, documentHash: "0".repeat(64), records: both }),
    ).toBeUndefined();
  });

  it("NativeESignProvider records typed name, ESIGN consent, IP/email metadata, dual RFC 3161 timestamps, and ExecutionCertificate", async () => {
    const store = memoryAdapter();
    const tsa1 = new LocalFakeTimestampAuthority("DigiCert");
    const tsa2 = new LocalFakeTimestampAuthority("Sectigo");
    const provider = new NativeESignProvider(store, [tsa1, tsa2]);
    const proposal = proposalFor(1);
    const hash = await proposalHash(canonicalProposalBytes(proposal));
    const settled = sign(sign(delivered(), "Claimant", true, "PersonSession"), "Respondent", true, "PersonSession");

    const claimantRecord = await provider.signEnvelope({
      disputeId: "d-native",
      party: "Claimant",
      version: 1,
      documentHash: hash,
      nowMs: 1_700_000_000_000,
      signerName: "Jane Doe",
      signerTitle: "General Counsel, Acme Inc.",
      signerEmail: "jane@acme.example",
      clientIp: "203.0.113.10",
      userAgent: "TestAgent/1.0",
    });
    const respondentRecord = await provider.signEnvelope({
      disputeId: "d-native",
      party: "Respondent",
      version: 1,
      documentHash: hash,
      nowMs: 1_700_000_060_000,
      signerName: "John Smith",
      signerTitle: "CEO, Beta LLC",
      signerEmail: "john@beta.example",
      clientIp: "203.0.113.20",
      userAgent: "TestAgent/2.0",
    });

    expect(claimantRecord.provider).toBe("native-esign");
    expect(claimantRecord.devOnly).toBe(false);
    expect(claimantRecord.signerName).toBe("Jane Doe");
    expect(claimantRecord.consentStatement).toBe(ESIGN_CONSENT_STATEMENT);
    expect(claimantRecord.signatureHash).toMatch(/^[0-9a-f]{64}$/);
    expect(claimantRecord.timestamps?.map((t) => t.authority)).toEqual(["DigiCert", "Sectigo"]);

    // Retry returns the exact same completed envelope idempotently.
    const retry = await provider.signEnvelope({
      disputeId: "d-native",
      party: "Claimant",
      version: 1,
      documentHash: hash,
      nowMs: 1_700_000_999_000,
      signerName: "Different Name",
    });
    expect(retry).toEqual(claimantRecord);

    const agreement = await buildSettlementAgreement({
      disputeId: "d-native",
      state: settled,
      proposal,
      documentHash: hash,
      records: [claimantRecord, respondentRecord],
    });
    expect(agreement?.text).toContain("/s/ Jane Doe, General Counsel, Acme Inc.");
    expect(agreement?.text).toContain("/s/ John Smith, CEO, Beta LLC");
    expect(agreement?.text).toContain("ESIGN/UETA native electronic signature");
    expect(agreement?.text).toContain("RFC 3161 timestamps: DigiCert");
    expect(agreement?.text).not.toContain("preview mode");
    expect(agreement?.certificate?.signatures).toHaveLength(2);
    expect(agreement?.certificate?.signatures[0]?.timestamps).toHaveLength(2);
    expect(agreement?.certificate?.agreementHash).toBe(agreement?.hash);
  });
});
