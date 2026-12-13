# Records: retention, deletion and the sealed proposal

What happens to a dispute's material once it is closed (design doc §11):
uploaded documents and AI working files are deleted 90 days after close,
unless both parties ask to keep them; the signed settlement or award's
source record and the final proposal are kept, encrypted, for 7 years and
then deleted (the "Records are kept for 7 years" section below names what
that deletion covers; the audit logs are kept encrypted under a separate
audit-log key that the deletion does not remove, so they remain readable
after the named records go). A demo upload is deleted within 7 days of
upload, or at once when real material arrives in its store (below; ticket
04). When the clause opts
into the cost penalty and the proposal is not accepted, a sealed record of
the final proposal is kept for a later tribunal, timestamped by two
authorities and, if a party chooses, anchored on Ethereum or Solana
(ticket 19).

Each deletion is an effect with a receipt, so the `traces` stage checks that
the app deleted what the spec says. The close date comes from
[the dispute](./dispute.md).

## Story: Delete documents after a dispute closes

> As a party, I want my documents gone a fixed time after the dispute ends,
> unless we both ask to keep them, and the record of what was agreed kept
> long enough to rely on, so that the platform holds no more than it needs.

### A dispute's material is held from the start, and retention counts from close

```quint
import submissions.* from "./submissions"
pure val DOCUMENT_DAYS = 90
pure val DEMO_DAYS = 7
pure val RECORD_DAYS = 2555
type Holding = Documents | Archive
type UnsealReason = JointRequest | TribunalOrder
type SealState = NoSeal | Sealed | Unsealed({ reason: UnsealReason })
type Chain = Ethereum | Solana
type Anchor = { chain: Chain, party: Actor, tx: str, hash: str }
type SignerBinding = { party: Actor, chain: Chain, signer: str }
type Entry = Deleted({ what: Holding, day: int }) | KeepAsked({ party: Actor }) | SealAnchored({ hash: str })
  | Timestamped({ hash: str, first: str, second: str }) | ChainAnchored({ chain: Chain, party: Actor, tx: str })
  | SealReleased({ reason: UnsealReason })
type Effect = DeleteDocuments | DeleteRecords
type Records = {
  demo: bool, started: bool, closed: bool, accepted: bool, costPenalty: bool,
  since: int, today: int,
  docsHeld: bool, recordsHeld: bool, keepAsks: Set[Actor],
  seal: SealState, sealHash: str, tsaFirst: str, tsaSecond: str, anchors: List[Anchor], anchorSigners: List[SignerBinding], unsealAsks: Set[Actor],
  log: List[Entry]
}
type Outcome = { state: Records, out: List[Effect] }
pure val initial: Records = {
  demo: false, started: false, closed: false, accepted: false, costPenalty: false,
  since: 0, today: 0, docsHeld: true, recordsHeld: true, keepAsks: Set(),
  seal: NoSeal, sealHash: "", tsaFirst: "", tsaSecond: "", anchors: List(), anchorSigners: List(), unsealAsks: Set(), log: List()
}
pure val dayValues = Set(0, 1, 6, 7, 8, 89, 90, 91, 2554, 2555, 2556)
pure def bothKeep(r: Records): bool = bothParties(r.keepAsks)
pure def documentsDue(r: Records): int = r.since + (if (r.demo) DEMO_DAYS else DOCUMENT_DAYS)
pure def canStartDemo(r: Records, by: Actor, day: int): bool = by == Platform and not(r.started) and day >= r.today
pure def startDemo(r: Records, by: Actor, day: int): Records = { ...r, demo: true, started: true, since: day, today: day }
pure def canClose(r: Records, by: Actor, day: int): bool = by == Platform and not(r.started) and day >= r.today
pure def close(r: Records, by: Actor, day: int, accepted: bool, costPenalty: bool): Records =
  { ...r, started: true, closed: true, accepted: accepted, costPenalty: costPenalty, since: day, today: day }
```

### Time passes by the clock, and the clock deletes what is due

```quint
pure def canClock(r: Records, by: Actor, day: int): bool = by == Platform and day > r.today
pure def alwaysNothingHappensBeforeTheStart(r: Records): bool =
  not(r.started) implies (r.docsHeld and r.recordsHeld and r.seal == NoSeal and r.keepAsks.size() == 0 and not(r.demo) and not(r.closed))
pure def alwaysADemoIsNeverClosedOrKept(r: Records): bool = r.demo implies (not(r.closed) and r.keepAsks.size() == 0)
pure def alwaysAClosedRecordHasStarted(r: Records): bool = r.closed implies r.started
pure def clock(r: Records, by: Actor, day: int): Outcome =
  val dropDocs = r.docsHeld and r.started and day >= documentsDue(r) and not(bothKeep(r))
  val dropRecords = r.recordsHeld and r.closed and day >= r.since + RECORD_DAYS
  val docsGo = dropDocs or (dropRecords and r.docsHeld)
  val log1 = if (docsGo) r.log.append(Deleted({ what: Documents, day: day })) else r.log
  val log2 = if (dropRecords) log1.append(Deleted({ what: Archive, day: day })) else log1
  { state: { ...r, today: day, docsHeld: r.docsHeld and not(docsGo), recordsHeld: r.recordsHeld and not(dropRecords), log: log2 },
    out: (if (docsGo) List(DeleteDocuments) else List()).concat(if (dropRecords) List(DeleteRecords) else List()) }
```

### Documents are deleted 90 days after close unless both parties asked to keep them

Documents both parties asked to keep go with the records, after 7 years.
Before the 90 days are up, nothing is deleted.

```quint
pure def canAskToKeep(r: Records, by: Actor): bool = isParty(by) and r.closed and not(r.demo) and r.docsHeld
pure def askToKeep(r: Records, by: Actor): Records = { ...r, keepAsks: r.keepAsks.union(Set(by)), log: r.log.append(KeepAsked({ party: by })) }
pure def alwaysDocumentsGoWhenDue(r: Records): bool =
  (r.started and r.today >= documentsDue(r) and not(bothKeep(r))) implies not(r.docsHeld)
pure def alwaysDocumentsStayUntilDue(r: Records): bool =
  (not(r.started) or r.today < documentsDue(r)) implies r.docsHeld
pure def sometimesDocumentsDeleted(r: Records): bool = r.closed and not(r.docsHeld)
pure def sometimesDocumentsKept(r: Records): bool = r.closed and r.docsHeld and r.today >= documentsDue(r)
```

### A demo upload is deleted within 7 days

```quint
pure def alwaysDemoUploadGoneAfterSevenDays(r: Records): bool =
  (r.demo and r.today >= r.since + DEMO_DAYS) implies not(r.docsHeld)
pure def sometimesDemoUploadDeleted(r: Records): bool = r.demo and not(r.docsHeld)
pure def isDeletedEntry(e: Entry): bool = match e { | Deleted(_) => true | _ => false }
```

### Real material ends a demo upload

When real material arrives in a store that holds a demo upload — a contract
or a party's submission or private limit landing there before any close —
the demo upload's documents are deleted at once and the demo clock ends:
the record is no longer a demo and has not started, and its clock is reset
to the dispute's own day count (`today` back to 0, where the demo's epoch
day would otherwise refuse every later close and clock step), so the
dispute can thereafter close and retention counts from the close like any
real dispute, with the real documents and private limits deleted at close
+ 90 days (unless both parties asked to keep them) and the records at
close + 7 years. The demo clock must never delete real material, and a demo upload
never shares a store with real material standing in it: the shell refuses a
demo upload where real material already stands, and ends the demo clock
before the first real material is stored.

```quint
pure def canClearDemo(r: Records, by: Actor): bool = by == Platform and r.demo and not(r.closed)
pure def clearDemo(r: Records, by: Actor): Records =
  { ...r, demo: false, started: false, since: 0, today: 0, docsHeld: true,
    log: if (r.docsHeld) r.log.append(Deleted({ what: Documents, day: r.today })) else r.log }
pure def stepEndingTheDemoClockEndsNoStart(before: Records, after: Records): bool =
  (before.demo and not(after.demo)) implies (not(after.started) and not(after.closed) and after.today == 0 and after.docsHeld and after.recordsHeld)
pure def sometimesDemoEndedForRealMaterial(r: Records): bool =
  not(r.demo) and not(r.started) and not(r.closed) and r.log.some(isDeletedEntry)
pure val eval_witness_sometimesDemoEndedForRealMaterial = (("startDemo", Platform, 1), ("clearDemo", Platform))
```

### Records are kept for 7 years

The named records are kept, encrypted under the dispute's own key, for
7 years after close, then deleted: the sealed record, the final proposal
(the live and delivered bytes and the ids of the documents it quoted), the
proposal's review record and award disclosure, the company checks and
company names, the signature envelopes and award signatures, the legacy
anchor-signer keys, release notices and fake-chain anchor answers, and the
encryption key itself. The audit logs are not among the named records the
7-year deletion removes: the audit logs (this machine's log, the dispute
machine's log, the submission log and the API-token audit log) are kept
encrypted under the dispute's separate audit-log key, which that deletion
does not remove, so the logs remain readable after the named records go. What the rules here pin about the logs is
that this machine's log still carries a `Deleted(Archive)` entry once the
records have gone (`alwaysAuditLogKeptAfterRecordsGo`), that a standing
seal's hash and timestamp entries remain in it while the seal stands (the
seal headings below), and that a deletion is logged only as what was
deleted and the day (the next heading); the dispute machine's log is
append-only in [the dispute story](./dispute.md). The shell's sweep names
the keys it deletes for this effect (`ENCRYPTED_RECORD_KEYS` and
`ENCRYPTED_RECORD_PREFIXES` in `src/documents.ts`, with the sealed record
and the encryption key) and the shell tests check that those keys and the
key are gone at 7 years while the logs still read back.

```quint
pure def alwaysRecordsKeptSevenYears(r: Records): bool =
  (not(r.closed) or r.today < r.since + RECORD_DAYS) implies r.recordsHeld
pure def alwaysRecordsGoAfterSevenYears(r: Records): bool =
  (r.closed and r.today >= r.since + RECORD_DAYS) implies not(r.recordsHeld)
pure def sometimesRecordsDeleted(r: Records): bool = r.closed and not(r.recordsHeld)
pure def isArchiveDeletedEntry(e: Entry): bool = match e { | Deleted(x) => x.what == Archive | _ => false }
pure def alwaysAuditLogKeptAfterRecordsGo(r: Records): bool =
  (r.closed and not(r.recordsHeld)) implies r.log.some(isArchiveDeletedEntry)
```

### A deletion entry in the audit log holds none of the deleted content

A deletion is logged as what was deleted (documents, or the archived
records) and the
day, never the content: the entry has no field that could hold it.

```quint
pure def stepEveryDeletionIsLogged(before: Records, after: Records, out: List[Effect]): bool =
  (out.includes(DeleteDocuments) implies after.log.includes(Deleted({ what: Documents, day: after.today })))
    and (out.includes(DeleteRecords) implies after.log.includes(Deleted({ what: Archive, day: after.today })))
```

## Story: Seal the rejected proposal for a later tribunal

> As a party under a cost-penalty clause, I want a tamper-evident record of
> the proposal the other side rejected, opened only after the merits are
> decided, so that costs can follow the result without breaking
> confidentiality.

### A sealed record exists only when the clause opted in and the proposal was not accepted

The platform seals with the two timestamp tokens it obtained for the hash
(the rule below). The hash is the SHA-256 of the sealed record together
with a random salt kept beside the seal, the two authorities are the
names of the timestamping authorities from which tokens were obtained and
verified against that hash before sealing, and `tokensVerified` records
that both verifications passed at the boundary. A guessed proposal text
cannot be confirmed against the public hash without the salt.

```quint
pure val hashValues = Set("aa11", "bb22")
pure val tsa1Values = Set("DigiCert", "FreeTSA")
pure val tsa2Values = Set("Sectigo", "FreeTSA")
pure def canSeal(r: Records, by: Actor, hash: str, tsa1: str, tsa2: str, tokensVerified: bool): bool =
  by == Platform and r.closed and r.costPenalty and not(r.accepted) and r.seal == NoSeal and r.recordsHeld and hash != "" and tsa1 != "" and tsa2 != "" and tsa1 != tsa2 and tokensVerified
pure def seal(r: Records, by: Actor, hash: str, tsa1: str, tsa2: str, tokensVerified: bool): Records =
  { ...r, seal: Sealed, sealHash: hash, tsaFirst: tsa1, tsaSecond: tsa2,
    log: r.log.append(SealAnchored({ hash: hash })).append(Timestamped({ hash: hash, first: tsa1, second: tsa2 })) }
pure def alwaysSealOnlyWithCostPenalty(r: Records): bool = r.seal != NoSeal implies (r.costPenalty and r.closed and not(r.accepted))
pure def sometimesSealed(r: Records): bool = r.seal == Sealed
pure val eval_witness_sometimesSealed = (("close", Platform, 1, false, true), ("seal", Platform, "aa11", "DigiCert", "Sectigo", true))
```

### Its hash is in the audit log

```quint
pure def alwaysSealHashLogged(r: Records): bool = r.seal != NoSeal implies r.log.includes(SealAnchored({ hash: r.sealHash }))
```

### The seal is timestamped by two independent authorities

The platform hashes the sealed record together with a random salt and gets
an RFC 3161 timestamp token for that hash from two independent
timestamping authorities, so trusting the platform, or any one authority,
is not needed to show the record existed unchanged at that time. Only the
hash leaves the platform. The tokens are kept with the seal and verified
again when it is released: imprint, echoed nonce, and the authority's
CMS signature against the certificate the token carries, whose subject
must name that authority. Chaining that certificate to the authority's
public root is the owner's live trust-anchor setup (ticket 19, Blocked
on owner); until it is pinned, a token's signature proves the token was
signed by the key of the certificate it carries, naming that authority.

```quint
pure def alwaysSealTimestampedTwice(r: Records): bool =
  r.seal != NoSeal implies
    (r.tsaFirst != r.tsaSecond and r.log.includes(Timestamped({ hash: r.sealHash, first: r.tsaFirst, second: r.tsaSecond })))
```

### An on-chain anchor is recorded only for the seal's own hash, once finalized

While the record is sealed, either party may also anchor its hash on
Ethereum or Solana, on both, or on neither; the parties need not agree. The
platform builds the transaction (on Ethereum a zero-value self-send whose
data is the hash, on Solana a Memo instruction) and the party signs and
pays for it in its own wallet. The platform holds no wallet and pays no
fees. The transaction carries the salted hash and nothing else: no
platform name and no dispute id. The platform records the anchor only after
its own read-only query shows the transaction finalized with exactly the
seal's hash, and checks it again when the seal is released. The anchor is
credited to the party only where that same query shows the transaction
was sent by the wallet address bound to that party when the anchor was
built (`signerVerified`): an address bound at a successful build stands
for that party on that chain — correctable only until that party's
first anchor on the chain is recorded, and never nameable by the other
party — so a transaction is credited only to the party its sending
wallet is bound to.

The binding is records state, modelled here as pure defs over
`anchorSigners`: `canBindAnchorSigner` is the exact policy the shell
applies at a successful build (the shell records the binding through
`bindAnchorSigner` where the guard allows it, and refuses the build
where it does not), and `recordAnchor` names the sending wallet
(`signer`) and requires it to be the wallet bound to that party on
that chain, beside `signerVerified` recording that the platform's own
query showed the transaction came from it. Wallet addresses reach the
machine normalized at the boundary — Ethereum addresses lowercased,
Solana addresses exact — so the model compares them as exact strings.
`alwaysOneSignerPerPartyAndChain` and
`alwaysSignerBoundToAtMostOneParty` are the binding invariants:
one wallet per party per chain, and no wallet bound to both parties
on one chain. Rebinding the same address is allowed whenever binding
is allowed at all (while the record stands sealed and held); binding
a different address is refused once that party has a recorded anchor
on the chain, and refused in every case where the other party's
binding already names that address.

```quint
pure val txValues = Set("txaa11", "txbb22")
pure val txHashValues = Set("aa11", "bb22")
pure val signerValues = Set("signer-a", "signer-b")
pure def signerBoundTo(r: Records, party: Actor, chain: Chain, signer: str): bool =
  r.anchorSigners.some(b => b.party == party and b.chain == chain and b.signer == signer)
pure def boundSigner(r: Records, party: Actor, chain: Chain): str =
  r.anchorSigners.foldl("", (acc, b) => if (b.party == party and b.chain == chain) b.signer else acc)
pure def canBindAnchorSigner(r: Records, by: Actor, party: Actor, chain: Chain, signer: str): bool =
  by == Platform and isParty(party) and signer != "" and r.seal == Sealed and r.recordsHeld
    and not(r.anchorSigners.some(b => b.chain == chain and b.signer == signer and b.party != party))
    and (not(r.anchorSigners.some(b => b.party == party and b.chain == chain and b.signer != signer))
      or not(r.anchors.some(a => a.party == party and a.chain == chain)))
pure def bindAnchorSigner(r: Records, by: Actor, party: Actor, chain: Chain, signer: str): Records =
  val kept = r.anchorSigners.foldl(List(), (acc, b) => if (b.party == party and b.chain == chain) acc else acc.append(b))
  { ...r, anchorSigners: kept.append({ party: party, chain: chain, signer: signer }) }
pure def canRecordAnchor(r: Records, by: Actor, party: Actor, chain: Chain, tx: str, txHash: str, finalized: bool, signer: str, signerVerified: bool): bool =
  by == Platform and isParty(party) and r.seal == Sealed and r.recordsHeld and finalized and tx != "" and txHash == r.sealHash and signer != "" and signerBoundTo(r, party, chain, signer) and signerVerified
pure def recordAnchor(r: Records, by: Actor, party: Actor, chain: Chain, tx: str, txHash: str, finalized: bool, signer: str, signerVerified: bool): Records =
  { ...r, anchors: r.anchors.append({ chain: chain, party: party, tx: tx, hash: txHash }),
    log: r.log.append(ChainAnchored({ chain: chain, party: party, tx: tx })) }
pure def alwaysAnchorsCarryTheSealHash(r: Records): bool =
  (r.seal == NoSeal implies r.anchors == List())
    and r.anchors.every(a => a.hash == r.sealHash and isParty(a.party))
pure def alwaysOneSignerPerPartyAndChain(r: Records): bool =
  r.anchorSigners.every(b => isParty(b.party) and b.signer != ""
    and r.anchorSigners.every(o => not(o.party == b.party and o.chain == b.chain) or o.signer == b.signer))
pure def alwaysSignerBoundToAtMostOneParty(r: Records): bool =
  r.anchorSigners.every(b => r.anchorSigners.every(o => not(o.chain == b.chain and o.signer == b.signer) or o.party == b.party))
pure def alwaysAnchorPartyHasBoundSigner(r: Records): bool =
  r.anchors.every(a => r.anchorSigners.some(b => b.party == a.party and b.chain == a.chain and b.signer != ""))
pure def sometimesSignerBound(r: Records): bool = r.anchorSigners != List()
pure val eval_witness_sometimesSignerBound = (("close", Platform, 1, false, true), ("seal", Platform, "aa11", "DigiCert", "Sectigo", true), ("bindAnchorSigner", Platform, Claimant, Ethereum, "signer-a"))
pure def sometimesAnchoredOnChain(r: Records): bool = r.anchors != List()
pure val eval_witness_sometimesAnchoredOnChain = (("close", Platform, 1, false, true), ("seal", Platform, "aa11", "DigiCert", "Sectigo", true), ("bindAnchorSigner", Platform, Claimant, Ethereum, "signer-a"), ("recordAnchor", Platform, Claimant, Ethereum, "txaa11", "aa11", true, "signer-a", true))
```

### It is released only on a joint request or a tribunal's order after the merits

Design doc §15, item 3, assumed in ticket 19. The operator records a
tribunal's order only when the order says the merits are decided. Before
either release the shell re-verifies both stored timestamp tokens against
the seal hash and re-checks every recorded anchor by its own read-only
query; `tokensVerified` and `anchorsVerified` record that both checks
passed (the second holds vacuously where no anchor was recorded, and
where a recorded anchor's chain could not be reached at the re-check or
the transaction has aged out of the node's lookup window — it was
verified finalized when recorded — so anchoring never blocks a release
by being absent or unreachable; an anchor that is reached and found
unfinalized, or carrying other data, does refuse the release until it
stands right).

```quint
pure def canAskToUnseal(r: Records, by: Actor): bool = isParty(by) and r.seal == Sealed
pure def askToUnseal(r: Records, by: Actor): Records = { ...r, unsealAsks: r.unsealAsks.union(Set(by)) }
pure def canUnsealJointly(r: Records, by: Actor, tokensVerified: bool, anchorsVerified: bool): bool = by == Platform and r.seal == Sealed and bothParties(r.unsealAsks) and tokensVerified and anchorsVerified
pure def unsealJointly(r: Records, by: Actor, tokensVerified: bool, anchorsVerified: bool): Records = { ...r, seal: Unsealed({ reason: JointRequest }), log: r.log.append(SealReleased({ reason: JointRequest })) }
pure def canUnsealByOrder(r: Records, by: Actor, meritsDecided: bool, tokensVerified: bool, anchorsVerified: bool): bool = by == Operator and r.seal == Sealed and meritsDecided and tokensVerified and anchorsVerified
pure def unsealByOrder(r: Records, by: Actor, meritsDecided: bool, tokensVerified: bool, anchorsVerified: bool): Records =
  { ...r, seal: Unsealed({ reason: TribunalOrder }), log: r.log.append(SealReleased({ reason: TribunalOrder })) }
pure def alwaysJointReleaseHadBothAsks(r: Records): bool =
  r.seal == Unsealed({ reason: JointRequest }) implies bothParties(r.unsealAsks)
pure def stepOnlyTheseReleaseTheSeal(before: Records, after: Records): bool =
  (before.seal == Sealed and after.seal != Sealed) implies (after.seal == Unsealed({ reason: JointRequest }) or after.seal == Unsealed({ reason: TribunalOrder }))
pure def sometimesUnsealedByOrder(r: Records): bool = r.seal == Unsealed({ reason: TribunalOrder })
pure val eval_witness_sometimesUnsealedByOrder = (("close", Platform, 1, false, true), ("seal", Platform, "aa11", "DigiCert", "Sectigo", true), ("unsealByOrder", Operator, true, true, true))
```
