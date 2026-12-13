// spec/records.md, "Story: Delete documents after a dispute closes"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"; spec/records.md, "A dispute's material is held from the start, and retention counts from close"
// A closed real dispute's retention, walked through the per-dispute encrypted store at its boundary: the contract
// and a party's submissions are stored, the close is recorded in the dispute's day domain, and the records
// clock's effects delete in storage what they cover — documents and AI working files at 90 days, the records
// (the sealed final proposal under the kept key, the stored final proposal, the signature envelopes) after
// 7 years — while the deletion log holds only what was deleted and the day. Storage keys beyond the document
// store's own are named exactly as the worker names them (liveRun the AI working file, liveProposal and
// deliveredProposal the final proposal, esignEnvelope: the signature records). All material is invented.
import { describe, expect, it } from "vitest";
import {
  alwaysDocumentsGoWhenDue,
  alwaysDocumentsStayUntilDue,
  alwaysRecordsGoAfterSevenYears,
  alwaysRecordsKeptSevenYears,
} from "../gen/records.ts";
import { DAY_MS, EncryptedDocumentStore, memoryAdapter, textBytes, type StorageAdapter } from "../src/documents.ts";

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
  await adapter.put("liveProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
  await adapter.put("deliveredProposal", JSON.stringify({ bytes: CANARY, version: 1 }));
  await adapter.put("esignEnvelope:xyz", JSON.stringify({ documentHash: "cd".repeat(32) }));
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
});
