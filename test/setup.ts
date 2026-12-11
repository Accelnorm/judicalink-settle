// SPEC.md, "Proofs, receipts and senders": the generated property tests of every Schema in gen/ (Schemas.<Type>).
// Effect 4.1.1 draws a set (a UniqueArray) by discarding draws that repeat an item, about one in ten per set, and a
// Dispute holds seven sets, so its draws are discarded far more often than Effect's default budget of discards
// allows. A larger budget changes no property and no number of runs: each test still checks as many values, all
// valid, and only spends more draws to find them.
import { Arbitrary } from "effect";

Arbitrary.configureGlobal({ check: { maxDiscards: 200_000 } });
