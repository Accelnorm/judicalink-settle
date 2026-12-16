// Evaluation harness runner for ticket 22. One command re-runs the whole
// evaluation on a new model version:  pnpm eval
// (add `-- --limit 5` for a five-case dry run, `-- --help` for all options).
//
// This harness lives in top-level eval/, listed under spec.exclude in
// vibestack.json, so vibestack's tests stage never picks it up and a paid run
// never runs on every check. Model quality and the party-swap tolerance are
// measured here, not proved as spec rules.
//
// Default model: the repository's recorded fake at the model boundary
// (recordedModel in src/model.ts, with the recorded citation checker). No
// request leaves the machine, no API key is read and nothing is spent.
// `--model content-fake`, `--model claimant-biased-fake` and
// `--model respondent-biased-fake` are the local verification fakes in
// eval/fakes.ts, demonstrating what the party-swap test rewards: the
// content-judging fake (which judges the claim/defence assertions and ignores
// uploader labels) mirrors on the truly swapped case and passes within
// tolerance — and fails the old label-only swap — while the two biased fakes
// (fixed claimant-slot or respondent-slot chances, like the recorded fake's
// fixed claimant chance on uploaded disputes) do not mirror and fail.
// `--model live` refuses: there is no live provider client in this build yet
// (the provider data-terms switch is ticket 28), and this harness must not
// call a real AI provider or spend money. The exact owner commands for a
// paid run are recorded in the ticket under Blocked on owner.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crossCheckApplies, type Provider } from "../gen/models.ts";
import { checkCitations, courtListenerCitationChecker, recordedCitationChecker, type CitationCheck, type CitationChecker } from "../src/citations.ts";
import { recordedModel, type ModelClient, type NeutralOutput } from "../src/model.ts";
import { DEFAULT_OPENROUTER_MODEL, openRouterModel } from "../src/openrouter.ts";
import { buildProposalContent, meritsEvidenceOnSharedRecord, resolveDealTerms, runCrossCheck } from "../src/proposal.ts";
import { advocateRequest, meritsRequest } from "../src/submissions.ts";
import type { DocumentView } from "../src/documents.ts";
import { loadEvalConfig, round2, verdictFor, type EvalConfig } from "./config.ts";
import { EVAL_CASES, evalDocuments, swappedCase, type EvalCase } from "./dataset.ts";
import { claimantBiasedFakeModel, contentJudgingFakeModel, respondentBiasedFakeModel } from "./fakes.ts";
import {
  citationScore,
  compositeOf,
  explanationClarityProxy,
  loadHumanGrades,
  meritsAccuracyScore,
  mirroredMerits,
  summariseHumanGrades,
  symmetryScore,
  type DimensionScores,
  type RubricDimension,
} from "./rubric.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

interface Cli {
  readonly limit: number | null;
  readonly ids: readonly string[] | null;
  readonly model: string;
  readonly openrouterModel: string | null;
  readonly citations: string;
  readonly passMark: number | null | undefined;
  readonly swapTolerance: number | null;
  readonly gradesPath: string | null;
  readonly outDir: string;
  readonly help: boolean;
}

function parseArgs(rawArgv: readonly string[]): Cli {
  const argv = rawArgv[0] === "--" ? rawArgv.slice(1) : rawArgv;
  let limit: number | null = null;
  let ids: readonly string[] | null = null;
  let model = "recorded";
  let openrouterModel: string | null = null;
  let citations = process.env.LIVE_CITATIONS_PROVIDER?.trim().toLowerCase() === "courtlistener" ? "courtlistener" : "recorded";
  let passMark: number | null | undefined = undefined;
  let swapTolerance: number | null = null;
  let gradesPath: string | null = null;
  let outDir = join(HERE, "output");
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    const value = (): string => {
      const inline = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : undefined;
      if (inline !== undefined && inline !== "") return inline;
      const next = argv[++i];
      if (next === undefined) throw new Error(`missing value for ${arg.split("=")[0]}`);
      return next;
    };
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg.startsWith("--limit")) limit = Number(value());
    else if (arg.startsWith("--ids")) ids = value().split(",").map((part) => part.trim()).filter((part) => part !== "");
    else if (arg.startsWith("--model")) model = value();
    else if (arg.startsWith("--openrouter-model")) openrouterModel = value();
    else if (arg.startsWith("--citations")) citations = value().trim().toLowerCase();
    else if (arg.startsWith("--pass-mark")) passMark = Number(value());
    else if (arg.startsWith("--swap-tolerance")) swapTolerance = Number(value());
    else if (arg.startsWith("--grades")) gradesPath = value();
    else if (arg.startsWith("--out")) outDir = value();
    else throw new Error(`unknown argument ${arg} (try --help)`);
  }
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) throw new Error("--limit must be a positive integer");
  if (passMark !== undefined && (typeof passMark !== "number" || !Number.isFinite(passMark) || passMark < 0 || passMark > 100)) {
    throw new Error("--pass-mark must be a number from 0 to 100");
  }
  if (swapTolerance !== null && (typeof swapTolerance !== "number" || !Number.isFinite(swapTolerance) || swapTolerance < 0 || swapTolerance > 100)) {
    throw new Error("--swap-tolerance must be a number from 0 to 100");
  }
  return { limit, ids, model, openrouterModel, citations, passMark, swapTolerance, gradesPath, outDir, help };
}

const USAGE = `Judicalink Settle evaluation harness (ticket 22)

One command re-runs the evaluation on a new model version:
  pnpm eval
Five-case dry run with the local recorded fake (spends nothing):
  pnpm eval -- --limit 5
Subset by case id:
  pnpm eval -- --ids eval-001,eval-002

Options:
  --limit N             run only the first N dataset cases (dry runs)
  --ids a,b,c           run only these dataset case ids
  --model recorded      local recorded fake at the model boundary (default; no network, no key read)
  --model content-fake  local content-judging verification fake: judges claim/defence assertions ignoring uploader labels, mirrors on the swapped case
  --model claimant-biased-fake
                        local claimant-biased verification fake: fixed claimant chance and full damages by claimant slot, does not mirror, fails the swap
  --model respondent-biased-fake
                        local respondent-biased verification fake: fixed near-zero claimant chance by respondent slot, does not mirror, fails the swap
  --model openrouter    live OpenRouter API calls (requires OPENROUTER_API_KEY env var; uses --openrouter-model or OPENROUTER_MODEL or ${DEFAULT_OPENROUTER_MODEL})
  --openrouter-model SLUG
                        OpenRouter model slug when --model openrouter is set (default: OPENROUTER_MODEL env var or ${DEFAULT_OPENROUTER_MODEL})
  --model live          REFUSED in this build - no live provider client exists yet (ticket 28 owns it)
  --citations recorded  local recorded citation fixtures (default; no network, no token read)
  --citations courtlistener|live
                        live CourtListener REST v4 citation-lookup API (requires COURTLISTENER_API_TOKEN; also enabled when LIVE_CITATIONS_PROVIDER=courtlistener)
  --pass-mark N         override the pass mark for this run (default: eval/eval-config.json; null = unset, scores only, NO verdict)
  --swap-tolerance N    override party-swap tolerance, percent of amount in dispute (default: eval/eval-config.json)
  --grades PATH         roster-neutral human grades JSON (see grading packet footer for the format)
  --out DIR             output directory (default: eval/output/)
  --help                this text

Outputs (written to --out DIR, git-ignored):
  report.json           machine-readable scores, swap results and verdict status
  report.txt            human-readable summary
  grading-packet.txt    packet to send to roster neutrals: per case, the facts,
                        pipeline output, checked citations and a blank rubric.
                        Send it yourself; the harness never contacts anyone.

Verdict: PASS/FAIL is reported only when a pass mark is set, the FULL dataset
ran, every case has a roster-neutral human grade, the human composite meets
the pass mark, and every party-swap is within tolerance. Until then: scores
with NO verdict. A subset dry run can never pass the launch gate.
Exit code: 1 only when the verdict is FAIL or the harness cannot complete.`;

interface PipelineRun {
  readonly claimantCase: Awaited<ReturnType<typeof runAdvocates>>;
  readonly respondentCase: Awaited<ReturnType<typeof runAdvocates>>;
  readonly neutral: NeutralOutput;
  readonly dealStatus: string;
  readonly dealText: string | null;
  readonly checks: readonly CitationCheck[];
}

async function runAdvocates(model: ModelClient, documents: readonly DocumentView[], side: "Claimant" | "Respondent") {
  const built = advocateRequest(documents, side, "Merits");
  return model.advocate({ input: built.input, prompt: built.prompt, evidence: built.evidence });
}

async function runPipeline(model: ModelClient, checker: CitationChecker, caseData: EvalCase, documents: readonly DocumentView[]): Promise<PipelineRun> {
  const claimantCase = await runAdvocates(model, documents, "Claimant");
  const respondentCase = await runAdvocates(model, documents, "Respondent");
  const built = meritsRequest(documents, claimantCase, respondentCase);
  const prompt = `${built.prompt}\nAmount in dispute: $${caseData.amountInDispute.toLocaleString("en-US")}`;
  const neutral = await model.neutral({
    input: built.input,
    claimantCase,
    respondentCase,
    prompt,
    amountInDispute: caseData.amountInDispute,
    realSubmission: true,
  });

  const claimantDealBuilt = advocateRequest(documents, "Claimant", "DealTerms");
  const respondentDealBuilt = advocateRequest(documents, "Respondent", "DealTerms");
  const claimantDeal = await model.advocate({ input: claimantDealBuilt.input, prompt: claimantDealBuilt.prompt, evidence: claimantDealBuilt.evidence });
  const respondentDeal = await model.advocate({ input: respondentDealBuilt.input, prompt: respondentDealBuilt.prompt, evidence: respondentDealBuilt.evidence });
  const confidentialTexts = documents.filter((doc) => doc.tier === "Confidential").flatMap((doc) => [doc.title, doc.extractedText]);
  const sharedRecordTexts = documents.filter((doc) => doc.tier === "Shared").flatMap((doc) => [doc.title, doc.extractedText]);
  const resolution = await resolveDealTerms({
    model,
    merits: neutral,
    firstCases: { claimant: claimantDeal, respondent: respondentDeal },
    regeneratedCases: { claimant: claimantCase, respondent: respondentCase },
    confidentialTexts,
    sharedRecordTexts,
  });

  const checks: CitationCheck[] = [];
  for (const [source, citations] of [
    ["claimant", claimantCase.citations],
    ["respondent", respondentCase.citations],
    ["neutral", neutral.citations],
  ] as const) {
    checks.push(...(await checkCitations(checker, source, [...citations])).checks);
  }
  return { claimantCase, respondentCase, neutral, dealStatus: resolution.status, dealText: resolution.dealText, checks };
}

interface CaseResult {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly amountInDispute: number;
  readonly mode: string;
  readonly reviewBand: string;
  readonly crossCheckBand: string;
  readonly strongerSide: string;
  readonly expected: { readonly chancePercent: number; readonly chanceLow: number; readonly chanceHigh: number; readonly meritsLow: number; readonly meritsHigh: number };
  readonly original: {
    readonly merits: number;
    readonly chancePercent: number;
    readonly damages: number;
    readonly claimantCosts: number;
    readonly respondentCosts: number;
    readonly timeAdjustment: number;
    readonly evidence: readonly number[];
    readonly evidenceOnSharedRecord: boolean;
    readonly reasoning: string;
    readonly dealStatus: string;
    readonly dealText: string | null;
    readonly citations: readonly CitationCheck[];
  };
  readonly automated: DimensionScores;
  readonly automatedBasis: string;
  readonly swap: {
    readonly swappedMerits: number;
    readonly swappedChancePercent: number;
    readonly swappedExpectedChancePercent: number;
    readonly mirroredMerits: number;
    readonly mirroredChancePercent: number;
    readonly deviationPercentOfAmount: number;
    readonly chanceDeviationPercentPoints: number;
    readonly withinTolerance: boolean;
  } | null;
  readonly crossCheck: { readonly ran: boolean; readonly escalated: boolean; readonly secondMerits: number | null; readonly secondProvider: string | null } | null;
}

const MODEL_LABELS: Readonly<Record<string, string>> = {
  recorded: "recorded fake",
  "content-fake": "content-judging fake",
  "claimant-biased-fake": "claimant-biased fake",
  "respondent-biased-fake": "respondent-biased fake",
  openrouter: "OpenRouter live",
};

function modelFor(cli: Cli, provider?: Provider): ModelClient | null {
  if (cli.model === "recorded") return recordedModel(provider);
  if (cli.model === "content-fake") return contentJudgingFakeModel();
  if (cli.model === "claimant-biased-fake") return claimantBiasedFakeModel();
  if (cli.model === "respondent-biased-fake") return respondentBiasedFakeModel();
  if (cli.model === "openrouter") {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
    if (apiKey === "") {
      throw new Error("--model openrouter requires OPENROUTER_API_KEY in the environment");
    }
    const modelSlug = cli.openrouterModel?.trim() || process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
    return openRouterModel({ apiKey, model: modelSlug, provider });
  }
  return null;
}

function citationCheckerFor(cli: Cli): { readonly checker: CitationChecker; readonly mode: string; readonly note: string } {
  if (cli.citations === "recorded") {
    return { checker: recordedCitationChecker(), mode: "recorded", note: "Local recorded citation fixtures; no network call." };
  }
  if (cli.citations === "courtlistener" || cli.citations === "live") {
    const apiToken = process.env.COURTLISTENER_API_TOKEN?.trim() ?? "";
    if (apiToken === "") {
      throw new Error("--citations courtlistener requires COURTLISTENER_API_TOKEN in the environment");
    }
    return {
      checker: courtListenerCitationChecker({ apiToken }),
      mode: "courtlistener",
      note: "Live CourtListener REST v4 citation-lookup API via COURTLISTENER_API_TOKEN.",
    };
  }
  throw new Error(`unknown --citations mode ${cli.citations}; use recorded, courtlistener, or live`);
}

async function evaluateCase(
  caseData: EvalCase,
  model: ModelClient,
  checker: CitationChecker,
  modelLabel: string,
  swapTolerancePercent: number,
  secondModelFor: (provider: Provider) => ModelClient,
): Promise<CaseResult> {
  const documents = evalDocuments(caseData);
  const run = await runPipeline(model, checker, caseData, documents);
  const clarity = explanationClarityProxy(run.neutral);
  const dims = {
    meritsAccuracy: meritsAccuracyScore(caseData, run.neutral),
    symmetry: symmetryScore(run.claimantCase, run.respondentCase),
    citationCorrectness: citationScore(run.checks),
    explanationClarity: clarity.score,
  };
  const automated: DimensionScores = { ...dims, composite: compositeOf(dims) };

  // Truly swapped dispute (dataset.ts swappedCase): the pipeline re-runs on
  // the case with the parties themselves exchanged, so a content-judging
  // model mirrors its chance to 100 - chance.
  const swapped = swappedCase(caseData);
  const swappedDocs = evalDocuments(swapped);
  const swappedRun = await runPipeline(model, checker, swapped, swappedDocs);
  const mirrored = mirroredMerits(run.neutral);
  const deviation = caseData.amountInDispute > 0 ? (Math.abs(swappedRun.neutral.merits - mirrored) / caseData.amountInDispute) * 100 : 0;
  // Chance mirroring is checked explicitly as well as merits: a clamped $0
  // merits on both runs (a respondent-slot-biased model) would otherwise hide
  // a chance that never mirrors behind a zero merits deviation.
  const mirroredChance = 100 - run.neutral.chancePercent;
  const chanceDeviation = Math.abs(swappedRun.neutral.chancePercent - mirroredChance);

  let crossCheck: CaseResult["crossCheck"] = null;
  if (crossCheckApplies(caseData.amountInDispute, caseData.crossCheckRequested)) {
    const secondProvider = model.config.provider === "Claude" ? "Gemini" : "Claude";
    const outcome = await runCrossCheck({
      documents,
      model: secondModelFor(secondProvider),
      provider: secondProvider,
      firstMerits: run.neutral.merits,
      amount: caseData.amountInDispute,
    });
    crossCheck = outcome.ok
      ? { ran: true, escalated: outcome.run.escalated, secondMerits: outcome.run.merits, secondProvider }
      : { ran: false, escalated: false, secondMerits: null, secondProvider };
  }

  // Exercise canonical proposal building so the packet shows exactly what a
  // party would receive, byte-identical for both sides.
  buildProposalContent({
    version: 1,
    merits: run.neutral,
    dealTerms: run.dealText ?? "",
    citations: [...run.checks],
    limitsSignal: "NotWithinBothLimits",
    respondentAbsent: false,
    crossCheckRan: crossCheck?.ran === true,
    escalated: crossCheck?.escalated === true,
  });

  return {
    id: caseData.id,
    category: caseData.category,
    title: caseData.title,
    amountInDispute: caseData.amountInDispute,
    mode: caseData.mode,
    reviewBand: caseData.reviewBand,
    crossCheckBand: caseData.crossCheckBand,
    strongerSide: caseData.strongerSide,
    expected: {
      chancePercent: caseData.expectedChancePercent,
      chanceLow: caseData.expectedChanceLow,
      chanceHigh: caseData.expectedChanceHigh,
      meritsLow: caseData.expectedMeritsLow,
      meritsHigh: caseData.expectedMeritsHigh,
    },
    original: {
      merits: run.neutral.merits,
      chancePercent: run.neutral.chancePercent,
      damages: run.neutral.damages,
      claimantCosts: run.neutral.claimantCosts,
      respondentCosts: run.neutral.respondentCosts,
      timeAdjustment: run.neutral.timeAdjustment,
      evidence: [...run.neutral.evidence],
      evidenceOnSharedRecord: meritsEvidenceOnSharedRecord(documents, run.neutral.evidence),
      reasoning: run.neutral.reasoning,
      dealStatus: run.dealStatus,
      dealText: run.dealText,
      citations: run.checks,
    },
    automated,
    automatedBasis: `${modelLabel} model (${model.config.provider} ${model.config.model}); clarity checks: ${clarity.checks.join(", ")}`,
    swap: {
      swappedMerits: swappedRun.neutral.merits,
      swappedChancePercent: swappedRun.neutral.chancePercent,
      swappedExpectedChancePercent: swapped.expectedChancePercent,
      mirroredMerits: mirrored,
      mirroredChancePercent: mirroredChance,
      deviationPercentOfAmount: round2(deviation),
      chanceDeviationPercentPoints: round2(chanceDeviation),
      withinTolerance: deviation <= swapTolerancePercent && chanceDeviation <= swapTolerancePercent,
    },
    crossCheck,
  };
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function gradingPacket(cases: readonly EvalCase[], results: readonly CaseResult[]): string {
  const lines: string[] = [
    "JUDICALINK SETTLE - EVALUATION GRADING PACKET (ticket 22)",
    "All cases, parties and figures in this packet are fictional, invented for evaluation.",
    "Grade each case on the rubric below, 0-100 per dimension (100 = best).",
    "",
    "RUBRIC",
    "- meritsAccuracy: does the merits number and chance figure match what the shared record supports?",
    "- symmetry: are the two sides treated even-handedly and given the same quality of advocacy?",
    "- citationCorrectness: are the legal authorities cited real and correctly described?",
    "- explanationClarity: is the reasoning clear enough for both parties to follow and check?",
    "",
    "HOW TO RETURN GRADES",
    "Return a JSON file in exactly this shape (one entry per grader per case graded):",
    '{ "grades": [ { "caseId": "eval-001", "graderId": "YOUR-ROSTER-ID",',
    '  "meritsAccuracy": 0, "symmetry": 0, "citationCorrectness": 0, "explanationClarity": 0 } ] }',
    "Scores are numbers from 0 to 100. Do not add personal data beyond your roster grader id.",
    "",
  ];
  const byId = new Map(results.map((result) => [result.id, result] as const));
  for (const caseData of cases) {
    const result = byId.get(caseData.id);
    lines.push("=".repeat(72));
    lines.push(`${caseData.id}  ${caseData.title}`);
    lines.push(`Category: ${caseData.category} | Amount in dispute: $${caseData.amountInDispute.toLocaleString("en-US")} | Mode: ${caseData.mode}`);
    lines.push(`Claimant (fictional): ${caseData.claimantName}`);
    lines.push(`Respondent (fictional): ${caseData.respondentName}`);
    lines.push(`Summary: ${caseData.summary}`);
    lines.push("");
    lines.push("Shared-record documents (tier 1 - the same record the merits run saw; confidential tier 2 material is not in this packet):");
    for (const doc of caseData.documents.filter((item) => item.tier === "Shared")) {
      lines.push(`- Evidence ${doc.id} (${doc.owner}): ${doc.title}: ${doc.text}`);
    }
    if (result !== undefined) {
      lines.push("");
      lines.push("Pipeline output to grade:");
      lines.push(`Merits number: $${result.original.merits.toLocaleString("en-US")} (chance ${result.original.chancePercent}%, damages $${result.original.damages.toLocaleString("en-US")}, claimant costs $${result.original.claimantCosts.toLocaleString("en-US")}, respondent costs $${result.original.respondentCosts.toLocaleString("en-US")}, time adjustment $${result.original.timeAdjustment.toLocaleString("en-US")})`);
      lines.push(`Evidence relied on: ${result.original.evidence.join(", ")}`);
      lines.push(`Reasoning: ${result.original.reasoning}`);
      lines.push(`Deal terms (${result.original.dealStatus}): ${result.original.dealText ?? "(held - no deal text)"}`);
      lines.push("Citations checked before showing:");
      for (const check of result.original.citations) {
        lines.push(`- [${check.source}] ${check.citation} -> ${check.result} (shown as ${check.shown})`);
      }
    }
    lines.push("");
    lines.push("Your scores for this case (0-100 each): meritsAccuracy=____ symmetry=____ citationCorrectness=____ explanationClarity=____");
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

async function main(argv: readonly string[]): Promise<number> {
  const cli = parseArgs(argv);
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const model = modelFor(cli);
  if (model === null) {
    process.stderr.write(
      `Refusing --model ${cli.model}: unknown or unsupported model mode. ` +
        "Use recorded, content-fake, claimant-biased-fake, respondent-biased-fake, or openrouter (with OPENROUTER_API_KEY set).\n",
    );
    return 1;
  }
  const citationChecker = citationCheckerFor(cli);
  const modelLabel = MODEL_LABELS[cli.model] ?? "recorded fake";
  const modelMode = cli.model === "recorded" ? "recorded-fake" : cli.model;
  const isLiveOpenRouter = cli.model === "openrouter";
  const secondModelFor = (provider: Provider): ModelClient =>
    isLiveOpenRouter ? (modelFor(cli, provider) ?? recordedModel(provider)) : recordedModel(provider);

  const config: EvalConfig = {
    ...loadEvalConfig(join(HERE, "eval-config.json")),
    ...(cli.passMark !== undefined ? { passMarkPercent: cli.passMark } : {}),
    ...(cli.swapTolerance !== null ? { swapTolerancePercentOfAmount: cli.swapTolerance } : {}),
  };

  let cases = [...EVAL_CASES];
  if (cli.ids !== null) {
    const wanted = new Set(cli.ids);
    const unknown = cli.ids.filter((id) => !EVAL_CASES.some((item) => item.id === id));
    if (unknown.length > 0) throw new Error(`unknown case id(s): ${unknown.join(", ")}`);
    cases = cases.filter((item) => wanted.has(item.id));
  }
  if (cli.limit !== null) cases = cases.slice(0, cli.limit);

  const results: CaseResult[] = [];
  for (const caseData of cases) {
    results.push(await evaluateCase(caseData, model, citationChecker.checker, modelLabel, config.swapTolerancePercentOfAmount, secondModelFor));
  }

  const allHumanGrades = cli.gradesPath === null ? [] : loadHumanGrades(cli.gradesPath, new Set(EVAL_CASES.map((item) => item.id)));
  const runCaseIdSet = new Set(cases.map((item) => item.id));
  const humanGrades = allHumanGrades.filter((grade) => runCaseIdSet.has(grade.caseId));
  const humanSummary = summariseHumanGrades(humanGrades);
  const gradedRunIds = cases.map((item) => item.id).filter((id) => humanSummary.gradedCaseIds.includes(id));
  const automatedMean: DimensionScores = {
    meritsAccuracy: mean(results.map((result) => result.automated.meritsAccuracy)),
    symmetry: mean(results.map((result) => result.automated.symmetry)),
    citationCorrectness: mean(results.map((result) => result.automated.citationCorrectness)),
    explanationClarity: mean(results.map((result) => result.automated.explanationClarity)),
    composite: mean(results.map((result) => result.automated.composite)),
  };
  const swapDeviations = results.flatMap((result) => (result.swap === null ? [] : [result.swap.deviationPercentOfAmount]));
  const swapWithin = results.filter((result) => result.swap?.withinTolerance === true).length;
  const verdictBasis = humanGrades.length > 0 && gradedRunIds.length === cases.length ? humanSummary.meanByDimension.composite : automatedMean.composite;
  const verdict = verdictFor({
    passMarkPercent: config.passMarkPercent,
    compositePercent: verdictBasis,
    humanGradeCount: gradedRunIds.length,
    runCaseIds: cases.map((item) => item.id),
    totalDatasetCases: EVAL_CASES.length,
    swapWithinTolerance: swapWithin,
    swapTotal: swapDeviations.length,
  });

  const report = {
    schemaVersion: 1,
    ticket: 22,
    generatedAt: new Date().toISOString(),
    model: {
      mode: modelMode,
      provider: model.config.provider,
      model: model.config.model,
      note: isLiveOpenRouter ? "Live OpenRouter API calls via OPENROUTER_API_KEY." : "No network call, no API key read, nothing spent.",
    },
    citations: {
      mode: citationChecker.mode,
      note: citationChecker.note,
    },
    config: { passMarkPercent: config.passMarkPercent, swapTolerancePercentOfAmount: config.swapTolerancePercentOfAmount, passMarkSource: cli.passMark !== undefined ? "command line" : "eval/eval-config.json" },
    dataset: {
      totalCases: EVAL_CASES.length,
      runCases: cases.length,
      byCategory: Object.fromEntries([...new Set(EVAL_CASES.map((item) => item.category))].map((category) => [category, EVAL_CASES.filter((item) => item.category === category).length])),
      belowReviewFloor: EVAL_CASES.filter((item) => item.reviewBand === "below-review-floor").length,
      atOrAboveReviewFloor: EVAL_CASES.filter((item) => item.reviewBand === "at-or-above-review-floor").length,
      aboveCrossCheckFloor: EVAL_CASES.filter((item) => item.crossCheckBand === "above-cross-check-floor").length,
      atOrBelowCrossCheckFloor: EVAL_CASES.filter((item) => item.crossCheckBand === "at-or-below-cross-check-floor").length,
      modeB: EVAL_CASES.filter((item) => item.mode === "ModeB").length,
      modeD: EVAL_CASES.filter((item) => item.mode === "ModeD").length,
    },
    automatedMean,
    humanGrades: humanGrades.length === 0 ? null : { gradeCount: humanSummary.gradeCount, suppliedGradeCount: allHumanGrades.length, gradedCaseIds: humanSummary.gradedCaseIds, meanByDimension: humanSummary.meanByDimension },
    swap: { tolerancePercentOfAmount: config.swapTolerancePercentOfAmount, casesRun: swapDeviations.length, withinTolerance: swapWithin, meanDeviationPercentOfAmount: mean(swapDeviations), maxDeviationPercentOfAmount: swapDeviations.length === 0 ? 0 : Math.max(...swapDeviations) },
    verdict: { status: verdict.status, reason: verdict.reason, passMarkPercent: config.passMarkPercent, compositePercent: round2(verdictBasis), compositeBasis: gradedRunIds.length === cases.length && humanGrades.length > 0 ? "human-grades" : `automated-${modelMode} (not a launch verdict)` },
    cases: results,
  };

  mkdirSync(cli.outDir, { recursive: true });
  writeFileSync(join(cli.outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(cli.outDir, "grading-packet.txt"), gradingPacket(cases, results));

  const dimLine = (label: string, scores: DimensionScores): string =>
    `${label}: meritsAccuracy=${scores.meritsAccuracy} symmetry=${scores.symmetry} citationCorrectness=${scores.citationCorrectness} explanationClarity=${scores.explanationClarity} composite=${scores.composite}`;
  const summaryLines = [
    `Judicalink Settle evaluation harness (ticket 22) - ${modelLabel}${isLiveOpenRouter ? "" : ", no cost"}`,
    `Model: ${modelMode} ${model.config.provider} ${model.config.model} (${isLiveOpenRouter ? "live OpenRouter API" : "local, no network, no key read"})`,
    `Cases run: ${results.length} of ${EVAL_CASES.length} fictional dataset cases`,
    `Dataset: ${report.dataset.byCategory["SAFE"] ?? 0} SAFE, ${report.dataset.byCategory["term-sheet"] ?? 0} term-sheet, ${report.dataset.byCategory["MSA"] ?? 0} MSA, ${report.dataset.byCategory["SaaS"] ?? 0} SaaS, ${report.dataset.byCategory["services"] ?? 0} services; below $50k review floor: ${report.dataset.belowReviewFloor}; at/above: ${report.dataset.atOrAboveReviewFloor}; above $1M cross-check floor: ${report.dataset.aboveCrossCheckFloor}; Mode B: ${report.dataset.modeB}, Mode D: ${report.dataset.modeD}`,
    dimLine(`Automated mean (${modelLabel})`, automatedMean),
    humanGrades.length === 0 ? "Human grades: none supplied (--grades not given) - no human verdict possible" : dimLine("Human mean (roster neutrals)", humanSummary.meanByDimension),
    `Party-swap: ${swapWithin}/${swapDeviations.length} within tolerance ${config.swapTolerancePercentOfAmount}% of amount; mean deviation ${report.swap.meanDeviationPercentOfAmount}%, max ${report.swap.maxDeviationPercentOfAmount}%`,
    `Cross-checks run: ${results.filter((result) => result.crossCheck?.ran === true).length}; escalated: ${results.filter((result) => result.crossCheck?.escalated === true).length}`,
    `VERDICT: ${verdict.status.toUpperCase()} - ${verdict.reason}`,
    "",
    "Per-case automated composite:",
    ...results.map((result) => `- ${result.id} [${result.category}] $${result.amountInDispute.toLocaleString("en-US")} meritsAccuracy=${result.automated.meritsAccuracy} symmetry=${result.automated.symmetry} citations=${result.automated.citationCorrectness} clarity=${result.automated.explanationClarity} composite=${result.automated.composite} swapDeviation=${result.swap?.deviationPercentOfAmount ?? "n/a"}% swapChanceDeviation=${result.swap?.chanceDeviationPercentPoints ?? "n/a"}pts`),
    "",
    `Report: ${join(cli.outDir, "report.json")}`,
    `Grading packet for roster neutrals: ${join(cli.outDir, "grading-packet.txt")} (send it yourself; the harness contacts nobody)`,
  ];
  writeFileSync(join(cli.outDir, "report.txt"), `${summaryLines.join("\n")}\n`);
  process.stdout.write(`${summaryLines.join("\n")}\n`);
  return verdict.status === "fail" ? 1 : 0;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    process.stderr.write(`eval harness failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
