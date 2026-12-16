// spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/citations.md, "The checker answers verified, not found or failed"; spec/citations.md, "A citation is shown as established law only when the checker verified it"; spec/citations.md, "A checker failure is never a pass"; spec/citations.md, "A proposal presents its citations as established only when every one was verified"
// The citation checker at the outside-world boundary, and what the page may say about each answer. Only the public
// citation text ever leaves the machine; a checker failure is its own logged answer, never a pass.
import { mustBeLogged, shownAs, type CheckResult, type Shown } from "../gen/citations.ts";

/** The one citation-checker interface: another case-law database can be added behind it, as with the model interface. */
export interface CitationChecker {
  check(citation: string): Promise<CheckResult>;
  checkBatch?(citations: readonly string[]): Promise<readonly CheckResult[]>;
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

/** Delaware & California commercial authorities verified on CourtListener REST v4, used in the sample walkthroughs. */
export const CITATION_OSBORN = "Osborn ex rel. Osborn v. Kemp, 991 A.2d 1153 (Del. 2010)";
export const CITATION_ELLIOTT = "Elliott Associates, L.P. v. Avatex Corp., 715 A.2d 843 (Del. 1998)";
export const CITATION_GMG = "GMG Capital Investments, LLC v. Athenian Venture Partners I, L.P., 36 A.3d 776 (Del. 2012)";
export const CITATION_FOOD_SAFETY = "Food Safety Net Services v. Eco Safe Systems USA, Inc., 209 Cal. App. 4th 1118 (2012)";
export const CITATION_MARKBOROUGH = "Markborough California, Inc. v. Superior Court, 227 Cal. App. 3d 705 (1991)";
export const CITATION_LEWIS_JORGE = "Lewis Jorge Construction Management, Inc. v. Pomona Unified School Dist., 34 Cal. 4th 960 (2004)";
export const CITATION_PGE = "Pacific Gas & Electric Co. v. G.W. Thomas Drayage & Rigging Co., 69 Cal. 2d 33 (1968)";
export const CITATION_MURRAYS_IRON = "Murray's Iron Works, Inc. v. Boyce, 158 Cal. App. 4th 1279 (2008)";
export const CITATION_WALLER = "Waller v. Truck Ins. Exchange, Inc., 11 Cal. 4th 1 (1995)";

/** Recorded checker answers, by exact citation text: real authorities verified, an invented one and a slightly wrong one not found. */
export const RECORDED_CITATION_FIXTURES: ReadonlyMap<string, CheckResult> = new Map([
  [CITATION_HOWEY, "Verified"],
  [CITATION_ERIE, "Verified"],
  [CITATION_JACOB_YOUNGS, "Verified"],
  [CITATION_PALSGRAF, "Verified"],
  [CITATION_OSBORN, "Verified"],
  [CITATION_ELLIOTT, "Verified"],
  [CITATION_GMG, "Verified"],
  [CITATION_FOOD_SAFETY, "Verified"],
  [CITATION_MARKBOROUGH, "Verified"],
  [CITATION_LEWIS_JORGE, "Verified"],
  [CITATION_PGE, "Verified"],
  [CITATION_MURRAYS_IRON, "Verified"],
  [CITATION_WALLER, "Verified"],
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

export const DEFAULT_COURTLISTENER_BASE_URL = "https://www.courtlistener.com";

export interface CourtListenerOptions {
  readonly apiToken?: string;
  readonly fetchImpl?: typeof fetch;
  readonly baseUrl?: string;
}

/**
 * The live CourtListener checker: verifies public legal citations against CourtListener's REST v4
 * citation-lookup endpoint (`POST /api/rest/v4/citation-lookup/`), unused by default.
 * Only the public citation text ever leaves the machine. A timeout, HTTP error, rate limit, or
 * unexpected response answers CheckFailed, never a pass.
 */
export function courtListenerCitationChecker(
  optionsOrFetch: CourtListenerOptions | typeof fetch = {},
): CitationChecker {
  const options: CourtListenerOptions =
    typeof optionsOrFetch === "function" ? { fetchImpl: optionsOrFetch } : optionsOrFetch;
  const doFetch: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const baseUrl = (options.baseUrl ?? DEFAULT_COURTLISTENER_BASE_URL).replace(/\/+$/, "");
  const apiToken = options.apiToken?.trim() ?? "";

  const postLookup = async (text: string): Promise<unknown[] | undefined> => {
    const headers: Record<string, string> = {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    };
    if (apiToken !== "") {
      headers.authorization = `Token ${apiToken}`;
    }
    const body = new URLSearchParams({ text }).toString();
    const response = await doFetch(`${baseUrl}/api/rest/v4/citation-lookup/`, {
      method: "POST",
      headers,
      body,
    });
    if (!response.ok) return undefined;
    const parsed: unknown = await response.json();
    return Array.isArray(parsed) ? parsed : undefined;
  };

  const evaluateEntries = (entries: readonly unknown[]): CheckResult => {
    if (entries.length === 0) return "NotFound";
    let allVerified = true;
    for (const entry of entries) {
      if (!isRecord(entry) || typeof entry.status !== "number") return "CheckFailed";
      if (entry.status === 429 || entry.status >= 500) return "CheckFailed";
      const verified =
        (entry.status === 200 || entry.status === 300) &&
        Array.isArray(entry.clusters) &&
        entry.clusters.length > 0;
      if (!verified) allVerified = false;
    }
    return allVerified ? "Verified" : "NotFound";
  };

  const checkOne = async (citation: string): Promise<CheckResult> => {
    const text = citation.trim();
    if (text === "") return "NotFound";
    try {
      const parsed = await postLookup(text);
      if (parsed === undefined) return "CheckFailed";
      return evaluateEntries(parsed);
    } catch {
      return "CheckFailed";
    }
  };

  return {
    check: checkOne,
    checkBatch: async (citations) => {
      if (citations.length === 0) return [];
      if (citations.length === 1) return [await checkOne(citations[0] ?? "")];
      const spans: Array<{ start: number; end: number; empty: boolean }> = [];
      const parts: string[] = [];
      let offset = 0;
      for (const raw of citations) {
        const trimmed = raw.trim();
        if (trimmed === "") {
          spans.push({ start: offset, end: offset, empty: true });
        } else {
          if (parts.length > 0) offset += 1; // "\n" separator
          const start = offset;
          parts.push(trimmed);
          offset += trimmed.length;
          spans.push({ start, end: offset, empty: false });
        }
      }
      if (parts.length === 0) return citations.map(() => "NotFound");
      try {
        const parsed = await postLookup(parts.join("\n"));
        if (parsed === undefined) return citations.map(() => "CheckFailed");
        const hasIndices = parsed.every(
          (e) => isRecord(e) && typeof e.start_index === "number" && typeof e.end_index === "number",
        );
        if (!hasIndices) {
          const fallback: CheckResult[] = [];
          for (const citation of citations) fallback.push(await checkOne(citation));
          return fallback;
        }
        return spans.map((span) => {
          if (span.empty) return "NotFound";
          const matching = parsed.filter(
            (e) =>
              isRecord(e) &&
              typeof e.start_index === "number" &&
              typeof e.end_index === "number" &&
              e.start_index >= span.start &&
              e.end_index <= span.end,
          );
          return evaluateEntries(matching);
        });
      } catch {
        return citations.map(() => "CheckFailed");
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
  if (unique.length === 0) return { checks: [], loggedFailures: [] };
  let results: readonly CheckResult[];
  if (checker.checkBatch !== undefined && unique.length > 1) {
    try {
      const batch = await checker.checkBatch(unique);
      results = batch.length === unique.length ? batch : unique.map(() => "CheckFailed");
    } catch {
      results = unique.map(() => "CheckFailed");
    }
  } else {
    const sequential: CheckResult[] = [];
    for (const citation of unique) {
      let result: CheckResult;
      try {
        result = await checker.check(citation);
      } catch {
        result = "CheckFailed";
      }
      sequential.push(result);
    }
    results = sequential;
  }
  const checks: CitationCheck[] = unique.map((citation, i) => {
    const result = results[i] ?? "CheckFailed";
    return { citation, source, result, shown: shownAs(result) };
  });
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
