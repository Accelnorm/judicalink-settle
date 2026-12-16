// spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute starts open and needs no payment"; spec/citations.md, "Story: Check every citation before a proposal is shown"
// The three ready-made demo disputes a visitor can open without signing up. Every party, document and figure here
// is invented for the demo and marked demo; no real party or customer material is in this file. The legal
// authorities each side and the neutral step cite are public citation texts, checked before they are shown.
import type { Actor, Doc } from "../gen/submissions.ts";
import {
  CITATION_ELLIOTT,
  CITATION_FOOD_SAFETY,
  CITATION_GMG,
  CITATION_LEWIS_JORGE,
  CITATION_MADE_UP,
  CITATION_MARKBOROUGH,
  CITATION_MURRAYS_IRON,
  CITATION_OSBORN,
  CITATION_PGE,
  CITATION_WALLER,
} from "./citations.ts";

export type DemoId = "safe" | "saas" | "services";

/** One document on a demo dispute's shared record: the spec's Doc, with the title and text the page and the prompt show. */
export interface DemoEvidence extends Doc {
  readonly title: string;
  readonly text: string;
}

/** The recorded case one side's advocate makes in a demo dispute: the evidence and the legal authorities it cites. */
export interface DemoAdvocateCase {
  readonly text: string;
  readonly evidence: readonly number[];
  readonly citations: readonly string[];
}

/** The recorded merits inputs of a demo dispute: the neutral step's structured answer before any arithmetic. */
export interface DemoMeritsInputs {
  readonly chancePercent: number;
  readonly damages: number;
  readonly claimantCosts: number;
  readonly respondentCosts: number;
  readonly timeAdjustment: number;
  readonly evidence: readonly number[];
  readonly citations: readonly string[];
}

export interface DemoCase {
  readonly id: DemoId;
  readonly title: string;
  readonly blurb: string;
  readonly highlight: string;
  readonly amount: number;
  readonly claimant: string;
  readonly respondent: string;
  readonly evidence: readonly DemoEvidence[];
  readonly claimantCase: DemoAdvocateCase;
  readonly respondentCase: DemoAdvocateCase;
  readonly merits: DemoMeritsInputs;
}

/** The dispute's documents as the spec's Doc record: id, owner and tier, nothing else. */
export function demoDocs(demo: DemoCase): Doc[] {
  return demo.evidence.map(({ id, owner, tier }) => ({ id, owner, tier }));
}

/** The demo case called `id`, or undefined where the id names no ready-made dispute. */
export function demoCase(id: string): DemoCase | undefined {
  return DEMO_CASES.find((demo) => demo.id === id);
}

export const DEMO_CASES: readonly DemoCase[] = [
  {
    id: "safe",
    title: "SAFE conversion price",
    blurb: "An investor says a SAFE should convert at its valuation cap; the company converted at the later financing price.",
    highlight: "Catches 1 fabricated citation before display",
    amount: 250000,
    claimant: "Harborlight Ventures",
    respondent: "Launchpad Robotics, Inc.",
    evidence: [
      {
        id: 1,
        owner: "Claimant",
        tier: "Shared",
        title: "SAFE agreement, cap and discount clause",
        text: "The SAFE gives the holder shares at a conversion price set by a $8M valuation cap, or by a 20% discount to the next equity financing price, whichever gives the lower price. No side letter changes the cap.",
      },
      {
        id: 2,
        owner: "Respondent",
        tier: "Shared",
        title: "Qualifying financing term sheet",
        text: "A later equity financing priced the shares as if the company were worth $12M before the financing. The company says that financing is the conversion event.",
      },
      {
        id: 3,
        owner: "Respondent",
        tier: "Shared",
        title: "Conversion notice",
        text: "Ten days after the financing closed the company sent a conversion notice, converting the SAFE at the financing price rather than at the cap price.",
      },
    ],
    claimantCase: {
      text: "The cap was the bargain: at a $12M financing valuation the $8M cap in evidence 1 produces a lower conversion price than the financing price, so the holder converts at the cap. The term sheet in evidence 2 proves the valuation that makes the cap the lower price, and the notice in evidence 3 applies the wrong one.",
      evidence: [1, 2, 3],
      citations: [CITATION_OSBORN, CITATION_ELLIOTT, CITATION_MADE_UP],
    },
    respondentCase: {
      text: "The financing price governs unless the holder shows the cap was actually lower on the conversion date, which the cap language in evidence 1 alone does not prove. The notice in evidence 3 converts at the term-sheet price in evidence 2, on time and by the clause's own terms.",
      evidence: [1, 2, 3],
      citations: [CITATION_GMG, CITATION_OSBORN],
    },
    merits: {
      chancePercent: 60, damages: 250000, claimantCosts: 12000, respondentCosts: 10000, timeAdjustment: -4000,
      evidence: [1, 2], citations: [CITATION_OSBORN, CITATION_ELLIOTT],
    },
  },
  {
    id: "saas",
    title: "SaaS uptime commitment",
    blurb: "A customer missed-uptime claim under a SaaS agreement: agreed uptime, the outage record, and what credits are owed.",
    highlight: "Weighs exclusive-remedy cap vs. outage logs",
    amount: 90000,
    claimant: "Riverside Health Clinics",
    respondent: "Cloudcourse, Inc.",
    evidence: [
      {
        id: 1,
        owner: "Respondent",
        tier: "Shared",
        title: "MSA uptime clause",
        text: "The agreement promises 99.9% monthly uptime, measured on the provider status page, with service credits of 10% to 30% of monthly fees for misses and a termination right after chronic misses.",
      },
      {
        id: 2,
        owner: "Claimant",
        tier: "Shared",
        title: "Status-page export for March",
        text: "The export shows 99.2% uptime in March, including a 41-hour outage, and three earlier months below 99.9%.",
      },
      {
        id: 3,
        owner: "Claimant",
        tier: "Shared",
        title: "Credit and loss summary",
        text: "Monthly fees were $7,500. The customer claims $27,500 in service credits and $62,500 in rescheduling and overtime losses caused by the outage.",
      },
      {
        id: 4,
        owner: "Respondent",
        tier: "Shared",
        title: "Provider incident report",
        text: "The provider attributes the outage to a failure in a third-party network outside its data centers and says the service credits are the exclusive remedy for missed uptime.",
      },
    ],
    claimantCase: {
      text: "Uptime below the promised 99.9% is not disputed: the provider's own status export in evidence 2 shows 99.2% and a 41-hour outage. Under evidence 1 that miss earns credits and, repeated over four months, supports the termination right; the losses in evidence 3 are the foreseeable cost of a two-day outage during clinic hours.",
      evidence: [1, 2, 3],
      citations: [CITATION_LEWIS_JORGE, CITATION_WALLER],
    },
    respondentCase: {
      text: "The clause in evidence 1 makes service credits the remedy for a missed month, and the incident report in evidence 4 shows the outage came from a third-party network failure outside the provider's data centers. The export in evidence 2 proves a bad month, not a breach of the measured commitment as the parties defined it.",
      evidence: [1, 4],
      citations: [CITATION_FOOD_SAFETY, CITATION_MARKBOROUGH],
    },
    merits: {
      chancePercent: 70, damages: 90000, claimantCosts: 8000, respondentCosts: 7000, timeAdjustment: -3000,
      evidence: [1, 2, 4], citations: [CITATION_FOOD_SAFETY, CITATION_LEWIS_JORGE],
    },
  },
  {
    id: "services",
    title: "Unpaid services invoice",
    blurb: "A services firm delivered and invoiced $48,000; the client accepted, used the work, then refused to pay over defects listed later.",
    highlight: "Balances acceptance & use against late defects",
    amount: 48000,
    claimant: "Studio Fern",
    respondent: "Attic Records, LLC",
    evidence: [
      {
        id: 1,
        owner: "Claimant",
        tier: "Shared",
        title: "Services agreement and statement of work",
        text: "The client agreed to pay $48,000 for a brand and website package, delivered in milestones on the dates in the statement of work.",
      },
      {
        id: 2,
        owner: "Claimant",
        tier: "Shared",
        title: "Final invoice and acceptance email",
        text: "The final invoice was sent with the delivered files. The client replied that the work looked great and put the site into production for two weeks.",
      },
      {
        id: 3,
        owner: "Respondent",
        tier: "Shared",
        title: "Defect list sent after the invoice",
        text: "Six weeks after acceptance the client listed minor defects and refused payment in full until every listed item was fixed.",
      },
    ],
    claimantCase: {
      text: "The package was delivered, invoiced and accepted: evidence 1 fixes the $48,000 price and evidence 2 shows acceptance and two weeks of production use. Refusing the whole invoice six weeks later over the minor defects in evidence 3 is not a right the agreement gives.",
      evidence: [1, 2],
      citations: [CITATION_MURRAYS_IRON, CITATION_WALLER],
    },
    respondentCase: {
      text: "Payment was due for a package that worked, and the defect list in evidence 3 shows items still outstanding. The agreement in evidence 1 ties the final milestone to completed delivery, so withholding until cure is justified even though the acceptance email in evidence 2 was warm.",
      evidence: [1, 3],
      citations: [CITATION_PGE, CITATION_WALLER],
    },
    merits: {
      chancePercent: 80, damages: 48000, claimantCosts: 5000, respondentCosts: 4000, timeAdjustment: -1400,
      evidence: [1, 2, 3], citations: [CITATION_MURRAYS_IRON, CITATION_PGE],
    },
  },
];

/** The side named by a demo case's party label, for display beside each advocate's case. */
export function partyLabel(demo: DemoCase, side: Actor): string {
  return side === "Claimant" ? demo.claimant : side === "Respondent" ? demo.respondent : side;
}
