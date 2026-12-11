# The Platform Rules rulebook

The Platform Rules are published with version numbers (design doc §9).
A dispute pins the version in force on the day it is filed, and
[the dispute](./dispute.md) never changes that pin. The Rules text itself
is content a lawyer edits (ticket 26); here each version is known by the
hash of its text.

## Story: Publish the Platform Rules

> As a party, I want the Rules my dispute runs under to be fixed and
> readable for good, so that nobody can change the procedure under me.

### Rules versions are numbered from 1 in the order they are published

```quint
import submissions.* from "./submissions"
type RulesVersion = { number: int, textHash: int }
type Rulebook = { versions: List[RulesVersion] }
pure val initial: Rulebook = { versions: List() }
pure def inForce(r: Rulebook): int = r.versions.length()
pure def canPublish(r: Rulebook, by: Actor, textHash: int): bool = by == Operator
pure def publish(r: Rulebook, by: Actor, textHash: int): Rulebook =
  { versions: r.versions.append({ number: r.versions.length() + 1, textHash: textHash }) }
pure def alwaysNumberedInOrder(r: Rulebook): bool =
  r.versions.length() == 0 or r.versions.nthOr(r.versions.length() - 1, { number: 0, textHash: 0 }).number == r.versions.length()
pure def sometimesTwoVersions(r: Rulebook): bool = r.versions.length() >= 2
```

### A published Rules version never changes, and earlier versions stay readable

Publishing only appends: every version already published is still there,
unchanged, afterwards.

```quint
pure def appendedOne(before: List[RulesVersion], after: List[RulesVersion]): bool =
  after.length() == before.length() + 1 and after.removeAt(before.length()) == before
pure def stepPublishedVersionsNeverChange(before: Rulebook, after: Rulebook): bool =
  after.versions == before.versions or appendedOne(before.versions, after.versions)
```
