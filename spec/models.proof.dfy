// spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"
lemma SwapSharedRecord(docs: seq<submissions_Doc>)
  ensures submissions_sharedRecord(swapDocs(docs)) == swapDocs(submissions_sharedRecord(docs))
  decreases |docs|
{
  reveal Std.Collections.Seq.Filter();
  if |docs| > 0 {
    assert swapDocs(docs)[1..] == swapDocs(docs[1..]);
    SwapSharedRecord(docs[1..]);
    assert swapDocs([docs[0]] + submissions_sharedRecord(docs[1..])) == [swapOwner(docs[0])] + swapDocs(submissions_sharedRecord(docs[1..]));
  }
}

// spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"
lemma SwapConfidential(docs: seq<submissions_Doc>, side: submissions_Actor)
  requires submissions_isParty(side)
  ensures submissions_confidentialOf(swapDocs(docs), submissions_otherParty(side)) == swapDocs(submissions_confidentialOf(docs, side))
  decreases |docs|
{
  reveal Std.Collections.Seq.Filter();
  if |docs| > 0 {
    assert swapDocs(docs)[1..] == swapDocs(docs[1..]);
    SwapConfidential(docs[1..], side);
    assert swapDocs([docs[0]] + submissions_confidentialOf(docs[1..], side)) == [swapOwner(docs[0])] + swapDocs(submissions_confidentialOf(docs[1..], side));
  }
}

// spec/models.md, "Both advocates' inputs come from one builder with the parties swapped"
lemma lawAdvocatesAreSymmetric_ensures(docs: seq<submissions_Doc>, side: submissions_Actor, purpose: submissions_Purpose)
  ensures (lawAdvocatesAreSymmetric(docs, side, purpose) == true)
{
  if submissions_isParty(side) {
    SwapSharedRecord(docs);
    SwapConfidential(docs, side);
    assert submissions_otherParty(submissions_otherParty(side)) == side;
    assert swapDocs([]) == [];
  }
}
