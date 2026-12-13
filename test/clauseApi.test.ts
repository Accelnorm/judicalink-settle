// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"; spec/dispute.md, "A binding act comes from a verified person, never from an API token"
// Ticket 34: the public clause API is a read-only projection of the builder. The text it returns is the builder
// page's own function (src/clauseContent.ts buildModelClause, the function src/App.tsx renders), checked here
// against independently built terms for every combination of the builder's options, plus every fee percentage
// the spec's validClauseTerms allows. While the wording is DRAFT the response carries the mark and the text
// says DRAFT; the ETag is keyed by the published Rules version.
import { describe, expect, it } from "vitest";
import type { ClauseTerms } from "../gen/clause.ts";
import { DRAFT_MARKER, PLATFORM_RULES_VERSIONS, buildModelClause, rulesTextForVersion, rulesTextHash, type ClauseVariant } from "../src/clauseContent.ts";
import { CLAUSE_API_PATH, CLAUSE_MODEL_OPTIONS, CLAUSE_MODES, CLAUSE_REVIEW_OPTIONS, CLAUSE_VARIANTS, clauseApiBody, clauseCacheTag, parseClauseOptions } from "../src/clauseApi.ts";
import { MCP_TOOLS } from "../src/mcp.ts";
import { PARTY_API_ROUTES, partyApiOpenApi } from "../src/openapi.ts";

const RULES = { rulesVersion: 1, rulesTextHash: rulesTextHash(rulesTextForVersion(1) ?? ""), rulesUrl: "http://localhost/api/rules?version=1" };

const modelPickOf = (model: string): ClauseTerms["model"] =>
  model === "Claude" ? { tag: "Pick", provider: "Claude" } : model === "Gemini" ? { tag: "Pick", provider: "Gemini" } : { tag: "DefaultModel" };

describe("the public clause API (ticket 34)", () => {
  // spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("returns the builder page's text for every combination of options", () => {
    let combinations = 0;
    let builderCombinations = 0;
    for (const variant of CLAUSE_VARIANTS) {
      for (const mode of CLAUSE_MODES) {
        for (const costPenalty of [false, true]) {
          for (let claimantPercent = 0; claimantPercent <= 100; claimantPercent += 1) {
            for (const model of CLAUSE_MODEL_OPTIONS) {
              for (const review of CLAUSE_REVIEW_OPTIONS) {
                const expectedTerms: ClauseTerms = { mode, costPenalty, claimantPercent, model: modelPickOf(model), review, crossCheck: false };
                const parsed = parseClauseOptions({ variant, mode, costPenalty: String(costPenalty), claimantPercent: String(claimantPercent), model, review });
                expect(parsed.ok).toBe(true);
                if (!parsed.ok) continue;
                expect(parsed.variant).toBe(variant);
                expect(parsed.terms).toEqual(expectedTerms);
                const body = clauseApiBody(parsed, RULES);
                expect(body.clauseText).toBe(buildModelClause(variant, expectedTerms));
                expect(body.clauseText).toBe(buildModelClause(parsed.variant, parsed.terms));
                expect(body).toMatchObject({ variant, mode, costPenalty, claimantPercent, model, review, crossCheck: false });
                expect(body.draft).toBe(true);
                expect(body.draftMarker).toBe(DRAFT_MARKER);
                expect(body.clauseText).toContain(DRAFT_MARKER);
                expect(body.rulesVersion).toBe(1);
                expect(body.rulesUrl).toBe(RULES.rulesUrl);
                combinations += 1;
                if (claimantPercent === 0 || claimantPercent === 50 || claimantPercent === 100) builderCombinations += 1;
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(2 * 2 * 2 * 101 * 3 * 3);
    expect(builderCombinations).toBe(2 * 2 * 2 * 3 * 3 * 3);
  });

  // spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("defaults a bare request to the builder page's own defaults, and reads MCP-shaped values too", () => {
    const bare = parseClauseOptions({});
    expect(bare.ok).toBe(true);
    if (bare.ok) {
      expect(bare).toMatchObject({ variant: "TermSheetSafe" });
      expect(bare.terms).toEqual({ mode: "ModeB", costPenalty: false, claimantPercent: 50, model: { tag: "DefaultModel" }, review: "ReviewAsRequired", crossCheck: false });
      expect(clauseApiBody(bare, RULES).clauseText).toBe(buildModelClause("TermSheetSafe", bare.terms));
    }
    const mcpShaped = parseClauseOptions({ variant: "MsaSaasServices", mode: "ModeD", costPenalty: true, claimantPercent: 100, model: "Gemini", review: "ReviewOff" });
    expect(mcpShaped.ok).toBe(true);
    if (mcpShaped.ok) {
      expect(mcpShaped.terms).toEqual({ mode: "ModeD", costPenalty: true, claimantPercent: 100, model: { tag: "Pick", provider: "Gemini" }, review: "ReviewOff", crossCheck: false });
      expect(clauseApiBody(mcpShaped, RULES).clauseText).toBe(buildModelClause("MsaSaasServices", mcpShaped.terms));
    }
  });

  // spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"
  it("refuses options the builder cannot tick, naming the option", () => {
    for (const [input, words] of [
      [{ variant: "Employment" }, "variant"],
      [{ variant: "" }, "variant"],
      [{ mode: "ModeC" }, "mode"],
      [{ costPenalty: "yes" }, "cost-penalty"],
      [{ claimantPercent: "101" }, "whole percentage"],
      [{ claimantPercent: "-1" }, "whole percentage"],
      [{ claimantPercent: "50.5" }, "whole percentage"],
      [{ claimantPercent: 50.5 }, "whole percentage"],
      [{ claimantPercent: "half" }, "whole percentage"],
      [{ model: "GPT" }, "model"],
      [{ review: "Sometimes" }, "review"],
      [{ crossCheck: true }, "cross-check"],
      [{ crossCheck: "true" }, "cross-check"],
    ] as const) {
      const verdict = parseClauseOptions(input);
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.message).toContain(words);
    }
  });

  // spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"
  it("keys the cache tag by the Rules version and hash, so a new version changes it", () => {
    const parsed = parseClauseOptions({ variant: "MsaSaasServices", mode: "ModeD" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const v1 = clauseApiBody(parsed, RULES);
    const v2 = clauseApiBody(parsed, { rulesVersion: 2, rulesTextHash: 424242, rulesUrl: "http://localhost/api/rules?version=2" });
    expect(clauseCacheTag(v1)).toContain("rules-v1-");
    expect(clauseCacheTag(v2)).toContain("rules-v2-424242-");
    expect(clauseCacheTag(v2)).not.toBe(clauseCacheTag(v1));
    expect(clauseCacheTag(clauseApiBody(parsed, RULES))).toBe(clauseCacheTag(v1));
    const otherOptions = parseClauseOptions({ variant: "MsaSaasServices", mode: "ModeB" });
    expect(otherOptions.ok).toBe(true);
    if (otherOptions.ok) expect(clauseCacheTag(clauseApiBody(otherOptions, RULES))).not.toBe(clauseCacheTag(v1));
    expect(PLATFORM_RULES_VERSIONS.map((published) => published.version)).toEqual([1]);
  });

  // spec/clause.md, "Story: Tick the options of a clause"; spec/dispute.md, "A binding act comes from a verified person, never from an API token"
  it("is listed in the same OpenAPI document as tickets 31 and 32, with no token required there", () => {
    expect(CLAUSE_API_PATH).toBe("/v1/clause");
    expect(PARTY_API_ROUTES.some((route) => route.path === CLAUSE_API_PATH && route.method === "get" && route.operationId === "getClause")).toBe(true);
    const doc = partyApiOpenApi() as {
      paths: Record<string, Record<string, { operationId?: string; security?: unknown; parameters?: { name: string }[]; responses?: Record<string, unknown> }>>;
      components: { schemas: Record<string, { required?: string[] }> };
    };
    const operation = doc.paths[CLAUSE_API_PATH]?.get;
    expect(operation?.operationId).toBe("getClause");
    expect(operation?.security).toBeUndefined();
    expect(operation?.parameters?.map((parameter) => parameter.name)).toEqual(["variant", "mode", "costPenalty", "claimantPercent", "model", "review"]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(["200", "304", "400", "429"]);
    expect(doc.components.schemas.Clause?.required).toContain("clauseText");
    expect(doc.components.schemas.Clause?.required).toContain("rulesUrl");
    expect(doc.paths["/v1/disputes/{id}"]?.get?.operationId).toBe("getDisputeStatus");
  });

  // spec/clause.md, "Story: Tick the options of a clause"; spec/dispute.md, "A binding act comes from a verified person, never from an API token"
  it("is offered as the read-only MCP tool get_clause with the builder's option names", () => {
    const tool = MCP_TOOLS.find((candidate) => candidate.name === "get_clause");
    expect(tool).toBeDefined();
    expect(tool?.description).toContain("/v1/clause");
    expect(tool?.description).toContain("read-only");
    expect(tool?.description).toContain("no extra sign-in beyond this server's own transport");
    expect(tool?.inputSchema.additionalProperties).toBe(false);
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["variant", "mode", "costPenalty", "claimantPercent", "model", "review"]);
    const properties = tool?.inputSchema.properties as Record<string, { enum?: string[]; maximum?: number }>;
    const variants: ClauseVariant[] = ["TermSheetSafe", "MsaSaasServices"];
    expect(properties.variant?.enum).toEqual(variants);
    expect(properties.mode?.enum).toEqual(["ModeB", "ModeD"]);
    expect(properties.model?.enum).toEqual(["DefaultModel", "Claude", "Gemini"]);
    expect(properties.review?.enum).toEqual(["ReviewAsRequired", "ReviewAlways", "ReviewOff"]);
    expect(properties.claimantPercent?.maximum).toBe(100);
  });
});
