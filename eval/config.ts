// Evaluation configuration for ticket 22.
// passMarkPercent is deliberately null in eval/eval-config.json: the product
// owner sets the pass mark before the first full run, and until then the
// harness reports scores with no verdict. Do not invent a verdict value here.
import { readFileSync } from "node:fs";

export interface EvalConfig {
  readonly passMarkPercent: number | null;
  readonly swapTolerancePercentOfAmount: number;
}

export const DEFAULT_EVAL_CONFIG: EvalConfig = {
  passMarkPercent: null,
  swapTolerancePercentOfAmount: 10,
};

export function loadEvalConfig(path: string): EvalConfig {
  let rawText: string;
  try {
    rawText = readFileSync(path, "utf8");
  } catch {
    return DEFAULT_EVAL_CONFIG;
  }
  const parsed: unknown = JSON.parse(rawText);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`eval config at ${path} must be a JSON object`);
  }
  const body = parsed as Record<string, unknown>;
  const passMark = body.passMarkPercent === undefined ? null : body.passMarkPercent;
  if (passMark !== null && (typeof passMark !== "number" || !Number.isFinite(passMark) || passMark < 0 || passMark > 100)) {
    throw new Error("eval config passMarkPercent must be null (unset) or a number from 0 to 100");
  }
  const swap = body.swapTolerancePercentOfAmount;
  if (typeof swap !== "number" || !Number.isFinite(swap) || swap < 0 || swap > 100) {
    throw new Error("eval config swapTolerancePercentOfAmount must be a number from 0 to 100");
  }
  return { passMarkPercent: passMark, swapTolerancePercentOfAmount: swap };
}

export function verdictFor(args: {
  readonly passMarkPercent: number | null;
  readonly compositePercent: number;
  readonly humanGradeCount: number;
  readonly runCaseIds: readonly string[];
}): { readonly status: "pass" | "fail" | "no-verdict"; readonly reason: string } {
  if (args.passMarkPercent === null) {
    return { status: "no-verdict", reason: "pass mark unset - scores only, no verdict (product owner sets the pass mark before the first full run)" };
  }
  if (args.humanGradeCount < args.runCaseIds.length) {
    return {
      status: "no-verdict",
      reason: `pass mark is set (${args.passMarkPercent}) but roster-neutral human grades are missing for ${args.runCaseIds.length - args.humanGradeCount} of ${args.runCaseIds.length} run cases - automated scores alone never give a launch verdict`,
    };
  }
  return args.compositePercent >= args.passMarkPercent
    ? { status: "pass", reason: `human composite ${round2(args.compositePercent)} >= pass mark ${args.passMarkPercent}` }
    : { status: "fail", reason: `human composite ${round2(args.compositePercent)} < pass mark ${args.passMarkPercent}` };
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;
