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
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  alwaysAuditLogKeptAfterRecordsGo,
  alwaysDocumentsGoWhenDue,
  alwaysDocumentsStayUntilDue,
  alwaysRecordsGoAfterSevenYears,
  alwaysRecordsKeptSevenYears,
  stepEndingTheDemoClockEndsNoStart,
} from "../gen/records.ts";
import { DAY_MS, EncryptedDocumentStore, bytesToBase64, documentKekConfigFromEnv, encryptedDisputeStateStore, memoryAdapter, textBytes, type DocumentKekConfig, type StorageAdapter } from "../src/documents.ts";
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
  it("still deletes a genuine demo-only upload within 7 days", async () => {
    const demoOnlyAdapter = memoryAdapter();
    const demoOnly = new EncryptedDocumentStore(demoOnlyAdapter);
    await demoOnly.addDocuments(
      [{ title: "demo.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes("demo canary"), extractedText: "demo canary", extraction: "extracted" }],
      1000,
      20800 * DAY_MS,
    );
    expect((await demoOnly.retentionView()).documentsDueDay).toBe(20807);
    const beforeDue = await demoOnly.sweep(20806 * DAY_MS, 20806, EXTRA);
    expect(beforeDue.documentsDeleted).toBe(false);
    expect((await demoOnly.listDocuments()).map((doc) => doc.title)).toEqual(["demo.txt"]);
    const demoSwept = await demoOnly.sweep(20807 * DAY_MS, 20807, EXTRA);
    expect(demoSwept.documentsDeleted).toBe(true);
    expect(demoSwept.log).toEqual([{ tag: "Deleted", what: "Documents", day: 20807 }]);
    expect(await demoOnly.listDocuments()).toEqual([]);
    expect(await demoOnlyAdapter.get("encryptionKey")).toBeUndefined();
  });

  // spec/records.md, "Real material ends a demo upload"; spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"
  it("ends a pre-filing demo upload when real material arrives, then deletes the real documents 90 days after close and the records after 7 years", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    await store.addDocuments(
      [{ title: "demo.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes("demo canary"), extractedText: "demo canary", extraction: "extracted" }],
      1000,
      20800 * DAY_MS,
    );
    expect(await adapter.get("document:1")).toBeDefined();
    expect((await store.retentionView()).documentsDueDay).toBe(20807);
    const demoStanding = await store.recordsState();
    expect(demoStanding.today).toBe(20800);

    await store.addContractDocuments(
      [{ title: "contract.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" }],
      60000,
    );
    const afterRealArrival = await store.recordsState();
    expect(stepEndingTheDemoClockEndsNoStart(demoStanding, afterRealArrival)).toBe(true);
    expect(afterRealArrival.demo).toBe(false);
    expect(afterRealArrival.started).toBe(false);
    expect(afterRealArrival.today).toBe(0);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    expect(await adapter.get("document:1")).toBeUndefined();
    expect((await store.retentionView()).deletionLog).toEqual([{ tag: "Deleted", what: "Documents", day: 20800 }]);

    await store.addSubmissionDocuments([
      { title: "claim.txt", owner: "Claimant", tier: "Confidential", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" },
    ]);
    await store.setPrivateLimit("Claimant", { given: true, amount: 12345 });
    await store.putSealedRecord({ proposalBytes: CANARY, saltHex: "ab".repeat(16), hashHex: "cd".repeat(32) });
    await adapter.put("liveRun", JSON.stringify({ stage: "done", note: CANARY }));
    await store.putEncryptedText("liveProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
    await store.putEncryptedText("deliveredProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
    await store.encryptedAdapter().put("esignEnvelope:xyz", JSON.stringify({ documentHash: "cd".repeat(32) }));

    const atDemoDeadline = await store.sweep(7 * DAY_MS, 7, EXTRA);
    expect(atDemoDeadline.documentsDeleted).toBe(false);
    expect(atDemoDeadline.recordsDeleted).toBe(false);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt", "claim.txt"]);
    expect(await store.privateLimitOf("Claimant")).toEqual({ given: true, amount: 12345 });
    expect(await adapter.get("encryptionKey")).toBeDefined();

    const closed = await store.recordClose(10, true, false);
    expect(closed.closed).toBe(true);
    expect(closed.demo).toBe(false);
    expect((await store.retentionView()).documentsDueDay).toBe(100);
    expect((await store.retentionView()).recordsDueDay).toBe(2565);

    const atNinety = await store.sweep(0, 100, EXTRA);
    expect(atNinety.documentsDeleted).toBe(true);
    expect(atNinety.recordsDeleted).toBe(false);
    expect(await store.listDocuments()).toEqual([]);
    expect(await adapter.keysWithPrefix("document:")).toEqual([]);
    expect(await adapter.keysWithPrefix("privateLimit:")).toEqual([]);
    expect(await adapter.get("documentIndex")).toBeUndefined();
    expect(await adapter.get("liveRun")).toBeUndefined();
    expect(await store.sealedRecord()).toMatchObject({ proposalBytes: CANARY });
    expect(await adapter.get("encryptionKey")).toBeDefined();
    expect(await adapter.get("liveProposal")).toBeDefined();
    expect(await adapter.get("esignEnvelope:xyz")).toBeDefined();

    const atSevenYears = await store.sweep(0, 2565, EXTRA);
    expect(atSevenYears.recordsDeleted).toBe(true);
    expect(atSevenYears.log).toContainEqual({ tag: "Deleted", what: "Archive", day: 2565 });
    expect(await store.sealedRecord()).toBeUndefined();
    expect(await adapter.get("encryptionKey")).toBeUndefined();
    expect(await adapter.get("liveProposal")).toBeUndefined();
    expect(await adapter.get("deliveredProposal")).toBeUndefined();
    expect(await adapter.get("esignEnvelope:xyz")).toBeUndefined();
    expect(alwaysAuditLogKeptAfterRecordsGo(await store.recordsState())).toBe(true);
    expect((await store.retentionView()).recordsHeld).toBe(false);
  });

  // spec/records.md, "Real material ends a demo upload"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"
  it("still keeps a pre-filing-demo dispute's documents past 90 days when both parties asked, until the records go", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    await store.addDocuments(
      [{ title: "demo.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes("demo canary"), extractedText: "demo canary", extraction: "extracted" }],
      1000,
      20800 * DAY_MS,
    );
    await store.addContractDocuments(
      [{ title: "contract.txt", owner: "Claimant", tier: "Shared", language: "en", bytes: textBytes(CANARY), extractedText: CANARY, extraction: "extracted" }],
      60000,
    );
    await store.setPrivateLimit("Respondent", { given: true, amount: 22222 });
    await store.recordClose(10, true, false);
    await store.askToKeepDocuments("Claimant");
    await store.askToKeepDocuments("Respondent");
    const pastDue = await store.sweep(0, 1000, EXTRA);
    expect(pastDue.documentsDeleted).toBe(false);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    expect(await store.privateLimitOf("Respondent")).toEqual({ given: true, amount: 22222 });
    const atSevenYears = await store.sweep(0, 2565, EXTRA);
    expect(atSevenYears.documentsDeleted).toBe(true);
    expect(atSevenYears.recordsDeleted).toBe(true);
    expect(await store.listDocuments()).toEqual([]);
    expect(await adapter.keysWithPrefix("privateLimit:")).toEqual([]);
    expect(await adapter.get("encryptionKey")).toBeUndefined();
  });

  // spec/records.md, "Records are kept for 7 years"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"
  it("keeps both audit logs encrypted under the audit-log key, migrates legacy plaintext logs on read, and keeps them readable after the document key goes", async () => {
    const { adapter, store } = await closedStore();

    const rawRecords = (await adapter.get("records")) ?? "";
    const recordsEnvelope = JSON.parse(rawRecords) as { iv?: unknown; data?: unknown };
    expect(typeof recordsEnvelope.iv).toBe("string");
    expect(typeof recordsEnvelope.data).toBe("string");
    expect(rawRecords).not.toContain("sealHash");
    expect(rawRecords).not.toContain(CANARY);
    expect((await store.recordsState()).closed).toBe(true);

    const kv = encryptedDisputeStateStore(store, "dispute");
    const disputeLog = JSON.stringify({ phase: "Settled", log: [{ tag: "SignedEntry", marker: CANARY }] });
    await Effect.runPromise(kv.set("dispute", disputeLog));
    const rawDispute = (await adapter.get("dispute")) ?? "";
    expect(rawDispute).not.toContain(CANARY);
    expect(rawDispute).not.toContain("SignedEntry");
    const disputeEnvelope = JSON.parse(rawDispute) as { iv?: unknown; data?: unknown };
    expect(typeof disputeEnvelope.iv).toBe("string");
    expect(typeof disputeEnvelope.data).toBe("string");
    expect(await Effect.runPromise(kv.get("dispute"))).toBe(disputeLog);

    const legacyDispute = JSON.stringify({ phase: "Filed", marker: `${CANARY} legacy` });
    await adapter.put("dispute", legacyDispute);
    expect(await Effect.runPromise(kv.get("dispute"))).toBe(legacyDispute);
    expect((await adapter.get("dispute")) ?? "").not.toContain(CANARY);
    expect(await Effect.runPromise(kv.get("dispute"))).toBe(legacyDispute);

    const legacyRecords = { ...(await store.recordsState()), sealHash: CANARY };
    await adapter.put("records", JSON.stringify(legacyRecords));
    expect((await adapter.get("records")) ?? "").toContain(CANARY);
    expect((await store.recordsState()).sealHash).toBe(CANARY);
    expect((await adapter.get("records")) ?? "").not.toContain(CANARY);
    expect((await store.recordsState()).sealHash).toBe(CANARY);

    await adapter.put("sentinelUnnamed", "not a named record");
    const atSevenYears = await store.sweep(0, 2565, EXTRA);
    expect(atSevenYears.recordsDeleted).toBe(true);
    expect(await adapter.get("encryptionKey")).toBeUndefined();
    expect(await adapter.get("auditLogKey")).toBeDefined();
    expect(await adapter.get("sentinelUnnamed")).toBe("not a named record");
    expect(await Effect.runPromise(kv.get("dispute"))).toBe(legacyDispute);
    expect((await store.recordsState()).log).toContainEqual({ tag: "Deleted", what: "Archive", day: 2565 });
    expect(alwaysAuditLogKeptAfterRecordsGo(await store.recordsState())).toBe(true);
  });

  const randomKekMaterial = (): string => bytesToBase64(crypto.getRandomValues(new Uint8Array(32)) as Uint8Array<ArrayBuffer>);

  const contractItem = {
    title: "contract.txt",
    owner: "Claimant" as const,
    tier: "Shared" as const,
    language: "en",
    bytes: textBytes(CANARY),
    extractedText: CANARY,
    extraction: "extracted" as const,
  };

  // spec/records.md, "Records are kept for 7 years"
  it("stores the per-dispute and audit-log keys only wrapped under the KEK, loads them non-extractable, and a wrong KEK cannot read the documents", async () => {
    const adapter = memoryAdapter();
    const kek: DocumentKekConfig = { currentVersion: "v1", secrets: { v1: randomKekMaterial() } };
    const store = new EncryptedDocumentStore(adapter, kek);
    await store.addContractDocuments([contractItem], 60000);
    await store.saveAuditLogText("apiTokenAudit", CANARY);
    for (const storageKey of ["encryptionKey", "auditLogKey"]) {
      const raw = (await adapter.get(storageKey)) ?? "";
      const record = JSON.parse(raw) as { v?: unknown; kek?: unknown; wrapped?: unknown; k?: unknown; kty?: unknown };
      expect(record.v).toBe(1);
      expect(record.kek).toBe("v1");
      expect(typeof record.wrapped).toBe("string");
      expect(record.k).toBeUndefined();
      expect(record.kty).toBeUndefined();
      expect(raw).not.toContain(CANARY);
    }
    const loaded = await (store as unknown as { key(create: boolean): Promise<CryptoKey | undefined> }).key(true);
    expect(loaded?.extractable).toBe(false);
    const loadedAudit = await (store as unknown as { auditKey(create: boolean): Promise<CryptoKey | undefined> }).auditKey(true);
    expect(loadedAudit?.extractable).toBe(false);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    const wrongKek = new EncryptedDocumentStore(adapter, { currentVersion: "v1", secrets: { v1: randomKekMaterial() } });
    await expect(wrongKek.listDocuments()).rejects.toThrow();
  });

  // spec/records.md, "Records are kept for 7 years"
  it("wraps a legacy plain exported key on first access, deletes the plain copy, and still reads what it encrypted", async () => {
    const adapter = memoryAdapter();
    const legacyDocKey = (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])) as CryptoKey;
    const legacyAuditKey = (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])) as CryptoKey;
    await adapter.put("encryptionKey", JSON.stringify(await crypto.subtle.exportKey("jwk", legacyDocKey)));
    await adapter.put("auditLogKey", JSON.stringify(await crypto.subtle.exportKey("jwk", legacyAuditKey)));
    const sealIv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
    const sealedCipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: sealIv }, legacyDocKey, textBytes(JSON.stringify({ proposalBytes: CANARY })));
    await adapter.put("sealedRecord", JSON.stringify({ iv: bytesToBase64(sealIv), data: bytesToBase64(new Uint8Array(sealedCipher)) }));
    const auditIv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
    const auditCipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: auditIv }, legacyAuditKey, textBytes(CANARY));
    await adapter.put("dispute", JSON.stringify({ iv: bytesToBase64(auditIv), data: bytesToBase64(new Uint8Array(auditCipher)) }));
    expect(((await adapter.get("encryptionKey")) ?? "").includes("kty")).toBe(true);

    const kek: DocumentKekConfig = { currentVersion: "v1", secrets: { v1: randomKekMaterial() } };
    const store = new EncryptedDocumentStore(adapter, kek);
    expect(await store.sealedRecord()).toMatchObject({ proposalBytes: CANARY });
    expect(await store.auditLogText("dispute")).toBe(CANARY);
    for (const storageKey of ["encryptionKey", "auditLogKey"]) {
      const raw = (await adapter.get(storageKey)) ?? "";
      const record = JSON.parse(raw) as { v?: unknown; kek?: unknown; wrapped?: unknown; k?: unknown };
      expect(record.v).toBe(1);
      expect(record.kek).toBe("v1");
      expect(typeof record.wrapped).toBe("string");
      expect(record.k).toBeUndefined();
      expect(raw).not.toContain("kty");
    }
    await store.addContractDocuments([contractItem], 60000);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
  });

  // spec/records.md, "Records are kept for 7 years"
  it("rotates the KEK: an older wrapped key is unwrapped with its version, rewrapped under the current one on access, and then reads with the old secret gone", async () => {
    const adapter = memoryAdapter();
    const v1 = randomKekMaterial();
    const v2 = randomKekMaterial();
    const before: DocumentKekConfig = { currentVersion: "v1", secrets: { v1 } };
    const store = new EncryptedDocumentStore(adapter, before);
    await store.addContractDocuments([contractItem], 60000);
    await store.saveAuditLogText("apiTokenAudit", CANARY);
    expect(JSON.parse((await adapter.get("encryptionKey")) ?? "{}").kek).toBe("v1");
    expect(JSON.parse((await adapter.get("auditLogKey")) ?? "{}").kek).toBe("v1");

    const tooEarly = new EncryptedDocumentStore(adapter, { currentVersion: "v2", secrets: { v2 } });
    await expect(tooEarly.listDocuments()).rejects.toThrow(/no document KEK is configured for version v1/);

    const rotating: DocumentKekConfig = { currentVersion: "v2", secrets: { v1, v2 } };
    const rotated = new EncryptedDocumentStore(adapter, rotating);
    expect((await rotated.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    expect(await rotated.auditLogText("apiTokenAudit")).toBe(CANARY);
    expect(JSON.parse((await adapter.get("encryptionKey")) ?? "{}").kek).toBe("v2");
    expect(JSON.parse((await adapter.get("auditLogKey")) ?? "{}").kek).toBe("v2");

    const after: DocumentKekConfig = { currentVersion: "v2", secrets: { v2 } };
    const settled = new EncryptedDocumentStore(adapter, after);
    expect((await settled.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    expect(await settled.auditLogText("apiTokenAudit")).toBe(CANARY);
  });

  // spec/records.md, "Records are kept for 7 years"
  it("never resurrects the wrapped document key when a rotating read races the 7-year sweep", async () => {
    const adapter = memoryAdapter();
    const v1 = randomKekMaterial();
    const v2 = randomKekMaterial();
    const store = new EncryptedDocumentStore(adapter, { currentVersion: "v1", secrets: { v1 } });
    await store.addContractDocuments([contractItem], 60000);
    await store.recordClose(10, true, false);
    const rotating = new EncryptedDocumentStore(adapter, { currentVersion: "v2", secrets: { v1, v2 } });
    const settled = await Promise.allSettled([rotating.listDocuments(), rotating.sweep(0, 2565, EXTRA)]);
    expect(settled[1].status).toBe("fulfilled");
    if (settled[1].status === "fulfilled") expect(settled[1].value.recordsDeleted).toBe(true);
    expect(await adapter.get("encryptionKey")).toBeUndefined();
    expect(await adapter.get("auditLogKey")).toBeDefined();
  });

  // spec/records.md, "Records are kept for 7 years"
  it("fails closed without a KEK secret in a production stage, and takes the labelled dev KEK only in dev and test stages", async () => {
    expect(() => documentKekConfigFromEnv("production", {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(() => documentKekConfigFromEnv("staging", {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(() => documentKekConfigFromEnv("pr-42", {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(() => documentKekConfigFromEnv("main", {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(() => documentKekConfigFromEnv("prod", {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(documentKekConfigFromEnv("dev_user_worktree", {}).currentVersion).toBe("dev");
    expect(documentKekConfigFromEnv("production", { DOCUMENT_KEK_V01_SECRET: "kept", DOCUMENT_KEK_V2_SECRET: "current" })).toEqual({ currentVersion: "v2", secrets: { v2: "current" } });
    expect(() => documentKekConfigFromEnv(undefined, {})).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(() => documentKekConfigFromEnv("production", { DOCUMENT_KEK_V1_SECRET: "   " })).toThrow(/DOCUMENT_KEK_V1_SECRET/);
    expect(documentKekConfigFromEnv("production", { DOCUMENT_KEK_V1_SECRET: " ", DOCUMENT_KEK_V2_SECRET: "kept" }).currentVersion).toBe("v2");
    const dev = documentKekConfigFromEnv("test_user_worktree", {});
    expect(dev.currentVersion).toBe("dev");
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter, dev);
    await store.addContractDocuments([contractItem], 60000);
    expect((await store.listDocuments()).map((doc) => doc.title)).toEqual(["contract.txt"]);
    expect(JSON.parse((await adapter.get("encryptionKey")) ?? "{}").kek).toBe("dev");
  });
});
