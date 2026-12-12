// spec/providers.md, "Story: Switch a provider on for customer data"; spec/providers.md, "Uploads stay off for a provider until its data terms are confirmed and processing is US-only"; spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
// A visitor's own demo upload, walked through the real boundary pieces: the providers switch guarding it, the
// per-dispute encrypted store it lands in, text extraction and recorded translation, the same symmetric advocates
// and neutral step over the extracted shared record, and the 7-day deletion with a content-free log entry. Every
// document below is an invented sample, marked demo.
import { describe, expect, it } from "vitest";
import {
  alwaysUploadsOnlyWhenCleared,
  initial as providersInitial,
  statusOf,
  step as providersStep,
} from "../gen/providers.ts";
import { advocateInput, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import { checkCitations, recordedCitationChecker } from "../src/citations.ts";
import type { DemoEvidence } from "../src/demo.ts";
import {
  DAY_MS,
  EncryptedDocumentStore,
  extractText,
  memoryAdapter,
  textBytes,
  type StorageAdapter,
} from "../src/documents.ts";
import { lawAdvocatesAreSymmetric } from "../gen/models.ts";
import { buildAdvocatePrompt, buildNeutralPrompt, recordedModel } from "../src/model.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT, createUploadGate, submitDemoUpload, type UploadGate } from "../src/uploads.ts";

const NOW = 10 * DAY_MS;
const ENGLISH_SAMPLE = "[demo sample] Services agreement: the client pays $12,000 on delivery of the work.";
const SPANISH_SAMPLE =
  "Contrato de servicios demo: el precio es 12000. La factura fue aceptada y la entrega completó el trabajo. El cliente debe el pago completo en la fecha acordada.";

function onGate(): UploadGate {
  const gate = createUploadGate();
  expect(gate.apply({ type: "confirmTerms", p: "Claude" }, "Operator")).toBe(true);
  expect(gate.apply({ type: "setUsOnly", p: "Claude" }, "Operator")).toBe(true);
  expect(gate.apply({ type: "switchUploadsOn", p: "Claude" }, "Operator")).toBe(true);
  return gate;
}

function pdfBytes(text: string): Uint8Array {
  const stream = `BT /F1 12 Tf (${text}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj\n<</Length ${stream.length}>>\nstream\n${stream}\nendstream\ntrailer\n%%EOF`;
  return Uint8Array.from(pdf, (char) => char.charCodeAt(0) & 0xff);
}

function docxBytes(xml: string): Uint8Array {
  const utf8 = (value: string) => new TextEncoder().encode(value);
  const name = utf8("word/document.xml");
  const data = utf8(xml);
  const localSize = 30 + name.length + data.length;
  const centralSize = 46 + name.length;
  const buffer = new ArrayBuffer(localSize + centralSize + 22);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(8, 0, true);
  view.setUint32(18, data.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, name.length, true);
  bytes.set(name, 30);
  bytes.set(data, 30 + name.length);
  const central = localSize;
  view.setUint32(central, 0x02014b50, true);
  view.setUint16(central + 10, 0, true);
  view.setUint32(central + 20, data.length, true);
  view.setUint32(central + 24, data.length, true);
  view.setUint16(central + 28, name.length, true);
  bytes.set(name, central + 46);
  const eocd = central + centralSize;
  view.setUint32(eocd, 0x06054b50, true);
  view.setUint16(eocd + 8, 1, true);
  view.setUint16(eocd + 10, 1, true);
  view.setUint32(eocd + 12, centralSize, true);
  view.setUint32(eocd + 16, central, true);
  return bytes;
}

describe("demo upload switches, storage and deletion", () => {
  // spec/providers.md, "Uploads stay off for a provider until its data terms are confirmed and processing is US-only"
  it("uploads stay off until the operator confirms terms, sets US-only and switches uploads on", () => {
    const gate = createUploadGate();
    expect(gate.status()).toEqual({ provider: "Claude", termsConfirmed: false, usOnly: false, uploadsOn: false });
    expect(gate.allowed()).toBe(false);
    expect(gate.apply({ type: "switchUploadsOn", p: "Claude" }, "Operator")).toBe(false);
    expect(gate.apply({ type: "confirmTerms", p: "Claude" }, "Claimant")).toBe(false);
    expect(gate.apply({ type: "confirmTerms", p: "Claude" }, "Operator")).toBe(true);
    expect(gate.allowed()).toBe(false);
    expect(gate.apply({ type: "setUsOnly", p: "Claude" }, "Claimant")).toBe(false);
    expect(gate.apply({ type: "setUsOnly", p: "Claude" }, "Operator")).toBe(true);
    expect(gate.allowed()).toBe(false);
    expect(gate.apply({ type: "switchUploadsOn", p: "Claude" }, "Operator")).toBe(true);
    expect(gate.allowed()).toBe(true);

    let state = providersInitial;
    state = providersStep(state, { type: "confirmTerms", p: "Claude" }, "Operator");
    state = providersStep(state, { type: "setUsOnly", p: "Claude" }, "Operator");
    state = providersStep(state, { type: "switchUploadsOn", p: "Claude" }, "Operator");
    expect(statusOf("Claude", state).uploadsOn).toBe(true);
    expect(alwaysUploadsOnlyWhenCleared(state)).toBe(true);
    expect(gate.apply({ type: "switchOff", p: "Claude" }, "Operator")).toBe(true);
    expect(gate.allowed()).toBe(false);
  });

  // spec/providers.md, "A provider stays off for real disputes until its data terms are confirmed"
  it("Gemini stays off for real disputes until the operator confirms its terms, sets US-only and switches it on for real disputes", () => {
    const gate = createUploadGate();
    expect(gate.providerStatus("Gemini")).toEqual({ provider: "Gemini", termsConfirmed: false, usOnly: false, uploadsOn: false, realOn: false });
    expect(gate.realAllowed("Gemini")).toBe(false);
    expect(gate.apply({ type: "switchRealOn", p: "Gemini" }, "Operator")).toBe(false);
    expect(gate.apply({ type: "confirmTerms", p: "Gemini" }, "Claimant")).toBe(false);
    expect(gate.apply({ type: "confirmTerms", p: "Gemini" }, "Operator")).toBe(true);
    expect(gate.realAllowed("Gemini")).toBe(false);
    expect(gate.apply({ type: "setUsOnly", p: "Gemini" }, "Operator")).toBe(true);
    expect(gate.realAllowed("Gemini")).toBe(false);
    expect(gate.apply({ type: "switchRealOn", p: "Gemini" }, "Operator")).toBe(true);
    expect(gate.realAllowed("Gemini")).toBe(true);
    expect(gate.providerStatus("Gemini")).toEqual({ provider: "Gemini", termsConfirmed: true, usOnly: true, uploadsOn: false, realOn: true });
    expect(gate.apply({ type: "switchOff", p: "Gemini" }, "Operator")).toBe(true);
    expect(gate.realAllowed("Gemini")).toBe(false);
  });

  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/providers.md, "Uploads stay off for a provider until its data terms are confirmed and processing is US-only"
  it("a submission is refused with nothing stored while the switch is off, or before the notice and privilege warning are seen", async () => {
    expect(NOTICE_TEXT).toBe("This platform does not represent you or give you legal advice.");
    expect(PRIVILEGE_WARNING_TEXT).toContain("waive privilege");
    const input = {
      amount: 12000,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [{ title: "demo contract.txt", owner: "Claimant" as const, bytes: textBytes(ENGLISH_SAMPLE) }],
    };
    const offAdapter = memoryAdapter();
    const refused = await submitDemoUpload(new EncryptedDocumentStore(offAdapter), createUploadGate(), recordedModel(), input, NOW);
    expect(refused).toMatchObject({ ok: false, reason: "uploads-off" });
    expect(await offAdapter.keysWithPrefix("")).toEqual([]);

    const noNoticeAdapter = memoryAdapter();
    const noNotice = await submitDemoUpload(
      new EncryptedDocumentStore(noNoticeAdapter),
      onGate(),
      recordedModel(),
      { ...input, noticeAcknowledged: false },
      NOW,
    );
    expect(noNotice).toMatchObject({ ok: false, reason: "notice-not-acknowledged" });
    expect(await noNoticeAdapter.keysWithPrefix("")).toEqual([]);

    const noPrivilegeAdapter = memoryAdapter();
    const noPrivilege = await submitDemoUpload(
      new EncryptedDocumentStore(noPrivilegeAdapter),
      onGate(),
      recordedModel(),
      { ...input, privilegeWarningSeen: false },
      NOW,
    );
    expect(noPrivilege).toMatchObject({ ok: false, reason: "privilege-warning-not-seen" });
    expect(await noPrivilegeAdapter.keysWithPrefix("")).toEqual([]);
  });

  // spec/records.md, "Story: Delete documents after a dispute closes"; spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("uploads are stored encrypted per dispute, other languages are translated with the original authoritative, and the extracted record runs the demo", async () => {
    const adapter: StorageAdapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    const outcome = await submitDemoUpload(store, onGate(), recordedModel(), {
      amount: 12000,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [
        { title: "demo contract.txt", owner: "Claimant", bytes: textBytes(ENGLISH_SAMPLE) },
        { title: "contrato demo.txt", owner: "Respondent", language: "Spanish", bytes: textBytes(SPANISH_SAMPLE) },
      ],
    }, NOW);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("upload refused");
    expect(outcome.amount).toBe(12000);
    expect(outcome.documents.map((doc) => doc.id)).toEqual([1, 2]);
    const spanish = outcome.documents[1];
    if (spanish === undefined) throw new Error("no spanish document");
    expect(spanish.extractedText).toBe(SPANISH_SAMPLE);
    expect(spanish.authoritativeText).toBe("original");
    expect(spanish.translation).toContain("contract of services");
    expect(spanish.translation).toContain("invoice");
    expect(spanish.translation).not.toBe(SPANISH_SAMPLE);

    const storedValues = (await Promise.all((await adapter.keysWithPrefix("")).map((key) => adapter.get(key)))).join("\n");
    expect(storedValues).not.toContain("$12,000 on delivery");
    expect(storedValues).not.toContain("contrato demo.txt");
    expect(storedValues).not.toContain("Contrato de servicios");

    const otherAdapter = memoryAdapter();
    const otherStore = new EncryptedDocumentStore(otherAdapter);
    await submitDemoUpload(otherStore, onGate(), recordedModel(), {
      amount: 500,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [{ title: "other demo.txt", owner: "Claimant", bytes: textBytes("[demo sample] Another dispute's invented note.") }],
    }, NOW);
    expect((await otherStore.listDocuments()).map((doc) => doc.title)).toEqual(["other demo.txt"]);
    const borrowed = await adapter.get("document:1");
    if (borrowed === undefined) throw new Error("no stored document");
    await expect(otherStore.decryptJson(borrowed)).rejects.toThrow();

    const evidence: DemoEvidence[] = outcome.documents.map((doc) => ({
      id: doc.id,
      owner: doc.owner,
      tier: doc.tier,
      title: doc.title,
      text: doc.translation === undefined ? doc.extractedText : `${doc.extractedText}\n[AI translation: ${doc.translation}]`,
    }));
    const docs = evidence.map(({ id, owner, tier }) => ({ id, owner, tier }));
    expect(lawAdvocatesAreSymmetric(docs, "Claimant", "Merits")).toBe(true);
    const model = recordedModel();
    const cases = [];
    for (const side of ["Claimant", "Respondent"] as const) {
      const built = advocateInput(docs, side, "Merits");
      const output = await model.advocate({ input: built, prompt: buildAdvocatePrompt(built, evidence) });
      cases.push(output);
      expect(output.evidence).toEqual([1, 2]);
      expect(citesOnlySharedRecord(docs, [...output.evidence])).toBe(true);
    }
    const input = meritsInput(docs);
    const prompt = `${buildNeutralPrompt(input, cases[0] as never, cases[1] as never, evidence)}\nAmount in dispute: $12,000`;
    const neutral = await model.neutral({ input, claimantCase: cases[0] as never, respondentCase: cases[1] as never, prompt });
    expect(neutral.merits).toBe(6420);
    expect([...neutral.evidence]).toEqual([1, 2]);
    expect(citesOnlySharedRecord(docs, [...neutral.evidence])).toBe(true);
    const checked = await checkCitations(recordedCitationChecker(), "neutral", neutral.citations);
    expect(checked.checks.every((check) => check.result === "Verified")).toBe(true);
  });

  // spec/records.md, "Story: Delete documents after a dispute closes"
  it("extracts text from common documents, and stores a scanned file whose text cannot be read", async () => {
    expect(await extractText(textBytes("plain demo text"), "note.txt")).toEqual({ text: "plain demo text", extracted: true });
    expect(await extractText(pdfBytes("Demo contract payment due on delivery"), "demo.pdf")).toEqual({
      text: "Demo contract payment due on delivery",
      extracted: true,
    });
    const docx = docxBytes(
      "<w:document><w:body><w:p><w:r><w:t>Demo docx payment due on delivery</w:t></w:r></w:p></w:body></w:document>",
    );
    expect(await extractText(docx, "demo.docx")).toEqual({ text: "Demo docx payment due on delivery", extracted: true });

    const scanned = Uint8Array.from("%PDF-1.4\n1 0 obj\nstream\nbinary scanned page bytes with no text operators\nendstream", (char) =>
      char.charCodeAt(0) & 0xff,
    );
    expect(await extractText(scanned, "scan.pdf")).toEqual({ text: "", extracted: false });
    const adapter = memoryAdapter();
    const outcome = await submitDemoUpload(new EncryptedDocumentStore(adapter), onGate(), recordedModel(), {
      amount: 1000,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [{ title: "scan.pdf", owner: "Claimant", bytes: scanned }],
    }, NOW);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("upload refused");
    expect(outcome.documents[0]).toMatchObject({ extraction: "unavailable", extractedText: "" });
    expect((await adapter.keysWithPrefix("document:")).length).toBe(1);
  });

  // spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"
  it("a demo upload is gone once 7 days have passed, and the deletion entry holds no content", async () => {
    const adapter = memoryAdapter();
    const store = new EncryptedDocumentStore(adapter);
    const outcome = await submitDemoUpload(store, onGate(), recordedModel(), {
      amount: 12000,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [{ title: "demo contract.txt", owner: "Claimant", bytes: textBytes(ENGLISH_SAMPLE) }],
    }, NOW);
    expect(outcome.ok).toBe(true);
    expect((await store.listDocuments()).length).toBe(1);

    const daySix = await store.sweep(NOW + 6 * DAY_MS);
    expect(daySix.deleted).toBe(false);
    expect((await store.listDocuments()).length).toBe(1);

    const daySeven = await store.sweep(NOW + 7 * DAY_MS);
    expect(daySeven.deleted).toBe(true);
    expect(daySeven.log).toEqual([{ tag: "Deleted", what: "Documents", day: 17 }]);
    expect(JSON.stringify(daySeven.log)).not.toContain("demo contract");
    expect(JSON.stringify(daySeven.log)).not.toContain("$12,000");
    expect(await store.listDocuments()).toEqual([]);
    expect(await store.deletionLog()).toEqual([{ tag: "Deleted", what: "Documents", day: 17 }]);
    expect(await adapter.keysWithPrefix("document:")).toEqual([]);
    expect(await adapter.get("encryptionKey")).toBeUndefined();
    expect(await adapter.get("documentIndex")).toBeUndefined();

    const late = await submitDemoUpload(store, onGate(), recordedModel(), {
      amount: 12000,
      noticeAcknowledged: true,
      privilegeWarningSeen: true,
      documents: [{ title: "demo contract.txt", owner: "Claimant", bytes: textBytes(ENGLISH_SAMPLE) }],
    }, NOW + 7 * DAY_MS);
    expect(late).toMatchObject({ ok: false, reason: "already-deleted" });
  });
});
