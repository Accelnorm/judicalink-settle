// spec/models.md, "Story: One model per dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/submissions.md, "Every piece of evidence the merits number cites is on the shared record"
import { describe, expect, it } from "vitest";
import { meritsNumber } from "../src/model.ts";
import { DEFAULT_OPENROUTER_MODEL, openRouterModel, parseJsonObject } from "../src/openrouter.ts";

function mockOpenRouterFetch(
  content: string,
  options?: { readonly status?: number; readonly rawBody?: string },
): {
  readonly fetchImpl: typeof fetch;
  readonly calls: { url: string; init: RequestInit | undefined }[];
} {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({ url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url, init });
    const status = options?.status ?? 200;
    const body =
      options?.rawBody ??
      JSON.stringify({
        choices: [{ message: { content } }],
      });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}

describe("OpenRouter ModelClient", () => {
  // spec/models.md, "Story: One model per dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("runs advocate with OpenRouter headers and sanitizes evidence IDs to record + confidential", async () => {
    const { fetchImpl, calls } = mockOpenRouterFetch(
      JSON.stringify({
        text: "Claimant delivered on time per Evidence 1 and confidential note 3.",
        evidence: [1, "Evidence 3", 999, 1],
        citations: ["Jacob & Youngs v. Kent, 230 N.Y. 239 (1921)", ""],
      }),
    );

    const client = openRouterModel({ apiKey: "sk-or-test", fetchImpl });
    expect(client.config.model).toBe(DEFAULT_OPENROUTER_MODEL);
    expect(DEFAULT_OPENROUTER_MODEL).toBe("meta/muse-ember-1.1:free");

    const output = await client.advocate({
      input: {
        side: "Claimant",
        purpose: "DealTerms",
        record: [
          { id: 1, owner: "Claimant", tier: "Shared" },
          { id: 2, owner: "Respondent", tier: "Shared" },
        ],
        confidential: [{ id: 3, owner: "Claimant", tier: "Confidential" }],
      },
      prompt: "Build the claimant deal-terms case.",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const reqHeaders = calls[0]?.init?.headers as Record<string, string>;
    expect(reqHeaders.Authorization).toBe("Bearer sk-or-test");
    expect(reqHeaders["HTTP-Referer"]).toBe("https://judicalink.com");
    expect(reqHeaders["X-Title"]).toBe("Judicalink Settle");

    expect(output.side).toBe("Claimant");
    expect(output.text).toContain("Claimant delivered on time");
    expect(output.evidence).toEqual([1, 3]);
    expect(output.citations).toEqual(["Jacob & Youngs v. Kent, 230 N.Y. 239 (1921)"]);
  });

  // spec/submissions.md, "Every piece of evidence the merits number cites is on the shared record"; spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("runs neutral, computes merits via meritsNumber, clamps figures, and restricts evidence to shared record", async () => {
    const { fetchImpl } = mockOpenRouterFetch(
      JSON.stringify({
        merits: 9999999, // must be ignored in favor of meritsNumber(...)
        chancePercent: "125%",
        damages: "$100,000",
        claimantCosts: "-500",
        respondentCosts: "4000",
        timeAdjustment: "-2500",
        reasoning: "Claimant has a strong claim on the shared record.",
        evidence: [99, 42], // none in shared record -> must fall back to all shared record IDs
        citations: ["Hadley v. Baxendale (1854) 9 Exch 341"],
      }),
    );

    const client = openRouterModel({ apiKey: "sk-or-test", fetchImpl });
    const output = await client.neutral({
      input: {
        record: [
          { id: 10, owner: "Claimant", tier: "Shared" },
          { id: 11, owner: "Respondent", tier: "Shared" },
        ],
        claimantCase: {
          side: "Claimant",
          purpose: "Merits",
          record: [
            { id: 10, owner: "Claimant", tier: "Shared" },
            { id: 11, owner: "Respondent", tier: "Shared" },
          ],
          confidential: [],
        },
        respondentCase: {
          side: "Respondent",
          purpose: "Merits",
          record: [
            { id: 10, owner: "Claimant", tier: "Shared" },
            { id: 11, owner: "Respondent", tier: "Shared" },
          ],
          confidential: [],
        },
      },
      claimantCase: { side: "Claimant", text: "Claimant case", evidence: [10], citations: [] },
      respondentCase: { side: "Respondent", text: "Respondent case", evidence: [11], citations: [] },
      prompt: "Propose a merits settlement.",
    });

    expect(output.chancePercent).toBe(100);
    expect(output.damages).toBe(100000);
    expect(output.claimantCosts).toBe(0);
    expect(output.respondentCosts).toBe(4000);
    expect(output.timeAdjustment).toBe(-2500);
    expect(output.merits).toBe(meritsNumber(100, 100000, 0, 4000, -2500));
    expect(output.evidence).toEqual([10, 11]);
    expect(output.citations).toEqual(["Hadley v. Baxendale (1854) 9 Exch 341"]);
  });

  // spec/dispute.md, "Deal terms can't change the merits number"
  it("runs dealTerms and parses markdown-fenced JSON", async () => {
    const fenced = 'Here is the proposal:\n```json\n{"text": "Payable in two equal instalments over 60 days with mutual release.", "citations": []}\n```';
    const { fetchImpl } = mockOpenRouterFetch(fenced);
    const client = openRouterModel({ apiKey: "sk-or-test", model: "meta/muse-ember-1.1:free", fetchImpl });

    const output = await client.dealTerms({
      merits: {
        merits: 50000,
        chancePercent: 60,
        damages: 90000,
        claimantCosts: 4000,
        respondentCosts: 4000,
        timeAdjustment: 0,
        reasoning: "Merits reasoning.",
        evidence: [1],
        citations: [],
      },
      claimantCase: { side: "Claimant", text: "Need quick payment.", evidence: [1], citations: [] },
      respondentCase: { side: "Respondent", text: "Need instalments.", evidence: [1], citations: [] },
      prompt: "Propose deal terms.",
    });

    expect(output.text).toBe("Payable in two equal instalments over 60 days with mutual release.");
    expect(output.citations).toEqual([]);
  });

  // spec/models.md, "Story: One model per dispute"
  it("runs translate and preserves sourceLanguage", async () => {
    const { fetchImpl } = mockOpenRouterFetch(JSON.stringify({ text: "Service contract for $50,000." }));
    const client = openRouterModel({ apiKey: "sk-or-test", fetchImpl });

    const output = await client.translate({ text: "Contrato de servicios por $50,000.", language: "es" });
    expect(output).toEqual({
      text: "Service contract for $50,000.",
      language: "en",
      sourceLanguage: "es",
    });
  });

  // spec/models.md, "Story: One model per dispute"
  it("parses JSON objects wrapped in markdown fences or prose and throws on HTTP or parse errors", async () => {
    expect(parseJsonObject('Sure!\n```json\n{"text":"ok"}\n```')).toEqual({ text: "ok" });
    expect(() => parseJsonObject("not json at all")).toThrow(/unparseable JSON/i);
    expect(() => openRouterModel({ apiKey: "   " })).toThrow(/API key is required/i);

    const { fetchImpl } = mockOpenRouterFetch("", { status: 429, rawBody: '{"error":{"message":"Rate limit exceeded"}}' });
    const client = openRouterModel({ apiKey: "sk-or-test", fetchImpl });
    await expect(client.translate({ text: "hola", language: "es" })).rejects.toThrow(/OpenRouter HTTP 429/);
  });

  it("sends low reasoning effort by default and retries once when assistant content is empty due to length", async () => {
    const bodies: Record<string, unknown>[] = [];
    let attempt = 0;
    const fetchImpl: typeof fetch = async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      attempt++;
      if (attempt === 1) {
        return new Response(
          JSON.stringify({ choices: [{ finish_reason: "length", message: { content: null } }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: '{"text":"Translated."}' } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const client = openRouterModel({ apiKey: "sk-or-test", fetchImpl });
    const output = await client.translate({ text: "Hola", language: "es" });
    expect(output.text).toBe("Translated.");
    expect(bodies).toHaveLength(2);
    expect(bodies[0]?.reasoning).toEqual({ effort: "low" });
    expect(bodies[0]?.max_tokens).toBe(8192);
    expect(bodies[1]?.max_tokens).toBe(16384);
  });
});
