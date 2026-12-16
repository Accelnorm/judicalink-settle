// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed"; spec/dispute.md, "The Platform Rules version pinned at filing never changes"; spec/dispute.md, "A filing without a clause waits for the respondent's agreement"; spec/fees.md, "The fee tier is set by the amount in dispute"; spec/fees.md, "Mode D adds a fixed arbitrator fee for each tier"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
// Signing up in the local-first emulator, verifying through the dev inbox, and filing a real Mode B dispute through the
// boundary parser and the spec's own guards: fee tier from the amount, the Rules version in force pinned, non-v1 kinds
// and non-US parties refused, and a no-clause filing waiting as an invitation. Test emails are invented .test addresses.
import { describe, expect, it } from "vitest";
import {
  claimantSender,
  devInbox,
  logIn,
  sessionUser,
  signUp,
  verifyEmailToken,
  type SessionUser,
} from "../src/acting.auth.ts";
import { EncryptedDocumentStore, memoryAdapter, textBytes, type StorageAdapter } from "../src/documents.ts";
import { CALIFORNIA_MODE_D_MESSAGE, CANDIDATE_JURISDICTIONS, DEFAULT_SEAT, NON_US_MESSAGE, parseFiling } from "../src/filing.ts";
import { NOTICE_TEXT } from "../src/uploads.ts";
import {
  agree,
  canAgree,
  canFile,
  canPay,
  file,
  initial as disputeInitial,
  pay,
  stepInvitationWaitsForAgreement,
  stepRulesVersionPinned,
} from "../gen/dispute.ts";
import { feeTier, perPartyFee } from "../gen/fees.ts";
import { inForce, initial as rulebookInitial, publish, step as rulebookStep } from "../gen/rulebook.ts";

const NOW = 1_700_000_000_000;
const CONTRACT = { title: "contract.txt", text: "Section 9: disputes go to Judicalink Settle first." };

class MapAdapter implements StorageAdapter {
  readonly values = new Map<string, string>();
  get = async (key: string) => this.values.get(key);
  put = async (key: string, value: string) => {
    this.values.set(key, value);
  };
  delete = async (key: string) => {
    this.values.delete(key);
  };
  keysWithPrefix = async (prefix: string) =>
    [...this.values.keys()].filter((key) => key.startsWith(prefix));
}

const base = {
  kind: "Saas",
  respondentName: "Example Respondent Ltd",
  respondentEmail: "respondent@example.test",
  claimantInUs: true,
  respondentInUs: true,
  amount: 60000,
  underClause: true,
  clauseReference: "Section 9",
  contract: CONTRACT,
  noticeAcknowledged: true,
};

async function verifiedUser(store: StorageAdapter, email: string): Promise<SessionUser> {
  expect((await signUp(store, email, "a-long-enough-password", NOW)).ok).toBe(true);
  const inbox = await devInbox(store);
  const entry = inbox.find((item) => item.email === email);
  expect(entry).toBeDefined();
  const verified = await verifyEmailToken(store, entry?.token, NOW);
  expect(verified.ok).toBe(true);
  const login = await logIn(store, email, "a-long-enough-password", NOW);
  expect(login.ok).toBe(true);
  if (!login.ok) throw new Error("unreachable");
  return login.user;
}

describe("accounts in the local-first emulator", () => {
  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/dispute.md, "A dispute starts as a blank draft"
  it("signs up with a hashed password, verifies through the dev inbox once, and holds a hashed session", async () => {
    const store = new MapAdapter();
    const signed = await signUp(store, "Claimant.User@Example.TEST", "a-long-enough-password", NOW);
    expect(signed.ok).toBe(true);
    if (!signed.ok) return;
    expect(signed.user).toEqual({ id: signed.user.id, email: "claimant.user@example.test", emailVerified: false, role: "party" });
    expect(claimantSender(signed.user)).toBeUndefined();

    const inbox = await devInbox(store);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.email).toBe("claimant.user@example.test");

    const login = await logIn(store, "claimant.user@example.test", "a-long-enough-password", NOW);
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    expect(login.user.emailVerified).toBe(false);
    expect(await sessionUser(store, login.token, NOW)).toEqual(login.user);

    const stored = [...store.values.entries()].map(([key, value]) => `${key}=${value}`).join("\n");
    expect(stored).not.toContain("a-long-enough-password");
    expect(stored).not.toContain(login.token);
    if (inbox[0] !== undefined) {
      const elsewhere = [...store.values.entries()]
        .filter(([key]) => !key.startsWith("inbox:"))
        .map(([key, value]) => `${key}=${value}`)
        .join("\n");
      expect(elsewhere).not.toContain(inbox[0].token);
    }

    const verified = await verifyEmailToken(store, inbox[0]?.token, NOW);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.user.emailVerified).toBe(true);
    expect(String(claimantSender(verified.user))).toBe("Claimant");
    expect((await verifyEmailToken(store, inbox[0]?.token, NOW)).ok).toBe(false);
    expect(await devInbox(store)).toEqual([]);
  });

  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
  it("refuses a wrong password and an unknown email with the same words", async () => {
    const store = new MapAdapter();
    await signUp(store, "someone@example.test", "a-long-enough-password", NOW);
    const wrong = await logIn(store, "someone@example.test", "wrong-password", NOW);
    const unknown = await logIn(store, "nobody@example.test", "wrong-password", NOW);
    expect(wrong.ok && unknown.ok).toBe(false);
    if (!wrong.ok && !unknown.ok) expect(wrong.message).toBe(unknown.message);
    expect((await signUp(store, "someone@example.test", "another-password-1", NOW)).ok).toBe(false);
    expect((await signUp(store, "not-an-email", "a-long-enough-password", NOW)).ok).toBe(false);
  });
});

describe("a real contract in a dispute's document store", () => {
  // spec/records.md, "A demo upload is deleted within 7 days"; spec/records.md, "A dispute's material is held from the start, and retention counts from close"
  it("is never swept by the demo clock and refuses a demo upload into the same store", async () => {
    const store = new EncryptedDocumentStore(memoryAdapter());
    const views = await store.addContractDocuments(
      [
        {
          title: "contract.txt",
          owner: "Claimant",
          tier: "Shared",
          language: "en",
          bytes: textBytes(CONTRACT.text),
          extractedText: CONTRACT.text,
          extraction: "extracted",
        },
      ],
      60000,
    );
    expect(views.map((view) => view.title)).toEqual(["contract.txt"]);
    await expect(
      store.addDocuments(
        [
          {
            title: "demo.txt",
            owner: "Claimant",
            tier: "Shared",
            language: "en",
            bytes: textBytes("demo"),
            extractedText: "demo",
            extraction: "extracted",
          },
        ],
        0,
        NOW,
      ),
    ).rejects.toThrow("real filing contract");
    const swept = await store.sweep(NOW + 30 * 86_400_000);
    expect(swept.deleted).toBe(false);
    expect((await store.listDocuments()).map((view) => view.title)).toEqual(["contract.txt"]);
  });
});

describe("filing a real Mode B dispute", () => {
  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
  it("walks signup to a filed dispute on the spec's own guard, with the fee tier from the amount", async () => {
    const store = new MapAdapter();
    const user = await verifiedUser(store, "filer@example.test");
    const verdict = parseFiling(base, { emailVerified: user.emailVerified, rulesVersion: 1 });
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    expect(verdict.accepted.tier).toBe("From50k");
    expect(verdict.accepted.fee).toBe(500);
    expect(canFile(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession")).toBe(true);
    const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    expect(filed.phase).toBe("Filed");
    expect(filed.fee).toBe(500);
    expect(filed.rulesVersion).toBe(1);
    expect(filed.noticeAcknowledged).toEqual(["Claimant"]);
    expect(filed.log[0]).toEqual({ tag: "FiledEntry", rulesVersion: 1, fee: 500 });
  });

  // spec/fees.md, "The fee tier is set by the amount in dispute"; spec/dispute.md, "The fee is fixed at filing, so it can't depend on the outcome"
  it("sets the tier and fee at each boundary from the amount alone", () => {
    const cases: [number, string, number][] = [
      [1000, "Under10k", 30],
      [9999, "Under10k", 49],
      [10000, "From10k", 149],
      [49999, "From10k", 149],
      [50000, "From50k", 500],
      [250000, "From250k", 1500],
      [1000000, "From1m", 4000],
      [5000000, "From1m", 4000],
      [5000001, "Over5m", -1],
    ];
    for (const [amount, tier, fee] of cases) {
      expect(feeTier(amount)).toBe(tier);
      expect(perPartyFee(amount, false)).toBe(fee);
      const verdict = parseFiling({ ...base, amount }, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(true);
      if (verdict.ok) {
        expect(verdict.accepted.tier).toBe(tier);
        expect(verdict.accepted.fee).toBe(fee);
      }
    }
  });

  // spec/dispute.md, "The Platform Rules version pinned at filing never changes"; spec/rulebook.md, "Rules versions are numbered from 1 in the order they are published"
  it("pins the Rules version in force at filing, unchanged after a later publish", () => {
    const v1 = publish(rulebookInitial, "Operator", 11);
    expect(inForce(v1)).toBe(1);
    const verdict = parseFiling(base, { emailVerified: true, rulesVersion: inForce(v1) });
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    const v2 = publish(v1, "Operator", 22);
    expect(inForce(v2)).toBe(2);
    expect(rulebookStep(v2, { type: "publish", textHash: 33 }, "Claimant")).toEqual(v2);
    const paid = pay(filed, "Claimant", "PersonSession");
    expect(filed.rulesVersion).toBe(1);
    expect(stepRulesVersionPinned(filed, paid)).toBe(true);
    expect(paid.rulesVersion).toBe(1);
  });

  // spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed"
  it("refuses non-v1 kinds, unknown kinds, and non-US parties with the candidate jurisdictions named", () => {
    for (const kind of ["Consumer", "Employment", "OtherKind", "SomethingElse"]) {
      const verdict = parseFiling({ ...base, kind }, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) {
        expect(verdict.message).toContain("v1 covers only");
        expect(verdict.message).toContain("term sheet or SAFE");
        expect(verdict.message).toContain("MSA");
      }
    }
    const { respondentInUs: _omit, ...withoutRespondentFlag } = base;
    for (const input of [{ ...base, claimantInUs: false }, { ...base, respondentInUs: false }, { ...withoutRespondentFlag, respondentLocation: "Canada" }]) {
      const verdict = parseFiling(input, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) {
        expect(verdict.message).toBe(NON_US_MESSAGE);
        for (const place of CANDIDATE_JURISDICTIONS) expect(verdict.message).toContain(place);
      }
    }
    expect(CANDIDATE_JURISDICTIONS).toEqual(["England and Wales", "Singapore", "Canada (common-law provinces first)", "Australia", "Hong Kong", "Israel", "DIFC"]);
  });

  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
  it("refuses an unverified email and an unacknowledged notice before anything is filed", () => {
    const unverified = parseFiling(base, { emailVerified: false, rulesVersion: 1 });
    expect(unverified.ok).toBe(false);
    if (!unverified.ok) expect(unverified.message).toContain("Verify your email");
    const unacknowledged = parseFiling({ ...base, noticeAcknowledged: false }, { emailVerified: true, rulesVersion: 1 });
    expect(unacknowledged.ok).toBe(false);
    if (!unacknowledged.ok) expect(unacknowledged.message).toContain(NOTICE_TEXT);
  });

  // spec/dispute.md, "Story: File a dispute"
  it("requires the uploaded contract and an identified clause for a clause filing", () => {
    const noContract = parseFiling({ ...base, contract: undefined }, { emailVerified: true, rulesVersion: 1 });
    expect(noContract.ok).toBe(false);
    if (!noContract.ok) expect(noContract.message).toContain("Upload the contract");
    const noClause = parseFiling({ ...base, clauseReference: undefined }, { emailVerified: true, rulesVersion: 1 });
    expect(noClause.ok).toBe(false);
    if (!noClause.ok) expect(noClause.message).toContain("Identify the clause");
  });

  // spec/fees.md, "Mode D adds a fixed arbitrator fee for each tier"
  it("adds the fixed arbitrator fee per tier to a Mode D filing, quoted over $5M", () => {
    const cases: [number, string, number][] = [
      [1000, "Under10k", 530],
      [10000, "From10k", 649],
      [60000, "From50k", 1500],
      [300000, "From250k", 3500],
      [2000000, "From1m", 8000],
      [6000000, "Over5m", -1],
    ];
    for (const [amount, tier, fee] of cases) {
      expect(perPartyFee(amount, true)).toBe(fee);
      const verdict = parseFiling({ ...base, amount, mode: "ModeD" }, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(true);
      if (verdict.ok) {
        expect(verdict.accepted.tier).toBe(tier);
        expect(verdict.accepted.fee).toBe(fee);
        expect(verdict.accepted.mode).toBe("ModeD");
        expect(verdict.accepted.seat).toBe(DEFAULT_SEAT);
        const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
        expect(filed.terms.mode).toBe("ModeD");
        expect(filed.fee).toBe(fee);
        expect(filed.california).toBe(false);
      }
    }
    expect(DEFAULT_SEAT).toBe("New York");
  });

  // spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"
  it("refuses a California Mode D filing at filing without the safeguards, by flag, seat or governing law alike", () => {
    for (const extra of [
      { mode: "ModeD", california: true },
      { mode: "ModeD", seat: "California" },
      { mode: "ModeD", governingLaw: "California" },
      { mode: "ModeD", seat: "CA" },
    ]) {
      const verdict = parseFiling({ ...base, ...extra }, { emailVerified: true, rulesVersion: 1 });
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.message).toBe(CALIFORNIA_MODE_D_MESSAGE);
    }
    const safeguarded = parseFiling({ ...base, mode: "ModeD", seat: "California", californiaSafeguards: true }, { emailVerified: true, rulesVersion: 1 });
    expect(safeguarded.ok).toBe(true);
    if (safeguarded.ok) {
      expect(safeguarded.accepted.california).toBe(true);
      expect(safeguarded.accepted.seat).toBe("California");
      expect(safeguarded.accepted.filing.california).toBe(true);
      expect(safeguarded.accepted.filing.californiaSafeguards).toBe(true);
      expect(canFile(disputeInitial, "Claimant", safeguarded.accepted.filing, "PersonSession")).toBe(true);
    }
    const modeB = parseFiling({ ...base, seat: "California" }, { emailVerified: true, rulesVersion: 1 });
    expect(modeB.ok).toBe(true);
    if (modeB.ok) expect(modeB.accepted.filing.california).toBe(true);
    const newYork = parseFiling({ ...base, mode: "ModeD", seat: "New York" }, { emailVerified: true, rulesVersion: 1 });
    expect(newYork.ok).toBe(true);
    if (newYork.ok) expect(newYork.accepted.filing.california).toBe(false);
  });

  // spec/dispute.md, "Story: Mode D award"
  it("refuses Mode D without a clause, an unknown mode, and a seat v1 does not offer", () => {
    const noClause = parseFiling({ ...base, underClause: false, contract: undefined, clauseReference: undefined, mode: "ModeD" }, { emailVerified: true, rulesVersion: 1 });
    expect(noClause.ok).toBe(false);
    if (!noClause.ok) expect(noClause.message).toContain("An arbitrator award is an option of the clause");
    const unknownMode = parseFiling({ ...base, mode: "ModeC" }, { emailVerified: true, rulesVersion: 1 });
    expect(unknownMode.ok).toBe(false);
    if (!unknownMode.ok) expect(unknownMode.message).toContain("settlement proposal");
    const delaware = parseFiling({ ...base, mode: "ModeD", seat: "Delaware" }, { emailVerified: true, rulesVersion: 1 });
    expect(delaware.ok).toBe(false);
    if (!delaware.ok) expect(delaware.message).toContain("New York by default");
  });

  // spec/dispute.md, "A filing without a clause waits for the respondent's agreement"
  it("makes a no-clause filing an invitation that only the respondent's agreement moves", () => {
    const verdict = parseFiling(
      { ...base, underClause: false, contract: undefined, clauseReference: undefined },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    const invited = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    expect(invited.phase).toBe("Invited");
    expect(invited.terms).toEqual(verdict.accepted.filing.terms);
    expect(canPay(invited, "Claimant", "PersonSession")).toBe(false);
    expect(canAgree(invited, "Claimant", "PersonSession")).toBe(false);
    expect(canAgree(invited, "Respondent", "PersonSession")).toBe(true);
    const agreed = agree(invited, "Respondent", "PersonSession");
    expect(agreed.phase).toBe("Filed");
    expect(stepInvitationWaitsForAgreement(invited, agreed)).toBe(true);
    expect(agreed.log.map((entry) => entry.tag)).toEqual(["FiledEntry", "AgreedEntry"]);
    expect(agreed.rulesVersion).toBe(invited.rulesVersion);
  });

  // spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("files the clause's cost penalty, fee allocation, named model and review into the dispute", () => {
    const verdict = parseFiling(
      { ...base, mode: "ModeD", costPenalty: true, claimantPercent: 0, model: "Gemini", review: "ReviewOff" },
      { emailVerified: true, rulesVersion: 1 },
    );
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    const filed = file(disputeInitial, "Claimant", verdict.accepted.filing, "PersonSession");
    expect(filed.terms).toEqual({
      mode: "ModeD",
      costPenalty: true,
      claimantPercent: 0,
      model: { tag: "Pick", provider: "Gemini" },
      review: "ReviewOff",
      crossCheck: false,
    });
    expect(filed.model).toBe("Gemini");
    expect(filed.fee).toBe(1500);
  });
});
