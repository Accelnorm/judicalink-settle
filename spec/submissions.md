# Submissions and who sees what

Each party submits material in three tiers (design doc §7). Tier 1, the
shared record, is seen by everyone in the dispute. Tier 2 is confidential to
the neutral: the party itself, its own advocate, the neutral step and the
reviewer see it, and the other side never does. Tier 3, the private limit, is
seen by no model and no person; code compares each proposal with the two
limits only to tell both parties whether it falls within both.

This spec is a library: the dispute in [the dispute spec](./dispute.md) holds
the documents and limits, and these definitions say where each one may go.
The proofs cover where inputs are sent, not what a model writes: a model can
still echo confidential text, so a leak check runs before delivery, and that
check is a test, not a rule (ticket 09).

## Story: Submit material in three tiers

> As a party, I want to put evidence on the shared record, tell the neutral
> what I really need in confidence, and give my bottom line to code alone,
> so that I can be candid without the other side learning what I hold back.

### Everyone in a dispute is a party, the neutral, the platform or the operator

The neutral is the roster attorney or retired judge assigned to the dispute:
the reviewer in Mode B, the arbitrator in Mode D. The platform is the
service itself (clock, notices, AI runs). The operator is the company's own
staff, acting on settings such as switching a provider on.

```quint
type Actor = Claimant | Respondent | Neutral | Platform | Operator
pure def isParty(a: Actor): bool = a == Claimant or a == Respondent
pure def bothParties(s: Set[Actor]): bool = s.contains(Claimant) and s.contains(Respondent)
pure def otherParty(a: Actor): Actor = if (a == Claimant) Respondent else if (a == Respondent) Claimant else a
```

### A document is on the shared record or confidential to the neutral

```quint
type Tier = Shared | Confidential
type Doc = { id: int, owner: Actor, tier: Tier }
pure def isShared(x: Doc): bool = x.tier == Shared
pure def sharedRecord(docs: List[Doc]): List[Doc] = docs.select(x => x.tier == Shared)
pure def confidentialOf(docs: List[Doc], side: Actor): List[Doc] = docs.select(x => x.tier == Confidential and x.owner == side)
pure val docsValues = Set(
  List(),
  List({ id: 1, owner: Claimant, tier: Shared }),
  List({ id: 1, owner: Claimant, tier: Shared }, { id: 2, owner: Claimant, tier: Confidential }),
  List({ id: 1, owner: Respondent, tier: Shared }, { id: 2, owner: Claimant, tier: Confidential }, { id: 3, owner: Respondent, tier: Confidential }),
  List({ id: 2, owner: Respondent, tier: Confidential }, { id: 1, owner: Claimant, tier: Shared }, { id: 3, owner: Respondent, tier: Shared })
)
```

### A party sees the shared record and its own confidential material, never the other side's

The reviewer sees everything in tiers 1 and 2. A party's view, and every
audit-log entry a party can read, is built by this one definition.

```quint
pure def visibleTo(x: Doc, viewer: Actor): bool = x.tier == Shared or x.owner == viewer or viewer == Neutral
pure def viewOf(docs: List[Doc], viewer: Actor): List[Doc] = docs.select(x => visibleTo(x, viewer))
pure def lawNoPartySeesTheOtherSidesConfidential(docs: List[Doc], viewer: Actor): bool =
  isParty(viewer) implies viewOf(docs, viewer).every(x => x.tier == Shared or x.owner == viewer)
```

### An advocate sees the shared record, plus its own party's confidential material only when arguing deal terms

When arguing the merits, an advocate sees tier 1 alone. It never sees the
other party's tier 2.

```quint
type Purpose = Merits | DealTerms
type AdvocateInput = { side: Actor, purpose: Purpose, record: List[Doc], confidential: List[Doc] }
pure def advocateInput(docs: List[Doc], side: Actor, purpose: Purpose): AdvocateInput =
  { side: side, purpose: purpose, record: sharedRecord(docs),
    confidential: if (purpose == DealTerms) confidentialOf(docs, side) else List() }
pure def lawAdvocateGetsOnlyItsOwnConfidential(docs: List[Doc], side: Actor, purpose: Purpose): bool =
  advocateInput(docs, side, purpose).confidential.every(x => x.owner == side and x.tier == Confidential)
pure def lawMeritsAdvocateGetsNoConfidential(docs: List[Doc], side: Actor): bool =
  advocateInput(docs, side, Merits).confidential == List()
```

### A party withdraws its own submission only while the record is still open

A party may withdraw its own tier 1 or tier 2 document or argument only
while submissions are open (the dispute is filed and not closed, the same
window as submitting; reaching the round deadline closes the dispute),
no round is drafting over the record, and no proposal version cites or
quotes the document. Only the owner may withdraw it. A private limit is
not a document and cannot be withdrawn this way; a person sets or changes
it. Answering another party's document as not found, so its existence
and tier are never confirmed, and recording a withdrawn entry in the
submission log, read under the same tier scoping as every other entry,
are outside-world behaviour of the shell, tested at the boundary; the
guard below decides only whether withdrawal is allowed.

```quint
type Withdrawal = { docs: List[Doc], id: int, by: Actor, open: bool, drafting: bool, citedOrQuoted: Set[int] }
pure def canWithdrawSubmission(w: Withdrawal): bool =
  w.open and not(w.drafting) and isParty(w.by) and not(w.citedOrQuoted.contains(w.id))
    and w.docs.some(x => x.id == w.id and x.owner == w.by)
pure def withdrawnDocs(w: Withdrawal): List[Doc] = w.docs.select(x => x.id != w.id)
pure def lawWithdrawnIdIsGone(w: Withdrawal): bool =
  canWithdrawSubmission(w) implies withdrawnDocs(w).every(x => x.id != w.id)
pure def lawNonOwnerNeverWithdraws(w: Withdrawal): bool =
  w.docs.every(x => x.id != w.id or x.owner != w.by) implies not(canWithdrawSubmission(w))
pure def lawCitedOrQuotedNeverWithdraws(w: Withdrawal): bool =
  w.citedOrQuoted.contains(w.id) implies not(canWithdrawSubmission(w))
pure def lawClosedOrDraftingNeverWithdraws(w: Withdrawal): bool =
  (not(w.open) or w.drafting) implies not(canWithdrawSubmission(w))
pure val wValues = Set(
  { docs: List(), id: 1, by: Claimant, open: true, drafting: false, citedOrQuoted: Set() },
  { docs: List({ id: 1, owner: Claimant, tier: Shared }), id: 1, by: Claimant, open: true, drafting: false, citedOrQuoted: Set() },
  { docs: List({ id: 1, owner: Claimant, tier: Shared }, { id: 2, owner: Respondent, tier: Confidential }), id: 2, by: Claimant, open: true, drafting: false, citedOrQuoted: Set() },
  { docs: List({ id: 1, owner: Claimant, tier: Shared }), id: 1, by: Claimant, open: false, drafting: false, citedOrQuoted: Set() },
  { docs: List({ id: 1, owner: Claimant, tier: Shared }), id: 1, by: Claimant, open: true, drafting: true, citedOrQuoted: Set() },
  { docs: List({ id: 1, owner: Claimant, tier: Shared }), id: 1, by: Claimant, open: true, drafting: false, citedOrQuoted: Set(1) }
)
```

## Story: The merits number rests on the shared record alone

> As either party, I want the merits number to come only from material I can
> see and check, so that the number cannot be moved by anything kept from me.

### The merits run takes only tier 1 and advocate output built from tier 1

The merits number comes from a separate run. Its inputs are the shared
record and the two advocates' merits cases, which were themselves built
from tier 1 alone.

```quint
type MeritsInput = { record: List[Doc], claimantCase: AdvocateInput, respondentCase: AdvocateInput }
pure def meritsInput(docs: List[Doc]): MeritsInput =
  { record: sharedRecord(docs),
    claimantCase: advocateInput(docs, Claimant, Merits),
    respondentCase: advocateInput(docs, Respondent, Merits) }
pure def lawMeritsRunSeesOnlyTier1(docs: List[Doc]): bool =
  val m = meritsInput(docs)
  m.record.every(x => isShared(x))
    and m.claimantCase.record.every(x => isShared(x))
    and m.respondentCase.record.every(x => isShared(x))
    and m.claimantCase.confidential == List()
    and m.respondentCase.confidential == List()
```

### Every piece of evidence the merits number cites is on the shared record

```quint
pure def citesOnlySharedRecord(docs: List[Doc], evidence: List[int]): bool =
  evidence.every(i => sharedRecord(docs).some(x => x.id == i))
```

## Story: Private limits

> As a party, I want to tell the platform the least I would accept, or the
> most I would pay, without any model or person seeing it, so that saying it
> costs me nothing, and so that both of us learn when a proposal is one we
> had each already said we would take.

### Setting a private limit needs the person's own session, never a token

The channel an act arrived by is a person's own web session
(`PersonSession`) or an API token (`ApiToken`); the type lives here so
the dispute spec, which imports this spec, reads binding guards on the
same channel. Setting or changing a private limit is refused by token
at this boundary: `canSetPrivateLimit` requires `PersonSession` and a
party.

```quint
type Channel = PersonSession | ApiToken
pure def canSetPrivateLimit(channel: Channel, by: Actor): bool = channel == PersonSession and isParty(by)
pure def lawTokenNeverSetsPrivateLimit(channel: Channel, by: Actor): bool =
  canSetPrivateLimit(channel, by) implies channel == PersonSession
pure def lawPersonMaySetPrivateLimit(by: Actor): bool =
  isParty(by) implies canSetPrivateLimit(PersonSession, by)
pure val channelValues = Set(PersonSession, ApiToken)
```

### A private limit is a secret

`vibestack check` refuses any spec in which a limit, or anything computed
from one, can reach a place whose type is not secret: a model input, a
party's view, a proposal or an audit-log entry. The only way out is the
signal below. Giving a limit is optional. A limit never moves the merits
number: the merits run takes no limit (the story above), so bluffing about
a limit gains nothing.

```quint
type SecretLimit = { given: bool, amount: int }
```

### Both parties learn only whether the proposal falls within both limits

With each proposal, both parties are told one thing: whether its merits
number is at least the claimant's floor and at most the respondent's
ceiling. The signal compares money only, not the deal terms. A party that
gave no limit has not accepted the number, so the answer is then "not
within both". The signal carries no amount: scaling the two limits and the
number by the same factor never changes it.

```quint
type Signal = WithinBothLimits | NotWithinBothLimits
pure def declassifyProposalSignal(claimantFloor: SecretLimit, respondentCeiling: SecretLimit, proposal: int): Signal =
  if (claimantFloor.given and respondentCeiling.given
      and proposal >= claimantFloor.amount and proposal <= respondentCeiling.amount)
    WithinBothLimits
  else NotWithinBothLimits
pure def lawSignalCarriesNoAmount(floor: int, ceiling: int, proposal: int, k: int): bool =
  k > 0 implies
    declassifyProposalSignal({ given: true, amount: floor }, { given: true, amount: ceiling }, proposal)
      == declassifyProposalSignal({ given: true, amount: floor * k }, { given: true, amount: ceiling * k }, proposal * k)
pure val floorLimitValues = Set({ given: false, amount: 0 }, { given: true, amount: 2 }, { given: true, amount: 5 })
pure val ceilingLimitValues = Set({ given: false, amount: 0 }, { given: true, amount: 2 }, { given: true, amount: 5 })
pure def lawNoLimitMeansNotWithin(floorLimit: SecretLimit, ceilingLimit: SecretLimit, proposal: int): bool =
  (not(floorLimit.given) or not(ceilingLimit.given)) implies declassifyProposalSignal(floorLimit, ceilingLimit, proposal) == NotWithinBothLimits
```
