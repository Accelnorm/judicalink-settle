import { describe, expect, it } from "vitest";
import { advocateInput, meritsInput } from "../gen/submissions.ts";
import { DEMO_CASES } from "../src/demo.ts";
import {
  buildAdvocatePrompt,
  buildDealTermsPrompt,
  buildNeutralPrompt,
  modelConfig,
  type AdvocateOutput,
  type NeutralOutput,
} from "../src/model.ts";
import {
  ADVOCATE_TEMPLATE_V1,
  CURRENT_PROMPT_SET_VERSION,
  DEAL_TERMS_TEMPLATE_V1,
  NEUTRAL_TEMPLATE_V1,
  promptSetAsOf,
  promptSetCatalog,
  promptSetSha256,
  promptSetVersion,
} from "../src/promptRegistry.ts";
import { buildAiRunReceipt } from "../src/runReceipt.ts";

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "");
}

describe("promptRegistry", () => {
  // spec/models.md, "Story: Both sides get the same advocate"; spec/models.md, "Story: One model per dispute"
  it("matches buildAdvocatePrompt, buildNeutralPrompt, and buildDealTermsPrompt verbatim", () => {
    const sample = DEMO_CASES[0]!;
    const docsMeta = sample.evidence.map((doc) => ({ id: doc.id, owner: doc.owner, tier: "Shared" as const }));
    const sharedRecord = sample.evidence
      .map((doc) => `- Evidence ${doc.id} (submitted by ${doc.owner}): ${doc.title} — ${doc.text}`)
      .join("\n");

    const advIn = advocateInput(docsMeta, "Claimant", "Merits");
    const renderedAdv = renderTemplate(ADVOCATE_TEMPLATE_V1, {
      side: "Claimant",
      purpose: "Merits",
      sharedRecord,
      confidential: "none",
    });
    expect(renderedAdv).toBe(buildAdvocatePrompt(advIn, sample.evidence));

    const claimantCase: AdvocateOutput = {
      side: "Claimant",
      text: sample.claimantCase.text,
      evidence: [...sample.claimantCase.evidence],
      citations: [...sample.claimantCase.citations],
    };
    const respondentCase: AdvocateOutput = {
      side: "Respondent",
      text: sample.respondentCase.text,
      evidence: [...sample.respondentCase.evidence],
      citations: [...sample.respondentCase.citations],
    };

    const renderedNeutral = renderTemplate(NEUTRAL_TEMPLATE_V1, {
      sharedRecord,
      claimantCase: claimantCase.text,
      respondentCase: respondentCase.text,
    });
    expect(renderedNeutral).toBe(buildNeutralPrompt(meritsInput(docsMeta), claimantCase, respondentCase, sample.evidence));

    const merits: NeutralOutput = {
      merits: 42000,
      chancePercent: 60,
      damages: 75000,
      claimantCosts: 3000,
      respondentCosts: 3000,
      timeAdjustment: 0,
      reasoning: "Reasoned analysis",
      evidence: [1, 2],
      citations: [],
    };
    const renderedDealTerms = renderTemplate(DEAL_TERMS_TEMPLATE_V1, {
      meritsAmount: merits.merits.toLocaleString("en-US"),
      meritsEvidence: merits.evidence.join(", "),
      claimantDealTermsCase: claimantCase.text,
      respondentDealTermsCase: respondentCase.text,
    });
    expect(renderedDealTerms).toBe(buildDealTermsPrompt(merits, claimantCase, respondentCase));
  });

  // spec/models.md, "Story: One model per dispute"; spec/rulebook.md, "Story: Versioned platform rules"
  it("computes deterministic 64-char SHA-256 hashes and supports version & asOf lookup", async () => {
    const v1 = promptSetVersion(1);
    expect(v1).toBeDefined();
    const h1 = await promptSetSha256(v1!);
    const h2 = await promptSetSha256(v1!);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);

    const catalog = await promptSetCatalog();
    expect(catalog.inForceVersion).toBe(CURRENT_PROMPT_SET_VERSION);
    expect(catalog.versions[0]?.sha256).toBe(h1);

    expect(promptSetAsOf(catalog.versions, "2026-12-09")).toBeUndefined();
    expect(promptSetAsOf(catalog.versions, "2026-12-10")?.version).toBe(1);
    expect(promptSetAsOf(catalog.versions, "2027-01-15")?.version).toBe(1);
    expect(promptSetAsOf(catalog.versions, "not-a-date")).toBeUndefined();
  });

  // spec/models.md, "Story: One model per dispute"; spec/models.md, "Story: Both sides get the same advocate"
  it("pins the active prompt set version and SHA-256 onto AI Run Receipts", async () => {
    const sample = DEMO_CASES[0]!;
    const v1 = promptSetVersion(CURRENT_PROMPT_SET_VERSION)!;
    const expectedHash = await promptSetSha256(v1);

    const receipt = await buildAiRunReceipt({
      mode: "demo",
      config: modelConfig,
      sharedDocuments: sample.evidence,
      citations: [],
    });

    expect(receipt.promptSet).toEqual({
      version: v1.version,
      effectiveDate: v1.effectiveDate,
      sha256: expectedHash,
      path: `/prompts/v${v1.version}`,
    });
  });
});
