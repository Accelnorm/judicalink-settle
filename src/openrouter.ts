// spec/models.md, "Story: One model per dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/submissions.md, "Every piece of evidence the merits number cites is on the shared record"
// Live OpenRouter API client behind the one ModelClient interface (src/model.ts).
// Cloudflare Workers compatible: uses standard Web fetch only, with no Node-only imports.
import type { Provider } from "../gen/models.ts";
import {
  MODEL_PROVIDER,
  meritsNumber,
  modelConfigFor,
  type AdvocateOutput,
  type AdvocateRequest,
  type DealTermsOutput,
  type DealTermsRequest,
  type ModelClient,
  type ModelConfig,
  type NeutralOutput,
  type NeutralRequest,
  type TranslationOutput,
  type TranslationRequest,
} from "./model.ts";

/** Default free OpenRouter model slug: Meta Muse Ember 1.1 (free). */
export const DEFAULT_OPENROUTER_MODEL = "meta/muse-ember-1.1:free";

const OPENROUTER_CHAT_COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_SITE_URL = "https://judicalink.com";
const DEFAULT_APP_TITLE = "Judicalink Settle";

/** Configuration for an OpenRouter-backed ModelClient. */
export interface OpenRouterOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly provider?: Provider;
  readonly termsConfirmed?: boolean;
  readonly siteUrl?: string;
  readonly appTitle?: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly reasoningEffort?: "low" | "medium" | "high" | "none";
  readonly fetchImpl?: typeof fetch;
}

interface ChatCompletionChoice {
  readonly finish_reason?: string | null;
  readonly message?: {
    readonly content?: string | readonly { readonly type?: string; readonly text?: string }[] | null;
  };
}

interface ChatCompletionResponse {
  readonly choices?: readonly ChatCompletionChoice[];
  readonly error?: { readonly message?: string };
}

function extractMessageText(data: ChatCompletionResponse): string {
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === "string" && content.trim() !== "") return content;
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .filter((part) => part.trim() !== "")
      .join("\n");
    if (joined !== "") return joined;
  }
  const reason = choice?.finish_reason ? ` (finish_reason=${choice.finish_reason})` : "";
  throw new Error(`OpenRouter response contained no assistant message content${reason}`);
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*\n?([\s\S]*?)\n?\s*```$/i.exec(trimmed);
  if (fenced?.[1] !== undefined) return fenced[1].trim();
  const inlineFence = /```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/i.exec(trimmed);
  if (inlineFence?.[1] !== undefined) return inlineFence[1].trim();
  return trimmed;
}

/** Parses a JSON object from model output, stripping markdown fences and surrounding prose if present. */
export function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = stripMarkdownFences(raw);
  const candidates: string[] = [cleaned];
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  throw new Error(`OpenRouter model returned unparseable JSON: ${raw.slice(0, 240)}`);
}

function parseNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  throw new Error(`OpenRouter JSON missing non-empty string field "${fieldName}"`);
}

function parseInteger(value: unknown, fieldName: string): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value);
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/[$,%\s,]/g, "");
    if (cleaned !== "") {
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed)) return Math.round(parsed);
    }
  }
  throw new Error(`OpenRouter JSON missing numeric field "${fieldName}"`);
}

function parseCitations(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const citations: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed === "" || seen.has(trimmed)) continue;
    seen.add(trimmed);
    citations.push(trimmed);
  }
  return citations;
}

function parseEvidenceIds(value: unknown, allowedIds: readonly number[]): number[] {
  const allowed = new Set(allowedIds);
  const fallback = [...new Set(allowedIds)];
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<number>();
  const sanitized: number[] = [];
  for (const item of value) {
    let id: number | undefined;
    if (typeof item === "number" && Number.isInteger(item)) {
      id = item;
    } else if (typeof item === "string") {
      const match = /\d+/.exec(item);
      if (match !== null) {
        const parsed = Number(match[0]);
        if (Number.isInteger(parsed)) id = parsed;
      }
    }
    if (id !== undefined && allowed.has(id) && !seen.has(id)) {
      seen.add(id);
      sanitized.push(id);
    }
  }
  return sanitized.length > 0 ? sanitized : fallback;
}

/** Creates a live ModelClient backed by the OpenRouter Chat Completions API. */
export function openRouterModel(options: OpenRouterOptions): ModelClient {
  const apiKey = options.apiKey.trim();
  if (apiKey === "") {
    throw new Error("OpenRouter API key is required");
  }
  const modelSlug = options.model?.trim() || DEFAULT_OPENROUTER_MODEL;
  const provider: Provider = options.provider ?? MODEL_PROVIDER;
  const baseConfig = modelConfigFor(provider);
  const config: ModelConfig = {
    ...baseConfig,
    model: modelSlug,
    ...(options.termsConfirmed === undefined ? {} : { termsConfirmed: options.termsConfirmed }),
  };
  const siteUrl = options.siteUrl ?? DEFAULT_SITE_URL;
  const appTitle = options.appTitle ?? DEFAULT_APP_TITLE;
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? 8192;
  const reasoningEffort = options.reasoningEffort ?? "low";
  const fetchFn = options.fetchImpl ?? fetch;

  async function callJson(systemPrompt: string, userPrompt: string): Promise<Record<string, unknown>> {
    let lastError: Error | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptMaxTokens = attempt === 0 ? maxTokens : Math.max(maxTokens * 2, 16384);
      const response = await fetchFn(OPENROUTER_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": siteUrl,
          "X-Title": appTitle,
        },
        body: JSON.stringify({
          model: modelSlug,
          temperature,
          max_tokens: attemptMaxTokens,
          reasoning: { effort: reasoningEffort },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      const rawBody = await response.text();
      if (!response.ok) {
        const err = new Error(`OpenRouter HTTP ${response.status}: ${rawBody.slice(0, 300)}`);
        if (attempt === 0 && (response.status === 502 || response.status === 503 || response.status === 504)) {
          lastError = err;
          continue;
        }
        throw err;
      }

      let parsedResponse: ChatCompletionResponse;
      try {
        parsedResponse = JSON.parse(rawBody) as ChatCompletionResponse;
      } catch {
        throw new Error(`OpenRouter returned non-JSON HTTP body: ${rawBody.slice(0, 240)}`);
      }
      if (parsedResponse.error?.message) {
        throw new Error(`OpenRouter API error: ${parsedResponse.error.message}`);
      }

      try {
        const content = extractMessageText(parsedResponse);
        return parseJsonObject(content);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === 0 && /no assistant message content/i.test(lastError.message)) {
          continue;
        }
        throw lastError;
      }
    }
    throw lastError ?? new Error("OpenRouter request failed");
  }

  return {
    config,

    async advocate(request: AdvocateRequest): Promise<AdvocateOutput> {
      const allowedIds = [...request.input.record, ...request.input.confidential].map((doc) => doc.id);
      const systemPrompt = [
        "You are a legal settlement advocate. Respond ONLY with a single valid JSON object and no other text.",
        'Required JSON schema: { "text": string, "evidence": number[], "citations": string[] }.',
        `- "text": clear, persuasive advocacy for the ${request.input.side} (${request.input.purpose}). Do not quote confidential material verbatim if this is a DealTerms step.`,
        `- "evidence": array of integer evidence IDs you rely on, chosen ONLY from [${allowedIds.join(", ")}].`,
        '- "citations": array of real legal authority citations if relevant, or [] if none.',
      ].join("\n");
      const data = await callJson(systemPrompt, request.prompt);
      return {
        side: request.input.side,
        text: parseNonEmptyString(data.text, "text"),
        evidence: parseEvidenceIds(data.evidence, allowedIds),
        citations: parseCitations(data.citations),
      };
    },

    async neutral(request: NeutralRequest): Promise<NeutralOutput> {
      const allowedIds = request.input.record.map((doc) => doc.id);
      const systemPrompt = [
        "You are an impartial legal settlement neutral. Respond ONLY with a single valid JSON object and no other text.",
        'Required JSON schema: { "chancePercent": integer 0..100, "damages": non-negative integer, "claimantCosts": non-negative integer, "respondentCosts": non-negative integer, "timeAdjustment": integer, "reasoning": string, "evidence": number[], "citations": string[] }.',
        "- Evaluate the merits impartially based strictly on the shared record and both parties' arguments.",
        "- All dollar figures must be whole US dollars (integers, no decimals).",
        '- "timeAdjustment" is typically negative or zero (discount for time to resolution).',
        `- "evidence": array of integer evidence IDs relied on, chosen ONLY from the shared record [${allowedIds.join(", ")}].`,
        '- "reasoning": clear explanation showing the chance, damages, costs adjustment, time adjustment, and merits arithmetic.',
        '- "citations": array of real legal authority citations if relevant, or [] if none.',
      ].join("\n");
      const data = await callJson(systemPrompt, request.prompt);
      const chancePercent = Math.max(0, Math.min(100, parseInteger(data.chancePercent, "chancePercent")));
      const damages = Math.max(0, parseInteger(data.damages, "damages"));
      const claimantCosts = Math.max(0, parseInteger(data.claimantCosts, "claimantCosts"));
      const respondentCosts = Math.max(0, parseInteger(data.respondentCosts, "respondentCosts"));
      const timeAdjustment = parseInteger(data.timeAdjustment, "timeAdjustment");
      const merits = meritsNumber(chancePercent, damages, claimantCosts, respondentCosts, timeAdjustment);
      return {
        merits,
        chancePercent,
        damages,
        claimantCosts,
        respondentCosts,
        timeAdjustment,
        reasoning: parseNonEmptyString(data.reasoning, "reasoning"),
        evidence: parseEvidenceIds(data.evidence, allowedIds),
        citations: parseCitations(data.citations),
      };
    },

    async dealTerms(request: DealTermsRequest): Promise<DealTermsOutput> {
      const systemPrompt = [
        "You are a neutral settlement drafter proposing deal terms only. Respond ONLY with a single valid JSON object and no other text.",
        'Required JSON schema: { "text": string, "citations": string[] }.',
        "- The merits number is already fixed and MUST NOT change.",
        "- Propose practical payment schedule, timing, release, and non-monetary terms.",
        "- Never quote or reveal confidential party material verbatim.",
        '- "citations": array of real legal authority citations if relevant, or [] if none.',
      ].join("\n");
      const data = await callJson(systemPrompt, request.prompt);
      return {
        text: parseNonEmptyString(data.text, "text"),
        citations: parseCitations(data.citations),
      };
    },

    async translate(request: TranslationRequest): Promise<TranslationOutput> {
      const systemPrompt = [
        "You are a precise legal document translator. Translate the user's document faithfully into English, preserving all names, dates, amounts, and legal meaning.",
        'Respond ONLY with a single valid JSON object and no other text: { "text": string }.',
      ].join("\n");
      const userPrompt = `Source language: ${request.language}\n\nDocument text:\n${request.text}`;
      const data = await callJson(systemPrompt, userPrompt);
      return {
        text: parseNonEmptyString(data.text, "text"),
        language: "en",
        sourceLanguage: request.language,
      };
    },
  };
}
