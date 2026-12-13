// spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
lemma keptBindingsMembership(s: seq<SignerBinding>, acc: seq<SignerBinding>, party: submissions_Actor, chain: Chain, x: SignerBinding)
  ensures (x in Std.Collections.Seq.FoldLeft((a: seq<SignerBinding>, b: SignerBinding) => (if ((b.party == party) && (b.chain == chain)) then a else (a + [b])), acc, s))
    <==> (x in acc || (x in s && !(x.party == party && x.chain == chain)))
  decreases |s|
{
  reveal Std.Collections.Seq.FoldLeft();
  if |s| > 0 {
    var acc2 := if ((s[0].party == party) && (s[0].chain == chain)) then acc else (acc + [s[0]]);
    keptBindingsMembership(s[1..], acc2, party, chain, x);
    if ((s[0].party == party) && (s[0].chain == chain)) {
      assert acc2 == acc;
    } else {
      assert acc2 == acc + [s[0]];
    }
    assert (x in s) == (x == s[0] || x in s[1..]);
  }
}

// spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
lemma bindAnchorSigner_ensures(r: Records, by_: submissions_Actor, party: submissions_Actor, chain: Chain, signer: string)
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysNothingHappensBeforeTheStart(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysADemoIsNeverClosedOrKept(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysAClosedRecordHasStarted(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysDocumentsGoWhenDue(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysDocumentsStayUntilDue(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysDemoUploadGoneAfterSevenDays(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysRecordsKeptSevenYears(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysRecordsGoAfterSevenYears(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysAuditLogKeptAfterRecordsGo(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysSealOnlyWithCostPenalty(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysSealHashLogged(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysSealTimestampedTwice(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysAnchorsCarryTheSealHash(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysOneSignerPerPartyAndChain(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysSignerBoundToAtMostOneParty(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysAnchorPartyHasBoundSigner(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> alwaysJointReleaseHadBothAsks(bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> stepEndingTheDemoClockEndsNoStart(r, bindAnchorSigner(r, by_, party, chain, signer)))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> stepEveryDeletionIsLogged(r, bindAnchorSigner(r, by_, party, chain, signer), []))
  ensures (inv(r) ==> canBindAnchorSigner(r, by_, party, chain, signer) ==> stepOnlyTheseReleaseTheSeal(r, bindAnchorSigner(r, by_, party, chain, signer)))
{
  if inv(r) && canBindAnchorSigner(r, by_, party, chain, signer) {
    reveal Std.Collections.Seq.FoldLeft();
    var after := bindAnchorSigner(r, by_, party, chain, signer);
    var kept := Std.Collections.Seq.FoldLeft((a: seq<SignerBinding>, b: SignerBinding) => (if ((b.party == party) && (b.chain == chain)) then a else (a + [b])), [], r.anchorSigners);
    var added := SignerBinding(party, chain, signer);
    assert after.anchorSigners == kept + [added];
    forall x | x in kept
      ensures x in r.anchorSigners && !(x.party == party && x.chain == chain)
    {
      keptBindingsMembership(r.anchorSigners, [], party, chain, x);
    }
    forall x | x in r.anchorSigners && !(x.party == party && x.chain == chain)
      ensures x in kept
    {
      keptBindingsMembership(r.anchorSigners, [], party, chain, x);
    }
  }
}

// spec/records.md, "Records are kept for 7 years"
lemma clock_ensures(r: Records, by_: submissions_Actor, day: int)
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysNothingHappensBeforeTheStart(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysADemoIsNeverClosedOrKept(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysAClosedRecordHasStarted(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysDocumentsGoWhenDue(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysDocumentsStayUntilDue(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysDemoUploadGoneAfterSevenDays(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysRecordsKeptSevenYears(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysRecordsGoAfterSevenYears(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysAuditLogKeptAfterRecordsGo(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysSealOnlyWithCostPenalty(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysSealHashLogged(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysSealTimestampedTwice(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysAnchorsCarryTheSealHash(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysOneSignerPerPartyAndChain(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysSignerBoundToAtMostOneParty(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysAnchorPartyHasBoundSigner(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> alwaysJointReleaseHadBothAsks(clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> stepEndingTheDemoClockEndsNoStart(r, clock(r, by_, day).state))
  ensures (inv(r) ==> canClock(r, by_, day) ==> stepEveryDeletionIsLogged(r, clock(r, by_, day).state, clock(r, by_, day).out))
  ensures (inv(r) ==> canClock(r, by_, day) ==> stepOnlyTheseReleaseTheSeal(r, clock(r, by_, day).state))
{
  if inv(r) && canClock(r, by_, day) {
    var after := clock(r, by_, day);
    var dropRecords := r.recordsHeld && r.closed && day >= r.since + RECORD_DAYS;
    if (after.state.closed && !after.state.recordsHeld) {
      if (dropRecords) {
        assert Deleted(Archive, day) in after.state.log;
        assert isArchiveDeletedEntry(Deleted(Archive, day));
      } else {
        assert after.state.recordsHeld == r.recordsHeld;
        assert after.state.closed == r.closed;
        assert alwaysAuditLogKeptAfterRecordsGo(r);
      }
    }
  }
}
