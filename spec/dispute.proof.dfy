// spec/dispute.md, "A Mode B result binds only when every party signed the same version"
lemma sign_ensures(d: Dispute, by_: submissions_Actor, authority: bool, channel: submissions_Channel)
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysADraftIsBlank(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysNothingRunsBeforeOpen(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysNoProposalBeforeARun(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysARunHasStartedOnceDrafting(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysTimeIsNotNegative(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysOnlyEligibleDisputes(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysFiledWithAcknowledgedNotice(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysNoClauseMeansDefaults(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysRealRunsArePaid(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysJoinDeadlineFollowsProofOfService(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysJoinedRespondentAcknowledgedAndPaid(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAbsenceNeedsClauseAndService(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAbsentProposalIsLabelled(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysWentAheadWithoutIsLogged(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAbsentRespondentBindsNobodyInModeB(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysModelIsDefaultClauseOrJoint(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysRunsUseTheDisputeModel(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAtMostThreeRounds(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysProposalsCiteEvidence(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysBothPartiesGetTheSameProposal(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysDemoNeverBinds(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysDemoProposalsAreStamped(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysCrossCheckOnlyWhenApplies(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysEscalationMeansCrossCheck(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysReviewLabelMatchesApproval(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysDeliveredSaysWhetherReviewed(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAssignedNeutralWasClearedAndDisclosed(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysReleasedAtTheDeadline(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysClosedHasADate(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysReleasedIsRecorded(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysVerificationPassesAreLogged(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysSettledMeansBothSignedTheSameVersion(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysSignersWereVerified(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysSignaturesAreLogged(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAwardAdoptedByANamedArbitrator(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAwardRestsOnEvidence(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysCaliforniaAwardConfirmed(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysAwardWaitedForVerification(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> alwaysVerificationDecisionIsLogged(sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepAuditLogIsAppendOnly(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepInvitationWaitsForAgreement(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepRulesVersionPinned(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepFeeFixedAtFiling(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepNoPaymentRequestToAnAbsentRespondent(d, sign(d, by_, authority, channel), []))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepGoingAheadCollectsNoPayment(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepMeritsFixedWithinAVersion(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepDraftingRecordsTheCrossCheck(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepDeliveredOnlyIfReviewedWhenRequired(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepAssignmentIsLogged(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepExtensionTakesBothParties(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepClosedStaysClosed(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepFailedCheckKeepsEarlierPass(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepNewVersionCancelsSignatures(d, sign(d, by_, authority, channel)))
  ensures (inv(d) ==> canSign(d, by_, authority, channel) ==> stepSettledVersionNeverChanges(d, sign(d, by_, authority, channel)))
{
  reveal Std.Collections.Seq.Filter();
  var after := sign(d, by_, authority, channel);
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

// spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"
lemma verifyCompany_ensures(d: Dispute, by_: submissions_Actor, party: submissions_Actor, passed: bool)
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysADraftIsBlank(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysNothingRunsBeforeOpen(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysNoProposalBeforeARun(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysARunHasStartedOnceDrafting(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysTimeIsNotNegative(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysOnlyEligibleDisputes(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysFiledWithAcknowledgedNotice(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysNoClauseMeansDefaults(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysRealRunsArePaid(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysJoinDeadlineFollowsProofOfService(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysJoinedRespondentAcknowledgedAndPaid(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAbsenceNeedsClauseAndService(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAbsentProposalIsLabelled(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysWentAheadWithoutIsLogged(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAbsentRespondentBindsNobodyInModeB(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysModelIsDefaultClauseOrJoint(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysRunsUseTheDisputeModel(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAtMostThreeRounds(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysProposalsCiteEvidence(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysBothPartiesGetTheSameProposal(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysDemoNeverBinds(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysDemoProposalsAreStamped(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysCrossCheckOnlyWhenApplies(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysEscalationMeansCrossCheck(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysReviewLabelMatchesApproval(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysDeliveredSaysWhetherReviewed(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAssignedNeutralWasClearedAndDisclosed(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysReleasedAtTheDeadline(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysClosedHasADate(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysReleasedIsRecorded(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysVerificationPassesAreLogged(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysSettledMeansBothSignedTheSameVersion(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysSignersWereVerified(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysSignaturesAreLogged(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAwardAdoptedByANamedArbitrator(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAwardRestsOnEvidence(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysCaliforniaAwardConfirmed(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysAwardWaitedForVerification(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> alwaysVerificationDecisionIsLogged(verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepAuditLogIsAppendOnly(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepInvitationWaitsForAgreement(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepRulesVersionPinned(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepFeeFixedAtFiling(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepNoPaymentRequestToAnAbsentRespondent(d, verifyCompany(d, by_, party, passed), []))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepGoingAheadCollectsNoPayment(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepMeritsFixedWithinAVersion(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepDraftingRecordsTheCrossCheck(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepDeliveredOnlyIfReviewedWhenRequired(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepAssignmentIsLogged(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepExtensionTakesBothParties(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepClosedStaysClosed(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepFailedCheckKeepsEarlierPass(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepNewVersionCancelsSignatures(d, verifyCompany(d, by_, party, passed)))
  ensures (inv(d) ==> canVerifyCompany(d, by_, party, passed) ==> stepSettledVersionNeverChanges(d, verifyCompany(d, by_, party, passed)))
{
  reveal Std.Collections.Seq.Filter();
  if inv(d) && canVerifyCompany(d, by_, party, passed) {
    var after := verifyCompany(d, by_, party, passed);
    forall p | p in after.verified
      ensures CompanyVerifiedEntry(p, true) in after.log
    {
    }
  }
}
