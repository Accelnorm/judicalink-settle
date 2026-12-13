# Models: symmetric advocates, one model per dispute, the cross-check

The platform runs one advocate per side and a separate neutral step (design
doc §6). Both advocates are built the same way, with the parties swapped,
and every run in a dispute uses the same model and settings. What a model
writes (an advocate's case, a merits number, deal terms) is its judgement:
these rules cover what goes in and what follows, never the quality of what
comes out. A model's output reaches the dispute as the input of an event
(the merits number in `draft`), so the spec never models how it was made.

This spec is a library used by [the dispute](./dispute.md). Which providers
may run at all is in [providers](./providers.md).

## Story: Both sides get the same advocate

> As either party, I want my advocate built exactly as the other side's is,
> so that the platform can show it favoured nobody.

### Both advocates' inputs come from one builder with the parties swapped

The prompt text is built in code from this input record, through the
generated module, so the record is the whole of what differs between the
two advocates. Swapping every document's owner and building the other
side's input gives exactly this side's input with the parties swapped.

```quint
import submissions.* from "./submissions"
pure def swapOwner(x: Doc): Doc = { ...x, owner: otherParty(x.owner) }
pure def swapDocs(docs: List[Doc]): List[Doc] = docs.listMap(x => swapOwner(x))
pure def swapInput(i: AdvocateInput): AdvocateInput =
  { side: otherParty(i.side), purpose: i.purpose, record: swapDocs(i.record), confidential: swapDocs(i.confidential) }
pure def lawAdvocatesAreSymmetric(docs: List[Doc], side: Actor, purpose: Purpose): bool =
  isParty(side) implies
    advocateInput(swapDocs(docs), otherParty(side), purpose) == swapInput(advocateInput(docs, side, purpose))
```

## Story: One model per dispute

> As either party, I want both advocates and the neutral step to run on the
> same model with the same settings, so that the choice of model cannot tilt
> the result.

### Both advocates and the neutral step use the same model and settings

Claude is the default. Gemini is the alternative the parties may choose
together, or the clause may name. Each provider has one recorded model
version; the dispute's audit log carries the provider and that version for
every run, so a run's model is never reconstructed after the fact.

```quint
type Provider = Claude | Gemini
type ModelPick = DefaultModel | Pick({ provider: Provider })
type RunPlan = { claimantAdvocate: Provider, respondentAdvocate: Provider, neutralStep: Provider }
pure def runPlan(p: Provider): RunPlan = { claimantAdvocate: p, respondentAdvocate: p, neutralStep: p }
pure def providerOf(m: ModelPick): Provider = match m { | DefaultModel => Claude | Pick(r) => r.provider }
pure def modelVersion(p: Provider): str = if (p == Claude) "claude-opus-5-5" else "gemini-2.5-pro"
pure def lawOneModelPerRun(p: Provider): bool =
  val r = runPlan(p)
  r.claimantAdvocate == p and r.respondentAdvocate == p and r.neutralStep == p
```

## Story: A second model checks large disputes

> As a party to a dispute over $1M, I want the option of a second model's
> merits number, so that a large gap between models reaches a person before
> anyone relies on the proposal.

### The cross-check runs only above $1M, when a party or the clause turned it on

The second model is the other provider: when the dispute's model is
Claude the cross-check runs on Gemini, and the other way round. Its run
is symmetric within itself exactly as a first run is: both advocates and
the neutral step use that provider, through the one builder with the
parties swapped. Whether either provider may run at all on a real
dispute is [the providers switch](./providers.md); the shell refuses a
cross-check run whose second provider is switched off for real disputes
instead of sending it the record. The second run's inputs are built by
the same tier-1-only builders as the first run's, so no tier 2 or tier 3
material reaches either model.

```quint
pure val CROSS_CHECK_FLOOR = 1000000
pure def crossCheckApplies(amount: int, requested: bool): bool = amount > CROSS_CHECK_FLOOR and requested
pure def otherProvider(p: Provider): Provider = if (p == Claude) Gemini else Claude
pure def crossCheckPlan(p: Provider): RunPlan = runPlan(otherProvider(p))
pure def lawOtherProviderDiffers(p: Provider): bool = otherProvider(p) != p
pure def lawCrossCheckPlanIsSymmetric(p: Provider): bool =
  val r = crossCheckPlan(p)
  r.claimantAdvocate == otherProvider(p) and r.respondentAdvocate == otherProvider(p) and r.neutralStep == otherProvider(p)
```

### A gap above X% between the two merits numbers escalates to the reviewer

X is 10% (design doc §15, item 1, assumed in ticket 16), held as a
setting. The gap is measured against the larger number. The first
model's merits number arrives in `draft` as `merits` and the second
model's as `second`; the shell keeps the second number beside the first
for the human reviewer only, and the one proposal both parties receive
states whether the cross-check ran and whether it escalated, but carries
no second number.

```quint
pure val CROSS_CHECK_PERCENT = 10
pure def gapEscalates(first: int, second: int): bool =
  val gap = if (first > second) first - second else second - first
  val larger = if (first > second) first else second
  gap * 100 > CROSS_CHECK_PERCENT * larger
pure def lawEqualNumbersNeverEscalate(n: int): bool = n >= 0 implies not(gapEscalates(n, n))
pure def lawEscalationIgnoresOrder(first: int, second: int): bool = gapEscalates(first, second) == gapEscalates(second, first)
```
