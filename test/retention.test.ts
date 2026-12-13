// spec/records.md, "Story: Delete documents after a dispute closes"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"; spec/records.md, "A dispute's material is held from the start, and retention counts from close"
// A closed real dispute's retention, walked through the per-dispute encrypted store at its boundary: the contract
// and a party's submissions are stored, the close is recorded in the dispute's day domain, and the records
// clock's effects delete in storage what they cover — documents and AI working files at 90 days, the records
// (the sealed final proposal under the kept key, the stored final proposal, the signature envelopes) after
// 7 years — while the deletion log holds only what was deleted and the day. Storage keys beyond the document
// store's own are named exactly as the worker names them (liveRun the AI working file, liveProposal and
// deliveredProposal the final proposal, esignEnvelope: the signature records), and the 7-year records are
// written through the store's encrypted record path exactly as the worker writes them, so their raw storage
// holds no plaintext. All material is invented.
import { describe, expect, it } from "vitest";
import {
  alwaysDocumentsGoWhenDue,
  alwaysDocumentsStayUntilDue,
  alwaysRecordsGoAfterSevenYears,
  alwaysRecordsKeptSevenYears,
} from "../gen/records.ts";
import { DAY_MS, EncryptedDocumentStore, memoryAdapter, textBytes, type StorageAdapter } from "../src/documents.ts";
import { LocalFakeESignProvider, awardSignatureFor, signAwardEnvelope } from "../src/signatures.ts";

const CANARY = "retention canary 4821: the delivered price schedule";

const EXTRA = {
  documentKeys: ["liveRun"],
  recordKeys: ["liveProposal", "deliveredProposal"],
  recordPrefixes: ["esignEnvelope:"],
} as const;

async function closedStore(): Promise<{ adapter: StorageAdapter; store: EncryptedDocumentStore }> {
  const adapter = memoryAdapter();
  const store = new EncryptedDocumentStore(adapter);
  await store.addContractDocuments(
    [
      {
        title: "contract.txt",
        owner: "Claimant",
        tier: "Shared",
        language: "en",
        bytes: textBytes(`[demo sample] ${CANARY}`),
        extractedText: CANARY,
        extraction: "extracted",
      },
    ],
    60000,
  );
  await store.addSubmissionDocuments([
    {
      title: "claim.txt",
      owner: "Claimant",
      tier: "Confidential",
      language: "en",
      bytes: textBytes(CANARY),
      extractedText: CANARY,
      extraction: "extracted",
    },
  ]);
  await store.setPrivateLimit("Claimant", { given: true, amount: 12345 });
  await store.putSealedRecord({ proposalBytes: CANARY, saltHex: "ab".repeat(16), hashHex: "cd".repeat(32) });
  await adapter.put("liveRun", JSON.stringify({ stage: "done", note: CANARY }));
  await store.putEncryptedText("liveProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
  await store.putEncryptedText("deliveredProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
  await store.encryptedAdapter().put("esignEnvelope:xyz", JSON.stringify({ documentHash: "cd".repeat(32) }));
  await store.recordClose(10, true, false);
  return { adapter, store };
}

describe("retention after close", () => {
  // spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"
  it("deletes the documents and working files 90 days after close, keeps the records readable for 7 years, then deletes them too", async () => {
    const { adapter, store } = await closedStore();
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt", "claim.txt"]);
    expect((await store.retentionView()).documentsDueDay).toBe(100);
    expect((await store.retentionView()).recordsDueDay).toBe(2565);

    const beforeDue = await store.sweep(0, 99, EXTRA);
    expect(beforeDue.documentsDeleted).toBe(false);
    expect(await adapter.get("liveRun")).toBeDefined();
    expect(alwaysDocumentsStayUntilDue(await store.recordsState())).toBe(true);

    const atDue = await store.sweep(0, 100, EXTRA);
    expect(atDue.documentsDeleted).toBe(true);
    expect(atDue.recordsDeleted).toBe(false);
    expect(atDue.log).toEqual([{ tag: "Deleted", what: "Documents", day: 100 }]);
    expect(JSON.stringify(atDue.log)).not.toContain(CANARY);
    expect(JSON.stringify(atDue.log)).not.toContain("contract.txt");
    expect(await store.listDocuments()).toEqual([]);
    expect(await adapter.keysWithPrefix("document:")).toEqual([]);
    expect(await adapter.keysWithPrefix("privateLimit:")).toEqual([]);
    expect(await adapter.get("documentIndex")).toBeUndefined();
    expect(await adapter.get("liveRun")).toBeUndefined();
    const records = await store.recordsState();
    expect(alwaysDocumentsGoWhenDue(records)).toBe(true);
    expect(alwaysRecordsKeptSevenYears(records)).toBe(true);
    expect(await store.sealedRecord()).toMatchObject({ proposalBytes: CANARY });
    expect(await adapter.get("encryptionKey")).toBeDefined();
    expect(await adapter.get("liveProposal")).toBeDefined();
    expect(await adapter.get("esignEnvelope:xyz")).toBeDefined();

    const beforeSevenYears = await store.sweep(0, 2564, EXTRA);
    expect(beforeSevenYears.recordsDeleted).toBe(false);
    expect(await store.sealedRecord()).toMatchObject({ proposalBytes: CANARY });

    const atSevenYears = await store.sweep(0, 2565, EXTRA);
    expect(atSevenYears.recordsDeleted).toBe(true);
    expect(atSevenYears.log).toContainEqual({ tag: "Deleted", what: "Archive", day: 2565 });
    expect(JSON.stringify(atSevenYears.log)).not.toContain(CANARY);
    expect(alwaysRecordsGoAfterSevenYears(await store.recordsState())).toBe(true);
    expect(await store.sealedRecord()).toBeUndefined();
    expect(await adapter.get("encryptionKey")).toBeUndefined();
    expect(await adapter.get("liveProposal")).toBeUndefined();
    expect(await adapter.get("deliveredProposal")).toBeUndefined();
    expect(await adapter.get("esignEnvelope:xyz")).toBeUndefined();
    expect((await store.retentionView()).recordsHeld).toBe(false);
  });

  // spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"
  it("one party's ask alone does not keep the documents; both parties' asks do, until the records go", async () => {
    const { adapter, store } = await closedStore();
    const asked = await store.askToKeepDocuments("Claimant");
    expect([...asked.keepAsks]).toEqual(["Claimant"]);
    const swept = await store.sweep(0, 100, EXTRA);
    expect(swept.documentsDeleted).toBe(true);
    expect(await store.listDocuments()).toEqual([]);

    const kept = await closedStore();
    await kept.store.askToKeepDocuments("Claimant");
    const both = await kept.store.askToKeepDocuments("Respondent");
    expect([...both.keepAsks].sort()).toEqual(["Claimant", "Respondent"]);
    expect((await kept.store.retentionView()).bothPartiesAsked).toBe(true);
    const pastDue = await kept.store.sweep(0, 1000, EXTRA);
    expect(pastDue.documentsDeleted).toBe(false);
    expect((await kept.store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt", "claim.txt"]);
    expect(await kept.adapter.get("liveRun")).toBeDefined();
    const atSevenYears = await kept.store.sweep(0, 2565, EXTRA);
    expect(atSevenYears.documentsDeleted).toBe(true);
    expect(atSevenYears.recordsDeleted).toBe(true);
    expect(atSevenYears.log).toContainEqual({ tag: "Deleted", what: "Documents", day: 2565 });
    expect(atSevenYears.log).toContainEqual({ tag: "Deleted", what: "Archive", day: 2565 });
    expect(await kept.store.listDocuments()).toEqual([]);
    expect(await kept.store.sealedRecord()).toBeUndefined();
  });

  // spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "A dispute's material is held from the start, and retention counts from close"
  it("keeps are asked only by a party after close, and an unclosed dispute's material is never swept", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    await store.addContractDocuments(
      [
        {
          title: "contract.txt",
          owner: "Claimant",
          tier: "Shared",
          language: "en",
          bytes: textBytes(CANARY),
          extractedText: CANARY,
          extraction: "extracted",
        },
      ],
      60000,
    );
    expect([...(await store.askToKeepDocuments("Claimant")).keepAsks]).toEqual([]);
    const swept = await store.sweep(999_999 * DAY_MS, 999_999, EXTRA);
    expect(swept.documentsDeleted).toBe(false);
    expect(swept.recordsDeleted).toBe(false);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);

    const { store: closed } = await closedStore();
    expect([...(await closed.askToKeepDocuments("Platform")).keepAsks]).toEqual([]);
    expect([...(await closed.askToKeepDocuments("Operator")).keepAsks]).toEqual([]);
  });

  // spec/records.md, "Records are kept for 7 years"
  it("keeps every 7-year record encrypted under the dispute key, reads it back, migrates legacy plaintext on read, and deletes it all with the key at 7 years", async () => {
    const { adapter, store } = await closedStore();
    const encrypted = store.encryptedAdapter();
    const company = "Canary Company 4821 Ltd";
    await store.putEncryptedText("reviewRecord", JSON.stringify({ version: 1, originalBytes: CANARY, reviewerEmail: "reviewer-canary@example.test" }));
    await store.putEncryptedText("awardDisclosure", JSON.stringify({ version: 1, items: [CANARY], arbitratorEmail: "arbitrator-canary@example.test" }));
    await store.putEncryptedText("companyChecks", JSON.stringify([{ party: "Claimant", companyName: company, status: "passed" }]));
    await store.putEncryptedText("companyName:Claimant", company);
    await store.putEncryptedText("fakeChainAnchors", JSON.stringify({ ethereum: { tx1: { finalized: true, signer: "0xcanarysigner" } } }));
    const provider = new LocalFakeESignProvider(encrypted);
    const signed = await provider.signEnvelope({ disputeId: "dispute-canary", party: "Claimant", version: 1, documentHash: "cd".repeat(32), nowMs: 123 });
    const awardSigned = await signAwardEnvelope(encrypted, {
      disputeId: "dispute-canary",
      neutralId: 3,
      arbitratorEmail: "award-signer-canary@example.test",
      version: 1,
      documentHash: "cd".repeat(32),
      nowMs: 456,
    });

    const rawAll = async () => {
      const named = ["liveProposal", "deliveredProposal", "proposalQuotedDocIds", "reviewRecord", "awardDisclosure", "companyChecks", "fakeChainAnchors"];
      const prefixed = ["esignEnvelope:", "awardSignature:", "companyName:", "anchorSigner:", "releaseNotice:"];
      const keys = [...named, ...(await Promise.all(prefixed.map((prefix) => adapter.keysWithPrefix(prefix)))).flat()];
      return (await Promise.all(keys.map(async (key) => (await adapter.get(key)) ?? ""))).join("\n");
    };
    const raw = await rawAll();
    expect(raw).not.toContain(CANARY);
    expect(raw).not.toContain(company);
    expect(raw).not.toContain("reviewer-canary@example.test");
    expect(raw).not.toContain("arbitrator-canary@example.test");
    expect(raw).not.toContain("award-signer-canary@example.test");
    expect(raw).not.toContain("I have authority to bind");
    expect(raw).not.toContain("0xcanarysigner");

    expect(JSON.parse((await store.encryptedText("liveProposal")) ?? "{}")).toMatchObject({ bytes: CANARY, version: 1 });
    expect(JSON.parse((await store.encryptedText("deliveredProposal")) ?? "{}")).toMatchObject({ bytes: CANARY, version: 1 });
    expect(JSON.parse((await store.encryptedText("reviewRecord")) ?? "{}")).toMatchObject({ originalBytes: CANARY });
    expect(JSON.parse((await store.encryptedText("awardDisclosure")) ?? "{}")).toMatchObject({ items: [CANARY] });
    expect(JSON.parse((await store.encryptedText("companyChecks")) ?? "[]")).toEqual([{ party: "Claimant", companyName: company, status: "passed" }]);
    expect(await store.encryptedText("companyName:Claimant")).toBe(company);
    expect(await provider.recordFor({ disputeId: "dispute-canary", party: "Claimant", version: 1, documentHash: "cd".repeat(32) })).toMatchObject({
      id: signed.id,
      status: "completed",
    });
    expect(
      await awardSignatureFor(encrypted, { disputeId: "dispute-canary", version: 1, documentHash: "cd".repeat(32) }),
    ).toMatchObject({ id: awardSigned.id, arbitratorEmail: "award-signer-canary@example.test" });

    const allRecords = {
      recordKeys: [...EXTRA.recordKeys, "reviewRecord", "awardDisclosure", "companyChecks", "proposalQuotedDocIds", "fakeChainAnchors"],
      recordPrefixes: [...EXTRA.recordPrefixes, "awardSignature:", "companyName:", "anchorSigner:", "releaseNotice:"],
      documentKeys: EXTRA.documentKeys,
    } as const;
    const atNinety = await store.sweep(0, 100, allRecords);
    expect(atNinety.documentsDeleted).toBe(true);
    expect(await store.encryptedText("liveProposal")).toContain(CANARY);
    expect(await adapter.get("encryptionKey")).toBeDefined();

    const atSevenYears = await store.sweep(0, 2565, allRecords);
    expect(atSevenYears.recordsDeleted).toBe(true);
    for (const key of ["liveProposal", "deliveredProposal", "reviewRecord", "awardDisclosure", "companyChecks", "fakeChainAnchors", "companyName:Claimant", "encryptionKey", "sealedRecord"]) {
      expect(await adapter.get(key)).toBeUndefined();
    }
    expect(await adapter.keysWithPrefix("esignEnvelope:")).toEqual([]);
    expect(await adapter.keysWithPrefix("awardSignature:")).toEqual([]);
    expect(await store.encryptedText("liveProposal")).toBeUndefined();
    expect(await store.sealedRecord()).toBeUndefined();
    expect((await store.retentionView()).recordsHeld).toBe(false);
    expect((await store.recordsState()).log).toContainEqual({ tag: "Deleted", what: "Archive", day: 2565 });
  });

  // spec/records.md, "Records are kept for 7 years"
  it("migrates a legacy plaintext 7-year record to encrypted storage on read", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    await store.addContractDocuments(
      [{ title: "contract.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" }],
      60000,
    );
    await adapter.put("liveProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
    await adapter.put("companyName:Respondent", "Legacy Canary Company 4821");
    expect((await adapter.get("liveProposal")) ?? "").toContain(CANARY);
    expect(JSON.parse((await store.encryptedText("liveProposal")) ?? "{}")).toMatchObject({ bytes: CANARY, version: 1 });
    expect(await store.encryptedText("companyName:Respondent")).toBe("Legacy Canary Company 4821");
    const rawLive = (await adapter.get("liveProposal")) ?? "";
    const rawCompany = (await adapter.get("companyName:Respondent")) ?? "";
    expect(rawLive).not.toContain(CANARY);
    expect(rawCompany).not.toContain("Legacy Canary Company 4821");
    expect(JSON.parse((await store.encryptedText("liveProposal")) ?? "{}")).toMatchObject({ bytes: CANARY, version: 1 });
  });

  // spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "A dispute's material is held from the start, and retention counts from close"
  it("never lets a demo clock delete real material standing in the same store", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    await store.addDocuments(
      [{ title: "demo.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes("demo canary"), extractedText: "demo canary", extraction: "extracted" }],
      1000,
      0,
    );
    await store.addContractDocuments(
      [{ title: "contract.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" }],
      60000,
    );
    await store.addSubmissionDocuments([
      { title: "claim.txt", owner: "Claimant", tier: "Confidential", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" },
    ]);
    await store.setPrivateLimit("Claimant", { given: true, amount: 12345 });

    const swept = await store.sweep(7 * DAY_MS, 7, EXTRA);
    expect(swept.documentsDeleted).toBe(false);
    expect(swept.recordsDeleted).toBe(false);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["demo.txt", "contract.txt", "claim.txt"]);
    expect(await adapter.get("encryptionKey")).toBeDefined();
    expect((await store.recordsState()).docsHeld).toBe(true);
    expect(await store.privateLimitOf("Claimant")).toEqual({ given: true, amount: 12345 });

    const demoOnlyAdapter = memoryAdapter();
    const demoOnly = new EncryptedDocumentStore(demoOnlyAdapter);
    await demoOnly.addDocuments(
      [{ title: "demo.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes("demo canary"), extractedText: "demo canary", extraction: "extracted" }],
      1000,
      0,
    );
    const demoSwept = await demoOnly.sweep(7 * DAY_MS, 7, EXTRA);
    expect(demoSwept.documentsDeleted).toBe(true);
    expect(await demoOnly.listDocuments()).toEqual([]);
    expect(await demoOnlyAdapter.get("encryptionKey")).toBeUndefined();
  });
});
