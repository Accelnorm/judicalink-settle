// spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/citations.md, "The checker answers verified, not found or failed"; spec/citations.md, "A citation is shown as established law only when the checker verified it"; spec/citations.md, "A checker failure is never a pass"; spec/citations.md, "A proposal presents its citations as established only when every one was verified"
// The citation checker at the outside-world boundary, and what the page may say about each answer. Only the public
// citation text ever leaves the machine; a checker failure is its own logged answer, never a pass.
import { mustBeLogged, shownAs, type CheckResult, type Shown } from "../gen/citations.ts";

/** The one citation-checker interface: another case-law database can be added behind it, as with the model interface. */
export interface CitationChecker {
  check(citation: string): Promise<CheckResult>;
}

/** Who cited a legal authority in a demo run: one of the advocates, or the neutral step. */
export type CitationSource = "claimant" | "respondent" | "neutral";

/** One citation after the checker answered: the text, who cited it, the answer, and how it may be shown. */
export interface CitationCheck {
  readonly citation: string;
  readonly source: CitationSource;
  readonly result: CheckResult;
  readonly shown: Shown;
}

/** What checking a step's citations came back with: every check, and the failures among them, which must be logged. */
export interface CitationCheckOutcome {
  readonly checks: readonly CitationCheck[];
  readonly loggedFailures: readonly CitationCheck[];
}

export const CITATION_HOWEY = "SEC v. W.J. Howey Co., 328 U.S. 293 (1946)";
export const CITATION_ERIE = "Erie Railroad Co. v. Tompkins, 304 U.S. 64 (1938)";
export const CITATION_JACOB_YOUNGS = "Jacob & Youngs, Inc. v. Kent, 230 N.Y. 239 (1921)";
export const CITATION_PALSGRAF = "Palsgraf v. Long Island Railroad Co., 248 N.Y. 339 (1928)";
export const CITATION_MADE_UP = "Harborlight Ventures v. Launchpad Robotics, 999 U.S. 999 (2024)";
export const CITATION_NEAR_MISS_HOWEY = "SEC v. W.J. Howey Co., 328 U.S. 294 (1946)";

/** Recorded checker answers, by exact citation text: real authorities verified, an invented one and a slightly wrong one not found. */
export const RECORDED_CITATION_FIXTURES: ReadonlyMap<string, CheckResult> = new Map([
  [CITATION_HOWEY, "Verified"],
  [CITATION_ERIE, "Verified"],
  [CITATION_JACOB_YOUNGS, "Verified"],
  [CITATION_PALSGRAF, "Verified"],
  [CITATION_MADE_UP, "NotFound"],
  [CITATION_NEAR_MISS_HOWEY, "NotFound"],
]);

/** The recorded citation checker: answers from the fixtures above, so no request leaves the machine and no token is spent. */
export function recordedCitationChecker(
  fixtures: ReadonlyMap<string, CheckResult> = RECORDED_CITATION_FIXTURES,
): CitationChecker {
  return {
    check: async (citation) => fixtures.get(citation) ?? "NotFound",
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The live CourtListener checker: a read-only search for the exact public citation text, unused by default.
 * A timeout, a rate limit or any other failure answers CheckFailed, never a pass; verifying the live answers
 * needs an owner-configured token and a network run, so tests and check never exercise it.
 */
export function courtListenerCitationChecker(doFetch: typeof fetch = fetch): CitationChecker {
  return {
    check: async (citation) => {
      try {
        const query = encodeURIComponent(`"${citation}"`);
        const response = await doFetch(`https://www.courtlistener.com/api/rest/v4/search/?q=${query}&type=o`, {
          headers: { accept: "application/json" },
        });
        if (!response.ok) return "CheckFailed";
        const body: unknown = await response.json();
        const count = isRecord(body) ? body.count : undefined;
        return typeof count === "number" && count > 0 ? "Verified" : "NotFound";
      } catch {
        return "CheckFailed";
      }
    },
  };
}

/**
 * Checks every citation one step cited, before anyone sees that step's output. A checker that throws (a timeout
 * at the boundary) is recorded as CheckFailed and logged; duplicate texts within the step are checked once.
 */
export async function checkCitations(
  checker: CitationChecker,
  source: CitationSource,
  citations: readonly string[],
): Promise<CitationCheckOutcome> {
  const unique = [...new Set(citations)];
  const checks: CitationCheck[] = [];
  for (const citation of unique) {
    let result: CheckResult;
    try {
      result = await checker.check(citation);
    } catch {
      result = "CheckFailed";
    }
    checks.push({ citation, source, result, shown: shownAs(result) });
  }
  return { checks, loggedFailures: checks.filter((check) => mustBeLogged(check.result)) };
}

/** What the page may call a citation: "checked" only when verified; a failure is unverified and says it was not checked. */
export function citationLabel(check: CitationCheck): string {
  if (mustBeLogged(check.result)) return "unverified — checker failed (logged), not checked";
  return shownAs(check.result) === "Established" ? "checked" : "unverified";
}

/** The checks whose checker failed: surfaced to the reader and kept in the run's log, never counted as a pass. */
export function failedChecks(checks: readonly CitationCheck[]): CitationCheck[] {
  return checks.filter((check) => mustBeLogged(check.result));
}

/** Whether every check may be shown as established law: only when every one was verified, as the spec's law requires. */
export function presentsAsEstablished(checks: readonly CitationCheck[]): boolean {
  return checks.every((check) => shownAs(check.result) === "Established");
}
