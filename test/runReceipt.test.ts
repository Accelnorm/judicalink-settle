import { describe, expect, it } from "vitest";
import { shownAs } from "../gen/citations.ts";
import { modelConfig } from "../src/model.ts";
import { buildAiRunReceipt } from "../src/runReceipt.ts";

describe("AI Run Receipt", () => {
  const sharedDocuments = [
    { id: 2, owner: "Respondent" as const, title: "Delivery log", text: "Delivered on day 30 with sign-off." },
    { id: 1, owner: "Claimant" as const, title: "MSA", text: "Payment due within 15 days of invoice." },
  ];

  const claimantCase = {
    side: "Claimant" as const,
    text: "Claimant relies on Evidence 1 for timely payment.",
    evidence: [1],
    citations: ["Jacob & Youngs v. Kent, 230 N.Y. 239 (1921)"],
  };

  const respondentCase = {
    side: "Respondent" as const,
    text: "Respondent relies on Evidence 2 showing delivery.",
    evidence: [2],
    citations: [],
  };

  // spec/models.md, "Story: Both sides get the same advocate"; spec/submissions.md, "Story: The merits number rests on the shared record alone"; spec/citations.md, "Story: Check every citation before a proposal is shown"
  it("produces deterministic SHA-256 digests and verifies advocate prompt symmetry", async () => {
    const first = await buildAiRunReceipt({
      mode: "live",
      config: modelConfig,
      sharedDocuments,
      claimantCase,
      respondentCase,
      amountInDispute: 250000,
      citations: [
        { citation: "Jacob & Youngs v. Kent, 230 N.Y. 239 (1921)", source: "neutral", result: "Verified", shown: shownAs("Verified") },
        { citation: "Unverified Case, 999 F.3d 1 (2025)", source: "neutral", result: "NotFound", shown: shownAs("NotFound") },
      ],
      proposalVersion: 1,
      proposalHash: "abc123",
      regenerated: false,
      leakStatus: "passed",
      crossCheckRan: false,
      escalated: false,
    });

    const second = await buildAiRunReceipt({
      mode: "live",
      config: modelConfig,
      sharedDocuments: [...sharedDocuments].reverse(),
      claimantCase,
      respondentCase,
      amountInDispute: 250000,
      citations: [
        { citation: "Jacob & Youngs v. Kent, 230 N.Y. 239 (1921)", source: "neutral", result: "Verified", shown: shownAs("Verified") },
        { citation: "Unverified Case, 999 F.3d 1 (2025)", source: "neutral", result: "NotFound", shown: shownAs("NotFound") },
      ],
      proposalVersion: 1,
      proposalHash: "abc123",
      regenerated: false,
      leakStatus: "passed",
      crossCheckRan: false,
      escalated: false,
    });

    expect(first.symmetricAdvocatePrompts).toBe(true);
    expect(first.sharedInputs.map((d) => d.id)).toEqual([1, 2]);
    expect(first.sharedInputs[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(first.sharedInputs).toEqual(second.sharedInputs);
    expect(first.prompts.map((p) => p.step)).toEqual(["claimant-merits", "respondent-merits", "neutral-merits"]);
    expect(first.prompts.every((p) => /^[0-9a-f]{64}$/.test(p.sha256))).toBe(true);
    expect(first.prompts[2]?.prompt).toContain("Amount in dispute: $250,000");
    expect(first.citations).toEqual({ total: 2, verified: 1, unverified: 1 });
    expect(first.retries.count).toBe(0);
  });

  // spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/submissions.md, "Story: Submit material in three tiers"
  it("records leak-check regeneration count accurately", async () => {
    const receipt = await buildAiRunReceipt({
      mode: "live",
      config: modelConfig,
      sharedDocuments,
      citations: [],
      regenerated: true,
      leakStatus: "regenerated-passed",
    });

    expect(receipt.retries.count).toBe(1);
    expect(receipt.leakCheck?.status).toBe("regenerated-passed");
    expect(receipt.prompts.map((p) => p.step)).toEqual(["claimant-merits", "respondent-merits"]);
  });
});
