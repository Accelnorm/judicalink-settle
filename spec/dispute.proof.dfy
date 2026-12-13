// spec/dispute.md, "A Mode B result binds only when every party signed the same version"
lemma sign_ensures(d: Dispute, by_: submissions_Actor, authority: bool)
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysADraftIsBlank(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysNothingRunsBeforeOpen(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysNoProposalBeforeARun(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysARunHasStartedOnceDrafting(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysTimeIsNotNegative(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysOnlyEligibleDisputes(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysFiledWithAcknowledgedNotice(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysNoClauseMeansDefaults(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysRealRunsArePaid(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysJoinDeadlineFollowsProofOfService(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysJoinedRespondentAcknowledgedAndPaid(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAbsenceNeedsClauseAndService(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAbsentProposalIsLabelled(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysWentAheadWithoutIsLogged(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAbsentRespondentBindsNobodyInModeB(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysModelIsDefaultClauseOrJoint(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysRunsUseTheDisputeModel(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAtMostThreeRounds(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysProposalsCiteEvidence(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysBothPartiesGetTheSameProposal(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysDemoNeverBinds(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysDemoProposalsAreStamped(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysCrossCheckOnlyWhenApplies(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysEscalationMeansCrossCheck(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysReviewLabelMatchesApproval(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysDeliveredSaysWhetherReviewed(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAssignedNeutralWasClearedAndDisclosed(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysReleasedAtTheDeadline(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysClosedHasADate(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysReleasedIsRecorded(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysSettledMeansBothSignedTheSameVersion(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysSignersWereVerified(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysSignaturesAreLogged(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAwardAdoptedByANamedArbitrator(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAwardRestsOnEvidence(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysCaliforniaAwardConfirmed(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> alwaysAwardWaitedForVerification(sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepAuditLogIsAppendOnly(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepInvitationWaitsForAgreement(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepRulesVersionPinned(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepFeeFixedAtFiling(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepNoPaymentRequestToAnAbsentRespondent(d, sign(d, by_, authority), []))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepGoingAheadCollectsNoPayment(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepMeritsFixedWithinAVersion(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepDraftingRecordsTheCrossCheck(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepDeliveredOnlyIfReviewedWhenRequired(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepAssignmentIsLogged(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepExtensionTakesBothParties(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepClosedStaysClosed(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepNewVersionCancelsSignatures(d, sign(d, by_, authority)))
  ensures (inv(d) ==> canSign(d, by_, authority) ==> stepSettledVersionNeverChanges(d, sign(d, by_, authority)))
{
  reveal Std.Collections.Seq.Filter();
  var after := sign(d, by_, authority);
  forall s | s in after.signatures
    ensures s in d.signatures || s == by_
  {
  }
}
// spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"
lemma lawWithdrawnCrossCheckAskIsGone_ensures(d: Dispute, by_: submissions_Actor)
  ensures (lawWithdrawnCrossCheckAskIsGone(d, by_) == true)
{
  reveal Std.Collections.Seq.Filter();
  var after := withdrawCrossCheck(d, by_);
  forall s | s in after.crossCheckAsks
    ensures s != by_
  {
  }
}
