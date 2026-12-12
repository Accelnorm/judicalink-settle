// spec/roster.md, "Story: Choose the neutral for a dispute"; spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"; spec/roster.md, "A neutral is assigned only after a passed conflict check and disclosures shown to both parties"; spec/roster.md, "Joint choice, strikes and platform assignment each end with exactly one assigned neutral"; spec/dispute.md, "A neutral from the roster is assigned to the dispute"
// The roster over the generated selection machine (gen/roster.ts) and the shell helpers (src/roster.ts): the dev roster
// is fictional with licence and jurisdiction recorded, the conflict check is deterministic local name/entity matching
// against both parties and their related entities, eligibility needs a checked profile, a passed conflict check and
// disclosures shown to both, and joint choice, strikes and platform assignment each end with exactly one neutral.
import { describe, expect, it } from "vitest";
import {
  assignAfterStrikes,
  assignByPlatform,
  canAssignAfterStrikes,
  canAssignByPlatform,
  canChoose,
  canDisclose,
  canStrike,
  checkConflicts,
  checkProfile,
  choose,
  disclose,
  eligible,
  finishStrikes,
  initial as selectionInitial,
  step as selectionStep,
  strike,
  type Selection,
} from "../gen/roster.ts";
import {
  DEV_ROSTER,
  checkedAgainstFor,
  emptyRosterRecord,
  firstEligibleNeutral,
  normalizeEntityName,
  operatorRosterView,
  partyRosterView,
  profileById,
  runConflictCheck,
} from "../src/roster.ts";

const eligibleSelection = (neutral: number): Selection => {
  let state = checkProfile(selectionInitial, "Operator", neutral);
  state = checkConflicts(state, "Platform", neutral, true);
  state = disclose(state, "Platform", neutral);
  return state;
};

describe("the roster: conflict checks, disclosures and selection", () => {
  // spec/roster.md, "Story: Choose the neutral for a dispute"
  it("holds a dev roster of fictional licensed attorneys and retired judges, each profile recording licence and jurisdiction", () => {
    expect(DEV_ROSTER.map((profile) => profile.id)).toEqual([1, 2, 3]);
    expect(DEV_ROSTER.map((profile) => profile.kind)).toEqual(["Licensed attorney", "Retired judge", "Licensed attorney"]);
    for (const profile of DEV_ROSTER) {
      expect(profile.name).toContain("(fictional dev neutral)");
      expect(profile.licence).toContain("Fictional dev licence");
      expect(profile.jurisdiction).toContain("dev roster only");
      expect(profile.disclosures).toContain("Fictional dev disclosure");
      expect(profile.devReviewerEmail).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    }
    expect(profileById(99)).toBeUndefined();
  });

  // spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"
  it("runs the conflict check deterministically against both parties' names, companies and related entities, normalised", () => {
    expect(normalizeEntityName("Northgate Components Inc")).toBe("northgate components");
    expect(normalizeEntityName("  Silverlake   Freight LLC ")).toBe("silverlake freight");
    expect(normalizeEntityName("Example Respondent Ltd")).toBe("example respondent");

    const profile = profileById(2);
    if (profile === undefined) throw new Error("dev roster");
    const clean = runConflictCheck(profile, ["Alpha Widgets", "Example Respondent Ltd"]);
    expect(clean.passed).toBe(true);
    expect(clean.matchedAgainst).toBeNull();

    // the respondent's company matches a listed affiliation, suffix and case aside
    const respondentHit = runConflictCheck(profile, ["Alpha Widgets", "NORTHGATE COMPONENTS"]);
    expect(respondentHit.passed).toBe(false);
    expect(respondentHit.matchedAgainst).toBe("NORTHGATE COMPONENTS");
    expect(respondentHit.checkedAgainst).toEqual(["Alpha Widgets", "NORTHGATE COMPONENTS"]);

    // a claimant related entity matches even where the claimant's own name does not
    const entityHit = runConflictCheck(profile, ["Alpha Widgets", "Northgate Components Europe", "Example Respondent Ltd"]);
    expect(entityHit.passed).toBe(false);
    expect(entityHit.matchedAgainst).toBe("Northgate Components Europe");
  });

  // spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"
  it("builds the checked-against list from the filing's party, company and related-entity fields", () => {
    const checkedAgainst = checkedAgainstFor({
      claimantName: "Ada Example",
      claimantCompany: "Alpha Widgets",
      respondentName: "Example Respondent Ltd",
      respondentCompany: "Beta Respondent Co",
      relatedEntities: ["Alpha Widgets Europe", "Beta Subsidiary"],
      claimantEmail: "ada@example.test",
      respondentEmail: "respondent@example.test",
    });
    expect(checkedAgainst).toEqual([
      "Ada Example",
      "Alpha Widgets",
      "Example Respondent Ltd",
      "Beta Respondent Co",
      "Alpha Widgets Europe",
      "Beta Subsidiary",
      "ada@example.test",
      "respondent@example.test",
    ]);
  });

  // spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"; spec/roster.md, "A neutral is assigned only after a passed conflict check and disclosures shown to both parties"
  it("refuses assignment of every ineligible neutral: unchecked profile, failed conflict check, or disclosures not shown to both", () => {
    // conflict passed and disclosures shown, but the profile was never checked
    let noProfile = checkConflicts(selectionInitial, "Platform", 1, true);
    expect(canDisclose(noProfile, "Platform", 1)).toBe(true);
    noProfile = disclose(noProfile, "Platform", 1);
    expect(eligible(noProfile, 1)).toBe(false);
    expect(canChoose(noProfile, "Claimant", 1)).toBe(false);
    expect(canAssignByPlatform(noProfile, "Platform", 1)).toBe(false);
    const profileChecked = checkProfile(noProfile, "Operator", 1);
    expect(eligible(profileChecked, 1)).toBe(true);

    // profile checked and disclosures attempted, but the conflict check failed
    let failed = checkProfile(selectionInitial, "Operator", 2);
    failed = checkConflicts(failed, "Platform", 2, false);
    expect(failed.conflictChecked).toContain(2);
    expect(failed.conflictCleared).not.toContain(2);
    expect(canDisclose(failed, "Platform", 2)).toBe(false);
    expect(eligible(failed, 2)).toBe(false);
    expect(canChoose(failed, "Respondent", 2)).toBe(false);
    expect(canAssignByPlatform(failed, "Platform", 2)).toBe(false);

    // profile checked and conflict passed, but disclosures were never shown
    let undisclosed = checkProfile(selectionInitial, "Operator", 3);
    undisclosed = checkConflicts(undisclosed, "Platform", 3, true);
    expect(eligible(undisclosed, 3)).toBe(false);
    expect(canChoose(undisclosed, "Claimant", 3)).toBe(false);
    expect(canAssignByPlatform(undisclosed, "Platform", 3)).toBe(false);
    expect(firstEligibleNeutral(undisclosed)).toBe(-1);
  });

  // spec/roster.md, "Joint choice, strikes and platform assignment each end with exactly one assigned neutral"
  it("ends a joint choice with exactly one assigned neutral, and one party's choice alone assigns nobody", () => {
    let state = eligibleSelection(1);
    state = choose(state, "Claimant", 1);
    expect(state.chosen).toBe(-1);
    expect(state.how).toBe("NotYet");
    state = choose(state, "Respondent", 1);
    expect(state.chosen).toBe(1);
    expect(state.how).toBe("Jointly");
    // through the shell's party view (src/roster.ts), both parties see the same one assignment
    for (const party of ["Claimant", "Respondent"] as const) {
      const view = partyRosterView(state, emptyRosterRecord, party);
      expect(view.assigned?.id).toBe(1);
      expect(view.assigned?.how).toBe("Jointly");
      expect(view.selection.chosen).toBe(1);
    }
    // after assignment the choice never changes
    expect(canChoose(state, "Claimant", 2)).toBe(false);
    expect(selectionStep(state, { type: "choose", neutral: 2 }, "Claimant")).toEqual(state);
    expect(canAssignByPlatform(state, "Platform", 1)).toBe(false);
  });

  // spec/roster.md, "Joint choice, strikes and platform assignment each end with exactly one assigned neutral"
  it("ends strikes with exactly one assigned neutral neither party struck, and one party's strikes alone assign nobody", () => {
    let state = selectionInitial;
    for (const neutral of [1, 2, 3]) state = eligibleSelectionOn(state, neutral);
    expect(canStrike(state, "Claimant", 2)).toBe(true);
    state = strike(state, "Claimant", 2);
    state = finishStrikes(state, "Claimant");
    // only one party has finished: no assignment after strikes yet, and platform assignment is closed once strikes began
    expect(canAssignAfterStrikes(state, "Platform", 1)).toBe(false);
    expect(canAssignByPlatform(state, "Platform", 1)).toBe(false);
    state = strike(state, "Respondent", 3);
    state = finishStrikes(state, "Respondent");
    // a struck neutral is never assigned, even though eligible
    expect(canAssignAfterStrikes(state, "Platform", 2)).toBe(false);
    expect(canAssignAfterStrikes(state, "Platform", 3)).toBe(false);
    expect(canAssignAfterStrikes(state, "Platform", 1)).toBe(true);
    state = assignAfterStrikes(state, "Platform", 1);
    expect(state.chosen).toBe(1);
    expect(state.how).toBe("AfterStrikes");
    expect(state.struck).not.toContain(state.chosen);
    // through the shell's party view (src/roster.ts), both parties see the one unstruck assignment
    for (const party of ["Claimant", "Respondent"] as const) {
      const view = partyRosterView(state, emptyRosterRecord, party);
      expect(view.assigned?.id).toBe(1);
      expect(view.assigned?.how).toBe("AfterStrikes");
      expect(view.neutrals.find((neutral) => neutral.id === 2)?.struck).toBe(true);
      expect(view.neutrals.find((neutral) => neutral.id === 3)?.struck).toBe(true);
      expect(view.neutrals.find((neutral) => neutral.id === 1)?.struck).toBe(false);
    }
  });

  // spec/roster.md, "Joint choice, strikes and platform assignment each end with exactly one assigned neutral"
  it("ends platform assignment with the first eligible neutral, exactly one, and never after strikes began", () => {
    let state = eligibleSelectionOn(selectionInitial, 2);
    state = eligibleSelectionOn(state, 3);
    expect(firstEligibleNeutral(state)).toBe(2);
    state = assignByPlatform(state, "Platform", 2);
    expect(state.chosen).toBe(2);
    expect(state.how).toBe("ByPlatform");
    expect(canAssignByPlatform(state, "Platform", 3)).toBe(false);

    const struckFirst = strike(eligibleSelection(1), "Claimant", 3);
    expect(canAssignByPlatform(struckFirst, "Platform", 1)).toBe(false);
  });

  // spec/roster.md, "A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties"
  it("shows a party only pass/fail and disclosures they were shown, while the operator view holds the logged checked-against list", () => {
    let state = checkProfile(selectionInitial, "Operator", 1);
    state = checkConflicts(state, "Platform", 1, true);
    state = checkProfile(state, "Operator", 2);
    state = checkConflicts(state, "Platform", 2, false);
    const record = {
      shown: { "1": { Claimant: true } },
      conflictLog: [
        { neutral: 1, passed: true, checkedAgainst: ["Alpha Widgets", "Example Respondent Ltd"], matchedAgainst: null },
        { neutral: 2, passed: false, checkedAgainst: ["Northgate Components"], matchedAgainst: "Northgate Components" },
      ],
      history: [{ action: "checkConflicts", by: "Platform", neutral: 1 }],
    };
    const partyView = partyRosterView(state, record, "Claimant");
    const first = partyView.neutrals.find((neutral) => neutral.id === 1);
    const second = partyView.neutrals.find((neutral) => neutral.id === 2);
    expect(first?.conflict).toBe("passed");
    expect(first?.disclosuresShownToYou).toBe(true);
    expect(first?.disclosuresShownToBoth).toBe(false);
    expect(first?.disclosureText).toContain("Mara Ellison");
    expect(second?.conflict).toBe("failed");
    expect(second?.disclosureText).toBeNull();
    const raw = JSON.stringify(partyView);
    expect(raw).not.toContain("Northgate Components");
    expect(raw).not.toContain("Ellison Vane");
    expect(raw).not.toContain("checkedAgainst");
    expect(raw).not.toContain("devReviewerEmail");

    const operatorView = operatorRosterView(state, record);
    expect(operatorView.conflictLog).toEqual(record.conflictLog);
    expect(operatorView.conflictLog[0]?.checkedAgainst).toEqual(["Alpha Widgets", "Example Respondent Ltd"]);
    expect(operatorView.profiles.find((profile) => profile.id === 1)?.profileChecked).toBe(true);
    expect(partyRosterView(selectionInitial, emptyRosterRecord, "Respondent").assigned).toBeNull();
  });
});

function eligibleSelectionOn(state: Selection, neutral: number): Selection {
  let next = checkProfile(state, "Operator", neutral);
  next = checkConflicts(next, "Platform", neutral, true);
  next = disclose(next, "Platform", neutral);
  return next;
}
