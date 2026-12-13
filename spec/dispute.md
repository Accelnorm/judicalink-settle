# The dispute

One dispute from filing to its end, held by one durable object (design doc
§14). In Mode B the platform proposes a settlement that binds only when
every party signs the same version; otherwise the dispute is released to
arbitration or court. In Mode D a named human arbitrator adopts an award.
A demo dispute runs the same pipeline and can never bind.

Time is a field advanced by the `clock` event, so deadlines are step and
`always` rules on that event rather than liveness rules, which are only
simulated. A model's output (the merits number, the evidence it cites, a
second model's number) arrives as the input of `draft`; the spec covers
what goes in and what follows, not the quality of what the model wrote.

## Story: File a dispute

> As a claimant, I want to file a dispute under the clause in my contract,
> or invite the other side to agree to the process, so that the dispute
> starts under fixed Rules and a known fee.

### A dispute starts as a blank draft

The senders are the machine's `by`: a party, the assigned neutral, the
platform's own jobs, or the operator. The sender comes from the sign-in, in
the one `*.auth.ts` module.

```quint
import submissions.* from "./submissions"
import models.* from "./models"
import fees.* from "./fees"
import clause.* from "./clause"
type Phase = Draft | Invited | Filed | Served | Open | Drafting | Proposed | Delivered | Settled | Released | Awarded
type DisputeKind = Safe | TermSheet | Msa | Saas | Services | Consumer | Employment | OtherKind
type Filing = {
  kind: DisputeKind, claimantInUs: bool, respondentInUs: bool, underClause: bool, terms: ClauseTerms,
  amount: int, emailVerified: bool, noticeAcknowledged: bool, rulesVersion: int,
  california: bool, californiaSafeguards: bool
}
type Proposal = {
  version: int, merits: int, evidence: List[int], plan: RunPlan, modelVersion: str,
  crossCheckRan: bool, escalated: bool, reviewedByPerson: bool, respondentAbsent: bool, demoStamp: bool
}
type Entry =
  | FiledEntry({ rulesVersion: int, fee: int })
  | AgreedEntry
  | PaidEntry({ party: Actor })
  | ServiceProofEntry({ day: int, method: str, recipient: str, servedAtMs: int, evidence: str })
  | JoinedEntry
  | WentAheadWithoutRespondent
  | ModelChosen({ provider: Provider, modelVersion: str })
  | ProposalEntry({ version: int, provider: Provider, modelVersion: str, evidence: List[int], respondentAbsent: bool })
  | ReviewEntry({ version: int, edited: bool })
  | SentBackEntry({ version: int })
  | DeliveredEntry({ version: int, reviewedByPerson: bool })
  | SignedEntry({ signer: Actor, version: int, authority: bool })
  | ExtendedEntry({ deadline: int })
  | FailureNoticeEntry({ party: Actor })
  | CompanyVerifiedEntry({ party: Actor, passed: bool })
  | VerificationDecidedEntry
  | DisclosureEntry
  | ConflictCheckedEntry({ neutral: int, passed: bool })
  | DisclosuresShownEntry({ neutral: int })
  | NeutralAssignedEntry({ neutral: int, how: str })
  | ClosedEntry({ phase: Phase, day: int })
type Effect = SendNotice | RequestPayment({ party: Actor })
type Dispute = {
  phase: Phase, demo: bool, kind: DisputeKind, usParties: bool, underClause: bool, terms: ClauseTerms,
  rulesVersion: int, amount: int, fee: int, paid: Set[Actor], noticeAcknowledged: Set[Actor],
  today: int, joinBy: int, serviceMethod: str, serviceRecipient: str, serviceServedAtMs: int, serviceEvidence: str,
  joined: bool, respondentAbsent: bool,
  modelAsks: Set[Actor], askedModel: Provider, model: Provider, crossCheckAsks: Set[Actor],
  round: int, current: Proposal, deadline: int, extensionAsks: Set[Actor], extensionTo: int,
  reviewOffAsks: Set[Actor], flagged: bool, sampled: bool, approved: bool, neutral: int,
  signatures: Set[Actor], verified: Set[Actor], verificationDecided: bool,
  california: bool, personalDecisionConfirmed: bool, outsideMaterialDisclosed: bool,
  closedOn: int, log: List[Entry]
}
type Outcome = { state: Dispute, out: List[Effect] }
pure val noProposal: Proposal = {
  version: 0, merits: 0, evidence: List(), plan: runPlan(Claude), modelVersion: modelVersion(Claude),
  crossCheckRan: false, escalated: false, reviewedByPerson: false, respondentAbsent: false, demoStamp: false
}
pure val initial: Dispute = {
  phase: Draft, demo: false, kind: OtherKind, usParties: false, underClause: false, terms: defaultTerms,
  rulesVersion: 0, amount: 0, fee: 0, paid: Set(), noticeAcknowledged: Set(),
  today: 0, joinBy: -1, serviceMethod: "", serviceRecipient: "", serviceServedAtMs: -1, serviceEvidence: "",
  joined: false, respondentAbsent: false,
  modelAsks: Set(), askedModel: Claude, model: Claude, crossCheckAsks: Set(),
  round: 0, current: noProposal, deadline: -1, extensionAsks: Set(), extensionTo: -1,
  reviewOffAsks: Set(), flagged: false, sampled: false, approved: false, neutral: -1,
  signatures: Set(), verified: Set(), verificationDecided: false,
  california: false, personalDecisionConfirmed: false, outsideMaterialDisclosed: false,
  closedOn: -1, log: List()
}
pure def isClosed(p: Phase): bool = p == Settled or p == Released or p == Awarded
pure def modeOf(d: Dispute): Mode = d.terms.mode
pure def appendedOne(before: List[Entry], after: List[Entry]): bool =
  after.length() == before.length() + 1 and after.removeAt(before.length()) == before
```

### A draft dispute is blank, and nothing runs before the dispute opens

Facts the other rules rely on: before filing, nothing has happened; before
the respondent joins or the dispute goes ahead without them, no round has
run and nobody has signed; time never runs below zero.

```quint
pure def isBeforeOpen(p: Phase): bool = p == Draft or p == Invited or p == Filed or p == Served
pure def alwaysADraftIsBlank(d: Dispute): bool =
  d.phase == Draft implies
    (not(d.demo) and d.terms == defaultTerms and d.model == Claude and d.modelAsks.size() == 0 and d.paid.size() == 0
      and d.serviceMethod == "" and d.serviceRecipient == "" and d.serviceServedAtMs < 0 and d.serviceEvidence == ""
      and not(d.joined) and not(d.respondentAbsent) and d.deadline < 0 and d.closedOn < 0 and d.crossCheckAsks.size() == 0)
pure def alwaysNothingRunsBeforeOpen(d: Dispute): bool =
  isBeforeOpen(d.phase) implies
    (d.round == 0 and d.current.version == 0 and not(d.current.crossCheckRan) and not(d.current.escalated)
      and d.signatures.size() == 0 and not(d.respondentAbsent) and not(d.joined) and d.deadline < 0)
pure def alwaysNoProposalBeforeARun(d: Dispute): bool = d.round == 0 implies (d.current.version == 0 and not(d.current.crossCheckRan))
pure def alwaysARunHasStartedOnceDrafting(d: Dispute): bool =
  (d.phase == Drafting or d.phase == Proposed or d.phase == Delivered or d.phase == Awarded or d.phase == Settled) implies d.round >= 1
pure def alwaysTimeIsNotNegative(d: Dispute): bool = d.today >= 0
```

### The audit log is append-only

Every event adds at most one entry and never changes or removes one.

```quint
pure def stepAuditLogIsAppendOnly(before: Dispute, after: Dispute): bool =
  after.log == before.log or appendedOne(before.log, after.log)
```

### Only eligible v1 dispute types between US parties can be filed

v1 covers term sheets and SAFEs, and B2B MSAs, SaaS and services
agreements. Every other type, and any party outside the US, is refused.

```quint
pure def isV1Kind(k: DisputeKind): bool = k == Safe or k == TermSheet or k == Msa or k == Saas or k == Services
pure def alwaysOnlyEligibleDisputes(d: Dispute): bool =
  (d.phase != Draft and not(d.demo)) implies (isV1Kind(d.kind) and d.usParties)
```

### Filing needs a verified email and an acknowledged notice

The notice is "This platform does not represent you or give you legal
advice." Acknowledging it, and the filing that follows, arrive by the
person's own web session, never by an API token.

```quint
pure val amountValues = Set(0, 1000, 9999, 10000, 50000, 250000, 1000001, 5000001)
pure def sampleFiling(kind: DisputeKind, underClause: bool, terms: ClauseTerms, amount: int, california: bool): Filing =
  { kind: kind, claimantInUs: true, respondentInUs: true, underClause: underClause, terms: terms,
    amount: amount, emailVerified: true, noticeAcknowledged: true, rulesVersion: 1,
    california: california, californiaSafeguards: california }
pure val modeDTerms: ClauseTerms = { ...defaultTerms, mode: ModeD }
pure val filingValues = Set(
  sampleFiling(Safe, true, defaultTerms, 1000, false),
  sampleFiling(Msa, true, defaultTerms, 60000, false),
  sampleFiling(Saas, false, defaultTerms, 5000, false),
  sampleFiling(Services, true, { ...defaultTerms, crossCheck: true, review: ReviewOff }, 2000000, false),
  sampleFiling(TermSheet, true, { ...defaultTerms, model: Pick({ provider: Gemini }), costPenalty: true }, 300000, false),
  sampleFiling(Msa, true, modeDTerms, 300000, false),
  sampleFiling(Safe, true, modeDTerms, 20000, true),
  sampleFiling(Services, true, defaultTerms, 6000000, false),
  { ...sampleFiling(Msa, true, defaultTerms, 1000, false), respondentInUs: false },
  sampleFiling(Consumer, true, defaultTerms, 1000, false),
  { ...sampleFiling(Safe, true, modeDTerms, 20000, true), californiaSafeguards: false }
)
pure def canFile(d: Dispute, by: Actor, filing: Filing, channel: Channel): bool =
  val f = filing
  channel == PersonSession and by == Claimant and d.phase == Draft and isV1Kind(f.kind) and f.claimantInUs and f.respondentInUs
    and f.emailVerified and f.noticeAcknowledged and f.rulesVersion >= 1 and f.amount >= 0
    and validClauseTerms(f.terms) and (f.underClause or f.terms == defaultTerms)
    and (not(f.california and f.terms.mode == ModeD) or f.californiaSafeguards)
pure def file(d: Dispute, by: Actor, filing: Filing, channel: Channel): Dispute =
  val f = filing
  val fee = perPartyFee(f.amount, f.terms.mode == ModeD)
  val model = providerOf(f.terms.model)
  { ...d, phase: if (f.underClause) Filed else Invited, kind: f.kind, usParties: true, underClause: f.underClause,
     terms: f.terms, rulesVersion: f.rulesVersion, amount: f.amount, fee: fee,
     noticeAcknowledged: Set(Claimant), model: model, askedModel: model, california: f.california,
     log: d.log.append(FiledEntry({ rulesVersion: f.rulesVersion, fee: fee })) }
pure def alwaysFiledWithAcknowledgedNotice(d: Dispute): bool =
  (d.phase != Draft and not(d.demo)) implies d.noticeAcknowledged.contains(Claimant)
pure def sometimesFiledUnderClause(d: Dispute): bool = d.phase == Filed and d.underClause
```

### A filing without a clause waits for the respondent's agreement

Nothing proceeds until the respondent records agreement, by their own
web session, never by an API token.

```quint
pure def canAgree(d: Dispute, by: Actor, channel: Channel): bool = channel == PersonSession and by == Respondent and d.phase == Invited
pure def agree(d: Dispute, by: Actor, channel: Channel): Dispute =
  { ...d, phase: Filed, noticeAcknowledged: d.noticeAcknowledged.union(Set(Respondent)), log: d.log.append(AgreedEntry) }
pure def stepInvitationWaitsForAgreement(before: Dispute, after: Dispute): bool =
  (before.phase == Invited and after.phase != Invited) implies ((after.phase == Filed and after.log.includes(AgreedEntry)) or isClosed(after.phase))
pure def sometimesAgreed(d: Dispute): bool = d.phase == Filed and not(d.underClause)
```

### The Platform Rules version pinned at filing never changes

```quint
pure def stepRulesVersionPinned(before: Dispute, after: Dispute): bool =
  before.phase != Draft implies after.rulesVersion == before.rulesVersion
```

### The fee is fixed at filing, so it can't depend on the outcome

It is set from the amount, the mode and the allocation before any proposal
exists. The one exception is a quoted fee (over $5M), which the operator
sets once, before anyone pays. The amount and the clause's settings are
fixed at filing too.

```quint
pure def stepFeeFixedAtFiling(before: Dispute, after: Dispute): bool =
  before.phase != Draft implies
    ((after.fee == before.fee or (before.fee == QUOTED and before.paid.size() == 0))
      and after.amount == before.amount and after.terms == before.terms)
```

### A dispute filed under a clause takes the clause's settings

Mode, cost penalty, fee allocation, model and review come from the clause
(ticket 21). Without a clause the defaults apply.

```quint
pure def alwaysNoClauseMeansDefaults(d: Dispute): bool =
  (d.phase != Draft and not(d.demo) and not(d.underClause)) implies d.terms == defaultTerms
```

## Story: Pay the fee up front

> As a claimant, I want to pay my share before anything runs, so that the
> fee is settled before anyone sees a number.

### No AI run starts on an unpaid real dispute

The claimant's share must be paid, and the respondent's too unless the
dispute went ahead without them. Paid means a positive amount actually
paid: a party whose allocated share is $0 (a 0% allocation, or a percentage
that rounds to $0 of a small fee) recording that $0 share is not a payment,
so at least one party must have paid a positive amount before any run —
where the claimant's share is $0 and the respondent is absent and has paid
nothing, nobody has paid and no run starts. A quoted fee (over $5M) is set
by the operator before anyone pays. Paying arrives by the person's own web
session, never by an API token.

```quint
pure def canSetQuote(d: Dispute, by: Actor, fee: int): bool =
  by == Operator and d.fee == QUOTED and fee > 0 and d.paid.size() == 0 and (d.phase == Filed or d.phase == Invited)
pure def setQuote(d: Dispute, by: Actor, fee: int): Dispute = { ...d, fee: fee }
pure def shareOf(d: Dispute, party: Actor): int =
  if (party == Claimant) claimantShare(d.fee, d.terms.claimantPercent)
  else respondentShare(d.fee, d.terms.claimantPercent)
pure def paidPositive(d: Dispute, party: Actor): bool =
  isParty(party) and d.paid.contains(party) and shareOf(d, party) > 0
pure def feesPaid(d: Dispute): bool =
  d.paid.contains(Claimant) and (d.paid.contains(Respondent) or d.respondentAbsent)
    and (paidPositive(d, Claimant) or paidPositive(d, Respondent))
pure def canPay(d: Dispute, by: Actor, channel: Channel): bool =
  channel == PersonSession and isParty(by) and not(d.demo) and d.fee != QUOTED and not(d.paid.contains(by)) and (d.phase == Filed or d.phase == Served)
pure def pay(d: Dispute, by: Actor, channel: Channel): Dispute = { ...d, paid: d.paid.union(Set(by)), log: d.log.append(PaidEntry({ party: by })) }
pure def alwaysRealRunsArePaid(d: Dispute): bool = (not(d.demo) and d.round > 0) implies feesPaid(d)
```

## Story: Serve the respondent and let them join

> As a respondent, I want proper notice of the dispute and of the deadline
> to join, and to join only once I have acknowledged that the platform
> doesn't represent me and paid my share.

### Proof of service is in the audit log before the joining deadline starts

Serving sends the notice, an effect with a receipt, by the method in the
contract's notice clause. The proof then goes into that same audit log: one
entry carrying the day the joining deadline starts from, the notice method,
the recipient served on, the timestamp of service and the delivery
evidence. An entry missing the method, recipient or evidence, or with a
timestamp before zero, is not proof, so `recordService` refuses it and no
deadline starts.

```quint
pure val JOIN_DAYS = 14
pure def canServe(d: Dispute, by: Actor): bool = by == Platform and d.phase == Filed and d.paid.contains(Claimant) and d.joinBy < 0
pure def serve(d: Dispute, by: Actor): Outcome =
  { state: d, out: List(SendNotice, RequestPayment({ party: Respondent })) }
pure val methodValues = Set("email", "courier")
pure val recipientValues = Set("respondent@example.test")
pure val servedAtMsValues = Set(0)
pure val deliveryEvidenceValues = Set("dev-localhost inbox entry dev-notice_witness (dev only)")
pure def canRecordService(d: Dispute, by: Actor, method: str, recipient: str, servedAtMs: int, deliveryEvidence: str): bool =
  by == Platform and d.phase == Filed and d.paid.contains(Claimant) and d.joinBy < 0
    and method != "" and recipient != "" and deliveryEvidence != "" and servedAtMs >= 0
pure def recordService(d: Dispute, by: Actor, method: str, recipient: str, servedAtMs: int, deliveryEvidence: str): Dispute =
  { ...d, phase: Served, joinBy: d.today + JOIN_DAYS,
    serviceMethod: method, serviceRecipient: recipient, serviceServedAtMs: servedAtMs, serviceEvidence: deliveryEvidence,
    log: d.log.append(ServiceProofEntry({ day: d.today, method: method, recipient: recipient, servedAtMs: servedAtMs, evidence: deliveryEvidence })) }
pure def alwaysJoinDeadlineFollowsProofOfService(d: Dispute): bool =
  d.joinBy >= 0 implies
    (d.serviceMethod != "" and d.serviceRecipient != "" and d.serviceEvidence != "" and d.serviceServedAtMs >= 0
      and d.log.includes(ServiceProofEntry({ day: d.joinBy - JOIN_DAYS, method: d.serviceMethod, recipient: d.serviceRecipient, servedAtMs: d.serviceServedAtMs, evidence: d.serviceEvidence })))
pure def sometimesServed(d: Dispute): bool = d.phase == Served
```

### The respondent joins only after acknowledging the notice and paying their share

Acknowledging the notice arrives by the respondent's own web session,
never by an API token.

```quint
pure def canAcknowledge(d: Dispute, by: Actor, channel: Channel): bool = channel == PersonSession and by == Respondent and (d.phase == Served or d.phase == Filed)
pure def acknowledge(d: Dispute, by: Actor, channel: Channel): Dispute = { ...d, noticeAcknowledged: d.noticeAcknowledged.union(Set(Respondent)) }
pure def canJoin(d: Dispute, by: Actor): bool =
  by == Respondent and (d.phase == Served or (d.phase == Filed and not(d.underClause)))
    and d.noticeAcknowledged.contains(Respondent) and d.paid.contains(Respondent) and d.paid.contains(Claimant)
pure def join(d: Dispute, by: Actor): Dispute = { ...d, phase: Open, joined: true, log: d.log.append(JoinedEntry) }
pure def alwaysJoinedRespondentAcknowledgedAndPaid(d: Dispute): bool =
  d.joined implies (d.noticeAcknowledged.contains(Respondent) and d.paid.contains(Respondent))
pure def sometimesJoined(d: Dispute): bool = d.joined
```

## Story: Go ahead without the respondent

> As a claimant whose contract has the clause, I want the dispute to go
> ahead when the respondent ignores proper notice, so that silence can't
> block the first step.

### Going ahead without the respondent needs a clause and proof of service on record

Only after the joining deadline has passed. A dispute by invitation has
no clause, so this path never applies to it. The guard itself checks the
record: the proof-of-service entry for this dispute's service is in the
audit log, not merely that the phase says Served. Going ahead also needs
a positive amount actually paid by someone: where the claimant's share
is $0 and the respondent has paid nothing positive, going ahead would
leave a dispute nobody paid for, so it is refused and the dispute stays
Served, with the respondent's ordinary joining path still open.

```quint
pure def canGoAheadWithout(d: Dispute, by: Actor): bool =
  by == Platform and d.phase == Served and d.underClause and not(d.joined) and d.joinBy >= 0 and d.today > d.joinBy
    and d.paid.contains(Claimant) and (paidPositive(d, Claimant) or paidPositive(d, Respondent))
    and d.log.includes(ServiceProofEntry({ day: d.joinBy - JOIN_DAYS, method: d.serviceMethod, recipient: d.serviceRecipient, servedAtMs: d.serviceServedAtMs, evidence: d.serviceEvidence }))
pure def goAheadWithout(d: Dispute, by: Actor): Dispute =
  { ...d, phase: Open, respondentAbsent: true, log: d.log.append(WentAheadWithoutRespondent) }
pure def alwaysAbsenceNeedsClauseAndService(d: Dispute): bool =
  d.respondentAbsent implies
    (d.underClause and d.joinBy >= 0
      and d.log.includes(ServiceProofEntry({ day: d.joinBy - JOIN_DAYS, method: d.serviceMethod, recipient: d.serviceRecipient, servedAtMs: d.serviceServedAtMs, evidence: d.serviceEvidence })))
pure def sometimesWentAheadWithout(d: Dispute): bool = d.respondentAbsent and d.round > 0
pure val eval_witness_sometimesWentAheadWithout = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("clock", Platform, 15), ("goAheadWithout", Platform), ("startRun", Platform))
```

### A non-participation proposal carries its label and binds nobody in Mode B

The label is the proposal's `respondentAbsent` field, shown to the parties
as "respondent did not participate"; it is written to the audit log twice:
the going-ahead entry, and the `ProposalEntry` of every version drafted
while the respondent is absent.

```quint
pure def alwaysAbsentProposalIsLabelled(d: Dispute): bool =
  d.current.version > 0 implies
    (d.current.respondentAbsent == d.respondentAbsent
      and d.log.includes(ProposalEntry({ version: d.current.version, provider: d.current.plan.claimantAdvocate, modelVersion: d.current.modelVersion, evidence: d.current.evidence, respondentAbsent: d.current.respondentAbsent })))
pure def alwaysWentAheadWithoutIsLogged(d: Dispute): bool =
  d.respondentAbsent implies d.log.includes(WentAheadWithoutRespondent)
pure def alwaysAbsentRespondentBindsNobodyInModeB(d: Dispute): bool =
  (d.respondentAbsent and modeOf(d) == ModeB) implies (d.phase != Settled and d.signatures.size() == 0)
```

### The respondent's unpaid share is never a debt

Once the dispute goes ahead without them, the respondent is never asked to
pay. Their share stays unpaid; ticket 26 defines when a clause supports
recovering it. The going-ahead step itself collects nothing: the paid set
is unchanged by it, so a share the respondent had not paid by then stays
unpaid, and no later step issues a payment request to them.

```quint
pure def stepNoPaymentRequestToAnAbsentRespondent(before: Dispute, after: Dispute, out: List[Effect]): bool =
  after.respondentAbsent implies not(out.includes(RequestPayment({ party: Respondent })))
pure def stepGoingAheadCollectsNoPayment(before: Dispute, after: Dispute): bool =
  (not(before.respondentAbsent) and after.respondentAbsent) implies (after.paid.subseteq(before.paid) and before.paid.subseteq(after.paid))
```

## Story: Choose the model

> As a party, I want the model to be the default unless both of us, or the
> clause, chose another, so that neither side can pick the model alone.

### A model other than the default takes both parties or the clause

Before the first run. A choice the parties make together is recorded in
the audit log with the provider and its model version, as the log records
the model of every run below. Either party may change their ask before
the first run. Asking for any provider other than the default takes
effect only when both parties have asked for the same provider. Asking
for the default takes effect at once: either party can return a dispute
to the default model alone, before the first run, even when the other
party does not ask again — so a joint choice of a provider that is off
(whoever is absent, and whenever the operator switches it off) never
strands a dispute. A repeated ask for the model already in place adds no
second log entry. While a model other than the clause's model is in
place, both parties' asks remain for that model in place and the audit
log holds its `ModelChosen` entry with its version: an earlier entry
alone, without both parties presently asking for the model in place,
never keeps a non-clause model in place.

```quint
pure val providerValues = Set(Claude, Gemini)
pure def canChooseModel(d: Dispute, by: Actor, provider: Provider): bool =
  isParty(by) and d.round == 0 and not(d.demo) and d.terms.model == DefaultModel
    and (d.phase == Filed or d.phase == Served or d.phase == Open)
pure def chooseModel(d: Dispute, by: Actor, provider: Provider): Dispute =
  val asks = if (d.modelAsks.size() == 0 or d.askedModel == provider) d.modelAsks.union(Set(by)) else Set(by)
  val agreed = bothParties(asks)
  val entry = ModelChosen({ provider: provider, modelVersion: modelVersion(provider) })
  val takesEffect = agreed or provider == providerOf(d.terms.model)
  val appends = (takesEffect and d.model != provider) or (agreed and not(d.log.includes(entry)))
  { ...d, modelAsks: asks, askedModel: provider,
     model: if (takesEffect) provider else d.model,
     log: if (appends) d.log.append(entry) else d.log }
pure def alwaysModelIsDefaultClauseOrJoint(d: Dispute): bool =
  d.phase != Draft implies
    ((d.model == providerOf(d.terms.model) or (bothParties(d.modelAsks) and d.askedModel == d.model and d.log.includes(ModelChosen({ provider: d.model, modelVersion: modelVersion(d.model) }))))
      and ((d.terms.model == DefaultModel and bothParties(d.modelAsks) and d.askedModel == d.model)
        implies d.log.includes(ModelChosen({ provider: d.model, modelVersion: modelVersion(d.model) }))))
pure def sometimesGeminiChosenJointly(d: Dispute): bool = d.model == Gemini and d.terms.model == DefaultModel
pure val eval_witness_sometimesGeminiChosenJointly = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("chooseModel", Claimant, Gemini), ("chooseModel", Respondent, Gemini))
```

### Both advocates and the neutral step use the same model and settings

Every run records its plan and its model's version, and the plan uses the
dispute's model for all three steps. The version recorded is the version of
the dispute's model at the run (`modelVersion` in
[models](./models.md)), the same version the shell's client for that
provider is configured with.

```quint
pure def alwaysRunsUseTheDisputeModel(d: Dispute): bool =
  d.current.version > 0 implies
    (d.current.plan == runPlan(d.model) and d.current.modelVersion == modelVersion(d.model))
```

## Story: Run the advocates and the neutral step

> As either party, I want both cases built the same way and a proposal on
> the merits that cites its evidence, so that I can check how the number
> was reached.

### A demo dispute starts open and needs no payment

The three ready-made disputes and a visitor's own upload run here.

```quint
pure def canOpenDemo(d: Dispute, by: Actor, amount: int): bool = by == Platform and d.phase == Draft and amount >= 0
pure def openDemo(d: Dispute, by: Actor, amount: int): Dispute = { ...d, phase: Open, demo: true, amount: amount }
```

### At most 3 rounds

A round is one run of the advocates and the neutral step. After a
proposal is delivered, either party may respond with new evidence or
arguments, and the next round revises it.

```quint
pure val MAX_ROUNDS = 3
pure def canStartRun(d: Dispute, by: Actor): bool =
  by == Platform and d.phase == Open and d.round < MAX_ROUNDS and (d.demo or feesPaid(d))
pure def startRun(d: Dispute, by: Actor): Dispute = { ...d, phase: Drafting, round: d.round + 1 }
pure def canRespond(d: Dispute, by: Actor): bool =
  isParty(by) and d.phase == Delivered and d.round < MAX_ROUNDS and not(by == Respondent and d.respondentAbsent)
pure def respond(d: Dispute, by: Actor): Dispute = { ...d, phase: Open }
pure def alwaysAtMostThreeRounds(d: Dispute): bool = 0 <= d.round and d.round <= MAX_ROUNDS
pure def sometimesThirdRound(d: Dispute): bool = d.round == MAX_ROUNDS and d.phase == Delivered
pure val eval_witness_sometimesThirdRound = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("respond", Claimant), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("respond", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform))
```

### Every proposal cites the evidence it relies on, all of it on the shared record

The neutral step's merits number comes with the evidence it cites. The
shell passes only evidence ids from the shared record
(`citesOnlySharedRecord` in [submissions](./submissions.md)); the spec
requires that something is cited and records it in the log, with the
model and its version that produced this run. A new version clears an
earlier outside-material disclosure: the arbitrator must disclose again
for this version before relying on it.

```quint
pure val evidenceValues = Set(List(), List(1), List(1, 2))
pure def canDraft(d: Dispute, by: Actor, merits: int, evidence: List[int], second: int): bool =
  by == Platform and d.phase == Drafting and evidence.length() > 0 and merits >= 0
pure def draft(d: Dispute, by: Actor, merits: int, evidence: List[int], second: int): Dispute =
  val ran = not(d.demo) and crossCheckApplies(d.amount, d.terms.crossCheck or d.crossCheckAsks.size() > 0)
  val p = { version: d.current.version + 1, merits: merits, evidence: evidence, plan: runPlan(d.model), modelVersion: modelVersion(d.model),
            crossCheckRan: ran, escalated: ran and gapEscalates(merits, second),
            reviewedByPerson: false, respondentAbsent: d.respondentAbsent, demoStamp: d.demo }
  { ...d, phase: Proposed, current: p, approved: false, sampled: false, signatures: Set(), outsideMaterialDisclosed: false,
     log: d.log.append(ProposalEntry({ version: p.version, provider: d.model, modelVersion: modelVersion(d.model), evidence: evidence, respondentAbsent: d.respondentAbsent })) }
pure def alwaysProposalsCiteEvidence(d: Dispute): bool =
  d.current.version > 0 implies
    (d.current.evidence.length() > 0
      and d.log.includes(ProposalEntry({ version: d.current.version, provider: d.current.plan.claimantAdvocate, modelVersion: d.current.modelVersion, evidence: d.current.evidence, respondentAbsent: d.current.respondentAbsent })))
```

### Deal terms can't change the merits number

Deal terms, which tier 2 may shape, come from a later step that adds to
the proposal. Within one version, nothing changes the merits number or the
evidence it cites; only a new version (a new round) can.

```quint
pure def stepMeritsFixedWithinAVersion(before: Dispute, after: Dispute): bool =
  after.current.version == before.current.version implies
    (after.current.merits == before.current.merits and after.current.evidence == before.current.evidence)
```

### Both parties receive the same proposal

A dispute holds one current proposal, and each party's view of it is that
one proposal, byte for byte.

```quint
pure def proposalFor(party: Actor, d: Dispute): Proposal = d.current
pure def alwaysBothPartiesGetTheSameProposal(d: Dispute): bool = proposalFor(Claimant, d) == proposalFor(Respondent, d)
```

### A demo dispute never reaches a signing or binding state

Its proposal is stamped "demo, not a proposal".

```quint
pure def alwaysDemoNeverBinds(d: Dispute): bool =
  d.demo implies (d.signatures.size() == 0 and d.phase != Settled and d.phase != Awarded and d.paid.size() == 0)
pure def alwaysDemoProposalsAreStamped(d: Dispute): bool = d.current.version > 0 implies d.current.demoStamp == d.demo
pure def sometimesDemoProposalDelivered(d: Dispute): bool = d.demo and d.phase == Delivered
pure val eval_witness_sometimesDemoProposalDelivered = (("openDemo", Platform, 1000), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform))
```

## Story: Cross-check a large dispute with a second model

> As a party to a dispute over $1M, I want a second model's number beside
> the first, so that a large gap reaches a person before approval.

### The cross-check runs only above $1M, when a party or the clause turned it on

A party may ask before the first run, and may withdraw their own ask
before the first run too: each party's ask is recorded separately, so
neither party can withdraw the other's ask, and the cross-check runs
while the clause turned it on or any party's ask is still in place.
Withdrawing their own ask lets a party-asked cross-check whose second
provider is switched off for real disputes not strand the dispute:
where the clause did not turn the cross-check on and no other party's
ask remains, withdrawing lets the first model run alone. The draft
records whether the cross-check ran, from the amount, the clause
(`terms.crossCheck`) or a party's ask (`crossCheckAsks`) on the state
`draft` was applied to. The second
model is the other provider (`secondProviderOf`); its full run, built
by the shell from the tier-1-only builders, is outside-world behaviour
tested at the boundary. The second merits number reaches the reviewer
beside the first and never reaches the parties' proposal, which states
only whether the cross-check ran and whether it escalated.

```quint
pure def canAskCrossCheck(d: Dispute, by: Actor): bool =
  isParty(by) and not(d.demo) and d.amount > CROSS_CHECK_FLOOR and d.round == 0 and not(isClosed(d.phase)) and d.phase != Draft
pure def askCrossCheck(d: Dispute, by: Actor): Dispute = { ...d, crossCheckAsks: d.crossCheckAsks.union(Set(by)) }
pure def canWithdrawCrossCheck(d: Dispute, by: Actor): bool =
  isParty(by) and not(d.demo) and d.amount > CROSS_CHECK_FLOOR and d.round == 0 and not(isClosed(d.phase)) and d.phase != Draft
    and d.crossCheckAsks.contains(by)
pure def withdrawCrossCheck(d: Dispute, by: Actor): Dispute = { ...d, crossCheckAsks: d.crossCheckAsks.exclude(Set(by)) }
pure def lawWithdrawnCrossCheckAskIsGone(d: Dispute, by: Actor): bool =
  isParty(by) implies not(withdrawCrossCheck(d, by).crossCheckAsks.contains(by))
pure def secondProviderOf(d: Dispute): Provider = otherProvider(d.model)
pure def alwaysCrossCheckOnlyWhenApplies(d: Dispute): bool =
  d.current.crossCheckRan implies (d.amount > CROSS_CHECK_FLOOR and (d.terms.crossCheck or d.crossCheckAsks.size() > 0))
pure def stepDraftingRecordsTheCrossCheck(before: Dispute, after: Dispute): bool =
  (before.phase == Drafting and after.current.version != before.current.version) implies
    (after.current.crossCheckRan == (not(before.demo) and crossCheckApplies(before.amount, before.terms.crossCheck or before.crossCheckAsks.size() > 0)))
pure def sometimesCrossCheckEscalated(d: Dispute): bool = d.current.escalated
pure val eval_witness_sometimesCrossCheckEscalated = (("file", Claimant, sampleFiling(Services, true, { ...defaultTerms, crossCheck: true, review: ReviewOff }, 2000000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 1))
```

### A gap above X% reaches the reviewer before approval

An escalated proposal needs a reviewer's approval even where review would
otherwise be off. Before approving it the reviewer sees both merits
numbers, the first model's and the second model's, beside the proposal;
that second number is the shell's reviewer-only record, never part of
the canonical proposal both parties receive.

```quint
pure def alwaysEscalationMeansCrossCheck(d: Dispute): bool = d.current.escalated implies d.current.crossCheckRan
```

## Story: Human review before delivery

> As a party, I want a licensed person to review the proposal whenever the
> amount, the clause, a flag or the sample calls for it, so that the AI is
> never the last word unchecked.

### When review is required, no proposal is delivered until a reviewer approves it

Review is required from $50k unless both parties, or the clause, turned it
off; when the clause requires it; below $50k for the random sample (about
1 in 10, decided outside the spec and passed in as `sampled`) and any case
a party flagged; and for every escalated cross-check. Approval is the
Mode B step that lets a proposal be delivered; a Mode D draft is not
approved for delivery — it waits for the arbitrator's adoption instead.

```quint
pure val REVIEW_FLOOR = 50000
pure def reviewTurnedOff(d: Dispute): bool = d.terms.review == ReviewOff or bothParties(d.reviewOffAsks)
pure def reviewRequired(d: Dispute): bool =
  not(d.demo) and
    (d.terms.review == ReviewAlways or d.current.escalated or d.flagged or d.sampled
      or (d.amount >= REVIEW_FLOOR and not(reviewTurnedOff(d))))
pure def canSample(d: Dispute, by: Actor, sampled: bool): bool = by == Platform and d.phase == Proposed and not(d.approved)
pure def sample(d: Dispute, by: Actor, sampled: bool): Dispute = { ...d, sampled: sampled }
pure def canFlag(d: Dispute, by: Actor): bool = isParty(by) and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))
pure def flag(d: Dispute, by: Actor): Dispute = { ...d, flagged: true }
pure def canApprove(d: Dispute, by: Actor, edited: bool): bool = by == Neutral and d.neutral >= 0 and modeOf(d) == ModeB and d.phase == Proposed and not(d.approved)
pure def approve(d: Dispute, by: Actor, edited: bool): Dispute =
  { ...d, approved: true, current: { ...d.current, reviewedByPerson: true },
     log: d.log.append(ReviewEntry({ version: d.current.version, edited: edited })) }
pure def canSendBack(d: Dispute, by: Actor): bool = by == Neutral and d.neutral >= 0 and d.phase == Proposed
pure def sendBack(d: Dispute, by: Actor): Dispute =
  { ...d, phase: Drafting, approved: false, current: { ...d.current, reviewedByPerson: false }, log: d.log.append(SentBackEntry({ version: d.current.version })) }
pure def canDeliver(d: Dispute, by: Actor): bool =
  by == Platform and d.phase == Proposed and modeOf(d) == ModeB and (d.approved or not(reviewRequired(d)))
pure def deliver(d: Dispute, by: Actor): Dispute =
  { ...d, phase: Delivered, deadline: if (d.deadline < 0) d.today + ROUND_DAYS else d.deadline,
     log: d.log.append(DeliveredEntry({ version: d.current.version, reviewedByPerson: d.approved })) }
pure def stepDeliveredOnlyIfReviewedWhenRequired(before: Dispute, after: Dispute): bool =
  (before.phase == Proposed and after.phase == Delivered) implies (before.approved or not(reviewRequired(before)))
pure def sometimesDeliveredAfterReview(d: Dispute): bool = d.phase == Delivered and d.approved
pure val eval_witness_sometimesDeliveredAfterReview = (("file", Claimant, sampleFiling(Msa, true, defaultTerms, 60000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("approve", Neutral, false), ("deliver", Platform))
pure val eval_witness_canApprove = (("file", Claimant, sampleFiling(Msa, true, defaultTerms, 60000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("approve", Neutral, false))
pure val eval_witness_canSendBack = (("file", Claimant, sampleFiling(Msa, true, defaultTerms, 60000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("sendBack", Neutral))
pure def sometimesDeliveredWithoutReview(d: Dispute): bool = d.phase == Delivered and not(d.approved) and not(d.demo)
pure val eval_witness_sometimesDeliveredWithoutReview = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform))
```

### Turning review off takes both parties or the clause

Neither party can do it alone.

```quint
pure def canAskReviewOff(d: Dispute, by: Actor): bool = isParty(by) and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))
pure def askReviewOff(d: Dispute, by: Actor): Dispute = { ...d, reviewOffAsks: d.reviewOffAsks.union(Set(by)) }
pure def turnsReviewOff(clauseReview: ReviewSetting, asks: Set[Actor]): bool = clauseReview == ReviewOff or bothParties(asks)
pure def lawOnePartyCannotTurnReviewOff(clauseReview: ReviewSetting, asks: Set[Actor]): bool =
  (clauseReview != ReviewOff and not(asks.contains(Claimant) and asks.contains(Respondent)))
    implies not(turnsReviewOff(clauseReview, asks))
```

### Every delivered proposal says whether a person reviewed it

"Reviewed by [neutral]" or "not reviewed by a person".

```quint
pure def alwaysReviewLabelMatchesApproval(d: Dispute): bool = d.current.reviewedByPerson == d.approved
pure def alwaysDeliveredSaysWhetherReviewed(d: Dispute): bool =
  d.phase == Delivered implies
    (d.current.reviewedByPerson == d.approved
      and d.log.includes(DeliveredEntry({ version: d.current.version, reviewedByPerson: d.approved })))
```

### A neutral from the roster is assigned to the dispute

The selection itself is [the roster](./roster.md); the dispute records the
neutral it ended with. Each happened roster step is in the dispute's audit
log: the conflict check's result, the disclosures being shown to both
parties, and the assignment with how the neutral was chosen (joint choice,
after strikes, or by the platform). A neutral is assigned only through
that selection, never by a direct step that skips it: the passed conflict
check and the disclosures shown for that neutral are in the log before the
assignment. The views themselves are the shell's records beside the
selection; `disclosuresSufficient` judges them from this dispute's state:
both parties must have viewed — there is no exception when the respondent
is absent on the record, so a dispute that has gone ahead without the
respondent cannot be assigned a neutral (and a review-required proposal
on it cannot be approved or delivered) until both parties have viewed.
The machine cannot see the views themselves; the shell applies this
judgement before recording, and the journey tests it there.

```quint
pure val neutralValues = Set(1, 2)
pure val howValues = Set("Jointly", "AfterStrikes", "ByPlatform")
pure def canRecordConflictCheck(d: Dispute, by: Actor, neutral: int): bool =
  by == Platform and neutral > 0 and d.neutral < 0 and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))
pure def recordConflictCheck(d: Dispute, by: Actor, neutral: int, passed: bool): Dispute =
  { ...d, log: d.log.append(ConflictCheckedEntry({ neutral: neutral, passed: passed })) }
pure def canRecordDisclosuresShown(d: Dispute, by: Actor, neutral: int): bool =
  by == Platform and neutral > 0 and d.neutral < 0 and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))
    and d.log.includes(ConflictCheckedEntry({ neutral: neutral, passed: true }))
pure def recordDisclosuresShown(d: Dispute, by: Actor, neutral: int): Dispute =
  { ...d, log: d.log.append(DisclosuresShownEntry({ neutral: neutral })) }
pure def disclosuresSufficient(d: Dispute, claimantViewed: bool, respondentViewed: bool): bool =
  claimantViewed and respondentViewed
pure def lawDisclosuresSufficientNeedsBothParties(d: Dispute, claimantViewed: bool, respondentViewed: bool): bool =
  disclosuresSufficient(d, claimantViewed, respondentViewed) implies (claimantViewed and respondentViewed)
pure def canAssignNeutral(d: Dispute, by: Actor, neutral: int, how: str): bool =
  by == Platform and neutral > 0 and d.neutral < 0 and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))
    and (how == "Jointly" or how == "AfterStrikes" or how == "ByPlatform")
    and d.log.includes(ConflictCheckedEntry({ neutral: neutral, passed: true }))
    and d.log.includes(DisclosuresShownEntry({ neutral: neutral }))
pure def assignNeutral(d: Dispute, by: Actor, neutral: int, how: str): Dispute =
  { ...d, neutral: neutral, log: d.log.append(NeutralAssignedEntry({ neutral: neutral, how: how })) }
pure def stepAssignmentIsLogged(before: Dispute, after: Dispute): bool =
  (before.neutral < 0 and after.neutral >= 0) implies
    (after.log.includes(NeutralAssignedEntry({ neutral: after.neutral, how: "Jointly" }))
      or after.log.includes(NeutralAssignedEntry({ neutral: after.neutral, how: "AfterStrikes" }))
      or after.log.includes(NeutralAssignedEntry({ neutral: after.neutral, how: "ByPlatform" })))
pure def alwaysAssignedNeutralWasClearedAndDisclosed(d: Dispute): bool =
  d.neutral >= 0 implies
    (d.log.includes(ConflictCheckedEntry({ neutral: d.neutral, passed: true }))
      and d.log.includes(DisclosuresShownEntry({ neutral: d.neutral })))
pure val eval_witness_canRecordConflictCheck = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("recordConflictCheck", Platform, 1, true))
pure val eval_witness_canRecordDisclosuresShown = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1))
pure val eval_witness_canAssignNeutral = (("file", Claimant, sampleFiling(Msa, true, defaultTerms, 60000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"))
```

## Story: Rounds, deadlines and release

> As a party, I want the step to end on a fixed date, or when either of us
> says it has failed, so that the clause can't keep me out of arbitration or
> court.

### At the deadline the dispute is released unless every party signed the same version

The 30 days start when the first proposal is delivered (an assumption: the
design doc says "3 rounds within 30 days"). One party accepting, or an
acceptance without a completed signature, does not hold off release.

```quint
pure val ROUND_DAYS = 30
pure val todayValues = Set(1, 13, 15, 29, 30, 31, 45, 61)
pure def canClock(d: Dispute, by: Actor, today: int): bool = by == Platform and today > d.today
pure def closeAs(phase: Phase, d: Dispute, day: int): Dispute =
  { ...d, phase: phase, closedOn: day, log: d.log.append(ClosedEntry({ phase: phase, day: day })) }
pure def clock(d: Dispute, by: Actor, today: int): Dispute =
  val advanced = { ...d, today: today }
  if (modeOf(d) == ModeB and d.deadline >= 0 and today >= d.deadline and not(isClosed(d.phase))) closeAs(Released, advanced, today)
  else advanced
pure def alwaysReleasedAtTheDeadline(d: Dispute): bool =
  (modeOf(d) == ModeB and d.deadline >= 0 and d.today >= d.deadline) implies isClosed(d.phase)
pure def sometimesReleasedAtDeadline(d: Dispute): bool = d.phase == Released and d.deadline >= 0 and d.closedOn >= d.deadline
pure val eval_witness_sometimesReleasedAtDeadline = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("clock", Platform, 31))
```

### Written notice of failure releases the dispute

Either party may give it, as the clause allows (design doc §9).

```quint
pure def canGiveFailureNotice(d: Dispute, by: Actor): bool =
  isParty(by) and not(d.demo) and modeOf(d) == ModeB and d.phase != Draft and not(isClosed(d.phase))
    and not(by == Respondent and d.respondentAbsent)
pure def giveFailureNotice(d: Dispute, by: Actor): Dispute =
  val noted = { ...d, log: d.log.append(FailureNoticeEntry({ party: by })) }
  { ...noted, phase: Released, closedOn: d.today }
pure def sometimesReleasedByNotice(d: Dispute): bool = d.phase == Released and (d.log.includes(FailureNoticeEntry({ party: Claimant })) or d.log.includes(FailureNoticeEntry({ party: Respondent })))
pure val eval_witness_sometimesReleasedByNotice = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("giveFailureNotice", Claimant))
```

### An extension takes both parties

Both must ask for the same new deadline; it is recorded in the log.

```quint
pure def canAskExtension(d: Dispute, by: Actor, until: int): bool =
  isParty(by) and not(d.demo) and modeOf(d) == ModeB and d.deadline >= 0 and until > d.deadline and not(isClosed(d.phase))
    and not(d.respondentAbsent)
pure def askExtension(d: Dispute, by: Actor, until: int): Dispute =
  val asks = if (d.extensionTo == until) d.extensionAsks.union(Set(by)) else Set(by)
  if (bothParties(asks))
    { ...d, deadline: until, extensionAsks: Set(), extensionTo: -1, log: d.log.append(ExtendedEntry({ deadline: until })) }
  else { ...d, extensionAsks: asks, extensionTo: until }
pure def stepExtensionTakesBothParties(before: Dispute, after: Dispute): bool =
  (before.deadline >= 0 and after.deadline != before.deadline) implies after.log.includes(ExtendedEntry({ deadline: after.deadline }))
pure def sometimesExtended(d: Dispute): bool = d.log.includes(ExtendedEntry({ deadline: d.deadline })) and d.deadline >= 0
pure val eval_witness_sometimesExtended = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("askExtension", Claimant, 45), ("askExtension", Respondent, 45))
```

### Release and settlement record the close date

Ticket 20 counts retention from it.

```quint
pure def alwaysClosedHasADate(d: Dispute): bool = isClosed(d.phase) iff d.closedOn >= 0
pure def stepClosedStaysClosed(before: Dispute, after: Dispute): bool =
  isClosed(before.phase) implies (after.phase == before.phase and after.closedOn == before.closedOn)
```

### A release is recorded in the log with its close date

However the dispute is released — the deadline passing, or a party's
written notice of failure — the release is recorded in the audit log
(the close entry on the deadline path, the failure notice naming the
party on the notice path; an event adds at most one entry) with the
close date on the record. Issuing a release notice to each party is
outside-world behaviour of the shell, tested at the boundary: the
notice states that the step required by the clause has been completed,
it carries no proposal terms, and each party reads only their own.

```quint
pure def alwaysReleasedIsRecorded(d: Dispute): bool =
  d.phase == Released implies
    (d.log.includes(ClosedEntry({ phase: Released, day: d.closedOn }))
      or d.log.includes(FailureNoticeEntry({ party: Claimant }))
      or d.log.includes(FailureNoticeEntry({ party: Respondent })))
```

## Story: Accept and sign the same version

> As a party, I want the proposal to bind only when both of us have signed
> the very same version, with authority to bind our companies, so that
> nobody is bound to something the other side didn't sign.

### Above the threshold, a Mode B signature waits for that party's company verification

The threshold is $250k (an assumption: the design doc says "large
amounts"), held as a setting. The platform runs the check — a registry
lookup or a verification vendor — and records each result in the audit log.
A failed check is logged and tells the party how to fix it (correct the
company's exact legal name as registered, then be checked again); it never
undoes an earlier pass, and withheld verification is never an individual
identity check.

```quint
pure val VERIFY_FLOOR = 250000
pure def canVerifyCompany(d: Dispute, by: Actor, party: Actor, passed: bool): bool =
  by == Platform and isParty(party) and not(d.demo) and d.phase != Draft and not(isClosed(d.phase))

pure def verifyCompany(d: Dispute, by: Actor, party: Actor, passed: bool): Dispute =
  { ...d, verified: if (passed) d.verified.union(Set(party)) else d.verified,
     log: d.log.append(CompanyVerifiedEntry({ party: party, passed: passed })) }
pure def signerVerified(d: Dispute, signer: Actor): bool = d.amount < VERIFY_FLOOR or d.verified.contains(signer)
pure def verificationApplies(d: Dispute, party: Actor): bool = modeOf(d) == ModeD or d.amount >= VERIFY_FLOOR
pure def alwaysVerificationPassesAreLogged(d: Dispute): bool =
  d.verified.forall(p => d.log.includes(CompanyVerifiedEntry({ party: p, passed: true })))
pure def stepFailedCheckKeepsEarlierPass(before: Dispute, after: Dispute): bool =
  before.verified.subseteq(after.verified)
```

### A Mode B result binds only when every party signed the same version

Each signer states their authority to bind the company, by their own web
session, never by an API token, and the statement
is stored as the `authority` field of that signer's entry in the audit log,
so a settled dispute's log shows each signer stated it. Signatures count
only for the current version, and the dispute settles when both are on it.
Once settled, the shell builds the signed settlement agreement both parties
can download from this settled record and the delivered proposal it binds;
that document is outside-world behaviour of the shell, tested at the
boundary, and it carries each signature's stored statement.

```quint
pure def canSign(d: Dispute, by: Actor, authority: bool, channel: Channel): bool =
  channel == PersonSession and isParty(by) and authority and not(d.demo) and modeOf(d) == ModeB and d.phase == Delivered and not(d.respondentAbsent)
    and not(d.signatures.contains(by)) and signerVerified(d, by)
pure def sign(d: Dispute, by: Actor, authority: bool, channel: Channel): Dispute =
  val signed = { ...d, signatures: d.signatures.union(Set(by)), log: d.log.append(SignedEntry({ signer: by, version: d.current.version, authority: authority })) }
  if (bothParties(signed.signatures)) { ...signed, phase: Settled, closedOn: d.today } else signed
pure def alwaysSettledMeansBothSignedTheSameVersion(d: Dispute): bool =
  d.phase == Settled implies
    (modeOf(d) == ModeB and bothParties(d.signatures)
      and d.log.includes(SignedEntry({ signer: Claimant, version: d.current.version, authority: true }))
      and d.log.includes(SignedEntry({ signer: Respondent, version: d.current.version, authority: true })))
pure def alwaysSignersWereVerified(d: Dispute): bool = d.signatures.forall(s => signerVerified(d, s))
pure def alwaysSignaturesAreLogged(d: Dispute): bool =
  d.signatures.forall(s => d.log.includes(SignedEntry({ signer: s, version: d.current.version, authority: true })))
pure def sometimesSettled(d: Dispute): bool = d.phase == Settled
pure val eval_witness_sometimesSettled = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("sign", Claimant, true, PersonSession), ("sign", Respondent, true, PersonSession))
```

### A new version cancels partial signatures

`draft` clears the signatures, so a signature never carries over to a
revised proposal.

```quint
pure def stepNewVersionCancelsSignatures(before: Dispute, after: Dispute): bool =
  after.current.version != before.current.version implies after.signatures.size() == 0
```

### A fully signed version never changes

Once settled, no further revision or proposal is accepted.

```quint
pure def stepSettledVersionNeverChanges(before: Dispute, after: Dispute): bool =
  before.phase == Settled implies after.current == before.current
```

## Story: Mode D award

> As a party under a Mode D clause, I want a named human arbitrator to
> decide and sign the award, so that it is an arbitration award and not a
> machine's.

### No Mode D award without a named arbitrator's adoption

The AI drafts the award; the assigned arbitrator reviews it and adopts it
as their own reasoned award, by their own web session, never by an API
token. The award rests on the evidence, so there is
no default award, even when a party took no part. The default seat is
New York; a California seat or governing law is the restricted case below.

```quint
pure def canAdopt(d: Dispute, by: Actor, channel: Channel): bool =
  channel == PersonSession and by == Neutral and d.neutral >= 0 and modeOf(d) == ModeD and d.phase == Proposed and not(d.demo)
    and d.current.evidence.length() > 0 and d.outsideMaterialDisclosed
    and (bothParties(d.verified) or d.verificationDecided)
    and (not(d.california) or d.personalDecisionConfirmed)
pure def adopt(d: Dispute, by: Actor, channel: Channel): Dispute =
  closeAs(Awarded, { ...d, approved: true, current: { ...d.current, reviewedByPerson: true } }, d.today)
pure def alwaysAwardAdoptedByANamedArbitrator(d: Dispute): bool =
  d.phase == Awarded implies (modeOf(d) == ModeD and d.neutral >= 0 and d.approved)
pure def sometimesAwarded(d: Dispute): bool = d.phase == Awarded
pure val eval_witness_sometimesAwarded = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("verifyCompany", Platform, Claimant, true), ("verifyCompany", Platform, Respondent, true), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("discloseOutsideMaterial", Neutral), ("adopt", Neutral, PersonSession))
pure val eval_witness_canAdopt = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("verifyCompany", Platform, Claimant, true), ("verifyCompany", Platform, Respondent, true), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("discloseOutsideMaterial", Neutral), ("adopt", Neutral, PersonSession))
```

### Non-participation leads to an award on the evidence, never a default award

```quint
pure def alwaysAwardRestsOnEvidence(d: Dispute): bool = d.phase == Awarded implies d.current.evidence.length() > 0
pure def sometimesAwardWithoutRespondent(d: Dispute): bool = d.phase == Awarded and d.respondentAbsent
pure val eval_witness_sometimesAwardWithoutRespondent = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("clock", Platform, 15), ("goAheadWithout", Platform), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("verifyCompany", Platform, Claimant, true), ("verifyCompany", Platform, Respondent, false), ("discloseOutsideMaterial", Neutral), ("decideVerification", Neutral), ("adopt", Neutral, PersonSession))
```

### AI-generated material from outside the record is disclosed before the arbitrator relies on it

Disclosing identifies the material itself — the AI-generated items from
outside the shared record that the draft relies on — to the parties, in a
record each party can read (the shell keeps it beside the dispute and
quotes it in the award). The disclosure is for this proposal version:
a new version needs its own.

```quint
pure def canDiscloseOutsideMaterial(d: Dispute, by: Actor): bool = by == Neutral and d.neutral >= 0 and modeOf(d) == ModeD and d.phase == Proposed
pure def discloseOutsideMaterial(d: Dispute, by: Actor): Dispute = { ...d, outsideMaterialDisclosed: true, log: d.log.append(DisclosureEntry) }
pure val eval_witness_canDiscloseOutsideMaterial = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("discloseOutsideMaterial", Neutral))
```

### A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused

California SB 574 (effective 2027-01-01). Filing in Mode D with a
California seat or governing law needs the platform's California
safeguards; the award then also needs the arbitrator's own confirmation.

```quint
pure def canConfirmPersonalDecision(d: Dispute, by: Actor): bool = by == Neutral and d.neutral >= 0 and d.california and modeOf(d) == ModeD
pure def confirmPersonalDecision(d: Dispute, by: Actor): Dispute = { ...d, personalDecisionConfirmed: true }
pure val eval_witness_canConfirmPersonalDecision = (("file", Claimant, sampleFiling(Safe, true, modeDTerms, 20000, true), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("confirmPersonalDecision", Neutral))
pure def alwaysCaliforniaAwardConfirmed(d: Dispute): bool =
  (d.phase == Awarded and d.california) implies d.personalDecisionConfirmed
```

### A Mode D award waits for both companies' verification or the arbitrator's recorded decision

Both disputing companies are checked from registry information by the
platform, including a respondent who took no part — their signature is not
needed and their absence does not skip the check. A check that comes back
unresolved — logged as not passing for a party not yet verified — goes to
the assigned arbitrator, who records the decision in the audit log; the
decision cannot skip checks that never ran. The award waits until both
companies are verified or that decision stands.

```quint
pure def unresolvedCheckLogged(d: Dispute, party: Actor): bool =
  not(d.verified.contains(party)) and d.log.includes(CompanyVerifiedEntry({ party: party, passed: false }))
pure def companyCheckedLogged(d: Dispute, party: Actor): bool =
  d.log.includes(CompanyVerifiedEntry({ party: party, passed: true })) or d.log.includes(CompanyVerifiedEntry({ party: party, passed: false }))
pure def canDecideVerification(d: Dispute, by: Actor): bool =
  by == Neutral and d.neutral >= 0 and modeOf(d) == ModeD and not(isClosed(d.phase)) and d.phase != Draft
    and companyCheckedLogged(d, Claimant) and companyCheckedLogged(d, Respondent)
    and (unresolvedCheckLogged(d, Claimant) or unresolvedCheckLogged(d, Respondent))
pure def decideVerification(d: Dispute, by: Actor): Dispute = { ...d, verificationDecided: true, log: d.log.append(VerificationDecidedEntry) }
pure val eval_witness_canDecideVerification = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("verifyCompany", Platform, Claimant, true), ("verifyCompany", Platform, Respondent, false), ("decideVerification", Neutral))
pure def alwaysAwardWaitedForVerification(d: Dispute): bool =
  d.phase == Awarded implies (bothParties(d.verified) or d.verificationDecided)
pure def alwaysVerificationDecisionIsLogged(d: Dispute): bool =
  d.verificationDecided implies (modeOf(d) == ModeD and d.log.includes(VerificationDecidedEntry))
pure def sometimesAwardWithoutRespondentBothVerified(d: Dispute): bool =
  d.phase == Awarded and d.respondentAbsent and bothParties(d.verified) and not(d.verificationDecided)
pure val eval_witness_sometimesAwardWithoutRespondentBothVerified = (("file", Claimant, sampleFiling(Msa, true, modeDTerms, 300000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("clock", Platform, 15), ("goAheadWithout", Platform), ("verifyCompany", Platform, Claimant, true), ("verifyCompany", Platform, Respondent, true), ("recordConflictCheck", Platform, 1, true), ("recordDisclosuresShown", Platform, 1), ("assignNeutral", Platform, 1, "ByPlatform"), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("discloseOutsideMaterial", Neutral), ("adopt", Neutral, PersonSession))
```

## Story: Act for a party through its own software

> As a party, I want my own software or agent to file, follow and act in
> my dispute over an API, so that it can work for me without a person
> clicking each step, while every act that binds me stays with me.

### A binding act comes from a verified person, never from an API token

Each binding event carries the channel it arrived by: a person's own
web session (`PersonSession`) or an API token (`ApiToken`); the
non-binding events carry none. The binding transitions are filing,
agreeing to the process when there is no clause, acknowledging the
notice, paying the fee, signing, and the assigned arbitrator's
adopting a Mode D award: each one's `can…` guard takes a channel and
requires `PersonSession`, so no act arriving by token can satisfy any
of them, while the same act by the person's own session can. Adopting
is the arbitrator's act, not a party consenting to Mode D. Setting or
changing private limits is not a dispute transition: the submissions
spec's `canSetPrivateLimit` guard requires `PersonSession` at that
boundary instead. A token act the rules do allow acts only as the
person who created the token, in that person's party role: the shell
derives the acting party from the token's owner, never from the
request, because a token whose owner is not that dispute's party is
refused before any act is taken. `tokenActAllowed` states the kind,
channel, actor and audit conditions such an act must meet, and the
laws below read those conditions on the dispute the act would act
on. Recording every token act beside the dispute, with the token's
id and the person it belongs to, is outside-world behaviour of the
shell on every path that takes or refuses an act, tested at the
boundary in the events stream; the actor and audit conditions are
guaranteed by that derivation and recording, not by the dispute
machine. For a binding act the API answers with a
single-use, expiring human-step link for the person, who opens it
signed in as themselves and acts in the web app; the link alone grants
nothing. What a party may do next over the API is the spec's own
`can…` guards read on the channel the act arrived by, so there is no
second ruleset.

```quint
pure def bindingChannelOk(c: Channel): bool = c == PersonSession
pure val bindingActions: Set[str] = Set("file", "agree", "acknowledge", "pay", "sign", "adopt", "setPrivateLimit")
pure def tokenMay(kind: str, c: Channel): bool = c == PersonSession or not(bindingActions.contains(kind))
type TokenAct = { kind: str, channel: Channel, creator: Actor, actor: Actor, audited: bool, before: Dispute }
pure def tokenActAllowed(a: TokenAct): bool =
  tokenMay(a.kind, a.channel) and a.actor == a.creator and (a.channel == ApiToken implies a.audited)
pure def lawTokenChannelNeverBinds(d: Dispute, by: Actor, filing: Filing): bool =
  not(canFile(d, by, filing, ApiToken)) and not(canAgree(d, by, ApiToken)) and not(canPay(d, by, ApiToken))
    and not(canAcknowledge(d, by, ApiToken)) and not(canSign(d, by, true, ApiToken)) and not(canAdopt(d, by, ApiToken))
pure def lawTokenMayOnlyNonBinding(a: TokenAct): bool =
  (a.channel == ApiToken and bindingActions.contains(a.kind)) implies not(tokenActAllowed(a))
pure def lawPersonChannelMayBind(d: Dispute, by: Actor, a: TokenAct): bool =
  (a.channel == PersonSession and a.kind == "pay" and a.actor == a.creator and canPay(d, by, PersonSession))
    implies (tokenActAllowed(a) and not(canPay(d, by, ApiToken)))
pure def lawTokenActOnlyAsCreator(a: TokenAct): bool =
  (tokenActAllowed(a) and a.channel == ApiToken) implies
    (a.actor == a.creator and not(canPay(a.before, a.actor, ApiToken)) and not(canSign(a.before, a.actor, true, ApiToken)))
pure def lawTokenActIsAudited(a: TokenAct): bool =
  (tokenActAllowed(a) and a.channel == ApiToken) implies
    (a.audited and not(canFile(a.before, a.actor, sampleFiling(Safe, true, defaultTerms, 1000, false), ApiToken)) and not(canAdopt(a.before, a.actor, ApiToken)))
pure val aValues = Set(
  { kind: "respond", channel: ApiToken, creator: Claimant, actor: Claimant, audited: true, before: initial },
  { kind: "sign", channel: ApiToken, creator: Claimant, actor: Claimant, audited: true, before: initial },
  { kind: "respond", channel: ApiToken, creator: Claimant, actor: Respondent, audited: true, before: initial },
  { kind: "respond", channel: ApiToken, creator: Claimant, actor: Claimant, audited: false, before: initial },
  { kind: "pay", channel: PersonSession, creator: Claimant, actor: Claimant, audited: true, before: initial },
  { kind: "setPrivateLimit", channel: ApiToken, creator: Respondent, actor: Respondent, audited: true, before: initial }
)
pure def sometimesBindingByPersonChannel(d: Dispute): bool =
  d.phase == Settled and bothParties(d.signatures)
    and d.log.includes(SignedEntry({ signer: Claimant, version: d.current.version, authority: true }))
    and d.log.includes(SignedEntry({ signer: Respondent, version: d.current.version, authority: true }))
pure val eval_witness_sometimesBindingByPersonChannel = (("file", Claimant, sampleFiling(Safe, true, defaultTerms, 1000, false), PersonSession), ("pay", Claimant, PersonSession), ("recordService", Platform, "email", "respondent@example.test", 0, "dev-localhost inbox entry dev-notice_witness (dev only)"), ("acknowledge", Respondent, PersonSession), ("pay", Respondent, PersonSession), ("join", Respondent), ("startRun", Platform), ("draft", Platform, 5, List(1), 5), ("deliver", Platform), ("sign", Claimant, true, PersonSession), ("sign", Respondent, true, PersonSession))
```
