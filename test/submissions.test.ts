// spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"; spec/submissions.md, "An advocate sees the shared record, plus its own party's confidential material only when arguing deal terms"; spec/submissions.md, "Story: The merits number rests on the shared record alone"; spec/submissions.md, "Story: Private limits"; spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"; spec/submissions.md, "A party withdraws its own submission only while the record is still open"
// Three-tier submissions at the real boundary (src/submissions.ts over the encrypted per-dispute store): scoped
// party and neutral views, a scoped content-free audit log, advocate and merits builders that cannot take a tier 3
// path, and the limits signal that is tier 3's only way out. Every canary below is invented for these tests.
import { describe, expect, it } from "vitest";
import { advocateInput, declassifyProposalSignal, lawMeritsRunSeesOnlyTier1, meritsInput, viewOf } from "../gen/submissions.ts";
import { lawAdvocateGetsOnlyItsOwnConfidential, lawMeritsAdvocateGetsNoConfidential, lawNoLimitMeansNotWithin, lawNoPartySeesTheOtherSidesConfidential, lawSignalCarriesNoAmount } from "../gen/submissions.ts";
import { EncryptedDocumentStore, memoryAdapter, type StorageAdapter } from "../src/documents.ts";
import {
  PERMITTED_DERIVED_OUTPUTS,
  advocateRequest,
  docsOf,
  meritsRequest,
  parseSubmissionInput,
  proposalSignalFor,
  scopedPayload,
  scopedSubmissionLogFor,
  secretLimitOf,
  submitSubmission,
  submissionAuditEntries,
  viewSubmissionsFor,
  withdrawSubmission,
  type Party,
} from "../src/submissions.ts";
import { PRIVILEGE_WARNING_TEXT } from "../src/uploads.ts";
import type { AdvocateOutput } from "../src/model.ts";

const CLAIMANT_T2_TITLE = "Claimant cash-flow canary title 7101";
const CLAIMANT_T2_TEXT = "Claimant confidential canary text 7101: payroll needs quarterly terms.";
const RESPONDENT_T2_TITLE = "Respondent priorities canary title 7202";
const RESPONDENT_T2_TEXT = "Respondent confidential canary text 7202: a non-cash term matters most.";
const SHARED_TEXT = "Shared record canary text 7000: the contract payment clause.";
const CLAIMANT_LIMIT = 31337001;
const RESPONDENT_LIMIT = 98765002;

async function seeded() {
  const adapter: StorageAdapter = memoryAdapter();
  const store = new EncryptedDocumentStore(adapter);
  const submit = (actor: Party, raw: unknown) =>
    submitSubmission(store, actor, (() => {
      const parsed = parseSubmissionInput(raw);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.input;
    })());
  expect((await submit("Claimant", { tier: "Tier1Shared", kind: "document", title: "Contract", text: SHARED_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Claimant", { tier: "Tier2Confidential", kind: "document", title: CLAIMANT_T2_TITLE, text: CLAIMANT_T2_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier1Shared", kind: "argument", text: "Respondent shared argument 7000.", privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier2Confidential", kind: "argument", text: RESPONDENT_T2_TEXT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Claimant", { tier: "Tier3PrivateLimit", amount: CLAIMANT_LIMIT, privilegeWarningSeen: true })).ok).toBe(true);
  expect((await submit("Respondent", { tier: "Tier3PrivateLimit", amount: RESPONDENT_LIMIT, privilegeWarningSeen: true })).ok).toBe(true);
  return { adapter, store };
}

describe("three-tier submissions", () => {
  // spec/submissions.md, "Story: Submit material in three tiers"
  it("refuses any submission before the privilege warning is acknowledged, storing nothing", async () => {
    expect(PRIVILEGE_WARNING_TEXT).toContain("waive privilege");
    expect(PRIVILEGE_WARNING_TEXT).toContain("confidential to the neutral");
    for (const raw of [
      { tier: "Tier1Shared", kind: "document", title: "Contract", text: SHARED_TEXT, privilegeWarningSeen: false },
      { tier: "Tier2Confidential", kind: "document", title: CLAIMANT_T2_TITLE, text: CLAIMANT_T2_TEXT },
      { tier: "Tier3PrivateLimit", amount: CLAIMANT_LIMIT, privilegeWarningSeen: false },
    ]) {
      const adapter = memoryAdapter();
      const store = new EncryptedDocumentStore(adapter);
      const parsed = parseSubmissionInput(raw);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const verdict = await submitSubmission(store, "Claimant", parsed.input);
      expect(verdict).toMatchObject({ ok: false, reason: "privilege-warning-not-seen" });
      expect(await store.listDocuments()).toEqual([]);
      expect(await store.privateLimitOf("Claimant")).toBeUndefined();
      expect(await submissionAuditEntries(store)).toEqual([]);
    }
  });

  // spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"
  it("serves each party only the shared record and its own tier 2, with no other-side tier 2 or tier 3 entry at all", async () => {
    const { store, adapter } = await seeded();
    const documents = await store.listDocuments();
    expect(lawNoPartySeesTheOtherSidesConfidential(docsOf(documents), "Claimant")).toBe(true);
    expect(lawNoPartySeesTheOtherSidesConfidential(docsOf(documents), "Respondent")).toBe(true);
    expect(viewOf(docsOf(documents), "Claimant").map((doc) => doc.id)).toEqual([1, 2, 3]);

    const claimantView = await scopedPayload(store, "Claimant", 50000000);
    const claimantJson = JSON.stringify(claimantView);
    expect(claimantJson).toContain(SHARED_TEXT);
    expect(claimantJson).toContain(CLAIMANT_T2_TEXT);
    expect(claimantJson).not.toContain(RESPONDENT_T2_TITLE);
    expect(claimantJson).not.toContain(RESPONDENT_T2_TEXT);
    expect(claimantJson).not.toContain(String(CLAIMANT_LIMIT));
    expect(claimantJson).not.toContain(String(RESPONDENT_LIMIT));
    expect(claimantView.submissions.filter((item) => item.tier === "Tier3PrivateLimit")).toEqual([
      expect.objectContaining({ owner: "Claimant", kind: "private-limit", given: true }),
    ]);
    expect(claimantView.submissions.some((item) => item.tier === "Tier3PrivateLimit" && item.owner === "Respondent")).toBe(false);

    const respondentView = await scopedPayload(store, "Respondent", 50000000);
    const respondentJson = JSON.stringify(respondentView);
    expect(respondentJson).toContain(RESPONDENT_T2_TEXT);
    expect(respondentJson).not.toContain(CLAIMANT_T2_TITLE);
    expect(respondentJson).not.toContain(CLAIMANT_T2_TEXT);
    expect(respondentJson).not.toContain(String(CLAIMANT_LIMIT));
    expect(respondentJson).not.toContain(String(RESPONDENT_LIMIT));
    expect(respondentView.submissions.filter((item) => item.tier === "Tier3PrivateLimit").map((item) => item.owner)).toEqual(["Respondent"]);
  });

  // spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"; spec/submissions.md, "Story: Private limits"; spec/records.md, "Records are kept for 7 years"
  it("gives the neutral tiers 1 and 2 with no tier 3 entry, and scopes the audit log per viewer with no content in it", async () => {
    const { store, adapter } = await seeded();
    const documents = await store.listDocuments();
    const entries = await submissionAuditEntries(store);
    expect(entries).toHaveLength(6);
    const rawAudit = (await adapter.get("submissionAudit")) ?? "";
    expect(rawAudit).not.toContain("Tier1Shared");
    expect(rawAudit).not.toContain("Claimant");
    expect(entries.every((entry) => entry.tier !== undefined && entry.owner !== undefined)).toBe(true);

    const neutral = viewSubmissionsFor(documents, [{ owner: "Claimant", given: true, id: 5 }, { owner: "Respondent", given: true, id: 6 }], "Neutral");
    expect(neutral.map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(JSON.stringify(neutral)).toContain(CLAIMANT_T2_TEXT);
    expect(JSON.stringify(neutral)).toContain(RESPONDENT_T2_TEXT);
    expect(neutral.some((item) => item.tier === "Tier3PrivateLimit")).toBe(false);
    expect(JSON.stringify(neutral)).not.toContain(String(CLAIMANT_LIMIT));

    const claimantLog = scopedSubmissionLogFor(entries, "Claimant");
    const respondentLog = scopedSubmissionLogFor(entries, "Respondent");
    const neutralLog = scopedSubmissionLogFor(entries, "Neutral");
    expect(claimantLog.map((entry) => [entry.seq, entry.tier])).toEqual([
      [1, "Tier1Shared"], [2, "Tier2Confidential"], [3, "Tier1Shared"], [5, "Tier3PrivateLimit"],
    ]);
    expect(respondentLog.map((entry) => [entry.seq, entry.tier])).toEqual([
      [1, "Tier1Shared"], [3, "Tier1Shared"], [4, "Tier2Confidential"], [6, "Tier3PrivateLimit"],
    ]);
    expect(neutralLog.map((entry) => entry.seq)).toEqual([1, 2, 3, 4]);
    for (const log of [claimantLog, respondentLog, neutralLog, entries]) {
      const text = JSON.stringify(log);
      expect(text).not.toContain(CLAIMANT_T2_TITLE);
      expect(text).not.toContain(CLAIMANT_T2_TEXT);
      expect(text).not.toContain(RESPONDENT_T2_TEXT);
      expect(text).not.toContain(SHARED_TEXT);
      expect(text).not.toContain(String(CLAIMANT_LIMIT));
      expect(text).not.toContain(String(RESPONDENT_LIMIT));
    }
  });

  // spec/submissions.md, "An advocate sees the shared record, plus its own party's confidential material only when arguing deal terms"
  it("gives an advocate its own tier 2 only for deal terms, tier 1 only for the merits, and never the other side's tier 2 or any tier 3", async () => {
    const { store } = await seeded();
    const documents = await store.listDocuments();
    const docs = docsOf(documents);
    expect(advocateRequest.length).toBe(3);

    const claimantMerits = advocateRequest(documents, "Claimant", "Merits");
    expect(claimantMerits.input.confidential).toEqual([]);
    expect(lawMeritsAdvocateGetsNoConfidential(docs, "Claimant")).toBe(true);
    expect(claimantMerits.prompt).toContain(SHARED_TEXT);
    expect(claimantMerits.prompt).not.toContain(CLAIMANT_T2_TEXT);
    expect(claimantMerits.prompt).not.toContain(RESPONDENT_T2_TEXT);
    expect(claimantMerits.prompt).not.toContain(String(CLAIMANT_LIMIT));

    const claimantDeal = advocateRequest(documents, "Claimant", "DealTerms");
    expect(claimantDeal.input.confidential.map((doc) => doc.id)).toEqual([2]);
    expect(lawAdvocateGetsOnlyItsOwnConfidential(docs, "Claimant", "DealTerms")).toBe(true);
    expect(claimantDeal.prompt).toContain(CLAIMANT_T2_TEXT);
    expect(claimantDeal.prompt).not.toContain(RESPONDENT_T2_TEXT);
    expect(claimantDeal.prompt).not.toContain(String(RESPONDENT_LIMIT));
    expect(JSON.stringify(claimantDeal.input)).not.toContain(String(CLAIMANT_LIMIT));

    const respondentDeal = advocateRequest(documents, "Respondent", "DealTerms");
    expect(respondentDeal.input.confidential.map((doc) => doc.id)).toEqual([4]);
    expect(respondentDeal.prompt).toContain(RESPONDENT_T2_TEXT);
    expect(respondentDeal.prompt).not.toContain(CLAIMANT_T2_TEXT);
    expect(respondentDeal.prompt).not.toContain(String(CLAIMANT_LIMIT));

    const respondentMerits = advocateRequest(documents, "Respondent", "Merits");
    expect(respondentMerits.input.confidential).toEqual([]);
    expect(respondentMerits.prompt).not.toContain(RESPONDENT_T2_TEXT);
    expect(advocateInput(docs, "Respondent", "Merits").confidential).toEqual([]);
  });

  // spec/submissions.md, "Story: The merits number rests on the shared record alone"; spec/submissions.md, "Story: Private limits"
  it("builds the neutral merits input from tier 1 alone, with no tier 2 text and no tier 3 amount in any model input", async () => {
    const { store } = await seeded();
    const documents = await store.listDocuments();
    const docs = docsOf(documents);
    expect(meritsRequest.length).toBe(3);
    expect(lawMeritsRunSeesOnlyTier1(docs)).toBe(true);
    const claimantCase: AdvocateOutput = { side: "Claimant", text: "Claimant merits case.", evidence: [1], citations: [] };
    const respondentCase: AdvocateOutput = { side: "Respondent", text: "Respondent merits case.", evidence: [1], citations: [] };
    const built = meritsRequest(documents, claimantCase, respondentCase);
    expect(built.input.record.map((doc) => doc.id)).toEqual([1, 3]);
    expect(built.input.claimantCase.confidential).toEqual([]);
    expect(built.input.respondentCase.confidential).toEqual([]);
    expect(meritsInput(docs).record.every((doc) => doc.tier === "Shared")).toBe(true);
    expect(JSON.stringify(built.input)).not.toContain(CLAIMANT_T2_TEXT);
    expect(JSON.stringify(built.input)).not.toContain(String(CLAIMANT_LIMIT));
    for (const payload of [built.prompt, JSON.stringify(built.evidence)]) {
      expect(payload).toContain(SHARED_TEXT);
      expect(payload).not.toContain(CLAIMANT_T2_TEXT);
      expect(payload).not.toContain(RESPONDENT_T2_TEXT);
      expect(payload).not.toContain(String(CLAIMANT_LIMIT));
      expect(payload).not.toContain(String(RESPONDENT_LIMIT));
    }
  });

  // spec/submissions.md, "Story: Private limits"
  it("stores tier 2 and tier 3 encrypted per dispute, unreadable by another dispute's key and absent at rest", async () => {
    const { store, adapter } = await seeded();
    const storedValues = (await Promise.all((await adapter.keysWithPrefix("")).map((key) => adapter.get(key)))).join("\n");
    expect(storedValues).not.toContain(CLAIMANT_T2_TITLE);
    expect(storedValues).not.toContain(CLAIMANT_T2_TEXT);
    expect(storedValues).not.toContain(RESPONDENT_T2_TEXT);
    expect(storedValues).not.toContain(String(CLAIMANT_LIMIT));
    expect(await adapter.get("privateLimit:Claimant")).toBeTruthy();

    const otherAdapter = memoryAdapter();
    const otherStore = new EncryptedDocumentStore(otherAdapter);
    await otherStore.setPrivateLimit("Claimant", { given: true, amount: 1 });
    const borrowedLimit = await adapter.get("privateLimit:Claimant");
    if (borrowedLimit === undefined) throw new Error("no stored limit");
    await expect(otherStore.decryptJson(borrowedLimit)).rejects.toThrow();
    const borrowedDoc = await adapter.get("document:2");
    if (borrowedDoc === undefined) throw new Error("no stored document");
    await expect(otherStore.decryptJson(borrowedDoc)).rejects.toThrow();
  });

  // spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"
  it("declassifies only the within-both-limits boolean: true inside both, false outside or with no limit given", async () => {
    const floor = { given: true, amount: 10000 };
    const ceiling = { given: true, amount: 20000 };
    expect(proposalSignalFor(floor, ceiling, 15000)).toBe("WithinBothLimits");
    expect(proposalSignalFor(floor, ceiling, 10000)).toBe("WithinBothLimits");
    expect(proposalSignalFor(floor, ceiling, 20000)).toBe("WithinBothLimits");
    expect(proposalSignalFor(floor, ceiling, 9999)).toBe("NotWithinBothLimits");
    expect(proposalSignalFor(floor, ceiling, 20001)).toBe("NotWithinBothLimits");
    expect(proposalSignalFor({ given: false, amount: 0 }, ceiling, 15000)).toBe("NotWithinBothLimits");
    expect(proposalSignalFor(floor, { given: false, amount: 0 }, 15000)).toBe("NotWithinBothLimits");
    expect(proposalSignalFor({ given: false, amount: 0 }, { given: false, amount: 0 }, 15000)).toBe("NotWithinBothLimits");
    expect(declassifyProposalSignal(secretLimitOf(floor), secretLimitOf(ceiling), 15000)).toBe("WithinBothLimits");
    expect(lawNoLimitMeansNotWithin(secretLimitOf({ given: false, amount: 0 }), secretLimitOf(ceiling), 15000)).toBe(true);
    expect(lawSignalCarriesNoAmount(10000, 20000, 15000, 7)).toBe(true);
    expect(proposalSignalFor({ given: true, amount: 10000 * 7 }, { given: true, amount: 20000 * 7 }, 15000 * 7)).toBe("WithinBothLimits");
  });

  // spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Both parties learn only whether the proposal falls within both limits"
  it("lists the permitted derived outputs visible to both and refuses a submission claimed for the other party", async () => {
    const { store, adapter } = await seeded();
    expect(PERMITTED_DERIVED_OUTPUTS.map((output) => output.id)).toEqual([
      "deal-terms-shaped-by-tier-2",
      "limits-signal-within-both-limits",
    ]);
    for (const party of ["Claimant", "Respondent"] as const) {
      const payload = await scopedPayload(store, party, 50000000);
      expect(payload.permittedDerivedOutputs.map((output) => output.id)).toEqual(PERMITTED_DERIVED_OUTPUTS.map((output) => output.id));
      expect(payload.limitsSignal).toBe("WithinBothLimits");
      expect(JSON.stringify(payload)).not.toContain(String(CLAIMANT_LIMIT));
    }
    const mismatchAdapter = memoryAdapter();
    const mismatchStore = new EncryptedDocumentStore(mismatchAdapter);
    const parsed = parseSubmissionInput({ tier: "Tier2Confidential", kind: "argument", text: CLAIMANT_T2_TEXT, owner: "Respondent", privilegeWarningSeen: true });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(await submitSubmission(mismatchStore, "Claimant", parsed.input)).toMatchObject({ ok: false, reason: "owner-mismatch" });
    expect(await mismatchStore.listDocuments()).toEqual([]);
    expect(parseSubmissionInput({ tier: "Tier3PrivateLimit", kind: "document", title: "Nope", privilegeWarningSeen: true }).ok).toBe(false);
    expect(parseSubmissionInput({ tier: "Tier3PrivateLimit", amount: 5, text: "no document in tier 3", privilegeWarningSeen: true }).ok).toBe(false);
  });

  // spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"; spec/submissions.md, "A party withdraws its own submission only while the record is still open"
  it("withdraws only the owner's own uncited submission while submissions are open, records it, and never confirms the other side's tier 2", async () => {
    const { store, adapter } = await seeded();
    expect(await withdrawSubmission(store, "Claimant", 4, { submissionsOpen: true, citedIds: [] })).toMatchObject({ ok: false, reason: "not-found" });
    expect((await store.listDocuments()).map((doc) => doc.id)).toEqual([1, 2, 3, 4]);
    const withdrawn = await withdrawSubmission(store, "Claimant", 2, { submissionsOpen: true, citedIds: [] });
    expect(withdrawn).toMatchObject({ ok: true, view: { id: 2, owner: "Claimant", tier: "Tier2Confidential" }, entry: { submissionId: 2, owner: "Claimant", tier: "Tier2Confidential", withdrawn: true } });
    expect((await store.listDocuments()).map((doc) => doc.id)).toEqual([1, 3, 4]);
    const claimantLog = scopedSubmissionLogFor(await submissionAuditEntries(store), "Claimant");
    expect(claimantLog.some((entry) => entry.submissionId === 2 && entry.withdrawn === true)).toBe(true);
    expect(await withdrawSubmission(store, "Respondent", 3, { submissionsOpen: true, citedIds: [3] })).toMatchObject({ ok: false, reason: "already-cited" });
    expect((await store.listDocuments()).map((doc) => doc.id)).toEqual([1, 3, 4]);
    expect(await withdrawSubmission(store, "Claimant", 1, { submissionsOpen: false, citedIds: [] })).toMatchObject({ ok: false, reason: "not-open" });
    expect(await withdrawSubmission(store, "Claimant", 1, { submissionsOpen: true, citedIds: [], runInFlight: true })).toMatchObject({ ok: false, reason: "run-in-flight" });
    expect(await withdrawSubmission(store, "Claimant", 99, { submissionsOpen: true, citedIds: [] })).toMatchObject({ ok: false, reason: "not-found" });
  });
});
