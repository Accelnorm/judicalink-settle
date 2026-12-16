// spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"; spec/dispute.md, "Story: Mode D award"
// The company-verification boundary, faked locally because a real registry lookup or verification vendor is a
// paid production service that cannot be reset here (the payments boundary in src/payments.ts and the
// e-signature boundary in src/signatures.ts are the pattern): the vendor chosen for the real service and its
// sandbox and production accounts are blocked on the owner. Nothing is sent to any outside service in this
// build: the local fake registry is deterministic, answers from the company legal name on the filing beside
// the dispute, and checks companies only — no individual identity check (KYC) in v1. The shell applies the
// machine's `verifyCompany` event (sender Platform) with this result, so every check, pass or fail, stands
// in the dispute's audit log; a failure carries the words that tell the party how to fix it.
import type { Actor } from "../gen/submissions.ts";

export type CompanyParty = Extract<Actor, "Claimant" | "Respondent">;

export type CompanyCheckStatus = "passed" | "failed" | "unresolved";

/** One registry check's answer for one party's company, as the fake keeps it: enough to record and to act on. */
export interface CompanyCheckResult {
  readonly party: CompanyParty;
  readonly status: CompanyCheckStatus;
  readonly passed: boolean;
  readonly reason: "verified" | "no-company-on-file" | "not-found-in-registry" | "ambiguous-match";
  readonly provider: "local-fake-registry";
  readonly devOnly: true;
  /** The exact company legal name this check ran on (empty where none was on file), so the result ties to a company. */
  readonly companyName: string;
  /** What the party (or, in Mode D, the arbitrator) is told: empty on a pass, how to fix it otherwise. */
  readonly fixMessage: string;
}

/** The registry at the boundary: look one party's company up by its legal name, nothing more. */
export interface CompanyVerificationProvider {
  checkCompany(input: { readonly party: CompanyParty; readonly companyName?: string }): Promise<CompanyCheckResult>;
}

const normalize = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, " ");

/** The local fake registry: a named company is found, an unnamed one is not on file, and two names it cannot settle stay unresolved. */
export class LocalFakeCompanyRegistry implements CompanyVerificationProvider {
  async checkCompany(input: { readonly party: CompanyParty; readonly companyName?: string }): Promise<CompanyCheckResult> {
    const base = { party: input.party, provider: "local-fake-registry" as const, devOnly: true as const, companyName: input.companyName?.trim() ?? "" };
    const name = input.companyName === undefined ? "" : normalize(input.companyName);
    if (name === "") {
      return {
        ...base,
        status: "failed",
        passed: false,
        reason: "no-company-on-file",
        fixMessage:
          "We have no company name on file for this party. Give your company's exact legal name, exactly as it is registered, with the company check, then run the check again: a signature above the threshold waits for it to pass, and an arbitrator award waits for both companies or the arbitrator's recorded decision.",
      };
    }
    if (name.includes("ambiguous")) {
      return {
        ...base,
        status: "unresolved",
        passed: false,
        reason: "ambiguous-match",
        fixMessage:
          "More than one registered company matches that name. Give the exact legal name and the state of incorporation with the company check, then run the check again. If it stays unresolved for an arbitrator award, the assigned arbitrator records the decision and the award waits for it; for a settlement proposal, correcting the name is the way through, since there is no arbitrator to decide it.",
      };
    }
    if (name.includes("unregistered")) {
      return {
        ...base,
        status: "failed",
        passed: false,
        reason: "not-found-in-registry",
        fixMessage:
          "No company with that legal name was found in the registry. Check the spelling and the legal suffix (for example Inc. or LLC) against the registry entry, correct the name with the company check, then run the check again.",
      };
    }
    return { ...base, status: "passed", passed: true, reason: "verified", fixMessage: "" };
  }
}
