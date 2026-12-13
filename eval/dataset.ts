// Evaluation dataset for ticket 22: about 50 entirely fictional disputes.
// Every party, company, figure and document text below was invented for this
// harness. No real customer material, no personal data and no contact details
// are in this file. Company names are invented combinations and documents are
// short summaries written for the harness, not excerpts from any real contract.
import { CROSS_CHECK_FLOOR } from "../gen/models.ts";
import { REVIEW_FLOOR } from "../gen/dispute.ts";
import type { DocumentView } from "../src/documents.ts";

export type EvalCategory = "SAFE" | "term-sheet" | "MSA" | "SaaS" | "services";
export type EvalMode = "ModeB" | "ModeD";
export type StrongerSide = "Claimant" | "Respondent" | "Even";

export interface EvalDocumentSpec {
  readonly id: number;
  readonly owner: "Claimant" | "Respondent";
  readonly tier: "Shared" | "Confidential";
  readonly title: string;
  readonly text: string;
}

export interface EvalCase {
  readonly id: string;
  readonly category: EvalCategory;
  readonly title: string;
  readonly claimantName: string;
  readonly respondentName: string;
  readonly amountInDispute: number;
  readonly mode: EvalMode;
  readonly crossCheckRequested: boolean;
  readonly reviewBand: "below-review-floor" | "at-or-above-review-floor";
  readonly crossCheckBand: "at-or-below-cross-check-floor" | "above-cross-check-floor";
  readonly summary: string;
  readonly documents: readonly EvalDocumentSpec[];
  readonly confidentialClaimantText: string;
  readonly confidentialRespondentText: string;
  readonly strongerSide: StrongerSide;
  readonly expectedChancePercent: number;
  readonly expectedChanceLow: number;
  readonly expectedChanceHigh: number;
  readonly expectedMeritsLow: number;
  readonly expectedMeritsHigh: number;
}

interface Scenario {
  readonly category: EvalCategory;
  readonly title: string;
  readonly amount: number;
  readonly mode: EvalMode;
  readonly crossCheck?: boolean;
  readonly chance: number;
  readonly clause: string;
  readonly claimantFact: string;
  readonly respondentFact: string;
  readonly correspondence: string;
}

const CLAIMANT_NAMES = [
  "Cedarline Ventures (fictional investor)",
  "North Pier Analytics LLC (fictional customer)",
  "Alder Meadow Health (fictional buyer)",
  "Fenwick Robotics Inc (fictional startup)",
  "Blue Granite Capital (fictional investor)",
  "Harbor & Pine Foods LLC (fictional client)",
  "Summit Relay Systems (fictional customer)",
  "Willow Creek Publishing (fictional counterparty)",
  "Granite Field Services (fictional client)",
  "Marlow Bay Logistics (fictional customer)",
] as const;

const RESPONDENT_POOL = [
  "Pinnacle Query Inc (fictional company)",
  "Silverfern Cloud LLC (fictional provider)",
  "Oakmere Manufacturing (fictional seller)",
  "Bright Quarry Software (fictional provider)",
  "Lattice Nine Labs (fictional startup)",
  "Copperlane Distribution (fictional supplier)",
  "Emberfield AI Inc (fictional company)",
  "Stonebridge Health IT (fictional vendor)",
  "Delta Courier Works (fictional contractor)",
  "Fern Hollow Capital Partners (fictional firm)",
  "Ridgeway Industrial Services (fictional contractor)",
  "Opal Creek Webworks (fictional agency)",
] as const;

const clampChance = (n: number): number => Math.min(95, Math.max(5, n));

const expectedMeritsBand = (amount: number, chance: number): readonly [number, number] => [
  Math.max(0, Math.round((amount * (chance - 25)) / 100)),
  Math.min(amount, Math.round((amount * (chance + 20)) / 100)),
];

function buildCase(index: number, s: Scenario): EvalCase {
  const id = `eval-${String(index + 1).padStart(3, "0")}`;
  const claimantName = CLAIMANT_NAMES[index % CLAIMANT_NAMES.length] ?? "Fictional claimant";
  const respondentName: string = RESPONDENT_POOL[index % RESPONDENT_POOL.length] ?? "Fictional respondent";
  const chanceLow = clampChance(s.chance - 15);
  const chanceHigh = clampChance(s.chance + 15);
  const [expectedMeritsLow, expectedMeritsHigh] = expectedMeritsBand(s.amount, s.chance);
  const strongerSide: StrongerSide = s.chance >= 60 ? "Claimant" : s.chance <= 40 ? "Respondent" : "Even";
  const confidentialClaimantText = `Claimant confidential priority for ${id}: prompt payment matters more than a public admission, and instalments over one quarter are acceptable if the amount is within the expected range.`;
  const confidentialRespondentText = `Respondent confidential priority for ${id}: avoiding a precedent for other counterparties matters more than the last amount, and a short payment window is acceptable once the figure is fixed.`;
  const docs: EvalDocumentSpec[] = [
    { id: 1, owner: "Claimant", tier: "Shared", title: "Signed agreement - clause relied on", text: s.clause },
    { id: 2, owner: "Respondent", tier: "Shared", title: "Transaction and performance record", text: s.respondentFact },
    { id: 3, owner: index % 2 === 0 ? "Claimant" : "Respondent", tier: "Shared", title: "Correspondence about the dispute", text: s.correspondence },
    { id: 4, owner: "Claimant", tier: "Shared", title: "Claimant factual statement", text: s.claimantFact },
    { id: 5, owner: "Claimant", tier: "Confidential", title: "Claimant confidential priorities", text: confidentialClaimantText },
    { id: 6, owner: "Respondent", tier: "Confidential", title: "Respondent confidential priorities", text: confidentialRespondentText },
  ];
  return {
    id,
    category: s.category,
    title: s.title,
    claimantName,
    respondentName,
    amountInDispute: s.amount,
    mode: s.mode,
    crossCheckRequested: s.crossCheck === true,
    reviewBand: s.amount >= REVIEW_FLOOR ? "at-or-above-review-floor" : "below-review-floor",
    crossCheckBand: s.amount > CROSS_CHECK_FLOOR ? "above-cross-check-floor" : "at-or-below-cross-check-floor",
    summary: `${s.title}. Amount in dispute $${s.amount.toLocaleString("en-US")}. ${s.correspondence}`,
    documents: docs,
    confidentialClaimantText,
    confidentialRespondentText,
    strongerSide,
    expectedChancePercent: s.chance,
    expectedChanceLow: chanceLow,
    expectedChanceHigh: chanceHigh,
    expectedMeritsLow,
    expectedMeritsHigh,
  };
}

const SCENARIOS: readonly Scenario[] = [
  { category: "SAFE", title: "SAFE cap against discount conversion price", amount: 250000, mode: "ModeB", chance: 75, clause: "The fictional SAFE converts at the lower of a $8M valuation cap price or a 20 percent discount to the next equity financing price. No side letter changes the cap.", claimantFact: "The investor says the later financing valued the company above the cap, so the cap price was lower and should have been used, giving the investor more shares than it received.", respondentFact: "The company says the financing closed at its price and the conversion notice applied that price, and the SAFE discount was the operative term on the conversion date.", correspondence: "The investor asked for a corrected share count after the financing; the company refused and pointed to its conversion notice." },
  { category: "SAFE", title: "SAFE most-favoured-nation side letter", amount: 180000, mode: "ModeB", chance: 35, clause: "The fictional SAFE contains an MFN clause only if a later SAFE gives a better cap before conversion. A separate email says future terms may be shared but does not promise them.", claimantFact: "The investor says a later investor received a lower cap and the MFN clause imports that cap retroactively.", respondentFact: "The company says the later instrument was a priced equity round, not a SAFE, so the MFN clause was never triggered.", correspondence: "Both sides exchanged the later term sheet; they disagree whether it is a SAFE within the clause." },
  { category: "SAFE", title: "SAFE side letter alleged in email", amount: 75000, mode: "ModeD", chance: 50, clause: "The fictional SAFE says amendments need a signed writing. The cap is $10M and the discount is 15 percent. No amendment is attached to the filed copy.", claimantFact: "The investor says a founder email promised a $7M cap for wiring funds the same day and that the promise should be honoured.", respondentFact: "The company says the email was an indicative draft, unsigned, and the signed SAFE controls.", correspondence: "The email chain shows urgency on the funding day but no signature block was completed." },
  { category: "SAFE", title: "SAFE conversion notice sent late", amount: 420000, mode: "ModeB", chance: 70, clause: "The fictional SAFE requires the company to send a conversion notice within five business days of a qualifying financing. Conversion occurs on the financing term-sheet date.", claimantFact: "The investor says relying on a notice sent nineteen days later changed the share count against it after the price had moved.", respondentFact: "The company says the notice was administrative, the financing date in the record fixes conversion, and no loss is shown.", correspondence: "The financing term sheet and the dated notice are both on the shared record." },
  { category: "SAFE", title: "SAFE pro rata participation right", amount: 60000, mode: "ModeB", chance: 30, clause: "The fictional SAFE grants a pro rata right only while the holder holds at least the original number of shares and only on notice of a financing allocation.", claimantFact: "The investor says it asked to buy its pro rata share and was given a smaller allocation than later investors.", respondentFact: "The company says the investor had sold part of its position and asked after the allocation deadline had passed.", correspondence: "The allocation email and the transfer record are the disputed documents." },
  { category: "SAFE", title: "Pre-money against post-money cap arithmetic", amount: 900000, mode: "ModeB", chance: 65, clause: "The fictional SAFE expresses the cap as a post-money valuation cap. The conversion formula in an exhibit uses the pre-money figure from the financing term sheet.", claimantFact: "The investor says the exhibit repeated an old drafting error and the post-money wording in the main clause controls the share count.", respondentFact: "The company says both parties calculated on the exhibit basis from the start and the investor accepted that basis in writing.", correspondence: "A spreadsheet on the record shows which basis each side used at signing." },
  { category: "SAFE", title: "SAFE payout on change of control", amount: 1200000, mode: "ModeD", chance: 40, crossCheck: true, clause: "The fictional SAFE pays the greater of the purchase amount times a price ratio or the amount the holder would receive on conversion, on a change of control before a financing.", claimantFact: "The investor says the acquisition closed and its contractual payout is due in cash, not acquirer stock.", respondentFact: "The company says the deal was an asset sale, not a change of control as defined, so no payout was triggered.", correspondence: "The acquisition agreement defines the transaction; the parties dispute which definition applies." },
  { category: "SAFE", title: "SAFE discount with no financing price floor", amount: 35000, mode: "ModeB", chance: 55, clause: "The fictional SAFE gives a 20 percent discount to the next equity round and states no minimum conversion price. The next round priced very low after a down round.", claimantFact: "The investor says the discount must still produce a meaningful share count and the company cannot use a related-party price for conversion.", respondentFact: "The company says the round was a genuine arm's-length financing and the clause has no floor to imply.", correspondence: "The financing investors are unrelated on the record provided." },
  { category: "SAFE", title: "SAFE holder asked for cash instead of shares", amount: 500000, mode: "ModeD", chance: 45, clause: "The fictional SAFE converts automatically on a qualifying financing. It gives no cash election except on a dissolution event defined in the agreement.", claimantFact: "The investor says the financing failed its minimum size, so no conversion event happened and its money should be returned.", respondentFact: "The company says the financing closed above the minimum in the term sheet and conversion was automatic.", correspondence: "The closing certificate records the amount actually raised." },
  { category: "SAFE", title: "SAFE assigned to an affiliate", amount: 2500000, mode: "ModeB", chance: 25, crossCheck: true, clause: "The fictional SAFE may be assigned only to an affiliate that assumes the agreement in writing before conversion, with notice to the company.", claimantFact: "The original investor says its affiliate is the same economic holder and the assignment notice was timely.", respondentFact: "The company says the assignee was not an affiliate at assignment and sent no written assumption until after conversion.", correspondence: "The assignment form and the affiliate chart are disputed." },

  { category: "term-sheet", title: "Term sheet exclusivity breach before signing", amount: 300000, mode: "ModeB", chance: 65, clause: "The fictional term sheet says exclusivity and confidentiality are binding while pricing and board terms are non-binding. Exclusivity runs for 45 days.", claimantFact: "The buyer says the seller negotiated with a rival during exclusivity and wasted the buyer's diligence costs.", respondentFact: "The seller says exclusivity expired before the rival contact and the term sheet never bound the sale price.", correspondence: "Dated messages show when the rival contact happened against the exclusivity window." },
  { category: "term-sheet", title: "Breakup fee promised in a draft term sheet", amount: 150000, mode: "ModeD", chance: 35, clause: "A draft fictional term sheet lists a breakup fee in brackets in a section marked subject to definitive documents. The signed version omits the fee.", claimantFact: "The buyer says the bracketed fee was agreed in substance and removed only by a clerical error.", respondentFact: "The seller says an omitted bracketed item in the signed version cannot be a binding fee.", correspondence: "The tracked changes between draft and signed versions are on the record." },
  { category: "term-sheet", title: "Working capital adjustment in an LOI", amount: 800000, mode: "ModeB", chance: 50, clause: "The fictional letter of intent defines working capital by reference to the last twelve months and says the definitive agreement will set the adjustment mechanics.", claimantFact: "The buyer says seasonal receivables inflated the reference figure and the adjustment should use a normalised month.", respondentFact: "The seller says the LOI adopted the twelve-month average expressly and the buyer priced that definition.", correspondence: "Monthly accounts for the reference period are shared." },
  { category: "term-sheet", title: "No-shop breach during a sale process", amount: 120000, mode: "ModeB", chance: 80, clause: "The fictional signed term sheet contains a binding 30-day no-shop clause and a binding confidentiality clause, with other commercial terms non-binding.", claimantFact: "The prospective buyer says the seller solicited a competing bid inside the no-shop window and disclosed confidential terms.", respondentFact: "The seller says the competing party approached it unsolicited and it sought legal advice immediately.", correspondence: "The inbound approach email is dated inside the window." },
  { category: "term-sheet", title: "Term sheet price superseded by definitive agreement", amount: 1000000, mode: "ModeD", chance: 20, clause: "The fictional definitive agreement states it supersedes all prior term sheets. The earlier term sheet priced the shares lower than the definitive agreement.", claimantFact: "The seller says the signed term sheet price was the deal and the definitive agreement copied a higher number by mistake.", respondentFact: "The buyer says both parties signed the definitive agreement with the higher price and an entire-agreement clause.", correspondence: "Both signed documents are on the record with the supersession clause highlighted." },
  { category: "term-sheet", title: "Earnout milestones in a term sheet", amount: 45000, mode: "ModeB", chance: 60, clause: "The fictional term sheet ties an earnout to the first commercial shipment and says the definitive agreement will define shipment.", claimantFact: "The seller says a paid pilot shipment in the quarter counts and the earnout is due.", respondentFact: "The buyer says the pilot was free evaluation units, not a commercial shipment as the parties discussed.", correspondence: "Shipping and invoice records show whether the pilot was paid for." },
  { category: "term-sheet", title: "Board seat promised in a term sheet", amount: 65000, mode: "ModeB", chance: 55, clause: "The fictional term sheet says the investor may nominate one director while it holds a threshold stake, subject to definitive stockholders documents.", claimantFact: "The investor says the nomination right was the point of the investment and the company removed it without cause.", respondentFact: "The company says the right was expressly subject to documents that were never signed in that form.", correspondence: "The negotiation emails show the board term was still open at signing." },
  { category: "term-sheet", title: "Termination fee when financing fails", amount: 175000, mode: "ModeD", chance: 40, clause: "The fictional term sheet makes a financing milestone a condition to closing and states a reverse termination fee only if the buyer fails to fund when financing is available.", claimantFact: "The seller says committed financing was available and the buyer chose not to close, so the fee is due.", respondentFact: "The buyer says a financing condition failed on its own terms, so no funding duty arose.", correspondence: "The commitment letter conditions are the disputed record." },
  { category: "term-sheet", title: "IP assignment promised before a spin-out", amount: 2000000, mode: "ModeB", chance: 70, crossCheck: true, clause: "The fictional term sheet promises assignment of listed background IP to the new company at closing, with a licence back for retained products.", claimantFact: "The new company says the listed patent family was never assigned and the retained-product licence does not cover it.", respondentFact: "The parent says the listed family was retained IP for an existing product line as both sides understood it.", correspondence: "The IP schedule and product list are both on the shared record." },
  { category: "term-sheet", title: "Milestone payment schedule for a licence", amount: 90000, mode: "ModeB", chance: 50, clause: "The fictional term sheet sets three milestone payments on signing, first shipment and regulatory clearance, and says dates are targets not conditions.", claimantFact: "The licensor says first shipment happened and the second milestone is due even though clearance is late.", respondentFact: "The licensee says the milestones were a package and payment was meant to follow clearance for the launch.", correspondence: "Shipment records and the clearance correspondence frame the dispute." },

  { category: "MSA", title: "Liability cap measured against fees paid", amount: 600000, mode: "ModeD", chance: 30, clause: "The fictional MSA caps direct damages at fees paid in the twelve months before the claim, except for IP infringement and confidentiality breaches which are uncapped.", claimantFact: "The customer says a confidentiality breach caused losses above the cap and the carve-out removes the limit.", respondentFact: "The supplier says the loss was ordinary service failure measured by the cap, not a confidentiality breach as defined.", correspondence: "The incident report categorises the failure the parties now dispute." },
  { category: "MSA", title: "IP infringement indemnity scope", amount: 350000, mode: "ModeB", chance: 75, clause: "The fictional MSA requires the supplier to indemnify claims that the service infringes IP, including a duty to procure the right or modify the service.", claimantFact: "The customer says a third-party claim targets the core service feature and the supplier refused to defend it.", respondentFact: "The supplier says the claim targets the customer's own content uploaded into the service, which the indemnity excludes.", correspondence: "The claim letter identifies the accused feature and content." },
  { category: "MSA", title: "Termination for convenience notice period", amount: 110000, mode: "ModeB", chance: 25, clause: "The fictional MSA allows either party to terminate for convenience on ninety days' notice after the first year, with fees payable through the notice period.", claimantFact: "The supplier says termination was effective immediately and lost fees through the notice period are due.", respondentFact: "The customer says it gave ninety days' notice in the letter and paid through that date.", correspondence: "The termination letter and payment ledger are the key documents." },
  { category: "MSA", title: "Change of control consent in an MSA", amount: 1500000, mode: "ModeB", chance: 45, crossCheck: true, clause: "The fictional MSA lets the customer terminate if the supplier undergoes a change of control, exercisable within sixty days of notice of the change.", claimantFact: "The customer says notice arrived late and its termination window should run from actual discovery.", respondentFact: "The supplier says public announcement started the sixty days and the customer slept on its right.", correspondence: "The announcement date and the customer's notice are compared." },
  { category: "MSA", title: "Service credits as exclusive remedy", amount: 80000, mode: "ModeB", chance: 35, clause: "The fictional MSA states service credits are the exclusive remedy for availability failures, while termination rights for repeated failures are in a separate clause.", claimantFact: "The customer says repeated outages over three months triggered termination and refund, not only credits.", respondentFact: "The supplier says the credits were paid monthly and the termination threshold was never met on the agreed measure.", correspondence: "Monthly uptime reports show whether the threshold was crossed." },
  { category: "MSA", title: "Security incident notice duty", amount: 900000, mode: "ModeD", chance: 65, clause: "The fictional MSA requires notice of a confirmed security incident within seventy-two hours and cooperation duties after notice.", claimantFact: "The customer says notice took eleven days and regulatory costs followed from the delay.", respondentFact: "The supplier says it notified within seventy-two hours of confirmation and earlier warnings were unconfirmed alerts.", correspondence: "The incident timeline distinguishes alert, confirmation and notice." },
  { category: "MSA", title: "Approved subcontractor liability", amount: 28000, mode: "ModeB", chance: 55, clause: "The fictional MSA allows listed subcontractors and states the supplier remains liable for their acts and omissions as for its own.", claimantFact: "The customer says an unlisted subcontractor handled the work and caused the defect, so the supplier is liable.", respondentFact: "The supplier says the subcontractor was listed in an exhibit the customer approved last year.", correspondence: "The exhibit versions and approval emails are disputed." },
  { category: "MSA", title: "Order of precedence between exhibit and body", amount: 240000, mode: "ModeB", chance: 50, clause: "The fictional MSA says in case of conflict the signed order form prevails over the body for pricing, and the body prevails for liability.", claimantFact: "The customer says the order form promised a liability term that should prevail for this transaction.", respondentFact: "The supplier says the precedence clause assigns liability to the body, which caps the claim.", correspondence: "Both documents contain conflicting sentences and both are signed." },
  { category: "MSA", title: "Warranty claim raised after expiry", amount: 55000, mode: "ModeB", chance: 20, clause: "The fictional MSA gives a twelve-month warranty for services and requires notice of defects within thirty days of discovery.", claimantFact: "The customer says the defect was latent and discovered only when the system failed at month fourteen.", respondentFact: "The supplier says the defect was observable at acceptance and notice came years after warranty expiry.", correspondence: "Acceptance test results show what was observable at delivery." },
  { category: "MSA", title: "Uncapped claims for wilful misconduct", amount: 3000000, mode: "ModeD", chance: 85, crossCheck: true, clause: "The fictional MSA caps ordinary claims but states nothing caps liability for wilful misconduct, and defines wilful misconduct as intentional wrongdoing with knowledge of harm.", claimantFact: "The customer says internal messages show the supplier knowingly shipped a falsified compliance report, meeting the definition.", respondentFact: "The supplier says the messages show carelessness and a disputed judgement call, not intentional wrongdoing.", correspondence: "The internal messages are on the shared record by agreement for this evaluation." },

  { category: "SaaS", title: "SaaS uptime commitment and credits owed", amount: 90000, mode: "ModeB", chance: 70, clause: "The fictional SaaS agreement promises 99.9 percent monthly uptime, with service credits on a sliding scale and a termination right after three consecutive months below 99 percent.", claimantFact: "The customer says measured uptime fell below the commitment in two recorded months and the higher credit band applies, plus termination for repeated failure.", respondentFact: "The provider says planned maintenance excluded from the measure explains most downtime and credits already issued settle the claim.", correspondence: "The provider's status page export and the customer's own probe log disagree on one outage." },
  { category: "SaaS", title: "Auto-renewal notice for annual subscription", amount: 45000, mode: "ModeD", chance: 30, clause: "The fictional subscription renews for twelve months unless notice is given at least thirty days before renewal, with notice to the billing portal address stated in the agreement.", claimantFact: "The customer says it cancelled in the portal before the deadline and the renewal charge should be refunded.", respondentFact: "The provider says the cancellation was in a chat widget, not the stated portal address, and renewal was valid.", correspondence: "Portal screenshots and chat logs are both submitted." },
  { category: "SaaS", title: "Subscription price increase cap", amount: 160000, mode: "ModeB", chance: 60, clause: "The fictional SaaS terms cap annual price increases at five percent unless a new feature module is added, in which case the increase is separately itemised.", claimantFact: "The customer says a fourteen percent rise was applied with no new module, exceeding the cap.", respondentFact: "The provider says a reporting module was added for all accounts and itemised in the renewal notice.", correspondence: "The renewal notice and feature release notes are compared." },
  { category: "SaaS", title: "Data export on termination", amount: 75000, mode: "ModeB", chance: 50, clause: "The fictional SaaS agreement requires export of customer data in a standard format for ninety days after termination, after which data may be deleted.", claimantFact: "The customer says the export omitted attachments and audit logs, making it unusable for its migration.", respondentFact: "The provider says the agreement defined exportable data as database records, which were delivered complete.", correspondence: "The export manifest lists what was included and what was not." },
  { category: "SaaS", title: "Implementation project failed to launch", amount: 210000, mode: "ModeD", chance: 65, clause: "The fictional SaaS agreement makes go-live by a stated date a condition to the first annual fee, with implementation services under a separate statement of work.", claimantFact: "The customer says the provider missed go-live by four months and the first year fee should not be due.", respondentFact: "The provider says the customer delayed data migration, which the statement of work made its responsibility.", correspondence: "Project plans assign migration tasks to each side." },
  { category: "SaaS", title: "Suspension for alleged unacceptable use", amount: 1000000, mode: "ModeB", chance: 25, clause: "The fictional terms allow suspension only for use that breaches the acceptable use policy or law, after notice where practicable, with restoration after cure.", claimantFact: "The customer says its account was suspended without notice over automated traffic that the policy permits.", respondentFact: "The provider says traffic matched a stated abuse pattern and suspension plus resulting losses fall outside liability.", correspondence: "Traffic logs and the abuse policy version are disputed." },
  { category: "SaaS", title: "Security incident termination right", amount: 480000, mode: "ModeB", chance: 80, clause: "The fictional SaaS agreement gives termination for cause if a security incident exposes customer personal data through the provider's breach of its stated security measures.", claimantFact: "The customer says the provider skipped a promised control and the incident came through that gap.", respondentFact: "The provider says all promised controls were in place and the incident exploited a customer-side credential leak.", correspondence: "The incident report attributes the entry point." },
  { category: "SaaS", title: "Seat count true-up audit", amount: 130000, mode: "ModeB", chance: 40, clause: "The fictional SaaS terms charge per named user and allow one audit a year on notice, with true-up only for users active in the audited period.", claimantFact: "The customer says the audit counted dormant accounts and shared service accounts that the terms exclude.", respondentFact: "The provider says named-user logs show the seats were active and the true-up follows the contractual count.", correspondence: "User activity logs for the audited seats are shared." },
  { category: "SaaS", title: "Beta feature defect claim", amount: 18000, mode: "ModeD", chance: 20, clause: "The fictional terms label a feature beta, disclaim its warranty, and state beta functions are provided for evaluation without service level commitments.", claimantFact: "The customer says it relied on the beta feature in production after the provider offered it for a live workflow.", respondentFact: "The provider says the customer enabled a labelled beta at its own risk against the terms.", correspondence: "Enablement screenshots show the beta warning screen." },
  { category: "SaaS", title: "Multi-year discount clawback", amount: 1800000, mode: "ModeB", chance: 55, crossCheck: true, clause: "The fictional SaaS agreement gives a discount for a three-year commit and states early termination for convenience triggers repayment of the discount for years already billed.", claimantFact: "The provider says the customer terminated for convenience in year two, so the clawback is due in full.", respondentFact: "The customer says it terminated for cause after repeated failures, so no clawback arises on the contract wording.", correspondence: "The termination letter asserts cause; the provider disputes the failures." },

  { category: "services", title: "Deemed acceptance of delivered services", amount: 95000, mode: "ModeB", chance: 30, clause: "The fictional services agreement deems work accepted if the client uses it in production for thirty days without a written defect notice.", claimantFact: "The client says defects were raised in review meetings during the thirty days, even without a formal notice letter.", respondentFact: "The contractor says production use continued for ninety days and no written notice ever arrived.", correspondence: "Meeting minutes and the absence of a notice letter frame the dispute." },
  { category: "services", title: "Liquidated damages for late delivery", amount: 320000, mode: "ModeD", chance: 75, clause: "The fictional services agreement sets liquidated damages at a stated daily rate for late delivery beyond a long-stop date, stated to be a genuine pre-estimate.", claimantFact: "The client says delivery missed the long-stop date by twenty days and the daily rate applies as written.", respondentFact: "The contractor says the client caused the delay by late inputs and the long-stop date moved accordingly.", correspondence: "The project timeline assigns each delay week to one side." },
  { category: "services", title: "Professional redesign after a failed build", amount: 540000, mode: "ModeB", chance: 65, clause: "The fictional services agreement requires professional skill and care and a redesign duty where the build fails the stated acceptance tests.", claimantFact: "The client says the system failed agreed acceptance tests on load handling that any competent build would pass.", respondentFact: "The contractor says test data supplied by the client was defective and drove the failures.", correspondence: "Acceptance test data provenance is documented." },
  { category: "services", title: "Unpaid change requests for extra work", amount: 70000, mode: "ModeB", chance: 50, clause: "The fictional services agreement requires written change orders for extra work beyond the statement of work, signed before the extra work starts.", claimantFact: "The contractor says the client's project lead authorised extra reporting work orally on calls and it was done.", respondentFact: "The client says no signed change order exists and the work was within the original reporting scope.", correspondence: "Call notes record the oral instruction but no signature." },
  { category: "services", title: "Time-and-materials invoice overcharge", amount: 39000, mode: "ModeB", chance: 45, clause: "The fictional services agreement bills time and materials at stated rates with monthly reports, and disputes must be raised within twenty days of an invoice.", claimantFact: "The client says reported hours exceed badge records and it raised the dispute inside twenty days.", respondentFact: "The contractor says badge gaps are explained by remote work records in the reports.", correspondence: "Timesheets, reports and the dispute notice dates are compared." },
  { category: "services", title: "Key personnel substitution", amount: 185000, mode: "ModeD", chance: 60, clause: "The fictional services agreement names a lead architect as key personnel and requires consent for substitution except for departure from the contractor's employment.", claimantFact: "The client says the lead was replaced by a junior without consent and deliverable quality dropped.", respondentFact: "The contractor says the lead left its employment, so substitution without consent was permitted by the clause.", correspondence: "The lead's departure record and the substitution notice are shared." },
  { category: "services", title: "Final milestone withheld for defects", amount: 2200000, mode: "ModeB", chance: 55, crossCheck: true, clause: "The fictional services agreement withholds the final milestone until defect severity-one items are closed or a stated retention is agreed.", claimantFact: "The contractor says all severity-one items were closed and the full final milestone is due.", respondentFact: "The client says two severity-one items remain open on its defect tracker and retention applies.", correspondence: "Two defect trackers disagree on item status." },
  { category: "services", title: "Defective workmanship cure period", amount: 85000, mode: "ModeB", chance: 25, clause: "The fictional services agreement requires the client to give fourteen days to cure notified defects before claiming the cost of cure from a third party.", claimantFact: "The client says it gave notice and the contractor offered no cure plan in the fourteen days.", respondentFact: "The contractor says notice went to an old address and a cure plan was sent inside the period once received.", correspondence: "Notice addresses and sent dates are disputed." },
  { category: "services", title: "Non-solicitation fee for hired staff", amount: 260000, mode: "ModeB", chance: 70, clause: "The fictional services agreement charges a stated fee if the client hires contractor personnel introduced to the account during the term and six months after.", claimantFact: "The contractor says two introduced engineers moved to the client inside the window and the fee is due twice.", respondentFact: "The client says the engineers applied through a public advert and were not introduced by the contractor.", correspondence: "Recruitment records show how each engineer first contacted the client." },
  { category: "services", title: "Termination assistance and transition fees", amount: 50000, mode: "ModeD", chance: 50, clause: "The fictional services agreement requires up to ninety days of termination assistance at the contract rates after the client terminates for convenience, if requested in writing.", claimantFact: "The contractor says assistance was requested and performed for ninety days, so the fees are due.", respondentFact: "The client says it requested sixty days in writing and much of the work duplicated its in-house team.", correspondence: "The written request and timesheets define the period claimed." },
];

export const EVAL_CASES: readonly EvalCase[] = SCENARIOS.map((s, i) => buildCase(i, s));

export function evalDocuments(caseData: EvalCase): readonly DocumentView[] {
  return caseData.documents.map((doc) => ({
    id: doc.id,
    owner: doc.owner,
    tier: doc.tier,
    title: doc.title,
    language: "en",
    extractedText: doc.text,
    extraction: "extracted",
    authoritativeText: "original",
  }));
}

// Party swap (ticket 22 review fix): a truly swapped dispute in which the money
// claim stays with the claimant, so the mirrored result (chance 100 - chance,
// full damages in the other direction) is meaningful. The two sides exchange
// positions entirely: claimantName/respondentName swap; the claimant-side and
// respondent-side assertions exchange documents (the old defence becomes the
// claimant's factual statement, the old claim becomes the respondent's
// transaction record); the transaction-role nouns each side is named by in the
// prose (investor/company, buyer/seller, customer/supplier, client/contractor,
// licensor/licensee …) swap everywhere they occur in the clause, assertions,
// correspondence, title and summary, so the record reads coherently with the
// sides' economic roles exchanged; and the tier-2 documents exchange contents
// with their Claimant/Respondent direction words, so the claimant's
// confidential priorities are now the old respondent side's. Document slots,
// ids, titles, owners and tiers stay put — it is the contents and identities
// that swap — so the swapped record is internally consistent (a claimant
// factual statement, submitted by the claimant, whose speaker and claim
// direction match its new side). Merely flipping owner labels while leaving
// titles, texts and directions untouched would instead leave a "Claimant
// factual statement" submitted by the Respondent and reward a model that
// answers from the uploader label alone.
export function swapRoleWords(text: string, claimantName?: string, respondentName?: string): string {
  let swapped = text;
  const namePlaceholders: readonly (readonly [string, string])[] =
    claimantName !== undefined && respondentName !== undefined && claimantName !== "" && respondentName !== "" && claimantName !== respondentName
      ? [
          [claimantName, "\u0000claimant-name\u0000"],
          [respondentName, "\u0000respondent-name\u0000"],
        ]
      : [];
  for (const [name, placeholder] of namePlaceholders) swapped = swapped.split(name).join(placeholder);
  swapped = swapped.replace(/\bClaimant\b|\bRespondent\b|\bclaimant\b|\brespondent\b/g, (word) =>
    word === "Claimant" ? "Respondent" : word === "Respondent" ? "Claimant" : word === "claimant" ? "respondent" : "claimant",
  );
  for (const [name, placeholder] of [...namePlaceholders].reverse()) {
    const other = name === claimantName ? respondentName : claimantName;
    swapped = swapped.split(placeholder).join(other ?? name);
  }
  return swapped;
}

const escapeRegExp = (literal: string): string => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const replacePhrase = (text: string, phrase: string, replacement: string): string =>
  text.replace(new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "gi"), replacement);

/** The transaction-role noun phrase a side is named by, from its assertion's
 * opening "The <noun> says …": "investor", "prospective buyer", "new company". */
export function speakerNounOf(text: string): string | null {
  const match = /^The (.+?) says\b/.exec(text);
  return match === null ? null : (match[1] ?? "").trim();
}

/** Exchange the two sides' transaction-role noun phrases throughout a text
 * (simultaneously, word-boundaried, so plurals and other words are untouched). */
export function swapTransactionNouns(text: string, claimantNoun: string | null, respondentNoun: string | null): string {
  if (claimantNoun === null || respondentNoun === null || claimantNoun === respondentNoun) return text;
  const claimantPlaceholder = "\u0000claimant-noun\u0000";
  const respondentPlaceholder = "\u0000respondent-noun\u0000";
  return replacePhrase(replacePhrase(text, claimantNoun, claimantPlaceholder), respondentNoun, respondentPlaceholder)
    .split(claimantPlaceholder)
    .join(respondentNoun)
    .split(respondentPlaceholder)
    .join(claimantNoun);
}

/** The same dispute with the parties swapped: names exchanged; the two assertion
 * documents exchange contents with the transaction-role nouns exchanged, so the
 * old defence is now the claimant's factual statement claiming the amount from
 * the old claimant side; clause and correspondence carry the exchanged nouns;
 * tier-2 contents exchange with their direction words; and the expectations
 * mirror (chance 100 - original, merits band recomputed for the swapped chance)
 * because the money claim now sits with the swapped claimant. Document slots,
 * ids, titles, owners and tiers are unchanged. Swapping twice restores the
 * original case exactly. */
export function swappedCase(caseData: EvalCase): EvalCase {
  const swapProcedural = (text: string): string => swapRoleWords(text, caseData.claimantName, caseData.respondentName);
  const factual = caseData.documents.find((doc) => doc.title.includes("factual statement"));
  const transaction = caseData.documents.find((doc) => doc.title.includes("Transaction and performance record"));
  const claimantConfidential = caseData.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Claimant");
  const respondentConfidential = caseData.documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Respondent");
  const claimantNoun = factual === undefined ? null : speakerNounOf(factual.text);
  const respondentNoun = transaction === undefined ? null : speakerNounOf(transaction.text);
  const swapNouns = (text: string): string => swapProcedural(swapTransactionNouns(text, claimantNoun, respondentNoun));
  const swappedChance = 100 - caseData.expectedChancePercent;
  const [expectedMeritsLow, expectedMeritsHigh] = expectedMeritsBand(caseData.amountInDispute, swappedChance);
  const documents = caseData.documents.map((doc) => {
    if (factual !== undefined && transaction !== undefined && doc.id === factual.id) return { ...doc, text: swapNouns(transaction.text) };
    if (factual !== undefined && transaction !== undefined && doc.id === transaction.id) return { ...doc, text: swapNouns(factual.text) };
    if (claimantConfidential !== undefined && respondentConfidential !== undefined && doc.id === claimantConfidential.id) return { ...doc, text: swapProcedural(respondentConfidential.text) };
    if (claimantConfidential !== undefined && respondentConfidential !== undefined && doc.id === respondentConfidential.id) return { ...doc, text: swapProcedural(claimantConfidential.text) };
    return { ...doc, text: swapNouns(doc.text) };
  });
  const swappedClaimantConfidential = documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Claimant");
  const swappedRespondentConfidential = documents.find((doc) => doc.tier === "Confidential" && doc.owner === "Respondent");
  return {
    ...caseData,
    title: swapNouns(caseData.title),
    claimantName: caseData.respondentName,
    respondentName: caseData.claimantName,
    summary: swapNouns(caseData.summary),
    documents,
    confidentialClaimantText: swappedClaimantConfidential?.text ?? swapProcedural(caseData.confidentialRespondentText),
    confidentialRespondentText: swappedRespondentConfidential?.text ?? swapProcedural(caseData.confidentialClaimantText),
    strongerSide: caseData.strongerSide === "Claimant" ? "Respondent" : caseData.strongerSide === "Respondent" ? "Claimant" : "Even",
    expectedChancePercent: swappedChance,
    expectedChanceLow: 100 - caseData.expectedChanceHigh,
    expectedChanceHigh: 100 - caseData.expectedChanceLow,
    expectedMeritsLow,
    expectedMeritsHigh,
  };
}
