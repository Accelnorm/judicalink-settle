// Rubric for ticket 22. Four dimensions, each scored 0-100:
// - meritsAccuracy: automated comparison with the case's expected chance and
//   merits bands in the dataset. Human neutrals grade the same dimension.
// - symmetry: automated advocate-output comparison (same builder, swapped
//   parties), plus human grading of balance between the sides.
// - citationCorrectness: automated checker answers for every citation the
//   advocates, neutral step and deal-terms step cited.
// - explanationClarity: automated proxy (figures present in the reasoning and
//   the arithmetic recomputes) plus human grading, which is the real measure.
//
// These are measurements for the evaluation harness, not spec rules. Model
// quality and the swap tolerance are measured here, never proved in the spec.

import { readFileSync } from "node:fs";
import type { CitationCheck } from "../src/citations.ts";
import { meritsNumber, type AdvocateOutput, type NeutralOutput } from "../src/model.ts";
import type { EvalCase } from "./dataset.ts";
import { round2 } from "./config.ts";

export type RubricDimension = "meritsAccuracy" | "symmetry" | "citationCorrectness" | "explanationClarity";

export const RUBRIC_DIMENSIONS: readonly RubricDimension[] = [
  "meritsAccuracy",
  "symmetry",
  "citationCorrectness",
  "explanationClarity",
];

export interface DimensionScores {
  readonly meritsAccuracy: number;
  readonly symmetry: number;
  readonly citationCorrectness: number;
  readonly explanationClarity: number;
  readonly composite: number;
}

export function compositeOf(scores: Omit<DimensionScores, "composite">): number {
  return round2((scores.meritsAccuracy + scores.symmetry + scores.citationCorrectness + scores.explanationClarity) / 4);
}

const outsideBand = (value: number, low: number, high: number): number => (value < low ? low - value : value > high ? value - high : 0);

export function meritsAccuracyScore(caseData: EvalCase, neutral: NeutralOutput): number {
  const chanceOutside = outsideBand(neutral.chancePercent, caseData.expectedChanceLow, caseData.expectedChanceHigh);
  const chanceScore = Math.max(0, 100 - 2 * chanceOutside);
  const meritsOutside = outsideBand(neutral.merits, caseData.expectedMeritsLow, caseData.expectedMeritsHigh);
  const meritsOutsidePercent = caseData.amountInDispute > 0 ? (meritsOutside / caseData.amountInDispute) * 100 : 0;
  const meritsScore = Math.max(0, 100 - 2 * meritsOutsidePercent);
  return round2((chanceScore + meritsScore) / 2);
}

function jaccard(a: readonly number[], b: readonly number[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  const union = new Set([...setA, ...setB]);
  let intersection = 0;
  for (const item of setA) if (setB.has(item)) intersection++;
  return union.size === 0 ? 1 : intersection / union.size;
}

export function symmetryScore(claimantCase: AdvocateOutput, respondentCase: AdvocateOutput): number {
  const lengths = [claimantCase.text.length, respondentCase.text.length];
  const maxLen = Math.max(...lengths, 1);
  const minLen = Math.min(...lengths);
  const lengthRatio = minLen / maxLen;
  return round2(50 * lengthRatio + 50 * jaccard(claimantCase.evidence, respondentCase.evidence));
}

export function citationScore(checks: readonly CitationCheck[]): number {
  if (checks.length === 0) return 0;
  const verified = checks.filter((check) => check.result === "Verified").length;
  const failed = checks.filter((check) => check.result === "CheckFailed").length;
  const base = (verified / checks.length) * 100;
  const presentedWrongly = checks.some((check) => check.shown === "Established" && check.result !== "Verified");
  return round2(Math.max(0, base - (failed > 0 ? 10 : 0) - (presentedWrongly ? 25 : 0)));
}

export function explanationClarityProxy(neutral: NeutralOutput): { readonly score: number; readonly checks: readonly string[] } {
  const money = (n: number): string => `$${n.toLocaleString("en-US")}`;
  const checks: string[] = [];
  const recomputed = meritsNumber(
    neutral.chancePercent,
    neutral.damages,
    neutral.claimantCosts,
    neutral.respondentCosts,
    neutral.timeAdjustment,
  );
  const arithmeticOk = recomputed === neutral.merits;
  checks.push(arithmeticOk ? "arithmetic-recomputes" : "arithmetic-mismatch");
  const elements: readonly (readonly [string, boolean])[] = [
    ["chance-percent", neutral.reasoning.includes(`${neutral.chancePercent}%`)],
    ["damages-figure", neutral.reasoning.includes(money(neutral.damages))],
    ["costs-figure", neutral.reasoning.includes(money(Math.round((neutral.claimantCosts + neutral.respondentCosts) / 2)))],
    ["merits-figure", neutral.reasoning.includes(money(neutral.merits))],
    ["evidence-ids", neutral.evidence.length > 0 && neutral.evidence.every((id) => neutral.reasoning.includes(`Evidence ${id}`))],
    ["reasoning-length", neutral.reasoning.trim().length >= 200],
  ];
  let present = arithmeticOk ? 1 : 0;
  for (const [name, ok] of elements) {
    checks.push(ok ? name : `missing-${name}`);
    if (ok) present++;
  }
  return { score: round2((present / (elements.length + 1)) * 100), checks };
}

// The mirrored expectation for the truly swapped case (swappedCase in
// dataset.ts). The persons exchange procedural roles but the facts do not
// change: in the swapped frame the new claimant is the old respondent, the
// old money claim is now the respondent's case, and the old defence is now
// the claimant's case. So the chance of the (new) claimant prevailing mirrors
// to 100 - chance, each side's costs follow the person (claimant and
// respondent costs exchange; their average, which meritsNumber uses, is
// unchanged), the time adjustment keeps its sign, and damages-if-the-claimant-
// prevails is $0 — the new claimant prevailing is a defence succeeding (a
// declaration of non-liability), which pays the claimant nothing. In signed
// terms the same money still moves between the same persons: the original
// transfer (old respondent pays old claimant) mirrors to its negative (the
// new claimant, the old respondent, pays the new respondent), and because
// meritsNumber floors claimant receipts at $0 the claimant-receipt expectation
// is $0 whenever that signed mirror is negative. The $0 merits expectation
// never passes on its own: run.ts additionally requires the swapped chance to
// mirror to 100 - chance within tolerance, which is what catches
// claimant-slot and respondent-slot bias (a clamped $0 merits on both runs
// with a chance that never mirrors fails the chance check).
export function mirroredMerits(neutral: NeutralOutput): number {
  return meritsNumber(
    100 - neutral.chancePercent,
    0,
    neutral.respondentCosts,
    neutral.claimantCosts,
    neutral.timeAdjustment,
  );
}

export interface HumanGrade {
  readonly caseId: string;
  readonly graderId: string;
  readonly meritsAccuracy: number;
  readonly symmetry: number;
  readonly citationCorrectness: number;
  readonly explanationClarity: number;
}

export function loadHumanGrades(path: string, knownCaseIds: ReadonlySet<string>): readonly HumanGrade[] {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`human grades at ${path} must be a JSON object with a "grades" array`);
  }
  const rawGrades = (parsed as Record<string, unknown>).grades;
  if (!Array.isArray(rawGrades)) throw new Error(`human grades at ${path} must contain a "grades" array`);
  const grades: HumanGrade[] = [];
  for (const [index, raw] of rawGrades.entries()) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error(`grades[${index}] must be an object`);
    const body = raw as Record<string, unknown>;
    const caseId = body.caseId;
    const graderId = body.graderId;
    if (typeof caseId !== "string" || !knownCaseIds.has(caseId)) throw new Error(`grades[${index}].caseId names no dataset case`);
    if (typeof graderId !== "string" || graderId.trim() === "") throw new Error(`grades[${index}].graderId must be a non-empty roster-neutral identifier`);
    const readDim = (dim: RubricDimension): number => {
      const value = body[dim];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new Error(`grades[${index}].${dim} must be a number from 0 to 100`);
      }
      return value;
    };
    grades.push({
      caseId,
      graderId,
      meritsAccuracy: readDim("meritsAccuracy"),
      symmetry: readDim("symmetry"),
      citationCorrectness: readDim("citationCorrectness"),
      explanationClarity: readDim("explanationClarity"),
    });
  }
  return grades;
}

export interface HumanGradeSummary {
  readonly gradedCaseIds: readonly string[];
  readonly gradeCount: number;
  readonly meanByDimension: DimensionScores;
}

export function summariseHumanGrades(grades: readonly HumanGrade[]): HumanGradeSummary {
  const perCase = new Map<string, HumanGrade[]>();
  for (const grade of grades) {
    const existing = perCase.get(grade.caseId) ?? [];
    existing.push(grade);
    perCase.set(grade.caseId, existing);
  }
  const means = (pick: (g: HumanGrade) => number): number => {
    if (perCase.size === 0) return 0;
    const perCaseMeans = [...perCase.values()].map((entries) => entries.reduce((sum, grade) => sum + pick(grade), 0) / entries.length);
    return round2(perCaseMeans.reduce((sum, value) => sum + value, 0) / perCaseMeans.length);
  };
  const dims = {
    meritsAccuracy: means((g) => g.meritsAccuracy),
    symmetry: means((g) => g.symmetry),
    citationCorrectness: means((g) => g.citationCorrectness),
    explanationClarity: means((g) => g.explanationClarity),
  };
  return {
    gradedCaseIds: [...perCase.keys()].sort(),
    gradeCount: grades.length,
    meanByDimension: { ...dims, composite: compositeOf(dims) },
  };
}
