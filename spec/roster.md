# The roster: choosing a neutral

The platform contracts its own roster of licensed attorneys and retired
judges (design doc §8). Before a neutral is assigned to a dispute, an
operator has checked their profile, they pass a conflict check against
both parties and their related entities, and their disclosures are shown to
both parties. The parties may choose a neutral together or each strike
names; otherwise the platform assigns one. This machine is the selection
for one dispute; [the dispute](./dispute.md) records the neutral it ends
with.

## Story: Choose the neutral for a dispute

> As a party, I want the neutral to be someone with no conflict, whose
> disclosures I have read, and whom I chose, did not strike, or at least
> could have struck, so that I can trust the person who reviews or decides.

### A neutral is eligible after a profile check, a passed conflict check and disclosures shown to both parties

The conflict check's result is logged either way, in the dispute's audit
log, together with the disclosures being shown to both parties and the
assignment itself.

```quint
import submissions.* from "./submissions"
type HowChosen = NotYet | Jointly | AfterStrikes | ByPlatform
type Selection = {
  profileChecked: Set[int], conflictChecked: Set[int], conflictCleared: Set[int], disclosed: Set[int],
  claimantChoice: int, respondentChoice: int,
  struck: Set[int], strikesDone: Set[Actor],
  chosen: int, how: HowChosen
}
pure val initial: Selection = {
  profileChecked: Set(), conflictChecked: Set(), conflictCleared: Set(), disclosed: Set(),
  claimantChoice: -1, respondentChoice: -1, struck: Set(), strikesDone: Set(), chosen: -1, how: NotYet
}
pure val neutralValues = Set(1, 2, 3)
pure def eligible(s: Selection, neutral: int): bool =
  s.profileChecked.contains(neutral) and s.conflictCleared.contains(neutral) and s.disclosed.contains(neutral)
pure def open(s: Selection): bool = s.how == NotYet
pure def canCheckProfile(s: Selection, by: Actor, neutral: int): bool = by == Operator and neutral > 0
pure def checkProfile(s: Selection, by: Actor, neutral: int): Selection = { ...s, profileChecked: s.profileChecked.union(Set(neutral)) }
pure def canCheckConflicts(s: Selection, by: Actor, neutral: int): bool = by == Platform and neutral > 0 and open(s)
pure def checkConflicts(s: Selection, by: Actor, neutral: int, passed: bool): Selection =
  { ...s, conflictChecked: s.conflictChecked.union(Set(neutral)),
          conflictCleared: if (passed) s.conflictCleared.union(Set(neutral)) else s.conflictCleared.exclude(Set(neutral)) }
pure def canDisclose(s: Selection, by: Actor, neutral: int): bool = by == Platform and s.conflictCleared.contains(neutral) and open(s)
pure def disclose(s: Selection, by: Actor, neutral: int): Selection = { ...s, disclosed: s.disclosed.union(Set(neutral)) }
```

### A neutral is assigned only after a passed conflict check and disclosures shown to both parties

A struck neutral is never assigned.

```quint
pure def alwaysAssignedIsEligible(s: Selection): bool = s.chosen >= 0 implies eligible(s, s.chosen)
pure def alwaysStruckNeverAssigned(s: Selection): bool = s.chosen >= 0 implies not(s.struck.contains(s.chosen))
```

### Joint choice, strikes and platform assignment each end with exactly one assigned neutral

A joint choice is made when both parties pick the same eligible neutral.
Strikes end once both parties have struck, and the platform then assigns
someone neither struck. Without either, the platform assigns. After that
the assignment never changes.

```quint
pure def canChoose(s: Selection, by: Actor, neutral: int): bool = isParty(by) and open(s) and eligible(s, neutral) and not(s.struck.contains(neutral))
pure def choose(s: Selection, by: Actor, neutral: int): Selection =
  val c = if (by == Claimant) neutral else s.claimantChoice
  val r = if (by == Respondent) neutral else s.respondentChoice
  if (c == r and c >= 0) { ...s, claimantChoice: c, respondentChoice: r, chosen: c, how: Jointly }
  else { ...s, claimantChoice: c, respondentChoice: r }
pure def canStrike(s: Selection, by: Actor, neutral: int): bool = isParty(by) and open(s) and not(s.strikesDone.contains(by)) and neutral > 0
pure def strike(s: Selection, by: Actor, neutral: int): Selection = { ...s, struck: s.struck.union(Set(neutral)) }
pure def canFinishStrikes(s: Selection, by: Actor): bool = isParty(by) and open(s)
pure def finishStrikes(s: Selection, by: Actor): Selection = { ...s, strikesDone: s.strikesDone.union(Set(by)) }
pure def canAssignAfterStrikes(s: Selection, by: Actor, neutral: int): bool =
  by == Platform and neutral > 0 and open(s) and bothParties(s.strikesDone) and eligible(s, neutral) and not(s.struck.contains(neutral))
pure def assignAfterStrikes(s: Selection, by: Actor, neutral: int): Selection = { ...s, chosen: neutral, how: AfterStrikes }
pure def canAssignByPlatform(s: Selection, by: Actor, neutral: int): bool =
  by == Platform and neutral > 0 and open(s) and s.strikesDone.size() == 0 and s.struck.size() == 0 and eligible(s, neutral)
pure def assignByPlatform(s: Selection, by: Actor, neutral: int): Selection = { ...s, chosen: neutral, how: ByPlatform }
pure def alwaysAssignedIffPathChosen(s: Selection): bool = (s.chosen >= 0) iff (s.how != NotYet)
pure def stepAssignmentNeverChanges(before: Selection, after: Selection): bool =
  before.chosen >= 0 implies (after.chosen == before.chosen and after.how == before.how)
pure def sometimesChosenJointly(s: Selection): bool = s.how == Jointly
pure def sometimesAssignedAfterStrikes(s: Selection): bool = s.how == AfterStrikes
pure def sometimesAssignedByPlatform(s: Selection): bool = s.how == ByPlatform
```
