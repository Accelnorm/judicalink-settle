// spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute starts open and needs no payment"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// Validation, prompt construction, offline fallback, and DemoRun metadata handling for the live /demo sandbox.
import { describe, expect, it, vi } from "vitest";
import { initial as disputeInitial } from "../gen/dispute.ts";
import { advocateInput, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import { loadSandboxStatus, startSandboxDemo } from "../src/api.ts";
import { buildAdvocatePrompt, buildNeutralPrompt, modelConfig, recordedModel } from "../src/model.ts";
import {
  SANDBOX_TEMPLATES,
  buildSandboxAdvocatePrompt,
  buildSandboxNeutralPrompt,
  parseSandboxInput,
  type SandboxInput,
} from "../src/sandbox.ts";

const validInput = (): SandboxInput => ({
  title: "  SAFE Valuation Cap Conversion Dispute  ",
  amount: 250_000,
  governingLaw: "Delaware",
  claimant: "Northstar Seed Fund LP",
  respondent: "Helios Autonomy Inc.",
  evidence: [
    {
      title: "Claimant position",
      owner: "Claimant",
      text: "The post-money SAFE sets an $8M valuation cap that was never amended in writing.",
    },
    {
      title: "Respondent position",
      owner: "Respondent",
      text: "The company contends the investor orally consented to convert at the $12M Series A price.",
    },
  ],
});

describe("live demo sandbox", () => {
  // spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute starts open and needs no payment"
  it("validates custom sandbox input, trims strings, and assigns sequential shared-record evidence IDs", () => {
    const parsed = parseSandboxInput(validInput());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sandbox.title).toBe("SAFE Valuation Cap Conversion Dispute");
    expect(parsed.sandbox.amount).toBe(250_000);
    expect(parsed.sandbox.governingLaw).toBe("Delaware");
    expect(parsed.sandbox.evidence).toEqual([
      {
        id: 1,
        owner: "Claimant",
        tier: "Shared",
        title: "Claimant position",
        text: "The post-money SAFE sets an $8M valuation cap that was never amended in writing.",
      },
      {
        id: 2,
        owner: "Respondent",
        tier: "Shared",
        title: "Respondent position",
        text: "The company contends the investor orally consented to convert at the $12M Series A price.",
      },
    ]);
  });

  // spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("rejects out-of-range titles, amounts, governing law, parties, and evidence payloads with clear errors", () => {
    const base = validInput();
    expect(parseSandboxInput(null).ok).toBe(false);
    expect(parseSandboxInput({ ...base, title: "Hi" }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, title: "x".repeat(141) }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, amount: 999 }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, amount: 10_000_001 }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, amount: 25000.5 }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, governingLaw: "" }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, governingLaw: "x".repeat(61) }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, claimant: "" }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, respondent: "x".repeat(81) }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, evidence: [base.evidence[0]!] }).ok).toBe(false);
    expect(parseSandboxInput({ ...base, evidence: Array.from({ length: 7 }, () => base.evidence[0]!) }).ok).toBe(false);
    expect(
      parseSandboxInput({
        ...base,
        evidence: [
          { title: "A", owner: "Claimant", text: "too short" },
          base.evidence[1]!,
        ],
      }).ok,
    ).toBe(false);
    expect(
      parseSandboxInput({
        ...base,
        evidence: [
          { title: "A", owner: "Neutral", text: "Valid length text for testing invalid owner." },
          base.evidence[1]!,
        ],
      }).ok,
    ).toBe(false);
    // 5 items * 3500 chars = 17,500 > 16,000 total limit
    const largeEvidence = Array.from({ length: 5 }, (_, index) => ({
      title: `Document ${index + 1}`,
      owner: index % 2 === 0 ? ("Claimant" as const) : ("Respondent" as const),
      text: "a".repeat(3_500),
    }));
    const overTotal = parseSandboxInput({ ...base, evidence: largeEvidence });
    expect(overTotal.ok).toBe(false);
    if (!overTotal.ok) {
      expect(overTotal.error).toContain("16,000");
    }
  });

  // spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("keeps every built-in starter template valid under the sandbox validator", () => {
    expect(SANDBOX_TEMPLATES.length).toBe(3);
    for (const template of SANDBOX_TEMPLATES) {
      const parsed = parseSandboxInput({
        title: template.title,
        amount: template.amount,
        governingLaw: template.governingLaw,
        claimant: template.claimant,
        respondent: template.respondent,
        evidence: [
          { title: "Claimant position", owner: "Claimant", text: template.claimantFacts },
          { title: "Respondent position", owner: "Respondent", text: template.respondentFacts },
          { title: "Contract excerpt", owner: "Claimant", text: template.contractExcerpt },
        ],
      });
      expect(parsed.ok).toBe(true);
    }
  });

  // spec/models.md, "Story: Both sides get the same advocate"; spec/dispute.md, "Every proposal cites the evidence it relies on, all of it on the shared record"
  it("includes governing law and amount in sandbox prompts and completes cleanly on the offline recorded model", async () => {
    const parsed = parseSandboxInput(validInput());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { sandbox } = parsed;
    const docs = sandbox.evidence.map(({ id, owner, tier }) => ({ id, owner, tier }));
    const model = recordedModel();

    const claimantInput = advocateInput(docs, "Claimant", "Merits");
    const claimantPrompt = buildSandboxAdvocatePrompt(buildAdvocatePrompt(claimantInput, sandbox.evidence), sandbox);
    expect(claimantPrompt).toContain("Governing law: Delaware");
    expect(claimantPrompt).toContain("Amount in dispute: $250,000");
    expect(claimantPrompt).toContain("Northstar Seed Fund LP");

    const respondentInput = advocateInput(docs, "Respondent", "Merits");
    const respondentPrompt = buildSandboxAdvocatePrompt(buildAdvocatePrompt(respondentInput, sandbox.evidence), sandbox);
    expect(respondentPrompt).toContain("Governing law: Delaware");
    expect(respondentPrompt).toContain("Amount in dispute: $250,000");

    const claimantCase = await model.advocate({ input: claimantInput, prompt: claimantPrompt });
    const respondentCase = await model.advocate({ input: respondentInput, prompt: respondentPrompt });
    expect(citesOnlySharedRecord(docs, [...claimantCase.evidence])).toBe(true);
    expect(citesOnlySharedRecord(docs, [...respondentCase.evidence])).toBe(true);

    const mInput = meritsInput(docs);
    const neutralPrompt = buildSandboxNeutralPrompt(
      buildNeutralPrompt(mInput, claimantCase, respondentCase, sandbox.evidence),
      sandbox,
    );
    expect(neutralPrompt).toContain("Governing law: Delaware");
    expect(neutralPrompt).toContain("Amount in dispute: $250,000");

    const neutral = await model.neutral({
      input: mInput,
      claimantCase,
      respondentCase,
      prompt: neutralPrompt,
      amountInDispute: sandbox.amount,
    });
    expect(neutral.damages).toBe(250_000);
    expect(neutral.merits).toBeGreaterThan(0);
    expect(citesOnlySharedRecord(docs, [...neutral.evidence])).toBe(true);
  });

  // spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/citations.md, "Story: Check every citation before a proposal is shown"
  it("parses sandbox status and DemoRun sandbox metadata through the client API", async () => {
    const parsed = parseSandboxInput(validInput());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          liveModel: true,
          modelName: "meta/muse-ember-1.1:free",
          liveCitations: true,
          citationsProvider: "CourtListener v4",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accepted: true,
          state: { ...disputeInitial, demo: true, phase: "Open", amount: 250_000 },
          run: {
            demoId: "sandbox",
            stage: "claimant",
            sandbox: parsed.sandbox,
            citationLog: [],
          },
          config: modelConfig,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock;
    try {
      const status = await loadSandboxStatus();
      expect(status).toEqual({
        liveModel: true,
        modelName: "meta/muse-ember-1.1:free",
        liveCitations: true,
        citationsProvider: "CourtListener v4",
      });

      const progress = await startSandboxDemo("a".repeat(64), validInput());
      expect(progress.run.demoId).toBe("sandbox");
      expect(progress.run.stage).toBe("claimant");
      expect(progress.run.sandbox).toEqual(parsed.sandbox);
      expect(progress.state.demo).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
