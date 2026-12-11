# Citation checks

Every legal authority an advocate or the neutral step cites is checked
against a case-law database before anyone sees it (design doc §6, step 6).
CourtListener is the default checker. A citation that can't be verified is
removed or clearly flagged, and the reader sees which citations were
checked. Used by [the dispute](./dispute.md).

## Story: Check every citation before a proposal is shown

> As a reader of a proposal, I want every case it cites to be checked, and
> to see which ones were, so that I never rely on an authority that doesn't
> exist.

### The checker answers verified, not found or failed

The checker is outside the spec: what it answers for a citation is
opaque. A failure (a timeout, a rate limit) is its own answer, distinct
from not found.

```quint
type CheckResult = Verified | NotFound | CheckFailed
const checkCitation: (int) => CheckResult
```

### A citation is shown as established law only when the checker verified it

Every other citation is shown as unverified, or removed.

```quint
type Shown = Established | Unverified
pure def shownAs(r: CheckResult): Shown = if (r == Verified) Established else Unverified
pure def lawEstablishedOnlyWhenVerified(c: int): bool =
  shownAs(checkCitation(c)) == Established implies checkCitation(c) == Verified
```

### A checker failure is never a pass

A failure is surfaced and logged, and the citation is shown as unverified.

```quint
pure def mustBeLogged(r: CheckResult): bool = r == CheckFailed
pure def lawFailureIsNeverAPass(c: int): bool =
  checkCitation(c) == CheckFailed implies (shownAs(checkCitation(c)) == Unverified and mustBeLogged(checkCitation(c)))
```

### A proposal presents its citations as established only when every one was verified

```quint
pure def allEstablished(cites: Set[int]): bool = cites.forall(c => shownAs(checkCitation(c)) == Established)
pure def lawAllEstablishedMeansAllVerified(cites: Set[int]): bool =
  allEstablished(cites) implies cites.forall(c => checkCitation(c) == Verified)
```
