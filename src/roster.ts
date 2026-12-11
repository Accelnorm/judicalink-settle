// spec/roster.md, "Story: Choose the neutral for a dispute"; spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"; spec/roster.md, "A neutral is assigned only after a passed conflict check and disclosures shown to both parties"; spec/roster.md, "Joint choice, strikes and platform assignment each end with exactly one assigned neutral"; spec/dispute.md, "A neutral from the roster is assigned to the dispute"
// The dev roster and the local conflict check at the outside-world boundary: fictional invented neutrals only (no real
// person, licence or firm), each profile recording licence and jurisdiction for the operator's check, and a deterministic
// normalised name/entity overlap check against both parties' filing names and related entities. No external lookup runs;
// a production verification service and a real recruited roster are blocked on the owner. Affiliations are server-side
// conflict-check material only: a party's roster view carries pass/fail and disclosures, never another neutral's data.
import { eligible, type Selection } from "../gen/roster.ts";
import type { Actor } from "../gen/submissions.ts";

/** One dev roster profile: a clearly fictional neutral with the licence and jurisdiction the operator checks. */
export interface NeutralProfile {
  readonly id: number;
  readonly name: string;
  readonly kind: "Licensed attorney" | "Retired judge";
  readonly licence: string;
  readonly jurisdiction: string;
  readonly disclosures: string;
  readonly devReviewerEmail: string;
  readonly affiliations: readonly string[];
}

/** The dev roster seeded in the registry store: invented fictional neutrals, never real attorneys or judges. */
export const DEV_ROSTER: readonly NeutralProfile[] = [
  {
    id: 1,
    name: "Mara Ellison (fictional dev neutral)",
    kind: "Licensed attorney",
    licence: "Fictional dev licence DEV-ATTY-001 (not a real licence)",
    jurisdiction: "New York (dev roster only)",
    disclosures:
      "Fictional dev disclosure: Mara Ellison has no current engagement for either party in this dev build and has never acted for a party named here; she is a licensed-attorney character invented for local testing only.",
    devReviewerEmail: "mara.ellison@dev-neutral.local",
    affiliations: ["Ellison Vane LLP (fictional)", "Cobalt Freight Ltd (fictional)"],
  },
  {
    id: 2,
    name: "Jonas Reid (fictional dev neutral)",
    kind: "Retired judge",
    licence: "Fictional dev licence DEV-JUDGE-002 (not a real licence)",
    jurisdiction: "New York (dev roster only)",
    disclosures:
      "Fictional dev disclosure: Jonas Reid, a retired-judge character invented for local testing only, has disclosed no current engagement for either party in this dev build and never acted for a party named here.",
    devReviewerEmail: "jonas.reid@dev-neutral.local",
    affiliations: ["Northgate Components Inc (fictional)", "Reid Arbitration Chambers (fictional)"],
  },
  {
    id: 3,
    name: "Priya Nair (fictional dev neutral)",
    kind: "Licensed attorney",
    licence: "Fictional dev licence DEV-ATTY-003 (not a real licence)",
    jurisdiction: "New York (dev roster only)",
    disclosures:
      "Fictional dev disclosure: Priya Nair has no current engagement for either party in this dev build and has never acted for a party named here; she is a licensed-attorney character invented for local testing only.",
    devReviewerEmail: "priya.nair@dev-neutral.local",
    affiliations: ["Silverlake Freight LLC (fictional)", "Nair Mediation Practice (fictional)"],
  },
];

/** The dev roster profile with this id, or undefined where the roster holds no such neutral. */
export function profileById(id: number): NeutralProfile | undefined {
  return DEV_ROSTER.find((profile) => profile.id === id);
}

/** The public part of a profile a party may see: identity, kind, licence and jurisdiction, never affiliations or the dev account. */
export function publicProfile(profile: NeutralProfile): {
  readonly id: number;
  readonly name: string;
  readonly kind: string;
  readonly licence: string;
  readonly jurisdiction: string;
} {
  return { id: profile.id, name: profile.name, kind: profile.kind, licence: profile.licence, jurisdiction: profile.jurisdiction };
}

const SUFFIX_TOKENS = new Set(["inc", "llc", "ltd", "corp", "corporation", "company", "co", "lp", "llp", "pllc", "plc", "gmbh", "sa", "bv"]);

/** A name or entity reduced for comparison: lower-cased, punctuation dropped, common company suffixes removed. */
export function normalizeEntityName(raw: string): string {
  const tokens = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((token) => token !== "" && !SUFFIX_TOKENS.has(token));
  return tokens.join(" ");
}

/** Whether two normalised names or entities overlap: equal, or one's tokens are a subset of the other's. */
export function namesOverlap(left: string, right: string): boolean {
  const a = normalizeEntityName(left);
  const b = normalizeEntityName(right);
  if (a === "" || b === "") return false;
  if (a === b) return true;
  const aTokens = new Set(a.split(" "));
  const bTokens = new Set(b.split(" "));
  const subset = (small: Set<string>, large: Set<string>): boolean => [...small].every((token) => large.has(token));
  return subset(aTokens, bTokens) || subset(bTokens, aTokens);
}

/** The filing fields a conflict check runs against: both parties' names and companies, their related entities, and the emails already on the filed dispute. */
export interface ConflictSubjectRecord {
  readonly claimantName?: string;
  readonly claimantCompany?: string;
  readonly respondentName: string;
  readonly respondentCompany?: string;
  readonly relatedEntities?: readonly string[];
  readonly claimantEmail: string;
  readonly respondentEmail?: string;
}

/** The checked-against list for one filed dispute, de-duplicated in filing order. */
export function checkedAgainstFor(record: ConflictSubjectRecord): string[] {
  const names = [
    record.claimantName,
    record.claimantCompany,
    record.respondentName,
    record.respondentCompany,
    ...(record.relatedEntities ?? []),
    record.claimantEmail,
    record.respondentEmail,
  ];
  const seen = new Set<string>();
  const checkedAgainst: string[] = [];
  for (const name of names) {
    const trimmed = typeof name === "string" ? name.trim() : "";
    if (trimmed === "" || seen.has(trimmed)) continue;
    seen.add(trimmed);
    checkedAgainst.push(trimmed);
  }
  return checkedAgainst;
}

/** One conflict check's outcome: pass or fail, the list checked against, and the checked-against name that matched where it failed. */
export interface ConflictOutcome {
  readonly neutral: number;
  readonly passed: boolean;
  readonly checkedAgainst: string[];
  readonly matchedAgainst: string | null;
}

/** The neutral's own name core, without the fictional-marker parenthetical the dev roster carries. */
function neutralCoreName(profile: NeutralProfile): string {
  return profile.name.replace(/\s*\(fictional[^)]*\)\s*/gi, " ").trim();
}

/** Runs the deterministic local conflict check: the neutral's name and affiliations against every checked-against name or entity. */
export function runConflictCheck(profile: NeutralProfile, checkedAgainst: readonly string[]): ConflictOutcome {
  const ownNames = [neutralCoreName(profile), ...profile.affiliations];
  for (const candidate of checkedAgainst) {
    if (ownNames.some((own) => namesOverlap(own, candidate))) {
      return { neutral: profile.id, passed: false, checkedAgainst: [...checkedAgainst], matchedAgainst: candidate };
    }
  }
  return { neutral: profile.id, passed: true, checkedAgainst: [...checkedAgainst], matchedAgainst: null };
}

/** Which parties a neutral's disclosures have been shown to, as recorded view events. */
export interface DisclosureShown {
  readonly Claimant?: boolean;
  readonly Respondent?: boolean;
}

/** One logged conflict check result for a dispute. */
export interface ConflictLogEntry {
  readonly neutral: number;
  readonly passed: boolean;
  readonly checkedAgainst: string[];
  readonly matchedAgainst: string | null;
}

/** One applied roster action in the dispute's selection audit record. */
export interface RosterHistoryEntry {
  readonly action: string;
  readonly by: string;
  readonly neutral?: number;
}

/** The per-dispute roster audit record kept beside the selection: disclosure shown events, the conflict log and the action history. */
export interface RosterRecord {
  readonly shown: Readonly<Record<string, DisclosureShown>>;
  readonly conflictLog: readonly ConflictLogEntry[];
  readonly history: readonly RosterHistoryEntry[];
  readonly assignedVia?: string;
}

/** The empty roster audit record a dispute starts selection with. */
export const emptyRosterRecord: RosterRecord = { shown: {}, conflictLog: [], history: [] };

/** The first eligible neutral in roster order (not struck, where strikes are in play), or -1 where none is eligible. */
export function firstEligibleNeutral(selection: Selection, profiles: readonly NeutralProfile[] = DEV_ROSTER, notStruck = false): number {
  for (const profile of profiles) {
    if (eligible(selection, profile.id) && (!notStruck || !selection.struck.includes(profile.id))) return profile.id;
  }
  return -1;
}

/** One neutral as a party sees them: pass/fail and disclosures only, with the disclosure text shown only after that party viewed it. */
export interface RosterNeutralPartyView {
  readonly id: number;
  readonly name: string;
  readonly kind: string;
  readonly licence: string;
  readonly jurisdiction: string;
  readonly conflict: "passed" | "failed" | "not-checked";
  readonly eligible: boolean;
  readonly struck: boolean;
  readonly disclosuresShownToYou: boolean;
  readonly disclosuresShownToBoth: boolean;
  readonly disclosureText: string | null;
}

/** The selection state a party may see: choices, strikes and the one assignment, never conflict-log internals. */
export interface RosterPartyView {
  readonly neutrals: readonly RosterNeutralPartyView[];
  readonly selection: {
    readonly chosen: number;
    readonly how: string;
    readonly claimantChoice: number;
    readonly respondentChoice: number;
    readonly struck: readonly number[];
    readonly strikesDone: readonly Actor[];
  };
  readonly assigned: { readonly id: number; readonly name: string; readonly kind: string; readonly how: string } | null;
}

/** The party view of one dispute's roster selection for the party named. */
export function partyRosterView(selection: Selection, record: RosterRecord, party: Actor, profiles: readonly NeutralProfile[] = DEV_ROSTER): RosterPartyView {
  const neutrals = profiles.map((profile) => {
    const shown = record.shown[String(profile.id)] ?? {};
    const shownToYou = party === "Claimant" ? shown.Claimant === true : party === "Respondent" ? shown.Respondent === true : false;
    return {
      id: profile.id,
      name: profile.name,
      kind: profile.kind,
      licence: profile.licence,
      jurisdiction: profile.jurisdiction,
      conflict: selection.conflictCleared.includes(profile.id)
        ? ("passed" as const)
        : selection.conflictChecked.includes(profile.id)
          ? ("failed" as const)
          : ("not-checked" as const),
      eligible: eligible(selection, profile.id),
      struck: selection.struck.includes(profile.id),
      disclosuresShownToYou: shownToYou,
      disclosuresShownToBoth: shown.Claimant === true && shown.Respondent === true,
      disclosureText: shownToYou ? profile.disclosures : null,
    };
  });
  const assignedProfile = selection.chosen >= 0 ? profiles.find((profile) => profile.id === selection.chosen) : undefined;
  return {
    neutrals,
    selection: {
      chosen: selection.chosen,
      how: selection.how,
      claimantChoice: selection.claimantChoice,
      respondentChoice: selection.respondentChoice,
      struck: [...selection.struck],
      strikesDone: [...selection.strikesDone],
    },
    assigned:
      assignedProfile === undefined
        ? null
        : { id: assignedProfile.id, name: assignedProfile.name, kind: assignedProfile.kind, how: selection.how },
  };
}

/** The operator view of one dispute's roster selection: full profiles, the conflict log with its checked-against lists, and the audit history. */
export function operatorRosterView(selection: Selection, record: RosterRecord, profiles: readonly NeutralProfile[] = DEV_ROSTER) {
  return {
    selection,
    profiles: profiles.map((profile) => ({
      ...profile,
      conflict: selection.conflictCleared.includes(profile.id)
        ? "passed"
        : selection.conflictChecked.includes(profile.id)
          ? "failed"
          : "not-checked",
      eligible: eligible(selection, profile.id),
      profileChecked: selection.profileChecked.includes(profile.id),
      disclosuresShown: record.shown[String(profile.id)] ?? {},
    })),
    conflictLog: record.conflictLog,
    disclosureShown: record.shown,
    history: record.history,
    assignedVia: record.assignedVia ?? null,
  };
}
