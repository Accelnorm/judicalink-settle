// spec/models.md, "Story: Both sides get the same advocate"; spec/models.md, "Story: One model per dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/providers.md, "Story: Switch a provider on for customer data"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// The one model interface every advocate and neutral run of a dispute goes through, and the prompt builders that
// feed it. A live provider plugs in behind this interface; the recorded implementation below answers the demo
// disputes from their canned cases, so no request leaves the machine and no key is spent.
import { modelVersion, type Provider } from "../gen/models.ts";
import { initial as providersInitial, statusOf } from "../gen/providers.ts";
import type { AdvocateInput, MeritsInput } from "../gen/submissions.ts";
import type { Actor } from "../gen/submissions.ts";
import { CITATION_JACOB_YOUNGS } from "./citations.ts";
import { DEMO_CASES, type DemoCase, type DemoEvidence, type DemoMeritsInputs } from "./demo.ts";

/** The configured model for every run: Claude, by the name the ticket gives it, through this one interface. */
export const MODEL_PROVIDER: Provider = "Claude";
export const MODEL_NAME = modelVersion("Claude");
export const GEMINI_MODEL_NAME = modelVersion("Gemini");

/** What every request through the interface asks for, and what is recorded about the provider asking it. */
export interface ModelConfig {
  readonly provider: Provider;
  readonly model: string;
  readonly inferenceGeo: "us";
  readonly termsConfirmed: boolean;
}

/** For each provider behind the interface, whether its data terms are confirmed; the operator's act in spec/providers.md, still to come (ticket 28). */
export const providerTermsConfirmed: Record<Provider, boolean> = {
  Claude: statusOf("Claude", providersInitial).termsConfirmed,
  Gemini: statusOf("Gemini", providersInitial).termsConfirmed,
};

/** The configuration for one provider behind the one interface: the same settings for every provider, its recorded model version from spec/models.md, and its recorded data-terms status from spec/providers.md. */
export function modelConfigFor(provider: Provider): ModelConfig {
  return {
    provider,
    model: modelVersion(provider),
    inferenceGeo: "us",
    termsConfirmed: providerTermsConfirmed[provider],
  };
}

/** The configuration of the one model interface: US-only processing on every request, and the provider's recorded data-terms status from spec/providers.md. */
export const modelConfig: ModelConfig = modelConfigFor(MODEL_PROVIDER);

/** One advocate run: its input record from the generated builder, and the prompt built from that record alone. */
export interface AdvocateRequest {
  readonly input: AdvocateInput;
  readonly prompt: string;
  readonly evidence?: readonly DemoEvidence[];
}

/** What one advocate run returned: the case text, the evidence it cites, and the legal authorities it cites. */
export interface AdvocateOutput {
  readonly side: Actor;
  readonly text: string;
  readonly evidence: readonly number[];
  readonly citations: readonly string[];
}

/** The neutral step's run: the merits input (tier 1 records and both advocates' inputs), both cases, and its prompt. */
export interface NeutralRequest {
  readonly input: MeritsInput;
  readonly claimantCase: AdvocateOutput;
  readonly respondentCase: AdvocateOutput;
  readonly prompt: string;
  readonly amountInDispute?: number;
  readonly realSubmission?: boolean;
}

/** The deal-terms step's run: the fixed merits output, both sides' deal-terms cases, and its prompt. The merits number is an input here, never an output. */
export interface DealTermsRequest {
  readonly merits: NeutralOutput;
  readonly claimantCase: AdvocateOutput;
  readonly respondentCase: AdvocateOutput;
  readonly prompt: string;
}

/** What the deal-terms step returned: the deal terms text and any legal authorities it cited. It carries no merits number. */
export interface DealTermsOutput {
  readonly text: string;
  readonly citations: readonly string[];
}

/** What the neutral step returned: the merits number, the figures behind it, the full reasoning and its citations. */
export interface NeutralOutput {
  readonly merits: number;
  readonly chancePercent: number;
  readonly damages: number;
  readonly claimantCosts: number;
  readonly respondentCosts: number;
  readonly timeAdjustment: number;
  readonly reasoning: string;
  readonly evidence: readonly number[];
  readonly citations: readonly string[];
}

/** One translation request through the same interface: a document's extracted text and the language it is in. */
export interface TranslationRequest {
  readonly text: string;
  readonly language: string;
}

/** One translation answer: the English text, and the language it came from, kept beside it so the original stays authoritative. */
export interface TranslationOutput {
  readonly text: string;
  readonly language: string;
  readonly sourceLanguage: string;
}

/** The single model interface: one advocate method, one neutral method, one deal-terms method and one translation method, so another provider can be added behind it. */
export interface ModelClient {
  readonly config: ModelConfig;
  advocate(request: AdvocateRequest): Promise<AdvocateOutput>;
  neutral(request: NeutralRequest): Promise<NeutralOutput>;
  dealTerms(request: DealTermsRequest): Promise<DealTermsOutput>;
  translate(request: TranslationRequest): Promise<TranslationOutput>;
}

function evidenceLine(doc: { id: number; owner: Actor }, byId: ReadonlyMap<number, DemoEvidence>): string {
  const found = byId.get(doc.id);
  const title = found === undefined ? "" : `${found.title} — `;
  const text = found === undefined ? "" : found.text;
  return `- Evidence ${doc.id} (submitted by ${doc.owner}): ${title}${text}`;
}

/**
 * The one prompt builder for both advocates. Everything in the prompt comes from the input record the generated
 * builder made, plus the evidence texts that record names, so swapping the parties swaps the prompt with them.
 */
export function buildAdvocatePrompt(input: AdvocateInput, evidence: readonly DemoEvidence[]): string {
  const byId = new Map(evidence.map((item) => [item.id, item] as const));
  const record = input.record.map((doc) => evidenceLine(doc, byId)).join("\n");
  const confidential =
    input.confidential.length === 0
      ? "none"
      : `\n${input.confidential.map((doc) => evidenceLine(doc, byId)).join("\n")}`;
  return [
    `You are the advocate for the ${input.side}. Build the strongest case for the ${input.side} from the shared record below.`,
    `Purpose: ${input.purpose}. Cite the evidence ids you rely on.`,
    `Shared record:\n${record}`,
    `Confidential material for this side: ${confidential}`,
  ].join("\n");
}

/** The neutral step's prompt: the shared record and both advocates' cases, nothing from any private tier. */
export function buildNeutralPrompt(
  input: MeritsInput,
  claimantCase: AdvocateOutput,
  respondentCase: AdvocateOutput,
  evidence: readonly DemoEvidence[],
): string {
  const byId = new Map(evidence.map((item) => [item.id, item] as const));
  const record = input.record.map((doc) => evidenceLine(doc, byId)).join("\n");
  return [
    "You are the neutral step. Propose a settlement on the merits from the shared record and the two cases below.",
    "Show the chance of the claimant prevailing, the damages, and the adjustment for each side's costs and the time to a decision.",
    `Shared record:\n${record}`,
    `The Claimant's case: ${claimantCase.text}`,
    `The Respondent's case: ${respondentCase.text}`,
  ].join("\n");
}

/** The deal-terms prompt: the already-fixed merits number and both sides' deal-terms cases. It asks for terms only; the merits number cannot be changed here. */
export function buildDealTermsPrompt(
  merits: NeutralOutput,
  claimantCase: AdvocateOutput,
  respondentCase: AdvocateOutput,
): string {
  return [
    "You are the deal-terms step. The merits number below is already fixed and must not change. Propose only the form of the deal: payment schedule, timing and non-money terms.",
    `Merits number (fixed): $${merits.merits.toLocaleString("en-US")}. Evidence relied on for the merits: ${merits.evidence.join(", ")}.`,
    `The Claimant's deal-terms case: ${claimantCase.text}`,
    `The Respondent's deal-terms case: ${respondentCase.text}`,
  ].join("\n");
}

const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

/** The merits number of a neutral answer: chance times damages, less the average expected costs of proceeding, plus the time adjustment. */
export function meritsNumber(chancePercent: number, damages: number, claimantCosts: number, respondentCosts: number, timeAdjustment: number): number {
  const expected = Math.round((chancePercent / 100) * damages);
  const averageCosts = Math.round((claimantCosts + respondentCosts) / 2);
  return Math.max(0, expected - averageCosts + timeAdjustment);
}

function caseForPrompt(prompt: string): DemoCase | undefined {
  return DEMO_CASES.find((demo) => demo.evidence.every((item) => prompt.includes(item.title)));
}

const recordedGlossary: Record<string, string> = {
  contrato: "contract", de: "of", servicios: "services", servicio: "service", precio: "price", pago: "payment",
  factura: "invoice", entrega: "delivery", cliente: "client", proveedor: "provider", incumplimiento: "breach",
  notificación: "notice", notificacion: "notice", fecha: "date", monto: "amount", daños: "damages", danios: "damages",
  acuerdo: "agreement", plazo: "deadline", trabajo: "work", aceptada: "accepted", aceptado: "accepted", recibió: "received",
  completo: "complete", completa: "complete", completó: "completed", el: "the", la: "the", los: "the", las: "the",
  un: "a", una: "a", es: "is", fue: "was", y: "and", en: "in", debe: "owes", acordada: "agreed",
  contrat: "contract", des: "of", les: "the", pour: "for", dans: "in", avec: "with", sans: "without", paiement: "payment",
  livraison: "delivery", accord: "agreement", prix: "price",
  vertrag: "contract", der: "the", die: "the", das: "the", und: "and", ist: "is", zahlung: "payment",
};

function recordedTranslation(text: string): string {
  return text.replace(/[\p{L}]+/gu, (word) => recordedGlossary[word.toLowerCase()] ?? word);
}

function uploadMeritsFigures(prompt: string): DemoMeritsInputs {
  const match = /Amount in dispute: \$?([\d,]+)/.exec(prompt);
  const damages = match === null ? 0 : Number((match[1] ?? "0").replaceAll(",", ""));
  return {
    chancePercent: 60,
    damages,
    claimantCosts: Math.round(damages * 0.05),
    respondentCosts: Math.round(damages * 0.04),
    timeAdjustment: -Math.round(damages * 0.02),
    evidence: [],
    citations: [CITATION_JACOB_YOUNGS],
  };
}

/** The recorded-response model for one provider behind the one interface: deterministic canned answers for the demo disputes and for an uploaded demo dispute, at the model boundary only. No request leaves the machine for either provider in this build. */
export function recordedModel(provider: Provider = MODEL_PROVIDER, termsConfirmed?: boolean): ModelClient {
  return {
    config: termsConfirmed === undefined ? modelConfigFor(provider) : { ...modelConfigFor(provider), termsConfirmed },
    advocate: async ({ input, prompt, evidence }) => {
      const demo = caseForPrompt(prompt);
      if (demo !== undefined) {
        const recorded = input.side === "Respondent" ? demo.respondentCase : demo.claimantCase;
        return { side: input.side, text: recorded.text, evidence: [...recorded.evidence], citations: [...recorded.citations] };
      }
      if (input.purpose === "DealTerms") {
        const cited = [...input.record, ...input.confidential].map((doc) => doc.id);
        return {
          side: input.side,
          text:
            input.confidential.length === 0
              ? `The ${input.side}'s deal-terms case (recorded response) relies on evidence ${cited.join(", ")}.`
              : `The ${input.side}'s deal-terms case (recorded response) relies on evidence ${cited.join(", ")} and takes this side's confidential priorities into account without quoting them.`,
          evidence: cited,
          citations: [CITATION_JACOB_YOUNGS],
        };
      }
      const cited = input.record.map((doc) => doc.id);
      return {
        side: input.side,
        text: `The ${input.side}'s case (recorded response) relies on evidence ${cited.join(", ")} from the shared record.`,
        evidence: cited,
        citations: [CITATION_JACOB_YOUNGS],
      };
    },
    translate: async ({ text, language }) => ({
      text: recordedTranslation(text),
      language: "en",
      sourceLanguage: language,
    }),
    dealTerms: async ({ merits }) => ({
      text: [
        `Deal terms (recorded response): the merits number ${money(merits.merits)} is payable in three monthly instalments after signing, with a mutual release on payment in full.`,
        "Claimant deal position taken into account: the claimant's confidential priorities, taken into account without quoting them.",
        "Respondent deal position taken into account: the respondent's confidential priorities, taken into account without quoting them.",
      ].join("\n"),
      citations: [],
    }),
    neutral: async ({ input, prompt, amountInDispute, realSubmission }) => {
      const demo = caseForPrompt(prompt);
      if (demo === undefined) {
        const figures = amountInDispute === undefined ? uploadMeritsFigures(prompt) : { ...uploadMeritsFigures(prompt), damages: amountInDispute, claimantCosts: Math.round(amountInDispute * 0.05), respondentCosts: Math.round(amountInDispute * 0.04), timeAdjustment: -Math.round(amountInDispute * 0.02) };
        const cited = input.record.map((doc) => doc.id);
        const m: DemoMeritsInputs = { ...figures, evidence: cited };
        const merits = meritsNumber(m.chancePercent, m.damages, m.claimantCosts, m.respondentCosts, m.timeAdjustment);
        const reasoning = [
          `Chance of the claimant prevailing: ${m.chancePercent}%.`,
          `Damages if the claimant prevails: ${money(m.damages)}.`,
          `Costs adjustment: less ${money(Math.round((m.claimantCosts + m.respondentCosts) / 2))}, the average of the claimant's expected costs (${money(m.claimantCosts)}) and the respondent's expected costs (${money(m.respondentCosts)}).`,
          `Time adjustment: less ${money(-m.timeAdjustment)}, for the time a decision would take.`,
          `Merits number: ${money(merits)}.`,
          `Evidence relied on: ${cited.map((id) => `Evidence ${id}`).join(", ")}.`,
          realSubmission === true
            ? "Computed by the recorded fake provider at the model boundary over the shared record above; a live model is not called in this build. The arithmetic is shown so it can be checked."
            : "This is a demo figure from a recorded response over the uploaded documents, shown so the arithmetic can be checked; it is not a proposal and binds nobody.",
        ].join("\n");
        return {
          merits,
          chancePercent: m.chancePercent,
          damages: m.damages,
          claimantCosts: m.claimantCosts,
          respondentCosts: m.respondentCosts,
          timeAdjustment: m.timeAdjustment,
          reasoning,
          evidence: cited,
          citations: [...m.citations],
        };
      }
      const m = demo.merits;
      const expected = Math.round((m.chancePercent / 100) * m.damages);
      const averageCosts = Math.round((m.claimantCosts + m.respondentCosts) / 2);
      const merits = meritsNumber(m.chancePercent, m.damages, m.claimantCosts, m.respondentCosts, m.timeAdjustment);
      const cited = m.evidence
        .map((id) => {
          const item = demo.evidence.find((doc) => doc.id === id);
          return item === undefined ? `Evidence ${id}` : `Evidence ${id} (${item.title})`;
        })
        .join(", ");
      const reasoning = [
        `Chance of the claimant prevailing: ${m.chancePercent}%.`,
        `Damages if the claimant prevails: ${money(m.damages)}.`,
        `Expected merits before adjustments: ${money(expected)} = ${m.chancePercent}% of ${money(m.damages)}.`,
        `Costs adjustment: less ${money(averageCosts)}, the average of the claimant's expected costs (${money(m.claimantCosts)}) and the respondent's expected costs (${money(m.respondentCosts)}), which both sides save by settling now.`,
        `Time adjustment: ${m.timeAdjustment < 0 ? `less ${money(-m.timeAdjustment)}` : money(m.timeAdjustment)}, for the time a decision a court or arbitration would take.`,
        `Merits number: ${money(merits)}.`,
        `Evidence relied on: ${cited}.`,
        "This is a demo figure from a recorded response, shown so the arithmetic can be checked; it is not a proposal and binds nobody.",
      ].join("\n");
      return {
        merits,
        chancePercent: m.chancePercent,
        damages: m.damages,
        claimantCosts: m.claimantCosts,
        respondentCosts: m.respondentCosts,
        timeAdjustment: m.timeAdjustment,
        reasoning,
        evidence: [...m.evidence],
        citations: [...m.citations],
      };
    },
  };
}
