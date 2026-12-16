// spec/citations.md, "Story: Check every citation before a proposal is shown"
// The citation checker at its boundary, against recorded CourtListener-style answers: a real citation verified, a
// made-up one and a slightly wrong one not found, and a checker failure logged and shown unverified, never a pass.
import { describe, expect, it } from "vitest";
import {
  allEstablished,
  lawAllEstablishedMeansAllVerified,
  lawEstablishedOnlyWhenVerified,
  lawFailureIsNeverAPass,
  mustBeLogged,
  opaque,
  shownAs,
  type CheckResult,
} from "../gen/citations.ts";
import {
  CITATION_ERIE,
  CITATION_HOWEY,
  CITATION_MADE_UP,
  CITATION_NEAR_MISS_HOWEY,
  checkCitations,
  citationLabel,
  courtListenerCitationChecker,
  failedChecks,
  presentsAsEstablished,
  recordedCitationChecker,
  type CitationChecker,
} from "../src/citations.ts";
import { DEMO_CASES } from "../src/demo.ts";

function setChecker(results: readonly CheckResult[]): void {
  opaque.checkCitation = (id) => results[id] ?? "NotFound";
}

describe("citation checks", () => {
  // spec/citations.md, "The checker answers verified, not found or failed"; spec/citations.md, "A citation is shown as established law only when the checker verified it"
  it("a real citation is verified, shown as established law and labelled checked", async () => {
    const checker = recordedCitationChecker();
    expect(await checker.check(CITATION_HOWEY)).toBe("Verified");
    const { checks, loggedFailures } = await checkCitations(checker, "neutral", [CITATION_HOWEY]);
    expect(checks).toEqual([{ citation: CITATION_HOWEY, source: "neutral", result: "Verified", shown: "Established" }]);
    expect(loggedFailures).toEqual([]);
    expect(citationLabel(checks[0])).toBe("checked");
    expect(presentsAsEstablished(checks)).toBe(true);
    setChecker(["Verified"]);
    expect(lawEstablishedOnlyWhenVerified(0)).toBe(true);
    expect(allEstablished([0])).toBe(true);
    expect(lawAllEstablishedMeansAllVerified([0])).toBe(true);
  });

  // spec/citations.md, "The checker answers verified, not found or failed"; spec/citations.md, "A citation is shown as established law only when the checker verified it"
  it("a made-up citation is not found and shown unverified, never as established law", async () => {
    const checker = recordedCitationChecker();
    expect(await checker.check(CITATION_MADE_UP)).toBe("NotFound");
    const { checks } = await checkCitations(checker, "claimant", [CITATION_HOWEY, CITATION_MADE_UP]);
    expect(checks[1]).toEqual({ citation: CITATION_MADE_UP, source: "claimant", result: "NotFound", shown: "Unverified" });
    expect(citationLabel(checks[1])).toBe("unverified");
    expect(presentsAsEstablished(checks)).toBe(false);
    setChecker(["Verified", "NotFound"]);
    expect(lawEstablishedOnlyWhenVerified(1)).toBe(true);
    expect(allEstablished([0, 1])).toBe(false);
    expect(lawAllEstablishedMeansAllVerified([0, 1])).toBe(true);
  });

  // spec/citations.md, "The checker answers verified, not found or failed"
  it("a slightly wrong citation is not found: one page number off is not the real case", async () => {
    const checker = recordedCitationChecker();
    const nearMiss = CITATION_HOWEY.replace("293", "294");
    expect(nearMiss).toBe(CITATION_NEAR_MISS_HOWEY);
    expect(await checker.check(nearMiss)).toBe("NotFound");
    const { checks } = await checkCitations(checker, "respondent", [nearMiss]);
    expect(checks[0].shown).toBe("Unverified");
    expect(citationLabel(checks[0])).toBe("unverified");
    expect(presentsAsEstablished(checks)).toBe(false);
  });

  // spec/citations.md, "A checker failure is never a pass"
  it("a checker failure is surfaced and logged, shown unverified and never labelled checked", async () => {
    const failed = recordedCitationChecker(new Map([[CITATION_ERIE, "CheckFailed"]]));
    const { checks, loggedFailures } = await checkCitations(failed, "neutral", [CITATION_ERIE, CITATION_HOWEY]);
    expect(checks[0]).toEqual({ citation: CITATION_ERIE, source: "neutral", result: "CheckFailed", shown: "Unverified" });
    expect(mustBeLogged(checks[0].result)).toBe(true);
    expect(loggedFailures).toEqual([checks[0]]);
    expect(failedChecks(checks)).toEqual([checks[0]]);
    expect(citationLabel(checks[0])).toBe("unverified — checker failed (logged), not checked");
    expect(presentsAsEstablished(checks)).toBe(false);
    expect(shownAs("CheckFailed")).toBe("Unverified");
    setChecker(["CheckFailed", "Verified"]);
    expect(lawFailureIsNeverAPass(0)).toBe(true);

    const throwing: CitationChecker = {
      check: async () => {
        throw new Error("timeout");
      },
    };
    const timedOut = await checkCitations(throwing, "claimant", [CITATION_HOWEY]);
    expect(timedOut.checks[0].result).toBe("CheckFailed");
    expect(timedOut.checks[0].shown).toBe("Unverified");
    expect(timedOut.loggedFailures).toEqual(timedOut.checks);
  });

  // spec/citations.md, "A proposal presents its citations as established only when every one was verified"
  it("a proposal presents its citations as established only when every one was verified", async () => {
    const checker = recordedCitationChecker();
    const mixed = await checkCitations(checker, "neutral", [CITATION_ERIE, CITATION_MADE_UP]);
    expect(presentsAsEstablished(mixed.checks)).toBe(false);
    const allVerified = await checkCitations(checker, "neutral", [CITATION_ERIE, CITATION_HOWEY]);
    expect(presentsAsEstablished(allVerified.checks)).toBe(true);
    setChecker(["Verified", "NotFound"]);
    expect(allEstablished([0, 1])).toBe(false);
    expect(lawAllEstablishedMeansAllVerified([0, 1])).toBe(true);
    expect(lawAllEstablishedMeansAllVerified([0])).toBe(true);
  });

  // spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/dispute.md, "Story: Run the advocates and the neutral step"
  it("every citation a demo advocate or the neutral step cites is checked, and the neutral ones are verified", async () => {
    const checker = recordedCitationChecker();
    for (const demo of DEMO_CASES) {
      const neutral = await checkCitations(checker, "neutral", demo.merits.citations);
      expect(neutral.checks.every((check) => check.result === "Verified")).toBe(true);
      expect(presentsAsEstablished(neutral.checks)).toBe(true);
      const claimant = await checkCitations(checker, "claimant", demo.claimantCase.citations);
      expect(claimant.checks.length).toBe(demo.claimantCase.citations.length);
    }
    const safe = DEMO_CASES.find((demo) => demo.id === "safe");
    if (safe === undefined) throw new Error("no safe demo");
    const claimant = await checkCitations(recordedCitationChecker(), "claimant", safe.claimantCase.citations);
    expect(claimant.checks.map((check) => check.shown)).toEqual(["Established", "Established", "Unverified"]);
    expect(citationLabel(claimant.checks[2])).toBe("unverified");
  });
});

describe("courtListenerCitationChecker", () => {
  // spec/citations.md, "The checker answers verified, not found or failed"; spec/citations.md, "A citation is shown as established law only when the checker verified it"
  it("verifies a real citation via POST /api/rest/v4/citation-lookup/ with Authorization header", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify([
          {
            citation: "328 U.S. 293",
            normalized_citations: ["328 U.S. 293"],
            status: 200,
            error_message: "",
            clusters: [{ case_name: "Securities and Exchange Commission v. W. J. Howey Co." }],
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const checker = courtListenerCitationChecker({
      apiToken: "test-token-value",
      fetchImpl: mockFetch,
      baseUrl: "https://www.courtlistener.com/",
    });
    expect(await checker.check(CITATION_HOWEY)).toBe("Verified");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://www.courtlistener.com/api/rest/v4/citation-lookup/");
    expect(calls[0]?.init?.method).toBe("POST");
    const hdrs = calls[0]?.init?.headers as Record<string, string>;
    expect(hdrs.authorization).toBe("Token test-token-value");
    expect(hdrs.accept).toBe("application/json");
    expect(hdrs["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(new URLSearchParams(String(calls[0]?.init?.body)).get("text")).toBe(CITATION_HOWEY);
  });

  // spec/citations.md, "The checker answers verified, not found or failed"
  it("supports backwards-compatible function argument without an API token", async () => {
    let capturedHeaders: Record<string, string> | undefined;
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedHeaders = init?.headers as Record<string, string>;
      return new Response(
        JSON.stringify([{ citation: "230 N.Y. 239", status: 200, clusters: [{ case_name: "Jacob & Youngs, Inc. v. Kent" }] }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const checker = courtListenerCitationChecker(mockFetch);
    expect(await checker.check("Jacob & Youngs, Inc. v. Kent, 230 N.Y. 239 (1921)")).toBe("Verified");
    expect(capturedHeaders?.authorization).toBeUndefined();
  });

  // spec/citations.md, "The checker answers verified, not found or failed"
  it("returns NotFound for fabricated, near-miss wrong-page, unrecognized, and empty citations", async () => {
    let fetchCount = 0;
    const mockFetch: typeof fetch = async (_input, init) => {
      fetchCount++;
      const text = new URLSearchParams(String(init?.body)).get("text") ?? "";
      if (text === CITATION_MADE_UP) {
        return new Response(
          JSON.stringify([{ citation: "999 U.S. 999", status: 404, error_message: "Citation not found", clusters: [] }]),
          { status: 200 },
        );
      }
      if (text === CITATION_NEAR_MISS_HOWEY) {
        return new Response(
          JSON.stringify([{ citation: "328 U.S. 294", status: 404, error_message: "Citation not found", clusters: [] }]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    };

    const checker = courtListenerCitationChecker({ apiToken: "tok", fetchImpl: mockFetch });
    expect(await checker.check(CITATION_MADE_UP)).toBe("NotFound");
    expect(await checker.check(CITATION_NEAR_MISS_HOWEY)).toBe("NotFound");
    expect(await checker.check("no citation here")).toBe("NotFound");
    expect(fetchCount).toBe(3);
    expect(await checker.check("   ")).toBe("NotFound");
    expect(fetchCount).toBe(3);
  });

  // spec/citations.md, "A checker failure is never a pass"
  it("returns CheckFailed on HTTP 429, HTTP 500, malformed payload, or network throw", async () => {
    const rateLimited = courtListenerCitationChecker({
      apiToken: "tok",
      fetchImpl: async () => new Response(JSON.stringify({ detail: "Request was throttled." }), { status: 429 }),
    });
    expect(await rateLimited.check(CITATION_HOWEY)).toBe("CheckFailed");

    const serverError = courtListenerCitationChecker({
      apiToken: "tok",
      fetchImpl: async () => new Response("Internal Server Error", { status: 500 }),
    });
    expect(await serverError.check(CITATION_HOWEY)).toBe("CheckFailed");

    const malformed = courtListenerCitationChecker({
      apiToken: "tok",
      fetchImpl: async () => new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
    });
    expect(await malformed.check(CITATION_HOWEY)).toBe("CheckFailed");

    const networkThrow = courtListenerCitationChecker({
      apiToken: "tok",
      fetchImpl: async () => {
        throw new Error("ECONNRESET");
      },
    });
    const outcome = await checkCitations(networkThrow, "neutral", [CITATION_HOWEY]);
    expect(outcome.checks[0]?.result).toBe("CheckFailed");
    expect(outcome.checks[0]?.shown).toBe("Unverified");
    expect(outcome.loggedFailures).toHaveLength(1);
    expect(presentsAsEstablished(outcome.checks)).toBe(false);
  });
});
