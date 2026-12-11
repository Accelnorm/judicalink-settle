# Fees

A flat fee per party by tier of the amount in dispute, paid up front (design
doc §10). The platform has no stake in the number: the fee is set from the
amount, the mode and the clause's allocation, before any proposal exists,
and [the dispute](./dispute.md) fixes it at filing. These figures are
starting points to be tested in the research calls (ticket 29).

## Story: Pay a flat fee up front

> As a party, I want to know the fee before anything runs, and to know it
> can't depend on how the dispute comes out, so that the platform has no
> reason to favour either side.

### The fee tier is set by the amount in dispute

```quint
type FeeTier = Under10k | From10k | From50k | From250k | From1m | Over5m
pure def feeTier(amount: int): FeeTier =
  if (amount < 10000) Under10k
  else if (amount < 50000) From10k
  else if (amount < 250000) From50k
  else if (amount < 1000000) From250k
  else if (amount <= 5000000) From1m
  else Over5m
pure val QUOTED = -1
pure def tierFee(t: FeeTier): int = match t {
  | Under10k => 49 | From10k => 149 | From50k => 500 | From250k => 1500 | From1m => 4000 | Over5m => QUOTED }
```

### The small-claims fee is 3% with a $29 minimum when that is below $49

Design doc §15, item 4, assumed in ticket 06: it applies automatically.

```quint
pure def smallClaimFee(amount: int): int =
  val pct = amount * 3 / 100
  if (pct >= 49) 49 else if (pct < 29) 29 else pct
pure def lawSmallClaimFeeStaysBetween29And49(amount: int): bool =
  amount < 10000 implies (29 <= smallClaimFee(amount) and smallClaimFee(amount) <= 49)
```

### Mode D adds a fixed arbitrator fee for each tier

About $500 per party at the lowest tier (design doc §10). The higher
tiers are an assumption to be tested with ticket 29.

```quint
pure def arbitratorFee(t: FeeTier): int = match t {
  | Under10k => 500 | From10k => 500 | From50k => 1000 | From250k => 2000 | From1m => 4000 | Over5m => QUOTED }
pure def perPartyFee(amount: int, modeD: bool): int =
  val t = feeTier(amount)
  val base = if (t == Under10k) smallClaimFee(amount) else tierFee(t)
  if (t == Over5m) QUOTED else if (modeD) base + arbitratorFee(t) else base
```

### The fee depends only on the amount in dispute, the mode and the allocation

Above $10k the fee is flat within each tier. Below $10k the small-claims
fee follows the amount. Nothing else goes in: no proposal, no outcome.

```quint
pure def lawFlatWithinATier(a: int, b: int, modeD: bool): bool =
  (a >= 10000 and b >= 10000 and feeTier(a) == feeTier(b)) implies perPartyFee(a, modeD) == perPartyFee(b, modeD)
```

### The clause allocates the fee, 50/50 by default, and the shares add up to the total

```quint
pure val DEFAULT_CLAIMANT_PERCENT = 50
pure def claimantShare(perParty: int, claimantPercent: int): int = (2 * perParty) * claimantPercent / 100
pure def respondentShare(perParty: int, claimantPercent: int): int = 2 * perParty - claimantShare(perParty, claimantPercent)
pure def lawSharesAddUp(perParty: int, claimantPercent: int): bool =
  claimantShare(perParty, claimantPercent) + respondentShare(perParty, claimantPercent) == 2 * perParty
pure def lawDefaultSplitIsEven(perParty: int): bool =
  perParty >= 0 implies claimantShare(perParty, DEFAULT_CLAIMANT_PERCENT) == perParty
```
