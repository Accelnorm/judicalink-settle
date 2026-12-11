# The model clause and the Platform Rules

Contracts adopt the process through one short clause with options to tick
(design doc §9): Mode B or Mode D, the cost penalty on or off, who pays the
fee, and optionally the model and whether human review is required. The
details live in versioned Platform Rules that the clause incorporates by
reference, and a dispute uses the Rules in force on the day it is filed
([the rulebook](./rulebook.md)). The clause's legal wording is content a
lawyer edits (ticket 26), not a rule. [The dispute](./dispute.md) takes its
settings from here.

## Story: Tick the options of a clause

> As someone drafting a contract, I want to tick a few options and copy a
> clause, so that AI settlement becomes the required first step in my
> disputes.

### A clause sets the mode, the cost penalty, the fee allocation, the model and review

Without a clause (a dispute by invitation), the defaults apply: Mode B,
no cost penalty, a 50/50 fee, the default model, review as the amount
requires, and no cross-check.

```quint
import models.* from "./models"
type Mode = ModeB | ModeD
type ReviewSetting = ReviewAsRequired | ReviewAlways | ReviewOff
type ClauseTerms = { mode: Mode, costPenalty: bool, claimantPercent: int, model: ModelPick, review: ReviewSetting, crossCheck: bool }
pure val defaultTerms: ClauseTerms =
  { mode: ModeB, costPenalty: false, claimantPercent: 50, model: DefaultModel, review: ReviewAsRequired, crossCheck: false }
pure def validClauseTerms(t: ClauseTerms): bool = 0 <= t.claimantPercent and t.claimantPercent <= 100
```
