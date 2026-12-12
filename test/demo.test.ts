// spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/models.md, "Story: Both sides get the same advocate"
// The demo run at the model boundary: the three ready-made disputes, one prompt builder with the parties swapped,
// the one model interface, and the neutral step's merits arithmetic over the shared record.
import { describe, expect, it } from "vitest";
import { lawAdvocatesAreSymmetric, lawOneModelPerRun, modelVersion, runPlan, swapDocs, swapInput } from "../gen/models.ts";
import { initial as providersInitial, statusOf } from "../gen/providers.ts";
import { advocateInput, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import { DEMO_CASES, demoDocs } from "../src/demo.ts";
import {
  buildAdvocatePrompt,
  buildNeutralPrompt,
  meritsNumber,
  modelConfig,
  modelConfigFor,
  providerTermsConfirmed,
  recordedModel,
} from "../src/model.ts";

const expectedMerits: Record<string, number> = { safe: 135000, saas: 52500, services: 32500 };

describe("demo disputes", () => {
  // spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute starts open and needs no payment"
  it("offers the three ready-made disputes, every document on the shared record", () => {
    expect(DEMO_CASES.map((demo) => demo.id)).toEqual(["safe", "saas", "services"]);
    for (const demo of DEMO_CASES) {
      expect(demo.amount).toBeGreaterThan(0);
      expect(demo.evidence.every((doc) => doc.tier === "Shared")).toBe(true);
      expect(demoDocs(demo).some((doc) => doc.owner !== "Claimant" && doc.owner !== "Respondent")).toBe(false);
      expect(citesOnlySharedRecord(demoDocs(demo), [...demo.merits.evidence])).toBe(true);
    }
  });

  // spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"
  it("builds both advocates through one builder with the parties swapped, prompt included", () => {
    for (const demo of DEMO_CASES) {
      const docs = demoDocs(demo);
      expect(lawAdvocatesAreSymmetric(docs, "Claimant", "Merits")).toBe(true);
      const claimantInput = advocateInput(docs, "Claimant", "Merits");
      const respondentInput = advocateInput(swapDocs(docs), "Respondent", "Merits");
      expect(respondentInput).toEqual(swapInput(claimantInput));
      expect(claimantInput.confidential).toEqual([]);
      const claimantPrompt = buildAdvocatePrompt(claimantInput, demo.evidence);
      const respondentPrompt = buildAdvocatePrompt(respondentInput, demo.evidence);
      const viaPlaceholder = claimantPrompt
        .replaceAll("Claimant", "\u0000")
        .replaceAll("Respondent", "Claimant")
        .replaceAll("\u0000", "Respondent");
      expect(respondentPrompt).toEqual(viaPlaceholder);
    }
  });

  // spec/models.md, "Story: One model per dispute"; spec/providers.md, "The operator records a provider's confirmed terms and US-only processing"
  it("runs every step through the one model interface, US-only, with the provider's terms status recorded", () => {
    expect(modelConfig).toEqual({
      provider: "Claude",
      model: "claude-opus-5-5",
      inferenceGeo: "us",
      termsConfirmed: statusOf("Claude", providersInitial).termsConfirmed,
    });
    expect(modelConfig.termsConfirmed).toBe(false);
    expect(providerTermsConfirmed).toEqual({ Claude: false, Gemini: false });
    expect(lawOneModelPerRun("Claude")).toBe(true);
    expect(runPlan("Claude")).toEqual({ claimantAdvocate: "Claude", respondentAdvocate: "Claude", neutralStep: "Claude" });
    expect(modelConfigFor("Gemini")).toEqual({
      provider: "Gemini",
      model: "gemini-2.5-pro",
      inferenceGeo: "us",
      termsConfirmed: statusOf("Gemini", providersInitial).termsConfirmed,
    });
    expect(modelVersion("Gemini")).toBe("gemini-2.5-pro");
    expect(modelVersion("Claude")).toBe("claude-opus-5-5");
    expect(lawOneModelPerRun("Gemini")).toBe(true);
    expect(runPlan("Gemini")).toEqual({ claimantAdvocate: "Gemini", respondentAdvocate: "Gemini", neutralStep: "Gemini" });
  });

  // spec/models.md, "Story: One model per dispute"; spec/models.md, "Both advocates and the neutral step use the same model and settings"; spec/providers.md, "A provider stays off for real disputes until its data terms are confirmed"
  it("Gemini behind the same interface answers the ready-made disputes exactly as Claude does, with its own recorded version", async () => {
    const gemini = recordedModel("Gemini");
    const claude = recordedModel("Claude");
    expect(gemini.config).toEqual(modelConfigFor("Gemini"));
    expect(gemini.config.termsConfirmed).toBe(false);
    for (const demo of DEMO_CASES) {
      const docs = demoDocs(demo);
      const geminiCases = [];
      for (const side of ["Claimant", "Respondent"] as const) {
        const input = advocateInput(docs, side, "Merits");
        const prompt = buildAdvocatePrompt(input, demo.evidence);
        const fromGemini = await gemini.advocate({ input, prompt });
        const fromClaude = await claude.advocate({ input, prompt });
        expect(fromGemini).toEqual(fromClaude);
        expect(citesOnlySharedRecord(docs, [...fromGemini.evidence])).toBe(true);
        geminiCases.push(fromGemini);
      }
      const input = meritsInput(docs);
      const prompt = buildNeutralPrompt(input, geminiCases[0], geminiCases[1], demo.evidence);
      const neutral = await gemini.neutral({ input, claimantCase: geminiCases[0], respondentCase: geminiCases[1], prompt });
      expect(neutral.merits).toBe(expectedMerits[demo.id]);
      expect([...neutral.evidence]).toEqual([...demo.merits.evidence]);
      expect(citesOnlySharedRecord(docs, [...neutral.evidence])).toBe(true);
      const deal = await gemini.dealTerms({
        merits: neutral,
        claimantCase: geminiCases[0],
        respondentCase: geminiCases[1],
        prompt: buildNeutralPrompt(input, geminiCases[0], geminiCases[1], demo.evidence),
      });
      expect(deal.text).toContain("recorded response");
    }
  });

  // spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Every proposal cites the evidence it relies on, all of it on the shared record"
  it("the recorded model answers both advocates and the neutral step, with citations only from the shared record", async () => {
    const model = recordedModel();
    expect(model.config).toEqual(modelConfig);
    for (const demo of DEMO_CASES) {
      const docs = demoDocs(demo);
      const cases = [];
      for (const side of ["Claimant", "Respondent"] as const) {
        const input = advocateInput(docs, side, "Merits");
        const output = await model.advocate({ input, prompt: buildAdvocatePrompt(input, demo.evidence) });
        cases.push(output);
        const recorded = side === "Claimant" ? demo.claimantCase : demo.respondentCase;
        expect(output.side).toBe(side);
        expect(output.text).toBe(recorded.text);
        expect([...output.evidence]).toEqual([...recorded.evidence]);
        expect([...output.citations]).toEqual([...recorded.citations]);
        expect(citesOnlySharedRecord(docs, [...output.evidence])).toBe(true);
      }
      const input = meritsInput(docs);
      const prompt = buildNeutralPrompt(input, cases[0], cases[1], demo.evidence);
      expect(prompt).toContain(cases[0].text);
      const neutral = await model.neutral({ input, claimantCase: cases[0], respondentCase: cases[1], prompt });
      const m = demo.merits;
      const handChecked =
        Math.round((m.chancePercent / 100) * m.damages) -
        Math.round((m.claimantCosts + m.respondentCosts) / 2) +
        m.timeAdjustment;
      expect(neutral.merits).toBe(handChecked);
      expect(neutral.merits).toBe(expectedMerits[demo.id]);
      expect(neutral.merits).toBe(meritsNumber(m.chancePercent, m.damages, m.claimantCosts, m.respondentCosts, m.timeAdjustment));
      expect([...neutral.evidence]).toEqual([...m.evidence]);
      expect([...neutral.citations]).toEqual([...m.citations]);
      expect(citesOnlySharedRecord(docs, [...neutral.evidence])).toBe(true);
      expect(neutral.reasoning).toContain(`${m.chancePercent}%`);
      expect(neutral.reasoning).toContain(`$${m.damages.toLocaleString("en-US")}`);
      expect(neutral.reasoning).toContain(`$${neutral.merits.toLocaleString("en-US")}`);
    }
  });
});
