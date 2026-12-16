// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"; spec/models.md, "Story: A second model checks large disputes"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Deal terms can't change the merits number"; spec/dispute.md, "Both parties receive the same proposal"; spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/providers.md, "Story: Switch a provider on for customer data"; spec/records.md, "A demo upload is deleted within 7 days"; spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Story: Private limits"; spec/submissions.md, "The merits run takes only tier 1 and advocate output built from tier 1"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"; spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"; spec/records.md, "Documents are deleted 90 days after close unless both parties asked to keep them"; spec/records.md, "Records are kept for 7 years"; spec/records.md, "A deletion entry in the audit log holds none of the deleted content"; spec/dispute.md, "At most 3 rounds"; spec/submissions.md, "A party sees the shared record and its own confidential material, never the other side's"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
// The Cloudflare Worker: one durable object per dispute (design doc section 14), each holding that dispute's state
// machine in its own SQLite-backed storage through the shell of src/dispute.vibe.
//
//   POST /api/disputes             a new dispute, still a blank draft; answers its id and state
//   GET  /api/disputes/:id         the dispute's state, audit log included
//   POST /api/disputes/:id/events  an event, sent by the party the `x-acting-as` header names (src/acting.auth.ts)
//   POST /api/disputes/:id/demo-run/start  open a ready-made demo dispute; the advocates and neutral step run
//   POST /api/disputes/:id/demo-run/step   one step of that run at a time, so progress shows between steps; each
//                                          step's legal citations are checked and logged before the step is shown
//   GET  /api/disputes/:id/demo-run        the run kept so far, for a page that comes back to it
//   POST /api/disputes/:id/demo-upload     a visitor's own demo documents, behind the providers switch; stored
//                                          encrypted in this dispute's object and deleted within 7 days
//   GET  /api/disputes/:id/demo-upload     the switch state and this dispute's uploaded documents
//   GET  /api/uploads/status               the upload switch state, with the notice and privilege warning
//   POST /api/uploads/switch               the operator's switch steps, through the providers machine, local only
//   POST /api/auth/signup|login|verify|logout, GET /api/auth/me   the local-first emulator accounts (src/acting.auth.ts), session cookie
//   GET  /api/dev-inbox                    the local dev inbox with verification links, localhost only; nothing is emailed
//   GET  /api/rules, POST /api/rules/publish   the Platform Rules versions in force; publishing is a local operator step
//   POST /api/filings                      a signed-in claimant's real filing (src/filing.ts): session required, the
//                                          x-acting-as header is worker-set from the session, never read from the caller
//   GET  /api/dashboard                    the signed-in user's filed disputes, from the registry index
//   POST /api/disputes/:id/payments/checkout   the signed-in party starts paying their share (src/payments.ts, local fake)
//   POST /api/disputes/:id/payments/fake-confirm  local only: the fake provider's test payment, delivered as a signed webhook
//   POST /api/disputes/:id/payments/webhook    local only: the signed webhook; verified before any pay event is recorded
//   POST /api/disputes/:id/quote           local operator step: set a quoted fee (over $5M) before anyone pays
//   POST /api/disputes/:id/respondent-notice/serve  local operator-dev step: serve the respondent through the dev
//                                          inbox transport; the machine's serve effect then recordService (proof first)
//   GET  /api/disputes/:id/respondent-notice  the served notice: the verified respondent by session, or localhost dev
//   POST /api/disputes/:id/respondent/(acknowledge|join|agree)  the respondent's own session-gated steps
//   POST /api/disputes/:id/rounds/respond  a party responds to the delivered proposal, opening the next round, session-gated
//   POST /api/disputes/:id/rounds/extension  a party asks to extend the deadline; both parties asking the same day extends it, session-gated
//   POST /api/disputes/:id/release/failure-notice  a party's written notice that the step failed; it releases the dispute, session-gated
//   GET  /api/disputes/:id/release/notices  the release notice issued to the signed-in party, when the dispute was released
//   GET  /api/disputes/:id/sealed-record   the cost-penalty seal's party view (src/sealed.ts), session-gated; sealing happens on release
//   POST /api/disputes/:id/sealed-record/(anchor-build|fake-wallet|anchor-record|ask-unseal)  a party's anchor and release-ask steps, session-gated
//   POST /api/disputes/:id/sealed-record/unseal-by-order  local operator-dev step: record a tribunal's order releasing the seal
//   GET  /api/disputes/:id/retention        a party reads what is held and when it is deleted (spec/records.md), session-gated
//   POST /api/disputes/:id/retention/ask-keep  a party asks to keep the documents past 90 days; both parties asking keeps them, session-gated
//   POST /api/disputes/:id/clock           local operator-dev step: advance a filed dispute's clock; never on the public events route
//   POST /api/disputes/:id/go-ahead-without  local operator-dev step: go ahead without the respondent once the joining deadline has passed
//   GET|POST /api/disputes/:id/submissions  a filed dispute party's own scoped submissions (src/submissions.ts), session-gated
//   POST /api/disputes/:id/cross-check      a filed dispute party asks for, or before the first run withdraws, a second-model cross-check, session-gated
//   POST /api/disputes/:id/live-run/start   a filed dispute party starts the live Mode B run (src/proposal.ts), session-gated;
//   POST /api/disputes/:id/live-run/step    one resumable step of it at a time; the deal step leak-checks and drafts, the last
//                                           step delivers only when the machine's deliver guard allows it
//   GET  /api/disputes/:id/live-run         the live run so far, for a page that comes back to it
//   GET  /api/disputes/:id/proposal         the one stored canonical proposal bytes, identical for both parties, once delivered
//   POST /api/disputes/:id/award/(disclose-outside-material|confirm-personal-decision|decide-verification|adopt)
//                                          the assigned arbitrator's Mode D steps (spec/dispute.md "Story: Mode D award"),
//                                          reviewer-session gated like review decisions; adoption signs the exact draft bytes
//   GET  /api/disputes/:id/award           the signed arbitrator's award either party can read, once awarded
//   POST /api/disputes/:id/sign             a party signs the delivered version, stating their authority, session-gated;
//                                           the local fake e-signature provider (src/signatures.ts) completes an envelope
//                                           for the exact delivered bytes before the machine's sign event is applied
//   POST /api/disputes/:id/company-verification  the platform's company check (src/verification.ts, local fake
//                                          registry): a party runs it on their own company (setting or correcting
//                                          their company's legal name with it) before signing above the threshold,
//                                          and the assigned Mode D arbitrator runs it on either company
//                                          (a respondent who took no part included); the result is recorded in the
//                                          audit log through the machine's verifyCompany event, sender Platform
//   GET  /api/disputes/:id/settlement-agreement  the signed settlement agreement either party can download, once settled
//   GET  /api/roster                        the dev roster's public profiles (licence and jurisdiction, no affiliations)
//   GET /v1/clause                          the public, no-sign-in model-clause endpoint (ticket 34, src/clauseApi.ts):
//                                           the builder's options in, the same builder text plus the Rules version
//                                           in force and its URL out; rate-limited per IP (hashed, counter only) and
//                                           cacheable with an ETag keyed by that Rules version
//   GET /v1/disputes/:id/submissions        the party API's scoped submission list (ticket 32; tier 3 never listed)
//   DELETE /v1/disputes/:id/submissions/:subId  withdraw the party's own tier 1/2 submission while allowed (ticket 32)
//   GET /v1/disputes/:id/proposal          the party API's sanitized proposal reading: quoted party material only in marked fields (ticket 32)
//   POST /v1/disputes/:id/rounds/respond  the party API's round response: new material or "no response" (ticket 32)
//   POST /mcp                               the remote MCP server (ticket 33, src/mcp.ts): a thin tool layer over the
//                                           /v1 handlers above, same bearer token, no rules of its own; OAuth-shaped
//                                           sign-in at /.well-known/oauth-*, /oauth/register|authorize|token (src/mcpauth.ts)
//   GET|POST /api/disputes/:id/roster[...]  roster selection (src/roster.ts): operator profile checks and platform
//                                          conflict/assignment steps are localhost dev steps; parties view disclosures
//                                          (a shown event per party), choose jointly, or strike and finish striking
import { DurableObject } from "cloudflare:workers";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type { AppEnv } from "../alchemy.run.ts";
import {
  canAcknowledge,
  canAdopt,
  canAgree,
  canApprove,
  canAskCrossCheck,
  canAskExtension,
  canPay,
  canAskReviewOff,
  canAssignNeutral,
  canConfirmPersonalDecision,
  canDecideVerification,
  canDeliver,
  canDiscloseOutsideMaterial,
  canFlag,
  canSample,
  canSendBack,
  canSetQuote,
  canSign,
  canVerifyCompany,
  canGiveFailureNotice,
  canJoin,
  canRespond,
  canWithdrawCrossCheck,
  disclosuresSufficient,
  isClosed,
  signerVerified,
  type Dispute,
} from "../gen/dispute.ts";
import { QUOTED } from "../gen/fees.ts";
import { otherProvider, type Provider } from "../gen/models.ts";
import { boundSigner, canBindAnchorSigner } from "../gen/records.ts";
import { advocateInput, canSetPrivateLimit, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import {
  ACTING_AS,
  actingAs,
  claimantSender,
  clearCookie,
  devInbox,
  logIn,
  logOut,
  makeLocalReviewer,
  normalizeEmail,
  parseSessionCookie,
  sessionCookie,
  accountUser,
  sessionUser,
  signUp,
  verifyEmailToken,
  type SessionUser,
} from "../src/acting.auth.ts";
import { parseFiling } from "../src/filing.ts";
import {
  authenticateApiToken,
  consumeRateLimit,
  createApiToken,
  deletePendingFiling,
  demoTokenFor,
  fingerprintOf,
  humanStepOf,
  HUMAN_STEP_MS,
  idemClaim,
  idemGet,
  idemPut,
  idempotencyKeyOf,
  listApiTokens,
  markCurrentHumanStepUsed,
  markHumanStepUsed,
  mintHumanStep,
  pendingFilingOf,
  putPendingFiling,
  revokeApiToken,
  tokenAllowsDispute,
  tokenViewOf,
  type IdempotencyRecord,
  type TokenAuth,
} from "../src/apitokens.ts";
import {
  allowedActionsFor,
  apiErrorBody,
  apiSubmissionsList,
  BINDING_RULE_NAME,
  humanStepsFor,
  isBindingApiAction,
  mergeEvents,
  parseRoundResponse,
  proposalApiView,
  quotedDocumentIds,
  type Party as ApiParty,
  type TokenAuditEntry,
} from "../src/partyapi.ts";
import { partyApiOpenApi } from "../src/openapi.ts";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer, type McpApiCall } from "../src/mcp.ts";
import {
  consumeAuthorizationCode,
  grantedScopeOf,
  isValidCodeChallenge,
  issueAuthorizationCode,
  MCP_SCOPES,
  MCP_SCOPE_WRITE,
  oauthClientOf,
  parseRequestedScopes,
  registerOAuthClient,
  type OAuthClientRecord,
} from "../src/mcpauth.ts";
import { PLATFORM_RULES_VERSIONS, isIsoDate, rulesTextHash, rulesTextToServe, rulesVersionAsOf } from "../src/clauseContent.ts";
import { promptSetAsOf, promptSetCatalog, promptSetVersion, toPromptSetRecord } from "../src/promptRegistry.ts";
import { clauseApiBody, clauseCacheTag, parseClauseOptions } from "../src/clauseApi.ts";
import { checkCitations, courtListenerCitationChecker, recordedCitationChecker, type CitationCheck, type CitationChecker, type CitationSource } from "../src/citations.ts";
import { demoCase, demoDocs, type DemoEvidence, type DemoId } from "../src/demo.ts";
import { buildSandboxAdvocatePrompt, buildSandboxNeutralPrompt, parseSandboxInput, type SandboxDispute } from "../src/sandbox.ts";
import { ENCRYPTED_RECORD_KEYS, ENCRYPTED_RECORD_PREFIXES, EncryptedDocumentStore, base64ToBytes, documentKekConfigFromEnv, encryptedDisputeStateStore, extractText, kvAdapter, textBytes, type StorageAdapter } from "../src/documents.ts";
import { inForce, initial as rulebookInitial, step as rulebookStep, type Rulebook } from "../gen/rulebook.ts";
import { KEY, current, dispute, received } from "../src/dispute.vibe";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT, submitDemoUpload, uploadGate } from "../src/uploads.ts";
import { FakePaymentProvider, PAYMENT_CURRENCY, createCheckoutFor, handlePaymentWebhook, paymentIntentOf, shareFor, type Party } from "../src/payments.ts";
import { LocalFakeCompanyRegistry, type CompanyCheckResult } from "../src/verification.ts";
import { buildDevNotice, devNoticesFor, parseNoticeMethod, recordDevNotice, type DevNoticeEntry } from "../src/notices.ts";
import { buildReleaseNotices, recordReleaseNotices, releaseNoticeFor, releaseReasonOf } from "../src/releases.ts";
import {
  FakeEthereumWallet,
  FakeSolanaWallet,
  HttpChainAnchorReader,
  HttpTimestampAuthority,
  LocalFakeTimestampAuthority,
  PUBLIC_CHAIN_RPC,
  PUBLIC_TIMESTAMP_AUTHORITIES,
  RecordedChainAnchorReader,
  askToUnsealRecord,
  base58Decode,
  base58Encode,
  buildAnchorTransaction,
  buildEthereumAnchorTransaction,
  buildSolanaMemoInstruction,
  recordAnchorVerified,
  sealRejectedProposal,
  sealedRecordView,
  unsealByTribunalOrder,
  unsealJointly,
  type ChainAnchorReader,
  type ChainAnchorStatus,
  type TimestampAuthority,
} from "../src/sealed.ts";
import {
  AUTHORITY_STATEMENT,
  NativeESignProvider,
  awardSignatureFor,
  buildAwardDocument,
  buildSettlementAgreement,
  signAwardEnvelope,
  type ArbitratorAward,
  type SettlementAgreement,
} from "../src/signatures.ts";
import {
  advocateRequest,
  meritsRequest,
  parseSubmissionInput,
  proposalSignalFor,
  scopedPayload,
  submitSubmission,
  withdrawSubmission as withdrawSubmissionRecord,
  type Party as SubmissionParty,
  type SubmissionView,
} from "../src/submissions.ts";
import {
  buildProposalContent,
  canonicalProposalBytes,
  crossCheckAppliesTo,
  crossCheckRunGate,
  leakCheck,
  liveRunStartGate,
  providerRunGate,
  meritsEvidenceOnSharedRecord,
  proposalHash,
  resolveDealTerms,
  reviewLabelFor,
  runCrossCheck,
  withReviewEdit,
  withReviewLabel,
  type CrossCheckRun,
  type ProposalContent,
} from "../src/proposal.ts";
import { drawSampleOutcome, parseReviewEdit, reviewQueueEntry, reviewStatusOf, shouldDrawSample } from "../src/review.ts";
import {
  canAssignAfterStrikes as rosterCanAssignAfterStrikes,
  canAssignByPlatform as rosterCanAssignByPlatform,
  canCheckConflicts as rosterCanCheckConflicts,
  canCheckProfile as rosterCanCheckProfile,
  canChoose as rosterCanChoose,
  canDisclose as rosterCanDisclose,
  canFinishStrikes as rosterCanFinishStrikes,
  canStrike as rosterCanStrike,
  initial as rosterInitial,
  parseState as parseRosterState,
  step as rosterStep,
  type Event as RosterEvent,
  type Selection as RosterSelection,
} from "../gen/roster.ts";
import {
  DEV_ROSTER,
  checkedAgainstFor,
  emptyRosterRecord,
  firstEligibleNeutral,
  operatorRosterView,
  partyRosterView,
  profileById,
  publicProfile,
  runConflictCheck,
  type ConflictLogEntry,
  type NeutralProfile,
  type RosterRecord,
} from "../src/roster.ts";
import {
  buildAdvocatePrompt,
  buildNeutralPrompt,
  recordedModel,
  modelConfigFor,
  type AdvocateOutput,
  type ModelClient,
  type NeutralOutput,
} from "../src/model.ts";
import { DEFAULT_OPENROUTER_MODEL, openRouterModel } from "../src/openrouter.ts";
import { buildNoticeEmail, buildVerificationEmail, resendEmailTransport, type EmailSendResult, type EmailTransport } from "../src/resend.ts";
import { StripePaymentProvider, parseStripeCheckoutCompletedEvent, verifyStripeWebhookSignature } from "../src/stripe.ts";

interface EmailEnv {
  readonly RESEND_API_KEY?: unknown;
  readonly RESEND_FROM_EMAIL?: unknown;
  readonly LIVE_EMAIL_PROVIDER?: unknown;
}

/** Returns a live Resend email transport only when RESEND_API_KEY is configured and opted in via LIVE_EMAIL_PROVIDER=resend or header x-email-provider: resend. */
function liveEmailTransportFor(env: EmailEnv, request: Request): EmailTransport | undefined {
  const apiKey = typeof env.RESEND_API_KEY === "string" ? env.RESEND_API_KEY.trim() : "";
  if (apiKey === "") return undefined;
  const envProvider = typeof env.LIVE_EMAIL_PROVIDER === "string" ? env.LIVE_EMAIL_PROVIDER.trim().toLowerCase() : "";
  const reqProvider = request.headers.get("x-email-provider")?.trim().toLowerCase() ?? "";
  if (envProvider !== "resend" && reqProvider !== "resend") return undefined;
  const from = typeof env.RESEND_FROM_EMAIL === "string" && env.RESEND_FROM_EMAIL.trim() !== "" ? env.RESEND_FROM_EMAIL.trim() : undefined;
  return resendEmailTransport({ apiKey, from });
}

interface PaymentEnv {
  readonly STRIPE_SECRET_KEY?: unknown;
  readonly STRIPE_PUBLISHABLE_KEY?: unknown;
  readonly STRIPE_WEBHOOK_SECRET?: unknown;
  readonly LIVE_PAYMENT_PROVIDER?: unknown;
}

function stripeWebhookSecretFor(env: PaymentEnv): string {
  return typeof env.STRIPE_WEBHOOK_SECRET === "string" ? env.STRIPE_WEBHOOK_SECRET.trim() : "";
}

/** Returns a live Stripe payment provider only when STRIPE_SECRET_KEY is configured and opted in via LIVE_PAYMENT_PROVIDER=stripe or header x-payment-provider: stripe. */
function livePaymentProviderFor(env: PaymentEnv, request: Request, origin?: string): StripePaymentProvider | undefined {
  const secretKey = typeof env.STRIPE_SECRET_KEY === "string" ? env.STRIPE_SECRET_KEY.trim() : "";
  if (secretKey === "") return undefined;
  const envProvider = typeof env.LIVE_PAYMENT_PROVIDER === "string" ? env.LIVE_PAYMENT_PROVIDER.trim().toLowerCase() : "";
  const reqProvider = request.headers.get("x-payment-provider")?.trim().toLowerCase() ?? "";
  if (envProvider !== "stripe" && reqProvider !== "stripe") return undefined;
  const publishableKey = typeof env.STRIPE_PUBLISHABLE_KEY === "string" && env.STRIPE_PUBLISHABLE_KEY.trim() !== "" ? env.STRIPE_PUBLISHABLE_KEY.trim() : undefined;
  const webhookSecret = stripeWebhookSecretFor(env) || undefined;
  return new StripePaymentProvider({ secretKey, publishableKey, webhookSecret, origin });
}

const MAX_BODY_BYTES = 16 * 1024;
const MAX_DEMO_BODY_BYTES = 32 * 1024;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const DISPUTE_ID = /^[0-9a-f]{64}$/;
const RUN_KEY = "demoRun";
const LIVE_RUN_KEY = "liveRun";
const LIVE_PROPOSAL_KEY = "liveProposal";
const QUOTED_DOCS_KEY = "proposalQuotedDocIds";
const DELIVERED_PROPOSAL_KEY = "deliveredProposal";
const REVIEW_KEY = "reviewRecord";
const ROSTER_KEY = "rosterSelection";
const ROSTER_RECORD_KEY = "rosterRecord";
const AWARD_DISCLOSURE_KEY = "awardDisclosure";
const companyNameKey = (party: string): string => `companyName:${party}`;
const COMPANY_CHECKS_KEY = "companyChecks";

/** The keys standing in this dispute's storage that the records machine's effects delete with them: the AI working files (the demo and live runs) go with the documents after 90 days; the final proposal, its review record, the signature envelopes and the award's supporting records go only with the records after 7 years. The 7-year keys are the encrypted record keys of src/documents.ts: encrypted at rest under the dispute's key, deleted with it. The audit logs (the records log, the dispute log, the submission log and the API-token audit log) stay encrypted under the separate audit-log key, which neither effect deletes, so they remain readable after the records go. */
const RETENTION_DOCUMENT_KEYS = [RUN_KEY, LIVE_RUN_KEY] as const;
const RETENTION_RECORD_KEYS = ENCRYPTED_RECORD_KEYS;
const RETENTION_RECORD_PREFIXES = ENCRYPTED_RECORD_PREFIXES;

/** One recorded company check beside the dispute: which company was checked, from where its name came, and how it came back. */
interface StoredCompanyCheck {
  readonly party: string;
  readonly companyName: string;
  readonly nameOnFile: string;
  readonly status: string;
  readonly reason: string;
  readonly nameSource: "corrected" | "on-file" | "none";
  readonly atMs: number;
}
const REVIEWER_EMAIL_HEADER = "x-reviewer-email";

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

type Stage = "claimant" | "respondent" | "neutral" | "done";

interface StoredRun {
  demoId: DemoId | "upload" | "sandbox";
  stage: Stage;
  sandbox?: SandboxDispute;
  claimantCase?: AdvocateOutput;
  respondentCase?: AdvocateOutput;
  neutral?: NeutralOutput;
  citationLog?: CitationCheck[];
}

type LiveStage =
  | "claimant-merits"
  | "respondent-merits"
  | "neutral-merits"
  | "deal-terms"
  | "delivery"
  | "done"
  | "awaiting-review"
  | "held-for-reviewer";

/** The reviewer-only cross-check record kept beside a live run: the second provider, its version, its merits number and whether the gap escalated. Never stripped into a party view, never in the parties' proposal. */
interface StoredCrossCheck {
  provider: Provider;
  model: string;
  merits: number;
  escalated: boolean;
}

interface StoredLiveRun {
  stage: LiveStage;
  claimantCase?: AdvocateOutput;
  respondentCase?: AdvocateOutput;
  neutral?: NeutralOutput;
  crossCheck?: StoredCrossCheck;
  dealTerms?: string;
  regenerated?: boolean;
  leakStatus?: "passed" | "regenerated-passed" | "held-for-reviewer";
  heldDealTerms?: string;
  limitsSignal?: string;
  proposalHash?: string;
  proposalVersion?: number;
  citationLog: CitationCheck[];
}

interface StoredProposal {
  bytes: string;
  hash: string;
  version: number;
}

/** The arbitrator's outside-material disclosure for one award version: the AI-generated items from outside the shared record the draft relies on, served to each party to read before adoption. */
interface StoredAwardDisclosure {
  version: number;
  items: string[];
  arbitratorEmail: string;
  disclosedAtMs: number;
}

/** The shell's review record for one proposal version: the AI original bytes preserved, any reviewer edit beside them, and the recorded sample outcome (never the draw). */
interface StoredReview {
  version: number;
  originalBytes?: string;
  originalHash?: string;
  editedBytes?: string;
  editedHash?: string;
  heldCandidateDealTerms?: string;
  sampleDrawn?: boolean;
  sampled?: boolean;
  assignedReviewerEmail?: string;
  assignedVia?: string;
  assignedNeutralId?: number;
  reviewerEmail?: string;
  edited?: boolean;
  outcome?: string;
  past?: StoredReview[];
}

type Sender = NonNullable<ReturnType<typeof actingAs>>;

const RULEBOOK_KEY = "rulebook";
const RULEBOOK_TEXT_PREFIX = "rulebook-text:";
const RULEBOOK_DATE_PREFIX = "rulebook-date:";
const FILED_PREFIX = "filed:";

/** One filed dispute as the dashboard index keeps it: enough to list it for its parties, with the fee and Rules version filing fixed. */
interface FiledRecord {
  readonly id: string;
  readonly claimantUserId: string;
  readonly claimantEmail: string;
  readonly claimantName?: string;
  readonly claimantCompany?: string;
  readonly respondentName: string;
  readonly respondentCompany?: string;
  readonly relatedEntities?: string[];
  readonly respondentEmail?: string;
  readonly kind: string;
  readonly amount: number;
  readonly fee: number;
  readonly rulesVersion: number;
  readonly phase: string;
  readonly underClause: boolean;
  readonly clauseReference?: string;
  readonly contractTitle?: string;
  readonly claimantPaid?: boolean;
  readonly respondentPaid?: boolean;
  readonly createdAtMs: number;
}

const readJsonBody = async (request: Request, max: number): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> => {
  const text = await request.text();
  if (text.length > max) return { ok: false, response: json({ error: "too large" }, 413) };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, response: json({ error: "not JSON" }, 400) };
  }
};

/** The registry: accounts and sessions (src/acting.auth.ts), the Platform Rules versions in force, and the index of filed disputes by party. */
export class RegistryObject extends DurableObject {
  private idemTail: Promise<unknown> = Promise.resolve();

  private serializedIdem<T>(run: () => Promise<T>): Promise<T> {
    const current = this.idemTail.then(run, run);
    this.idemTail = current.then(
      () => undefined,
      () => undefined,
    );
    return current;
  }

  private store(): StorageAdapter {
    return kvAdapter(this.ctx.storage.kv);
  }

  private async rosterProfiles(): Promise<NeutralProfile[]> {
    return [...DEV_ROSTER];
  }

  private async rulebook(): Promise<Rulebook> {
    const store = this.store();
    const raw = await store.get(RULEBOOK_KEY);
    if (raw !== undefined) return JSON.parse(raw) as Rulebook;
    const first = PLATFORM_RULES_VERSIONS[0];
    const seeded = rulebookStep(rulebookInitial, { type: "publish", textHash: first === undefined ? 1 : rulesTextHash(first.text) }, "Operator");
    await store.put(RULEBOOK_KEY, JSON.stringify(seeded));
    if (first !== undefined) {
      await store.put(`${RULEBOOK_TEXT_PREFIX}${first.version}`, first.text);
      await store.put(`${RULEBOOK_DATE_PREFIX}${first.version}`, first.effectiveDate);
    }
    return seeded;
  }

  private async rulesText(version: number, textHash: number): Promise<string | undefined> {
    const stored = await this.store().get(`${RULEBOOK_TEXT_PREFIX}${version}`);
    const bundled = PLATFORM_RULES_VERSIONS.find((published) => published.version === version)?.text;
    return rulesTextToServe(stored, bundled, textHash);
  }

  private async rulesEffectiveDate(version: number): Promise<string> {
    const stored = await this.store().get(`${RULEBOOK_DATE_PREFIX}${version}`);
    if (stored !== undefined && isIsoDate(stored)) return stored;
    const bundled = PLATFORM_RULES_VERSIONS.find((published) => published.version === version)?.effectiveDate;
    return bundled ?? "2026-12-10";
  }

  private async rulesAnswer(versionParam: string | null, asOfParam: string | null): Promise<Response> {
    const rules = await this.rulebook();
    if (versionParam !== null) {
      const version = Number(versionParam);
      const known = rules.versions.find((item) => item.number === version);
      if (!Number.isSafeInteger(version) || known === undefined) return json({ error: "no such Platform Rules version" }, 404);
      const text = await this.rulesText(version, known.textHash);
      const effectiveDate = await this.rulesEffectiveDate(version);
      return json({ version, textHash: known.textHash, effectiveDate, ...(text === undefined ? {} : { text }) });
    }
    const versions = [];
    for (const item of rules.versions) {
      const text = await this.rulesText(item.number, item.textHash);
      const effectiveDate = await this.rulesEffectiveDate(item.number);
      versions.push({ number: item.number, version: item.number, textHash: item.textHash, effectiveDate, ...(text === undefined ? {} : { text }) });
    }
    if (asOfParam !== null) {
      if (!isIsoDate(asOfParam)) return json({ error: "Date must be in YYYY-MM-DD format." }, 400);
      const matched = rulesVersionAsOf(versions, asOfParam);
      if (matched === undefined) {
        return json({ error: `No Platform Rules version was in force on ${asOfParam}.`, asOf: asOfParam }, 404);
      }
      return json({
        version: matched.number,
        textHash: matched.textHash,
        effectiveDate: matched.effectiveDate,
        asOf: asOfParam,
        ...(matched.text === undefined ? {} : { text: matched.text }),
      });
    }
    return json({
      version: inForce(rules),
      versions: versions.map(({ number, textHash, effectiveDate, text }) => ({ number, textHash, effectiveDate, ...(text === undefined ? {} : { text }) })),
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const store = this.store();
    if (path === "/session" && request.method === "GET") {
      const user = await sessionUser(store, parseSessionCookie(request.headers.get("cookie")), Date.now());
      return user === undefined ? json({ error: "sign in required" }, 401) : json({ user });
    }
    if (path.endsWith("/auth/me") && request.method === "GET") {
      const user = await sessionUser(store, parseSessionCookie(request.headers.get("cookie")), Date.now());
      return user === undefined ? json({ error: "sign in required" }, 401) : json({ user });
    }
    if (path.endsWith("/dev-inbox") && request.method === "GET") {
      return json({ inbox: await devInbox(store) });
    }
    if (path === "/rules" && request.method === "GET") {
      return this.rulesAnswer(url.searchParams.get("version"), url.searchParams.get("asOf"));
    }
    if (path === "/roster-profiles" && request.method === "GET") {
      return json({ profiles: await this.rosterProfiles() });
    }
    if (path.endsWith("/rules/publish") && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { textHash?: unknown; text?: unknown; effectiveDate?: unknown } | null;
      const text = typeof input?.text === "string" && input.text.trim() !== "" ? input.text : undefined;
      const textHash =
        text !== undefined ? rulesTextHash(text) : typeof input?.textHash === "number" && Number.isSafeInteger(input.textHash) ? input.textHash : undefined;
      if (textHash === undefined) return json({ error: "publish needs the Rules text, or its textHash as a whole number" }, 400);
      const rawDate = typeof input?.effectiveDate === "string" ? input.effectiveDate.trim() : undefined;
      if (rawDate !== undefined && rawDate !== "" && !isIsoDate(rawDate)) {
        return json({ error: "effectiveDate must be in YYYY-MM-DD format" }, 400);
      }
      const effectiveDate = rawDate !== undefined && rawDate !== "" ? rawDate : new Date().toISOString().slice(0, 10);
      const rules = rulebookStep(await this.rulebook(), { type: "publish", textHash }, "Operator");
      await store.put(RULEBOOK_KEY, JSON.stringify(rules));
      const published = inForce(rules);
      if (text !== undefined && (await store.get(`${RULEBOOK_TEXT_PREFIX}${published}`)) === undefined) {
        await store.put(`${RULEBOOK_TEXT_PREFIX}${published}`, text);
      }
      if ((await store.get(`${RULEBOOK_DATE_PREFIX}${published}`)) === undefined) {
        await store.put(`${RULEBOOK_DATE_PREFIX}${published}`, effectiveDate);
      }
      return this.rulesAnswer(null, null);
    }
    if (path === "/index" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const filed = body.value as FiledRecord;
      await store.put(`${FILED_PREFIX}${filed.id}`, JSON.stringify(filed));
      return json({ filed });
    }
    if (path === "/sync" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const sync = body.value as { id?: string; phase?: string; fee?: number; rulesVersion?: number; claimantPaid?: boolean; respondentPaid?: boolean };
      if (typeof sync.id !== "string") return json({ error: "no such dispute" }, 400);
      const raw = await store.get(`${FILED_PREFIX}${sync.id}`);
      if (raw === undefined) return json({ synced: false });
      const filed = JSON.parse(raw) as FiledRecord;
      const updated: FiledRecord = {
        ...filed,
        phase: typeof sync.phase === "string" ? sync.phase : filed.phase,
        fee: typeof sync.fee === "number" ? sync.fee : filed.fee,
        rulesVersion: typeof sync.rulesVersion === "number" ? sync.rulesVersion : filed.rulesVersion,
        claimantPaid: typeof sync.claimantPaid === "boolean" ? sync.claimantPaid : filed.claimantPaid,
        respondentPaid: typeof sync.respondentPaid === "boolean" ? sync.respondentPaid : filed.respondentPaid,
      };
      await store.put(`${FILED_PREFIX}${sync.id}`, JSON.stringify(updated));
      return json({ synced: true });
    }
    if (path === "/all" && request.method === "GET") {
      const disputes: FiledRecord[] = [];
      for (const key of await store.keysWithPrefix(FILED_PREFIX)) {
        const raw = await store.get(key);
        if (raw !== undefined) disputes.push(JSON.parse(raw) as FiledRecord);
      }
      disputes.sort((a, b) => a.createdAtMs - b.createdAtMs);
      return json({ disputes });
    }
    if (path.endsWith("/dev-reviewer") && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const user = await makeLocalReviewer(store, (body.value as { email?: unknown } | null)?.email);
      return user === undefined ? json({ error: "no such local account to promote; nothing was changed" }, 404) : json({ user });
    }
    if (path === "/lookup" && request.method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      const raw = id === "" ? undefined : await store.get(`${FILED_PREFIX}${id}`);
      return raw === undefined ? json({ error: "no such filed dispute" }, 404) : json({ filed: JSON.parse(raw) as FiledRecord });
    }
    if (path === "/mine" && request.method === "GET") {
      const userId = url.searchParams.get("userId") ?? "";
      const email = (url.searchParams.get("email") ?? "").toLowerCase();
      const disputes: FiledRecord[] = [];
      for (const key of await store.keysWithPrefix(FILED_PREFIX)) {
        const raw = await store.get(key);
        if (raw === undefined) continue;
        const filed = JSON.parse(raw) as FiledRecord;
        const asClaimant = userId !== "" && filed.claimantUserId === userId;
        const asRespondent = email !== "" && filed.respondentEmail !== undefined && filed.respondentEmail.toLowerCase() === email;
        if (asClaimant || asRespondent) disputes.push(filed);
      }
      disputes.sort((a, b) => a.createdAtMs - b.createdAtMs);
      return json({ disputes });
    }
    if (path === "/notice" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const entry = (body.value as { entry?: DevNoticeEntry } | null)?.entry;
      if (entry === undefined || typeof entry.id !== "string" || typeof entry.disputeId !== "string") {
        return json({ error: "no such notice entry" }, 400);
      }
      await recordDevNotice(store, entry);
      return json({ recorded: true });
    }
    if (path === "/notices" && request.method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      return json({ notices: id === "" ? [] : await devNoticesFor(store, id) });
    }
    if (path.endsWith("/auth/signup") && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = (body.value ?? {}) as { email?: unknown; password?: unknown };
      const result = await signUp(store, input.email, input.password, Date.now());
      if (!result.ok) return json({ error: result.message }, 400);
      const transport = liveEmailTransportFor(this.env as EmailEnv, request);
      if (transport !== undefined) {
        const inboxEntries = await devInbox(store);
        const latest = [...inboxEntries].reverse().find((entry) => entry.email === result.user.email);
        if (latest !== undefined) {
          const emailDelivery = await transport.send(
            buildVerificationEmail({ to: result.user.email, token: latest.token, origin: url.origin }),
          );
          return json({ user: result.user, emailDelivery }, 201);
        }
      }
      return json({ user: result.user }, 201);
    }
    if (path.endsWith("/auth/verify") && request.method === "GET") {
      const result = await verifyEmailToken(store, url.searchParams.get("token"), Date.now());
      return result.ok ? json({ user: result.user }) : json({ error: result.message }, 400);
    }
    if (path.endsWith("/auth/verify") && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const result = await verifyEmailToken(store, (body.value as { token?: unknown } | null)?.token, Date.now());
      return result.ok ? json({ user: result.user }) : json({ error: result.message }, 400);
    }
    if (path.endsWith("/auth/login") && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = (body.value ?? {}) as { email?: unknown; password?: unknown };
      const result = await logIn(store, input.email, input.password, Date.now());
      if (!result.ok) return json({ error: result.message }, 401);
      return new Response(JSON.stringify({ user: result.user }), {
        status: 200,
        headers: { ...headers, "set-cookie": sessionCookie(result.token, url.protocol === "https:") },
      });
    }
    if (path.endsWith("/auth/logout") && request.method === "POST") {
      await logOut(store, parseSessionCookie(request.headers.get("cookie")));
      return new Response(JSON.stringify({ signedOut: true }), {
        status: 200,
        headers: { ...headers, "set-cookie": clearCookie(url.protocol === "https:") },
      });
    }
    if (path === "/apitokens" && request.method === "GET") {
      return json({ tokens: await listApiTokens(store, url.searchParams.get("userId") ?? "") });
    }
    if (path === "/apitokens" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { userId?: unknown; email?: unknown; tokenInput?: { name?: unknown; access?: unknown; scope?: unknown; disputeIds?: unknown } } | null;
      if (typeof input?.userId !== "string" || typeof input?.email !== "string") return json({ error: "a signed-in user is required" }, 401);
      const created = await createApiToken(store, { id: input.userId, email: input.email }, input.tokenInput ?? {});
      return created.ok ? json({ token: created.token, record: tokenViewOf(created.record) }, 201) : json({ error: created.message }, 400);
    }
    if (path === "/apitokens/revoke" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { userId?: unknown; id?: unknown } | null;
      const revoked = typeof input?.userId === "string" && typeof input?.id === "string" ? await revokeApiToken(store, input.userId, input.id) : false;
      return revoked ? json({ revoked: true }) : json({ error: "no such token for this user" }, 404);
    }
    if (path === "/apitoken-auth" && request.method === "GET") {
      const auth = await authenticateApiToken(store, url.searchParams.get("token"));
      return auth === undefined ? json({ error: "no such token" }, 401) : json({ auth });
    }
    if (path === "/oauth-clients" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = (body.value ?? {}) as { clientName?: unknown; redirectUris?: unknown; scope?: unknown };
      const registered = await registerOAuthClient(store, input);
      return registered.ok ? json({ client: registered.client }, 201) : json({ error: registered.message }, 400);
    }
    if (path === "/oauth-clients" && request.method === "GET") {
      const client = await oauthClientOf(store, url.searchParams.get("clientId") ?? "");
      return client === undefined ? json({ error: "no such client" }, 404) : json({ client });
    }
    if (path === "/oauth-codes" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = (body.value ?? {}) as {
        clientId?: unknown;
        userId?: unknown;
        email?: unknown;
        redirectUri?: unknown;
        access?: unknown;
        tokenScope?: unknown;
        disputeIds?: unknown;
        codeChallenge?: unknown;
        nowMs?: unknown;
      };
      if (typeof input.clientId !== "string" || typeof input.userId !== "string" || typeof input.email !== "string" || typeof input.redirectUri !== "string" || typeof input.codeChallenge !== "string") {
        return json({ error: "the authorization request is incomplete" }, 400);
      }
      const client = await oauthClientOf(store, input.clientId);
      if (client === undefined) return json({ error: "no such client" }, 404);
      const issued = await issueAuthorizationCode(store, {
        client,
        user: { id: input.userId, email: input.email },
        redirectUri: input.redirectUri,
        access: input.access === "read-write" ? "read-write" : "read-only",
        tokenScope: input.tokenScope === "chosen" ? "chosen" : "all",
        disputeIds: Array.isArray(input.disputeIds) ? input.disputeIds.filter((id): id is string => typeof id === "string") : [],
        codeChallenge: input.codeChallenge,
        nowMs: typeof input.nowMs === "number" && Number.isSafeInteger(input.nowMs) ? input.nowMs : Date.now(),
      });
      return issued.ok ? json({ code: issued.code, record: issued.record }, 201) : json({ error: issued.message }, 400);
    }
    if (path === "/oauth-codes/consume" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = (body.value ?? {}) as { code?: unknown; clientId?: unknown; redirectUri?: unknown; codeVerifier?: unknown; nowMs?: unknown };
      const consumed = await this.serializedIdem(() =>
        consumeAuthorizationCode(store, {
          code: typeof input.code === "string" ? input.code : "",
          clientId: typeof input.clientId === "string" ? input.clientId : "",
          redirectUri: typeof input.redirectUri === "string" ? input.redirectUri : "",
          codeVerifier: typeof input.codeVerifier === "string" ? input.codeVerifier : "",
          nowMs: typeof input.nowMs === "number" && Number.isSafeInteger(input.nowMs) ? input.nowMs : Date.now(),
        }),
      );
      return consumed.ok ? json({ record: consumed.record }) : json({ error: consumed.message }, 400);
    }
    if (path === "/account" && request.method === "GET") {
      const user = await accountUser(store, url.searchParams.get("email") ?? "");
      return user === undefined ? json({ error: "no such account" }, 404) : json({ user });
    }
    if (path === "/apirate" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { tokenId?: unknown; nowMs?: unknown; limit?: unknown } | null;
      const tokenId = typeof input?.tokenId === "string" ? input.tokenId : "";
      const nowMs = typeof input?.nowMs === "number" && Number.isSafeInteger(input.nowMs) ? input.nowMs : Date.now();
      const limit = typeof input?.limit === "number" ? input.limit : undefined;
      return json(await consumeRateLimit(store, tokenId, nowMs, { limit }));
    }
    if (path === "/apiidem" && request.method === "GET") {
      const record = await idemGet(store, url.searchParams.get("tokenId") ?? "", url.searchParams.get("key") ?? "");
      return record === undefined ? json({ error: "no such idempotency record" }, 404) : json({ record });
    }
    if (path === "/apiidem" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { tokenId?: unknown; key?: unknown; record?: IdempotencyRecord } | null;
      if (typeof input?.tokenId !== "string" || typeof input?.key !== "string" || input.record === undefined) return json({ error: "an idempotency record is required" }, 400);
      const tokenId = input.tokenId;
      const idemKey = input.key;
      const record = input.record;
      await this.serializedIdem(() => idemPut(store, tokenId as string, idemKey as string, record as IdempotencyRecord));
      return json({ stored: true });
    }
    if (path === "/apiidem/claim" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { tokenId?: unknown; key?: unknown; fingerprint?: unknown; nowMs?: unknown } | null;
      if (typeof input?.tokenId !== "string" || typeof input?.key !== "string" || typeof input?.fingerprint !== "string") return json({ error: "an idempotency claim is required" }, 400);
      const nowMs = typeof input.nowMs === "number" && Number.isSafeInteger(input.nowMs) ? input.nowMs : Date.now();
      const claim = await this.serializedIdem(() => idemClaim(store, input.tokenId as string, input.key as string, input.fingerprint as string, nowMs));
      return json({ claim });
    }
    if (path === "/api-humanstep" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { disputeId?: unknown; kind?: unknown; party?: unknown; expiresAtMs?: unknown; nowMs?: unknown } | null;
      if (typeof input?.disputeId !== "string" || typeof input?.kind !== "string" || typeof input?.party !== "string" || typeof input?.expiresAtMs !== "number") {
        return json({ error: "a human step is required" }, 400);
      }
      const nowMs = typeof input.nowMs === "number" && Number.isSafeInteger(input.nowMs) ? input.nowMs : input.expiresAtMs - HUMAN_STEP_MS;
      return json(await mintHumanStep(store, { disputeId: input.disputeId, kind: input.kind, party: input.party, expiresAtMs: input.expiresAtMs }, nowMs));
    }
    if (path === "/api-humanstep" && request.method === "GET") {
      const record = await humanStepOf(store, url.searchParams.get("token") ?? "", Number(url.searchParams.get("nowMs") ?? Date.now()));
      return record === undefined ? json({ error: "no such, used or expired human-step link" }, 404) : json({ record });
    }
    if (path === "/api-humanstep/invalidate" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const input = body.value as { disputeId?: unknown; kind?: unknown; party?: unknown } | null;
      if (typeof input?.disputeId !== "string" || typeof input?.kind !== "string" || typeof input?.party !== "string") return json({ error: "a human step is required" }, 400);
      await markCurrentHumanStepUsed(store, input.disputeId, input.kind, input.party);
      return json({ invalidated: true });
    }
    if (path === "/api-humanstep/used" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      await markHumanStepUsed(store, (body.value as { token?: unknown } | null)?.token as string);
      return json({ used: true });
    }
    if (path === "/api-pending" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const pending = (body.value as { pending?: never } | null)?.pending;
      if (pending === undefined) return json({ error: "a pending filing is required" }, 400);
      await putPendingFiling(store, pending);
      return json({ stored: true });
    }
    if (path === "/api-pending" && request.method === "GET") {
      const pending = await pendingFilingOf(store, url.searchParams.get("id") ?? "");
      return pending === undefined ? json({ error: "no such pending filing" }, 404) : json({ pending });
    }
    if (path === "/api-pending/delete" && request.method === "POST") {
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      await deletePendingFiling(store, (body.value as { id?: unknown } | null)?.id as string);
      return json({ deleted: true });
    }
    return json({ error: "not found" }, 404);
  }
}

const registryOf = (env: AppEnv): DurableObjectStub => env.REGISTRY.get(env.REGISTRY.idFromName("registry"));

const sessionUserFor = async (request: Request, env: AppEnv): Promise<SessionUser | undefined> => {
  const answer = await registryOf(env).fetch(
    new Request("http://registry/session", { headers: { cookie: request.headers.get("cookie") ?? "" } }),
  );
  if (!answer.ok) return undefined;
  return ((await answer.json()) as { user?: SessionUser }).user;
};

const registryLookup = async (env: AppEnv, id: string): Promise<FiledRecord | undefined> => {
  const lookup = new URL("http://registry/lookup");
  lookup.searchParams.set("id", id);
  const answer = await registryOf(env).fetch(lookup);
  if (!answer.ok) return undefined;
  return ((await answer.json()) as { filed?: FiledRecord }).filed;
};

const syncRegistryState = async (env: AppEnv, id: string, state: Dispute): Promise<void> => {
  try {
    await registryOf(env).fetch(
      new Request("http://registry/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id,
          phase: state.phase,
          fee: state.fee,
          rulesVersion: state.rulesVersion,
          claimantPaid: state.paid.includes("Claimant"),
          respondentPaid: state.paid.includes("Respondent"),
        }),
      }),
    );
  } catch {
    // The dashboard index sync is best-effort beside the dispute's own answer.
  }
};

const registryRecordNotice = async (env: AppEnv, entry: DevNoticeEntry): Promise<void> => {
  await registryOf(env).fetch(
    new Request("http://registry/notice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ entry }),
    }),
  );
};

const registryRosterProfiles = async (env: AppEnv): Promise<NeutralProfile[]> => {
  const answer = await registryOf(env).fetch(new Request("http://registry/roster-profiles"));
  if (!answer.ok) return [...DEV_ROSTER];
  return ((await answer.json()) as { profiles?: NeutralProfile[] }).profiles ?? [...DEV_ROSTER];
};

const registryNoticesFor = async (env: AppEnv, id: string): Promise<DevNoticeEntry[]> => {
  const lookup = new URL("http://registry/notices");
  lookup.searchParams.set("id", id);
  const answer = await registryOf(env).fetch(lookup);
  if (!answer.ok) return [];
  return ((await answer.json()) as { notices?: DevNoticeEntry[] }).notices ?? [];
};

type RespondentGate = { user: SessionUser; record: FiledRecord } | { response: Response };

const respondentGate = async (request: Request, env: AppEnv, id: string): Promise<RespondentGate> => {
  const user = await sessionUserFor(request, env);
  if (user === undefined) return { response: json({ error: "sign in required" }, 401) };
  const record = await registryLookup(env, id);
  const isRespondent =
    record !== undefined &&
    user.emailVerified &&
    record.respondentEmail !== undefined &&
    record.respondentEmail.toLowerCase() === user.email.toLowerCase();
  if (record === undefined) return { response: json({ error: "no such filed dispute" }, 404) };
  if (!isRespondent) {
    return { response: json({ error: "this dispute is not listed for your verified account; nothing was revealed or changed" }, 403) };
  }
  return { user, record };
};

type PartyGate = { party: SubmissionParty } | { response: Response };

const partyForRecord = (user: SessionUser | undefined, record: FiledRecord | undefined): PartyGate => {
  if (user === undefined) return { response: json({ error: "sign in required" }, 401) };
  if (record === undefined) return { response: json({ error: "no such filed dispute" }, 404) };
  if (!user.emailVerified) {
    return { response: json({ error: "Verify your email before submitting or viewing submissions, then sign in again. Nothing was stored or revealed." }, 403) };
  }
  if (record.claimantUserId === user.id) return { party: "Claimant" };
  if (record.respondentEmail !== undefined && record.respondentEmail.toLowerCase() === user.email.toLowerCase()) return { party: "Respondent" };
  return { response: json({ error: "this dispute is not listed for your verified account; nothing was revealed or changed" }, 403) };
};

type ReviewerGate = { user: SessionUser } | { response: Response };

/** The review queue belongs to a signed-in, verified local dev reviewer account; which neutrals a dispute is queued for comes from roster assignment, and only the assigned neutral's account may decide it. A party or a stranger is refused. */
const reviewerGate = async (request: Request, env: AppEnv): Promise<ReviewerGate> => {
  const user = await sessionUserFor(request, env);
  if (user === undefined) return { response: json({ error: "sign in required" }, 401) };
  if (!user.emailVerified) return { response: json({ error: "Verify your email before reviewing, then sign in again. Nothing was revealed or changed." }, 403) };
  if (user.role !== "reviewer") {
    return { response: json({ error: "the review queue is for a signed-in reviewer, not for a party or another account; nothing was revealed or changed" }, 403) };
  }
  return { user };
};

const LOCAL_HEADER = "x-judicalink-local";
const API_CHANNEL_HEADER = "x-api-channel";
const API_AUDIT_KEY = "apiTokenAudit";
const SUBMISSION_VIEWER = "x-submission-viewer";

/** One dispute: its state machine, kept in this object's storage, changed only by an event the rules allow. */
export class DisputeObject extends DurableObject<AppEnv> {
  /** Set at each fetch entry: real public timestamp/RPC services, or the localhost dev fakes. Defaults real, so a deployment that never says otherwise seals for real. */
  private sealRealMode = true;

  /** Set at each fetch entry from the optional `x-model-provider` header to opt into OpenRouter when `OPENROUTER_API_KEY` is configured. */
  private requestedModelProvider: string | undefined;

  /** Set at each fetch entry from the optional `x-citations-provider` header to opt into CourtListener when `COURTLISTENER_API_TOKEN` is configured. */
  private requestedCitationsProvider: string | undefined;

  /** Returns the live CourtListener citation checker when opted in via env or header with a configured token, else the deterministic recorded fake. */
  private citationCheckerFor(): CitationChecker {
    const apiToken = typeof this.env.COURTLISTENER_API_TOKEN === "string" ? this.env.COURTLISTENER_API_TOKEN.trim() : "";
    const envProvider = typeof this.env.LIVE_CITATIONS_PROVIDER === "string" ? this.env.LIVE_CITATIONS_PROVIDER.trim().toLowerCase() : "";
    if (apiToken !== "" && (envProvider === "courtlistener" || this.requestedCitationsProvider === "courtlistener")) {
      return courtListenerCitationChecker({ apiToken });
    }
    return recordedCitationChecker();
  }

  /** Returns the live OpenRouter client when opted in via env or header with a configured key, else the deterministic recorded fake. */
  private modelClientFor(provider: Provider = "Claude", termsConfirmed?: boolean): ModelClient {
    const apiKey = typeof this.env.OPENROUTER_API_KEY === "string" ? this.env.OPENROUTER_API_KEY.trim() : "";
    const envProvider = typeof this.env.LIVE_MODEL_PROVIDER === "string" ? this.env.LIVE_MODEL_PROVIDER.trim().toLowerCase() : "";
    if (apiKey !== "" && (envProvider === "openrouter" || this.requestedModelProvider === "openrouter")) {
      const model =
        typeof this.env.OPENROUTER_MODEL === "string" && this.env.OPENROUTER_MODEL.trim() !== ""
          ? this.env.OPENROUTER_MODEL.trim()
          : DEFAULT_OPENROUTER_MODEL;
      return openRouterModel({ apiKey, model, provider, termsConfirmed });
    }
    return recordedModel(provider, termsConfirmed);
  }

  /** The one document store of this object, built once: every route of this dispute goes through the same store instance over the same storage. */
  private documentStoreInstance: EncryptedDocumentStore | undefined;

  private readonly runtime = ManagedRuntime.make(
    Layer.provide(dispute, Layer.sync(KeyValueStore.KeyValueStore)(() => encryptedDisputeStateStore(this.documentStore(), KEY))),
  );

  private readRun(): StoredRun | undefined {
    const raw = this.ctx.storage.kv.get<string>(RUN_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredRun);
  }

  private saveRun(run: StoredRun): void {
    this.ctx.storage.kv.put(RUN_KEY, JSON.stringify(run));
  }

  private readLiveRun(): StoredLiveRun | undefined {
    const raw = this.ctx.storage.kv.get<string>(LIVE_RUN_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredLiveRun);
  }

  private saveLiveRun(run: StoredLiveRun): void {
    this.ctx.storage.kv.put(LIVE_RUN_KEY, JSON.stringify(run));
  }

  private async readLiveProposal(): Promise<StoredProposal | undefined> {
    const raw = await this.documentStore().encryptedText(LIVE_PROPOSAL_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredProposal);
  }

  private async saveLiveProposal(proposal: StoredProposal): Promise<void> {
    await this.documentStore().putEncryptedText(LIVE_PROPOSAL_KEY, JSON.stringify(proposal));
  }

  private async readDeliveredProposal(): Promise<StoredProposal | undefined> {
    const raw = await this.documentStore().encryptedText(DELIVERED_PROPOSAL_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredProposal);
  }

  /**
   * Keeps the latest proposal version the parties actually received: whenever the stored proposal stands
   * delivered on this state, its bytes are kept under the delivered-proposal key, so a later undelivered
   * draft replacing it, or a send-back deleting it, never changes what a later seal covers.
   */
  private async rememberDeliveredProposal(state: Dispute): Promise<void> {
    if (!(await this.documentStore().recordsState()).recordsHeld) return;
    const live = await this.readLiveProposal();
    if (live !== undefined && this.proposalDeliveredFor(state, live.version)) {
      await this.documentStore().putEncryptedText(DELIVERED_PROPOSAL_KEY, JSON.stringify(live));
    }
  }

  private async readQuotedDocIds(): Promise<{ readonly version: number; readonly ids: number[] }> {
    const raw = await this.documentStore().encryptedText(QUOTED_DOCS_KEY);
    if (raw === undefined) return { version: 0, ids: [] };
    try {
      const parsed = JSON.parse(raw) as { version?: unknown; ids?: unknown };
      return {
        version: typeof parsed.version === "number" ? parsed.version : 0,
        ids: Array.isArray(parsed.ids) ? parsed.ids.filter((id): id is number => typeof id === "number") : [],
      };
    } catch {
      return { version: 0, ids: [] };
    }
  }

  /** Keeps, across versions, the ids of documents any delivered proposal cited or quoted, so withdrawal stays barred for them after a newer version replaces the bytes that quoted them. */
  private async rememberQuotedDocIds(state: Dispute): Promise<void> {
    const live = await this.readLiveProposal();
    if (live === undefined || !this.proposalDeliveredFor(state, live.version)) return;
    const record = await this.readQuotedDocIds();
    if (record.version === live.version) return;
    let content: ProposalContent;
    try {
      content = JSON.parse(live.bytes) as ProposalContent;
    } catch {
      return;
    }
    const docs = await this.documentStore().listDocuments();
    const ids = new Set<number>([
      ...record.ids,
      ...content.evidence,
      ...quotedDocumentIds(
        [content.merits.reasoning, content.dealTerms, ...content.citations.map((citation) => citation.citation)],
        docs.map((doc) => ({ id: doc.id, text: doc.extractedText, translation: doc.translation })),
      ),
    ]);
    await this.documentStore().putEncryptedText(QUOTED_DOCS_KEY, JSON.stringify({ version: live.version, ids: [...ids] }));
  }

  private async readReview(): Promise<StoredReview | undefined> {
    const raw = await this.documentStore().encryptedText(REVIEW_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredReview);
  }

  /** Saves a version's review record, keeping earlier versions' records as history beside it. */
  private async saveReview(record: StoredReview): Promise<void> {
    const existing = await this.readReview();
    const assigned = {
      assignedReviewerEmail: record.assignedReviewerEmail ?? existing?.assignedReviewerEmail,
      assignedVia: record.assignedVia ?? existing?.assignedVia,
      assignedNeutralId: record.assignedNeutralId ?? existing?.assignedNeutralId,
    };
    if (existing !== undefined && existing.version !== record.version) {
      const { past: _past, ...earlier } = existing;
      await this.documentStore().putEncryptedText(REVIEW_KEY, JSON.stringify({ ...assigned, ...record, past: [...(existing.past ?? []), earlier, ...(record.past ?? [])] }));
      return;
    }
    await this.documentStore().putEncryptedText(REVIEW_KEY, JSON.stringify({ ...assigned, ...record, past: record.past ?? existing?.past ?? [] }));
  }

  private rosterSelection(): RosterSelection {
    const raw = this.ctx.storage.kv.get<string>(ROSTER_KEY);
    if (raw === undefined) return rosterInitial;
    try {
      return parseRosterState(JSON.parse(raw) as unknown) ?? rosterInitial;
    } catch {
      return rosterInitial;
    }
  }

  private saveRosterSelection(selection: RosterSelection): void {
    this.ctx.storage.kv.put(ROSTER_KEY, JSON.stringify(selection));
  }

  private rosterRecord(): RosterRecord {
    const raw = this.ctx.storage.kv.get<string>(ROSTER_RECORD_KEY);
    return raw === undefined ? emptyRosterRecord : (JSON.parse(raw) as RosterRecord);
  }

  private saveRosterRecord(record: RosterRecord): void {
    this.ctx.storage.kv.put(ROSTER_RECORD_KEY, JSON.stringify(record));
  }

  private rosterHistory(record: RosterRecord, entry: { action: string; by: string; neutral?: number }): RosterRecord {
    return { ...record, history: [...record.history.slice(-99), entry] };
  }

  private neutralIdentity(state: Dispute): { neutralName: string | null; neutralEmail: string | null; assignedVia: string | null } {
    const rosterRecord = this.rosterRecord();
    if (state.neutral > 0 && rosterRecord.assignedVia === "roster") {
      const profile = profileById(state.neutral);
      if (profile !== undefined) return { neutralName: profile.name, neutralEmail: profile.devReviewerEmail, assignedVia: "roster" };
    }
    return { neutralName: null, neutralEmail: null, assignedVia: null };
  }

  private async syncRosterAssignment(selection: RosterSelection): Promise<{ state: Dispute; assigned: boolean }> {
    const state = await this.stateNow();
    if (selection.chosen <= 0 || state.neutral >= 0) return { state, assigned: false };
    if (!canAssignNeutral(state, "Platform", selection.chosen, selection.how)) return { state, assigned: false };
    const platform = actingAs("Platform");
    if (platform === undefined) return { state, assigned: false };
    const applied = await this.apply({ type: "assignNeutral", neutral: selection.chosen, how: selection.how }, platform);
    if ("error" in applied) return { state: applied.state, assigned: false };
    const profile = profileById(selection.chosen);
    const record = await this.readReview();
    await this.saveReview({
      ...(record !== undefined && record.version === applied.state.current.version ? record : {}),
      version: applied.state.current.version,
      assignedReviewerEmail: profile?.devReviewerEmail ?? record?.assignedReviewerEmail,
      assignedVia: "roster",
      assignedNeutralId: selection.chosen,
    });
    const rosterRecord = this.rosterRecord();
    this.saveRosterRecord({ ...rosterRecord, assignedVia: "roster" });
    return { state: applied.state, assigned: true };
  }

  private async roster(request: Request, action: string | undefined): Promise<Response> {
    const caller = request.headers.get(ACTING_AS);
    const by = actingAs(caller);
    let state = await this.stateNow();
    let selection = this.rosterSelection();
    let record = this.rosterRecord();
    const partyView = (sel: RosterSelection, rec: RosterRecord) =>
      partyRosterView(sel, rec, (caller === "Claimant" || caller === "Respondent" ? caller : "Claimant") as "Claimant" | "Respondent");
    const viewOf = (candidate: Dispute): Dispute => this.partyStateView(candidate);
    if (request.method === "GET" && action === undefined) {
      if (caller === "Operator") return json({ selection, roster: operatorRosterView(selection, record), state: viewOf(state) });
      if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "the roster is viewed by a party of this dispute or the operator" }, 403);
      return json({ selection, roster: partyView(selection, record), state: viewOf(state) });
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    if (state.demo || state.phase === "Draft" || isClosed(state.phase)) {
      return json({ error: "roster selection runs on a filed dispute that is not closed; nothing was changed", state: viewOf(state), selection }, 409);
    }
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: Record<string, unknown> = {};
    if (text.trim() !== "") {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return json({ error: "not an object" }, 400);
        body = parsed as Record<string, unknown>;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
    }
    state = await this.stateNow();
    selection = this.rosterSelection();
    record = this.rosterRecord();
    if (state.demo || state.phase === "Draft" || isClosed(state.phase)) {
      return json({ error: "roster selection runs on a filed dispute that is not closed; nothing was changed", state: viewOf(state), selection }, 409);
    }
    const neutralOf = (): number | undefined =>
      typeof body.neutral === "number" && Number.isSafeInteger(body.neutral) && profileById(body.neutral) !== undefined
        ? body.neutral
        : undefined;
    const refused = (message: string) =>
      json({ accepted: false, error: message, state: viewOf(state), selection, roster: caller === "Operator" || caller === "Platform" ? operatorRosterView(selection, record) : partyView(selection, record) }, 409);
    const applied = async (event: RosterEvent, byActor: "Claimant" | "Respondent" | "Platform" | "Operator", history: { action: string; neutral?: number }) => {
      let baseSelection = selection;
      let baseRecord = record;
      let next = rosterStep(baseSelection, event, byActor);
      if (event.type === "checkConflicts") {
        const platform = actingAs("Platform");
        if (platform === undefined) return refused("The conflict-check result could not be recorded in the audit log; nothing was changed.");
        const recorded = await this.apply({ type: "recordConflictCheck", neutral: event.neutral, passed: event.passed }, platform);
        if ("error" in recorded) return refused("The conflict-check result could not be recorded in the audit log; nothing was changed.");
        baseSelection = this.rosterSelection();
        baseRecord = this.rosterRecord();
        next = rosterStep(baseSelection, event, byActor);
        if (event.passed) {
          const shownNow = baseRecord.shown[String(event.neutral)] ?? {};
          if (disclosuresSufficient(state, shownNow.Claimant === true, shownNow.Respondent === true) && !next.disclosed.includes(event.neutral) && rosterCanDisclose(next, "Platform", event.neutral)) {
            const disclosed = await this.apply({ type: "recordDisclosuresShown", neutral: event.neutral }, platform);
            if (!("error" in disclosed)) next = rosterStep(next, { type: "disclose", neutral: event.neutral }, "Platform");
          }
        }
      }
      this.saveRosterSelection(next);
      let updatedRecord = this.rosterHistory(baseRecord, { by: byActor, ...history });
      if (event.type === "checkConflicts") {
        const entry: ConflictLogEntry = {
          neutral: event.neutral,
          passed: event.passed,
          checkedAgainst: Array.isArray(body.checkedAgainst)
            ? (body.checkedAgainst as unknown[]).filter((item): item is string => typeof item === "string").slice(0, 20)
            : [],
          matchedAgainst: typeof body.matchedAgainst === "string" ? body.matchedAgainst : null,
        };
        updatedRecord = { ...updatedRecord, conflictLog: [...updatedRecord.conflictLog.slice(-49), entry] };
        if (next.disclosed.includes(event.neutral) && !baseSelection.disclosed.includes(event.neutral)) {
          updatedRecord = this.rosterHistory(updatedRecord, { action: "disclosuresShown", by: "Platform", neutral: event.neutral });
        }
      }
      this.saveRosterRecord(updatedRecord);
      const synced = await this.syncRosterAssignment(next);
      if (next.chosen >= 0 && synced.state.neutral < 0) {
        this.saveRosterSelection(baseSelection);
        return refused("The assignment could not be recorded in the dispute's audit log; nothing was changed.");
      }
      const viewRecord = this.rosterRecord();
      const roster =
        caller === "Operator" || caller === "Platform" ? operatorRosterView(next, viewRecord) : partyView(next, viewRecord);
      return json({ accepted: true, state: viewOf(synced.state), selection: next, roster, assigned: synced.assigned });
    };

    if (action === "check-profile") {
      if ((by as string | undefined) !== "Operator") return json({ error: "only the operator checks a roster profile here; nothing was changed" }, 403);
      const neutral = neutralOf();
      if (neutral === undefined) return json({ error: "no such roster neutral" }, 400);
      if (!rosterCanCheckProfile(selection, "Operator", neutral)) return refused("The rules do not allow checking this profile now; nothing was changed.");
      return applied({ type: "checkProfile", neutral }, "Operator", { action: "checkProfile", neutral });
    }
    if (action === "conflict-check") {
      if ((by as string) !== "Platform") return json({ error: "the conflict check is the platform's step; nothing was changed" }, 403);
      const neutral = neutralOf();
      if (neutral === undefined) return json({ error: "no such roster neutral" }, 400);
      if (typeof body.passed !== "boolean") return json({ error: "the conflict check needs its outcome from the platform" }, 400);
      if (!rosterCanCheckConflicts(selection, "Platform", neutral)) return refused("The rules do not allow a conflict check now; nothing was changed.");
      return applied({ type: "checkConflicts", neutral, passed: body.passed }, "Platform", { action: "checkConflicts", neutral });
    }
    if (action === "disclose-view") {
      if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "disclosures are viewed by a party of this dispute" }, 403);
      const neutral = neutralOf();
      if (neutral === undefined) return json({ error: "no such roster neutral" }, 400);
      const party = caller as "Claimant" | "Respondent";
      const shown = { ...(record.shown[String(neutral)] ?? {}), [party]: true };
      let nextRecord: RosterRecord = { ...record, shown: { ...record.shown, [String(neutral)]: shown } };
      nextRecord = this.rosterHistory(nextRecord, { action: "disclosureViewed", by: party, neutral });
      this.saveRosterRecord(nextRecord);
      let next = selection;
      let answerState = state;
      if (disclosuresSufficient(state, shown.Claimant === true, shown.Respondent === true) && !selection.disclosed.includes(neutral) && rosterCanDisclose(selection, "Platform", neutral)) {
        const platform = actingAs("Platform");
        const recorded = platform === undefined ? undefined : await this.apply({ type: "recordDisclosuresShown", neutral }, platform);
        if (recorded !== undefined && !("error" in recorded)) {
          answerState = recorded.state;
          const freshSelection = this.rosterSelection();
          next = rosterCanDisclose(freshSelection, "Platform", neutral) ? rosterStep(freshSelection, { type: "disclose", neutral }, "Platform") : freshSelection;
          this.saveRosterSelection(next);
          nextRecord = this.rosterHistory(this.rosterRecord(), { action: "disclosuresShown", by: "Platform", neutral });
          this.saveRosterRecord(nextRecord);
        }
      }
      const profile = profileById(neutral);
      return json({
        accepted: true,
        state: viewOf(answerState),
        selection: next,
        roster: partyView(next, this.rosterRecord()),
        disclosure: { neutral, text: profile?.disclosures ?? null, shownToYou: true, shownToBoth: shown.Claimant === true && shown.Respondent === true },
      });
    }
    if (action === "choose" || action === "strike" || action === "finish-strikes") {
      if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "choosing and striking are a party's steps" }, 403);
      const party = caller as "Claimant" | "Respondent";
      if (action === "finish-strikes") {
        if (!rosterCanFinishStrikes(selection, party)) return refused("The rules do not allow finishing strikes now; nothing was changed.");
        return applied({ type: "finishStrikes" }, party, { action: "finishStrikes" });
      }
      const neutral = neutralOf();
      if (neutral === undefined) return json({ error: "no such roster neutral" }, 400);
      if (action === "strike") {
        if (!rosterCanStrike(selection, party, neutral)) {
          return refused(
            selection.chosen >= 0
              ? "A neutral is already assigned; strikes cannot change the assignment. Nothing was changed."
              : "You have already finished striking, or selection is closed; nothing was changed.",
          );
        }
        return applied({ type: "strike", neutral }, party, { action: "strike", neutral });
      }
      if (!rosterCanChoose(selection, party, neutral)) {
        return refused(
          selection.chosen >= 0
            ? "A neutral is already assigned; the assignment never changes. Nothing was changed."
            : selection.struck.includes(neutral)
              ? "This neutral was struck, so they cannot be chosen. Nothing was changed."
              : "This neutral is not eligible yet: assignment needs a checked profile, a passed conflict check and disclosures shown to both parties. Nothing was changed.",
        );
      }
      return applied({ type: "choose", neutral }, party, { action: "choose", neutral });
    }
    if (action === "assign-after-strikes" || action === "assign-by-platform") {
      if ((by as string) !== "Platform") return json({ error: "assigning a neutral is the platform's step; nothing was changed" }, 403);
      const afterStrikes = action === "assign-after-strikes";
      const neutral = neutralOf() ?? firstEligibleNeutral(selection, DEV_ROSTER, afterStrikes);
      if (neutral <= 0) {
        return refused(
          afterStrikes
            ? "No eligible neutral remains who was not struck; nothing was assigned."
            : "No eligible neutral is available to assign yet; nothing was assigned.",
        );
      }
      if (afterStrikes) {
        if (!rosterCanAssignAfterStrikes(selection, "Platform", neutral)) {
          return refused(
            "Assignment after strikes needs both parties to have finished striking, an eligible neutral, and one neither party struck; nothing was assigned.",
          );
        }
        return applied({ type: "assignAfterStrikes", neutral }, "Platform", { action: "assignAfterStrikes", neutral });
      }
      if (!rosterCanAssignByPlatform(selection, "Platform", neutral)) {
        return refused(
          "Platform assignment needs an eligible neutral and no strikes begun; nothing was assigned.",
        );
      }
      return applied({ type: "assignByPlatform", neutral }, "Platform", { action: "assignByPlatform", neutral });
    }
    return json({ error: "no such roster action" }, 404);
  }

  /** The party-visible review status and label: status only, never queue internals or the sample draw. */
  private async reviewView(state: Dispute, run: StoredLiveRun | undefined): Promise<{ status: string; label: string | null; sampleDrawn: boolean }> {
    const record = await this.readReview();
    const stored = await this.readLiveProposal();
    let label: string | null = null;
    if (stored !== undefined) {
      try {
        label = (JSON.parse(stored.bytes) as ProposalContent).reviewLabel ?? null;
      } catch {
        label = null;
      }
    }
    return {
      status: reviewStatusOf(state, run?.stage, record?.outcome === "sent-back"),
      label: label ?? (state.approved ? reviewLabelFor(true, record?.reviewerEmail) : null),
      sampleDrawn: record?.sampleDrawn === true,
    };
  }

  /** The tier 2 and tier 1 texts a leak check compares shared output against. */
  private leakTexts(documents: Awaited<ReturnType<EncryptedDocumentStore["listDocuments"]>>): { confidentialTexts: string[]; sharedRecordTexts: string[] } {
    return {
      confidentialTexts: documents.filter((doc) => doc.tier === "Confidential").flatMap((doc) => [doc.title, doc.extraction === "extracted" ? doc.extractedText : ""]),
      sharedRecordTexts: documents.filter((doc) => doc.tier === "Shared").flatMap((doc) => [doc.title, doc.extraction === "extracted" ? doc.extractedText : ""]),
    };
  }

  private documentStore(): EncryptedDocumentStore {
    this.documentStoreInstance ??= new EncryptedDocumentStore(kvAdapter(this.ctx.storage.kv), documentKekConfigFromEnv(this.env.APP_STAGE, this.env));
    return this.documentStoreInstance;
  }

  private uploadsAnswer(documents: unknown, amount: number | undefined, deletionLog: unknown, status = 200): Response {
    return json(
      {
        uploads: uploadGate.status(),
        notice: NOTICE_TEXT,
        privilegeWarning: PRIVILEGE_WARNING_TEXT,
        documents,
        deletionLog,
        amount: amount ?? null,
      },
      status,
    );
  }

  private async demoUpload(request: Request): Promise<Response> {
    const store = this.documentStore();
    if (await store.hasRealMaterial()) {
      return json({ error: "this dispute holds real material; the demo upload store is for demo disputes only" }, 403);
    }
    const state = await this.stateNow();
    const isDemo = state.demo === true;
    if (!isDemo && state.phase !== "Draft") {
      return json({ error: "the demo upload store is for demo disputes only; this dispute is not a demo dispute" }, 403);
    }
    if (request.method === "GET") {
      await store.sweep(Date.now());
      return this.uploadsAnswer(await store.listDocuments(), await store.amount(), await store.deletionLog());
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") {
      return json({ error: "an upload is sent by the party uploading" }, 403);
    }
    const raw = await request.text();
    if (raw.length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    const body = (input ?? {}) as Record<string, unknown>;
    const rawDocuments = Array.isArray(body.documents) ? body.documents : [];
    const documents = [];
    for (const rawDoc of rawDocuments) {
      const doc = (rawDoc ?? {}) as Record<string, unknown>;
      const bytes =
        typeof doc.text === "string"
          ? textBytes(doc.text)
          : typeof doc.contentBase64 === "string"
            ? (() => {
                try {
                  return base64ToBytes(doc.contentBase64 as string);
                } catch {
                  return undefined;
                }
              })()
            : undefined;
      if (bytes === undefined) return json({ error: "each document needs text or base64 content" }, 400);
      const owner = doc.owner === "Claimant" || doc.owner === "Respondent" ? doc.owner : (by as "Claimant" | "Respondent");
      documents.push({
        title: typeof doc.title === "string" && doc.title !== "" ? doc.title : typeof doc.name === "string" ? doc.name : "Uploaded document",
        owner,
        tier: doc.tier === "Confidential" ? ("Confidential" as const) : ("Shared" as const),
        language: typeof doc.language === "string" ? doc.language : typeof body.language === "string" ? body.language : undefined,
        bytes,
      });
    }
    const platform = actingAs("Platform");
    const outcome = await submitDemoUpload(
      store,
      uploadGate,
      this.modelClientFor(),
      {
        amount: typeof body.amount === "number" ? body.amount : 0,
        language: typeof body.language === "string" ? body.language : undefined,
        noticeAcknowledged: body.noticeAcknowledged === true,
        privilegeWarningSeen: body.privilegeWarningSeen === true,
        documents,
      },
      Date.now(),
      async () => {
        if (isDemo) return undefined;
        if (platform === undefined) return "the demo upload needs the platform to open this demo dispute first; nothing was stored";
        const opened = await this.apply(
          { type: "openDemo", amount: Math.max(0, Math.floor(typeof body.amount === "number" ? body.amount : 0)) },
          platform,
        );
        return "error" in opened ? "this dispute could not be opened as a demo dispute; nothing was stored" : undefined;
      },
    );
    if (!outcome.ok) {
      const status = outcome.reason === "uploads-off" || outcome.reason === "already-deleted" || outcome.reason === "not-a-demo" ? 409 : 400;
      return json({ error: outcome.message, uploads: uploadGate.status(), notice: NOTICE_TEXT, privilegeWarning: PRIVILEGE_WARNING_TEXT }, status);
    }
    const expires = await store.expiresAtMs();
    if (expires !== undefined) {
      try {
        await this.ctx.storage.setAlarm(expires);
      } catch {
        // The sweep on the next access still deletes it.
      }
    }
    return this.uploadsAnswer(outcome.documents, outcome.amount, await store.deletionLog());
  }

  private async submissions(request: Request): Promise<Response> {
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "a submission is sent by the party submitting" }, 403);
    const party = by as unknown as SubmissionParty;
    const state = await this.stateNow();
    if (state.phase === "Draft" || isClosed(state.phase)) {
      return json({ error: "submissions are open for a filed dispute before it closes; nothing was stored", state: this.partyStateView(state) }, 409);
    }
    const store = this.documentStore();
    const proposalMerits = this.proposalDeliveredFor(state, state.current.version) ? state.current.merits : null;
    if (request.method === "GET") {
      return json(await scopedPayload(store, party, proposalMerits));
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const raw = await request.text();
    if (raw.length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    const parsed = parseSubmissionInput(input);
    if (!parsed.ok) return json({ error: parsed.message, privilegeWarning: PRIVILEGE_WARNING_TEXT }, 400);
    if (request.headers.get(API_CHANNEL_HEADER) === "ApiToken" && parsed.input.tier === "Tier3PrivateLimit") {
      return json({ accepted: false, error: "Setting or changing a private limit comes from a verified person, never from an API token. Nothing was stored." }, 403);
    }
    const verdict = await submitSubmission(store, party, parsed.input);
    if (!verdict.ok) {
      const status = verdict.reason === "owner-mismatch" ? 403 : 400;
      return json({ error: verdict.message, privilegeWarning: PRIVILEGE_WARNING_TEXT }, status);
    }
    const payload = await scopedPayload(store, party, proposalMerits);
    return json({ accepted: true, submission: verdict.view, entry: verdict.entry, ...payload }, 201);
  }

  private async scopedView(request: Request): Promise<Response> {
    const viewer = request.headers.get(SUBMISSION_VIEWER);
    if (viewer !== "Claimant" && viewer !== "Respondent" && viewer !== "Neutral") return json({ error: "no scoped viewer" }, 403);
    if (viewer === "Neutral" && new URL(request.url).hostname !== "dispute") return json({ error: "no scoped viewer" }, 403);
    const state = await this.stateNow();
    const proposalMerits = this.proposalDeliveredFor(state, state.current.version) ? state.current.merits : null;
    return json(await scopedPayload(this.documentStore(), viewer, proposalMerits));
  }

  private async withdrawSubmission(request: Request, submissionId: number): Promise<Response> {
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "a submission is withdrawn by the party that sent it" }, 403);
    const party = by as unknown as SubmissionParty;
    const state = await this.stateNow();
    if (state.phase === "Draft" || isClosed(state.phase)) {
      return json({ error: "submissions are open for a filed dispute before it closes; nothing was withdrawn", state: this.partyStateView(state) }, 409);
    }
    const citedIds = new Set<number>(state.current.version > 0 ? state.current.evidence : []);
    for (const entry of state.log) {
      if (entry.tag === "ProposalEntry") for (const id of entry.evidence) citedIds.add(id);
    }
    for (const id of (await this.readQuotedDocIds()).ids) citedIds.add(id);
    const proposalTexts: string[] = [];
    for (const stored of [await this.readLiveProposal(), await this.readDeliveredProposal()]) {
      if (stored === undefined) continue;
      try {
        const content = JSON.parse(stored.bytes) as ProposalContent;
        proposalTexts.push(content.merits.reasoning, content.dealTerms, ...content.citations.map((citation) => citation.citation));
      } catch {
        // An unreadable stored proposal quotes nothing this check can see.
      }
    }
    if (proposalTexts.length > 0) {
      const storedDocs = await this.documentStore().listDocuments();
      for (const id of quotedDocumentIds(proposalTexts, storedDocs.map((doc) => ({ id: doc.id, text: doc.extractedText, translation: doc.translation })))) {
        citedIds.add(id);
      }
    }
    const verdict = await withdrawSubmissionRecord(this.documentStore(), party, submissionId, {
      submissionsOpen: state.deadline < 0 || state.today < state.deadline,
      citedIds: [...citedIds],
      runInFlight: state.phase === "Drafting",
    });
    if (!verdict.ok) {
      return json({ accepted: false, error: verdict.message }, verdict.reason === "not-found" ? 404 : 409);
    }
    const store = this.documentStore();
    const proposalMerits = this.proposalDeliveredFor(state, state.current.version) ? state.current.merits : null;
    const payload = await scopedPayload(store, party, proposalMerits);
    return json({ accepted: true, withdrawn: verdict.view, entry: verdict.entry, submissions: apiSubmissionsList(payload.submissions), submissionLog: payload.submissionLog });
  }

  override async alarm(): Promise<void> {
    await this.retentionSweep();
  }

  /**
   * The retention sweep for this dispute, run on access (each fetch), after each recorded event and on the alarm
   * the demo upload sets: a dispute that stands closed has its close recorded on the records machine (once, in
   * the dispute's own day domain — the production scheduler that advances that clock by wall date is blocked on
   * the owner; the records machine refuses that close while a demo clock still stands, and real material ends
   * such a clock first), then the records clock runs to the dispute's `today` and each effect deletes what it covers in
   * this object's storage — the documents and AI working files at 90 days unless both parties asked to keep
   * them, and the records (final proposal, signature records, the sealed record and the key) after 7 years.
   */
  private async retentionSweep(state?: Dispute): Promise<Awaited<ReturnType<EncryptedDocumentStore["sweep"]>>> {
    const current = state ?? (await this.stateNow());
    const store = this.documentStore();
    if (isClosed(current.phase)) {
      await store.recordClose(current.closedOn, current.phase === "Settled", current.terms.costPenalty);
    }
    return store.sweep(Date.now(), current.today, {
      documentKeys: RETENTION_DOCUMENT_KEYS,
      recordKeys: RETENTION_RECORD_KEYS,
      recordPrefixes: RETENTION_RECORD_PREFIXES,
    });
  }

  /** After an event is recorded: the delivered proposal is remembered, release notices (and any seal) issue, and retention is swept to the new state. */
  private async afterRecorded(state: Dispute): Promise<void> {
    await this.rememberDeliveredProposal(state);
    await this.rememberQuotedDocIds(state).catch(() => undefined);
    await this.issueReleaseNotices(state).catch(() => undefined);
    await this.retentionSweep(state).catch(() => undefined);
  }

  /**
   * The retention routes inside this dispute's object, called by a party: reading what is held and when it is
   * deleted, and one party's ask to keep the documents — recorded through the records machine, where it keeps
   * the documents only once both parties have asked.
   */
  private async retention(request: Request, action: string | undefined): Promise<Response> {
    const caller = request.headers.get(ACTING_AS);
    if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "retention is for a party of this dispute" }, 403);
    await this.retentionSweep().catch(() => undefined);
    const store = this.documentStore();
    if (action === undefined) {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      return json({ retention: await store.retentionView() });
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const records = await store.askToKeepDocuments(caller);
    if (!records.keepAsks.includes(caller)) {
      return json(
        {
          accepted: false,
          error: "Documents can be asked to keep only once the dispute has closed and while they are still held, by a party of this dispute; nothing was recorded. Keeping them past 90 days needs both parties' asks.",
          retention: await store.retentionView(),
        },
        409,
      );
    }
    return json({ accepted: true, retention: await store.retentionView() });
  }

  private async stateNow(): Promise<Dispute> {
    return this.runtime.runPromise(current());
  }

  private async apply(input: unknown, by: Sender): Promise<{ state: Dispute } | { error: string; status: number; state: Dispute }> {
    const result = await this.runtime.runPromise(
      received(input, by).pipe(
        Effect.map(({ state }) => ({ ok: true as const, state })),
        Effect.catchTags({
          Rejected: ({ state }) =>
            Effect.succeed({ ok: false as const, error: "the rules do not allow this event now", status: 409, state }),
          NotAnEvent: () => Effect.succeed({ ok: false as const, error: "not an event", status: 400, state: undefined }),
        }),
      ),
    );
    if (result.ok) {
      await this.afterRecorded(result.state);
      return { state: result.state };
    }
    return { error: result.error, status: result.status, state: result.state ?? (await this.stateNow()) };
  }

  /** Issues the release notice to each party once a released state is recorded; recording is once per party, so a repeated call changes nothing. Once the records have gone at close + 7 years nothing is re-issued (or re-sealed): the notices went with the records and no new encryption key is minted for them. */
  private async issueReleaseNotices(state: Dispute): Promise<void> {
    if (state.phase !== "Released") return;
    if (!(await this.documentStore().recordsState()).recordsHeld) return;
    const entries = buildReleaseNotices({
      disputeId: this.ctx.id.toString(),
      closedOn: state.closedOn,
      reason: releaseReasonOf(state),
      issuedAtMs: Date.now(),
    });
    await recordReleaseNotices(this.documentStore().encryptedAdapter(), entries);
    await this.rememberDeliveredProposal(state);
    if (state.terms.costPenalty) {
      const live = await this.readLiveProposal();
      const proposal =
        live !== undefined && this.proposalDeliveredFor(state, live.version) ? live : await this.readDeliveredProposal();
      if (proposal !== undefined && proposal.version > 0) {
        await sealRejectedProposal({
          store: this.documentStore(),
          dispute: state,
          proposalBytes: proposal.bytes,
          proposalVersion: proposal.version,
          day: state.closedOn,
          authorities: this.sealAuthorities(),
        }).catch(() => undefined);
      }
    }
  }

  /**
   * The timestamping authorities for sealing in this deployment: the real public RFC 3161 authorities
   * (only the seal hash is sent to them) everywhere the worker is served for real, and the local fake
   * authorities on a localhost dev run, where no live network call is made.
   */
  private sealAuthorities(): readonly [TimestampAuthority, TimestampAuthority] {
    if (!this.sealRealMode) {
      return [new LocalFakeTimestampAuthority("LocalFakeTSA1"), new LocalFakeTimestampAuthority("LocalFakeTSA2")];
    }
    const [first, second] = PUBLIC_TIMESTAMP_AUTHORITIES;
    return [
      new HttpTimestampAuthority(first.authority, first.url),
      new HttpTimestampAuthority(second.authority, second.url),
    ];
  }

  /**
   * The chain reader for recording and re-checking anchors in this deployment: the platform's own
   * read-only mainnet RPC everywhere the worker is served for real, and the dev fake wallets' recorded
   * answers on a localhost dev run.
   */
  private async chainReader(): Promise<ChainAnchorReader> {
    if (!this.sealRealMode) return this.fakeChainReader();
    return new HttpChainAnchorReader(PUBLIC_CHAIN_RPC.ethereum, PUBLIC_CHAIN_RPC.solana);
  }

  /** The fake wallets' recorded anchor answers for this dispute, as a recorded-responses chain reader. */
  private async fakeChainReader(): Promise<RecordedChainAnchorReader> {
    const raw = await this.documentStore().encryptedText("fakeChainAnchors");
    let ethereum: Record<string, ChainAnchorStatus> = {};
    let solana: Record<string, ChainAnchorStatus> = {};
    if (raw !== undefined) {
      try {
        const parsed = JSON.parse(raw) as { ethereum?: Record<string, ChainAnchorStatus>; solana?: Record<string, ChainAnchorStatus> };
        if (parsed.ethereum !== undefined) ethereum = parsed.ethereum;
        if (parsed.solana !== undefined) solana = parsed.solana;
      } catch {
        ethereum = {};
        solana = {};
      }
    }
    return new RecordedChainAnchorReader({ ethereum, solana });
  }

  private async rememberFakeAnchor(chain: "Ethereum" | "Solana", txId: string, data: string, signer?: string): Promise<void> {
    const raw = await this.documentStore().encryptedText("fakeChainAnchors");
    let parsed: { ethereum: Record<string, ChainAnchorStatus>; solana: Record<string, ChainAnchorStatus> } = { ethereum: {}, solana: {} };
    if (raw !== undefined) {
      try {
        const stored = JSON.parse(raw) as { ethereum?: Record<string, ChainAnchorStatus>; solana?: Record<string, ChainAnchorStatus> };
        parsed = { ethereum: stored.ethereum ?? {}, solana: stored.solana ?? {} };
      } catch {
        parsed = { ethereum: {}, solana: {} };
      }
    }
    if (chain === "Ethereum") parsed.ethereum[txId] = { finalized: true, data, signer };
    else parsed.solana[txId] = { finalized: true, data, signer };
    await this.documentStore().putEncryptedText("fakeChainAnchors", JSON.stringify(parsed));
  }

  /**
   * The sealed-record routes inside this dispute's object, called by a party (x-acting-as) or, for a
   * tribunal order, the operator: the party-facing seal view, the built anchor transaction for the
   * party's own wallet, the dev fake-wallet signing step, recording an anchor only once the read-only
   * query shows it finalized with the seal hash, and release on a joint ask or a tribunal's order.
   */
  /**
   * Binds a wallet address to a party for one chain's anchors, called only after a build succeeded (so
   * the address is well-formed and a seal stands), through the records machine's own guard
   * (`canBindAnchorSigner`, spec/records.md, "An on-chain anchor is recorded only for the seal's own
   * hash, once finalized"): an address already bound to the other party cannot be bound again, and a
   * party may correct their bound address only until their first anchor on that chain is recorded,
   * after which the bound address stands for good. Returns the refusal message where binding is
   * refused; callers build and send nothing where it refuses.
   */
  private async bindAnchorSigner(
    party: "Claimant" | "Respondent",
    chain: "Ethereum" | "Solana",
    address: string,
    store: EncryptedDocumentStore,
  ): Promise<string | undefined> {
    const signer = chain === "Ethereum" ? address.toLowerCase() : address;
    const records = await store.recordsState();
    if (!canBindAnchorSigner(records, "Platform", party, chain, signer)) {
      const otherParty = party === "Claimant" ? "Respondent" : "Claimant";
      if (records.anchorSigners.some((binding) => binding.party === otherParty && binding.chain === chain && binding.signer === signer)) {
        return `That ${chain} wallet address is already bound to the other party's anchor for this dispute: a wallet can anchor for one party only, so nothing was built for it here.`;
      }
      if (boundSigner(records, party, chain) !== signer && records.anchors.some((anchor) => anchor.party === party && anchor.chain === chain)) {
        return `This party already recorded a ${chain} anchor from their bound wallet address, so that address stands for this dispute and no different one can be bound.`;
      }
      return `That ${chain} wallet address cannot be bound to this party's anchor for this dispute while the record stands as it does, so nothing was built for it here.`;
    }
    const next = await store.applyRecordsEvent({ type: "bindAnchorSigner", party, chain, signer }, "Platform");
    if (boundSigner(next, party, chain) !== signer) {
      return `That ${chain} wallet address cannot be bound to this party's anchor for this dispute while the record stands as it does, so nothing was built for it here.`;
    }
    return undefined;
  }

  private async sealedRecord(request: Request, action: string | undefined): Promise<Response> {
    const caller = request.headers.get(ACTING_AS);
    const store = this.documentStore();
    if (action === undefined) {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "the sealed record is read by a party of this dispute" }, 403);
      await this.issueReleaseNotices(await this.stateNow()).catch(() => undefined);
      return json({ sealed: await sealedRecordView(store) });
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: Record<string, unknown> = {};
    if (raw.trim() !== "") {
      try {
        body = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
    }
    if (action === "unseal-by-order") {
      if (caller !== "Operator") return json({ error: "only the operator records a tribunal's order here" }, 403);
      const outcome = await unsealByTribunalOrder(store, await this.chainReader(), body.meritsDecided === true);
      if (!outcome.ok) return json({ ok: false, error: outcome.message, sealed: await sealedRecordView(store) }, 409);
      return json({ ok: true, sealed: await sealedRecordView(store), proposalBytes: outcome.proposalBytes, reason: outcome.reason });
    }
    if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "this sealed-record step is for a party of this dispute" }, 403);
    const party = caller;
    if (action === "ask-unseal") {
      const asked = await askToUnsealRecord(store, party);
      if (!asked.ok) return json({ ok: false, error: asked.message, sealed: await sealedRecordView(store) }, 409);
      const released = await unsealJointly(store, await this.chainReader());
      return json({
        ok: true,
        sealed: await sealedRecordView(store),
        releasedProposalBytes: released.ok ? released.proposalBytes : undefined,
      });
    }
    const chain = body.chain === "Solana" ? "Solana" : body.chain === "Ethereum" ? "Ethereum" : undefined;
    if (chain === undefined) return json({ error: "an anchor step names its chain: Ethereum or Solana" }, 400);
    const ethereumFromAddress = typeof body.ethereumFromAddress === "string" ? body.ethereumFromAddress : undefined;
    const solanaFromPubkey = typeof body.solanaFromPubkey === "string" ? body.solanaFromPubkey : undefined;
    if (action === "anchor-build") {
      if (this.sealRealMode && chain === "Solana" && (solanaFromPubkey === undefined || solanaFromPubkey === "")) {
        return json(
          { ok: false, error: "Building a Solana anchor names the wallet address that will send it, so that address stands bound to this party before any transaction exists to be found; nothing was built." },
          409,
        );
      }
      const built = await buildAnchorTransaction(store, { party, chain, ethereumFromAddress });
      if (!built.ok) return json({ ok: false, error: built.message }, 409);
      const namedSigner = chain === "Ethereum" ? ethereumFromAddress : solanaFromPubkey;
      if (namedSigner !== undefined && namedSigner !== "") {
        if (chain === "Solana" && base58Decode(namedSigner)?.length !== 32) {
          return json({ ok: false, error: "That is not a Solana wallet address (a 32-byte base58 pubkey), so nothing was bound or built for it." }, 409);
        }
        const refused = await this.bindAnchorSigner(party, chain, namedSigner, store);
        if (refused !== undefined) return json({ ok: false, error: refused }, 409);
      }
      return json({ ok: true, tx: built.tx, walletRoutes: built.walletRoutes, suggestion: built.suggestion });
    }
    if (action === "fake-wallet") {
      const record = await store.recordsState();
      if (chain === "Ethereum") {
        const tx = buildEthereumAnchorTransaction({ hashHex: record.sealHash, fromAddress: ethereumFromAddress ?? "" });
        if (tx === undefined) return json({ ok: false, error: "the dev fake wallet needs this party's Ethereum wallet address to build the self-send; nothing was signed" }, 409);
        const refused = await this.bindAnchorSigner(party, "Ethereum", tx.from, store);
        if (refused !== undefined) return json({ ok: false, error: refused }, 409);
        const txId = await new FakeEthereumWallet("injected").send(tx);
        await this.rememberFakeAnchor("Ethereum", txId, tx.data, tx.from);
        return json({ ok: true, txId, devOnly: true, note: "Dev fake wallet only: no real transaction was signed or sent. In production the party signs this built transaction in its own wallet." });
      }
      const ix = buildSolanaMemoInstruction(record.sealHash);
      if (ix === undefined) return json({ ok: false, error: "there is no sealed hash to anchor; nothing was signed" }, 409);
      const devFakePubkey = base58Encode(new Uint8Array(32).fill(7));
      const refused = await this.bindAnchorSigner(party, "Solana", devFakePubkey, store);
      if (refused !== undefined) return json({ ok: false, error: refused }, 409);
      const txId = await new FakeSolanaWallet("wallet-standard", undefined, devFakePubkey).send(ix);
      await this.rememberFakeAnchor("Solana", txId, ix.dataText, devFakePubkey);
      return json({ ok: true, txId, devOnly: true, note: "Dev fake wallet only: no real transaction was signed or sent. In production the party signs this built Memo instruction in its own wallet." });
    }
    if (action === "anchor-record") {
      const txId = typeof body.txId === "string" ? body.txId : "";
      const bound = boundSigner(await store.recordsState(), party, chain);
      const storedSigner = bound !== "" ? bound : undefined;
      const clientSigner =
        chain === "Ethereum"
          ? typeof body.ethereumFromAddress === "string"
            ? body.ethereumFromAddress
            : typeof body.signer === "string"
              ? body.signer
              : undefined
          : typeof body.solanaFromPubkey === "string"
            ? body.solanaFromPubkey
            : typeof body.signer === "string"
              ? body.signer
              : undefined;
      const devFakeSigner = chain === "Solana" ? base58Encode(new Uint8Array(32).fill(7)) : undefined;
      const namedSigner = storedSigner ?? (this.sealRealMode ? undefined : (clientSigner ?? devFakeSigner));
      if (namedSigner === undefined) {
        return json(
          { ok: false, error: "No wallet address stands recorded for this party's anchor build, so the platform cannot check the signer on-chain. Build the anchor from the wallet that will send it first; nothing was recorded." },
          400,
        );
      }
      const outcome = await recordAnchorVerified(store, { party, chain, txId, expectedSigner: namedSigner }, await this.chainReader());
      if (!outcome.ok) return json({ ok: false, error: outcome.message, sealed: await sealedRecordView(store) }, 409);
      return json({ ok: true, sealed: await sealedRecordView(store) });
    }
    return json({ error: "no such sealed-record step" }, 404);
  }

  private async applyPayEvent(party: Party): Promise<{ readonly ok: boolean; readonly state: Dispute }> {
    const by = actingAs(party);
    if (by === undefined) return { ok: false, state: await this.stateNow() };
    const applied = await this.apply({ type: "pay", channel: "PersonSession" }, by);
    return "error" in applied ? { ok: false, state: applied.state } : { ok: true, state: applied.state };
  }

  private async payment(request: Request, action: string): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const store = kvAdapter(this.ctx.storage.kv);
    const host = new URL(request.url).hostname;
    const local = host === "localhost" || host === "127.0.0.1" || request.headers.get(LOCAL_HEADER) === "1";
    const disputeId = this.ctx.id.toString();
    const stripeWebhookSecret = stripeWebhookSecretFor(this.env as PaymentEnv);
    const isStripeWebhook = action === "stripe-webhook" || (action === "webhook" && request.headers.get("stripe-signature") !== null && stripeWebhookSecret !== "");
    if (isStripeWebhook) {
      if (stripeWebhookSecret === "") {
        return json({ accepted: false, error: "Stripe webhook secret is not configured on this deployment." }, 503);
      }
      const rawBody = await request.text();
      if (rawBody.length > 64 * 1024) return json({ error: "too large" }, 413);
      const state = await this.stateNow();
      const sigHeader = request.headers.get("stripe-signature") ?? "";
      const verified = await verifyStripeWebhookSignature(rawBody, sigHeader, stripeWebhookSecret);
      if (!verified) {
        return json({ accepted: false, error: "The Stripe webhook signature does not verify and was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      const event = parseStripeCheckoutCompletedEvent(rawBody);
      if (event === undefined || event.paymentStatus !== "paid") {
        return json({ accepted: false, error: "The Stripe webhook was not a paid checkout.session.completed event and was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      if (event.disputeId !== disputeId) {
        return json({ accepted: false, error: "The Stripe webhook names another dispute and was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      if (event.currency !== PAYMENT_CURRENCY) {
        return json({ accepted: false, error: "The Stripe webhook is not in US dollars and was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      const stripeEventKey = `stripeEvent:${event.eventId}`;
      if ((await store.get(stripeEventKey)) !== undefined) {
        return json({ accepted: true, duplicate: true, state: this.partyStateView(state) });
      }
      if (state.fee === QUOTED) {
        return json({ accepted: false, error: "This dispute's fee is quoted and unset, so no payment amount can agree with it and the webhook was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      if (shareFor(state, event.party) <= 0 || event.amountCents !== shareFor(state, event.party) * 100) {
        return json({ accepted: false, error: "The Stripe webhook amount does not equal this party's fixed share of the fee and was refused. Nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      if (!canPay(state, event.party, "PersonSession")) {
        if (state.paid.includes(event.party)) {
          return json({ accepted: true, duplicate: true, state: this.partyStateView(state) });
        }
        return json({ accepted: false, error: "The rules do not allow this party to pay now, so the webhook was refused and nothing was recorded as paid.", state: this.partyStateView(state) }, 400);
      }
      await store.put(stripeEventKey, JSON.stringify({ sessionId: event.sessionId, party: event.party, amountCents: event.amountCents, currency: event.currency }));
      let applied: Awaited<ReturnType<DisputeObject["applyPayEvent"]>>;
      try {
        applied = await this.applyPayEvent(event.party);
      } catch {
        await store.delete(stripeEventKey);
        return json({ accepted: false, error: "The Stripe payment verified but recording it failed, so nothing is recorded as paid; Stripe may retry.", state: this.partyStateView(state) }, 500);
      }
      if (applied.ok) return json({ accepted: true, duplicate: false, state: this.partyStateView(applied.state) });
      if (applied.state.paid.includes(event.party)) return json({ accepted: true, duplicate: true, state: this.partyStateView(applied.state) });
      await store.delete(stripeEventKey);
      return json({ accepted: false, error: "The Stripe payment verified but the rules would not record it, so nothing is recorded as paid; Stripe may retry.", state: this.partyStateView(applied.state) }, 400);
    }
    if (action === "webhook") {
      if (!local) return json({ error: "Simulated payment webhooks are only available in local preview mode; live payment processing is not enabled on this deployment." }, 403);
      const rawBody = await request.text();
      if (rawBody.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      const outcome = await handlePaymentWebhook(store, {
        disputeId,
        rawBody,
        signature: request.headers.get("x-payment-signature"),
        state: await this.stateNow(),
        applyPay: (party) => this.applyPayEvent(party),
      });
      if (outcome.outcome === "refused") return json({ accepted: false, error: outcome.message, state: this.partyStateView(outcome.state) }, 400);
      return json({ accepted: true, duplicate: outcome.outcome === "duplicate", state: this.partyStateView(outcome.state) });
    }
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    const sender = by as string;
    if (sender !== "Claimant" && sender !== "Respondent") return json({ error: "only a party starts their own fee payment here" }, 403);
    const senderParty = sender as Party;
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: Record<string, unknown> = {};
    if (raw.trim() !== "") {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return json({ error: "not an object" }, 400);
        body = parsed as Record<string, unknown>;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
    }
    if (action === "checkout") {
      if (body.party !== undefined && body.party !== senderParty) {
        return json({ error: `you can only pay your own share as the ${senderParty.toLowerCase()} of this dispute; nothing was charged` }, 403);
      }
      const state = await this.stateNow();
      if (state.fee !== QUOTED && shareFor(state, senderParty) === 0 && canPay(state, senderParty, "PersonSession")) {
        const applied = await this.applyPayEvent(senderParty);
        if (!applied.ok) {
          return json(
            { accepted: false, error: "Your share of the fee is $0 under the clause allocation, so there is no payment to take, and recording the $0 share was refused. Nothing was charged.", state: this.partyStateView(applied.state) },
            409,
          );
        }
        return json({
          accepted: true,
          payment: { intentId: "zero-share", disputeId, party: senderParty, amountCents: 0, currency: PAYMENT_CURRENCY, status: "succeeded", redirectUrl: "" },
          state: this.partyStateView(applied.state),
        });
      }
      const origin = request.headers.get("x-payment-origin")?.trim() || undefined;
      const liveProvider = livePaymentProviderFor(this.env as PaymentEnv, request, origin);
      let verdict: Awaited<ReturnType<typeof createCheckoutFor>>;
      try {
        verdict = await createCheckoutFor(store, disputeId, state, senderParty, liveProvider);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Payment provider failed to create checkout.";
        return json({ accepted: false, error: message, state: this.partyStateView(state) }, 502);
      }
      if (!verdict.ok) return json({ accepted: false, error: verdict.message, state: this.partyStateView(state) }, verdict.status);
      return json({ accepted: true, payment: verdict.checkout, state: this.partyStateView(state) });
    }
    if (!local) return json({ error: "Simulated payment confirmation is only available in local preview mode; no charge is made." }, 403);
    const intentId = body.intentId;
    if (typeof intentId !== "string" || intentId === "") return json({ error: "start the payment checkout first, then confirm its intent" }, 400);
    const intent = await paymentIntentOf(store, intentId);
    if (intent === undefined) return json({ error: "no such payment intent for this dispute; nothing was paid" }, 404);
    if (intent.party !== senderParty) return json({ error: "this checkout is for another party and cannot be confirmed as yours; nothing was paid" }, 403);
    const confirmed = await new FakePaymentProvider(store).confirm(intent.id);
    if (!confirmed.ok) return json({ accepted: false, error: confirmed.message, state: this.partyStateView(await this.stateNow()) }, confirmed.status);
    const outcome = await handlePaymentWebhook(store, {
      disputeId,
      rawBody: confirmed.signed.rawBody,
      signature: confirmed.signed.signature,
      state: await this.stateNow(),
      applyPay: (party) => this.applyPayEvent(party),
    });
    if (outcome.outcome === "refused") return json({ accepted: false, error: outcome.message, state: this.partyStateView(outcome.state) }, 400);
    return json({ accepted: true, duplicate: outcome.outcome === "duplicate", state: this.partyStateView(outcome.state) });
  }

  private async quote(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const host = new URL(request.url).hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return json({ error: "Setting a quoted fee is restricted to platform administration." }, 403);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Operator") return json({ error: "only the operator sets a quoted fee" }, 403);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let fee: unknown;
    try {
      fee = (JSON.parse(raw) as { fee?: unknown } | null)?.fee;
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    if (typeof fee !== "number" || !Number.isSafeInteger(fee) || fee <= 0) {
      return json({ error: "the quoted fee must be a positive whole number of dollars, set once before anyone pays" }, 400);
    }
    const state = await this.stateNow();
    if (!canSetQuote(state, "Operator", fee)) {
      return json({ accepted: false, error: "a quoted fee can be set once, by the operator, before anyone pays; this dispute's fee is not waiting for a quote", state }, 409);
    }
    const applied = await this.apply({ type: "setQuote", fee }, by);
    if ("error" in applied) return json({ accepted: false, error: applied.error, state: applied.state }, applied.status);
    return json({ accepted: true, state: applied.state });
  }

  private configFor(state: Dispute) {
    return { ...modelConfigFor(state.model), termsConfirmed: uploadGate.providerStatus(state.model).termsConfirmed };
  }

  private runAnswer(state: Dispute, run: StoredRun | undefined, status = 200): Response {
    const config = this.configFor(state);
    return json({ accepted: status === 200, state: this.partyStateView(state), run: run ?? null, config, uploads: uploadGate.status() }, status);
  }

  private async demoRun(request: Request, action: string | undefined): Promise<Response> {
    if (request.method === "GET" && action === undefined) {
      return this.runAnswer(await this.stateNow(), this.readRun());
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Platform") return json({ error: "the demo run is the platform's step" }, 403);
    const text = await request.text();
    if (text.length > MAX_DEMO_BODY_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return json({ error: "not JSON" }, 400);
    }

    if (action === "start") {
      const rawSandbox = (input as { sandbox?: unknown } | null)?.sandbox;
      if (rawSandbox !== undefined) {
        const parsed = parseSandboxInput(rawSandbox);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        const existing = this.readRun();
        if (existing !== undefined) return this.runAnswer(await this.stateNow(), existing, 409);
        const current = await this.stateNow();
        if (current.phase !== "Draft") return this.runAnswer(current, undefined, 409);
        const opened = await this.apply({ type: "openDemo", amount: parsed.sandbox.amount }, by);
        if ("error" in opened) return this.runAnswer(opened.state, undefined, opened.status);
        const run: StoredRun = { demoId: "sandbox", stage: "claimant", sandbox: parsed.sandbox };
        this.saveRun(run);
        return this.runAnswer(opened.state, run);
      }
      const upload = (input as { upload?: unknown } | null)?.upload === true;
      const demoId = (input as { demoId?: unknown } | null)?.demoId;
      const demo = typeof demoId === "string" ? demoCase(demoId) : undefined;
      const store = this.documentStore();
      await store.sweep(Date.now());
      const uploadedDocs = upload ? await store.listDocuments() : [];
      if (!upload && demo === undefined) return json({ error: "no such demo dispute" }, 400);
      if (upload && uploadedDocs.length === 0) return json({ error: "no uploaded documents for this dispute" }, 400);
      const existing = this.readRun();
      if (existing !== undefined) return this.runAnswer(await this.stateNow(), existing, 409);
      const current = await this.stateNow();
      if (upload && current.demo) {
        const run: StoredRun = { demoId: "upload", stage: "claimant" };
        this.saveRun(run);
        return this.runAnswer(current, run);
      }
      if (current.phase !== "Draft") return this.runAnswer(current, undefined, 409);
      const opened = await this.apply({ type: "openDemo", amount: upload ? (await store.amount()) ?? 0 : demo?.amount ?? 0 }, by);
      if ("error" in opened) return this.runAnswer(opened.state, undefined, opened.status);
      const run: StoredRun = { demoId: upload ? "upload" : demo?.id ?? "upload", stage: "claimant" };
      this.saveRun(run);
      return this.runAnswer(opened.state, run);
    }

    if (action !== "step") return json({ error: "method not allowed" }, 405);
    const run = this.readRun();
    if (run === undefined) return json({ error: "no demo run was started for this dispute" }, 404);
    const current = await this.stateNow();
    if (!current.demo) return this.runAnswer(current, run, 409);
    if (run.stage === "done") return this.runAnswer(current, run);
    const store = this.documentStore();
    await store.sweep(Date.now());
    const isSandbox = run.demoId === "sandbox";
    if (isSandbox && run.sandbox === undefined) return json({ error: "sandbox dispute details are missing" }, 400);
    const demo = run.demoId === "upload" || isSandbox ? undefined : demoCase(run.demoId);
    if (run.demoId !== "upload" && !isSandbox && demo === undefined) return json({ error: "no such demo dispute" }, 400);
    const uploadedEvidence: readonly DemoEvidence[] =
      run.demoId === "upload"
        ? (await store.listDocuments()).map((doc) => ({
            id: doc.id,
            owner: doc.owner,
            tier: doc.tier,
            title: doc.title,
            text:
              doc.extraction === "extracted"
                ? doc.translation === undefined
                  ? doc.extractedText
                  : `${doc.extractedText}\n[AI translation: ${doc.translation}]`
                : "(text could not be extracted from this scanned or unreadable document)",
          }))
        : [];
    if (run.demoId === "upload" && uploadedEvidence.length === 0) {
      return json({ error: "the uploaded documents were deleted" }, 409);
    }
    const evidence: readonly DemoEvidence[] = isSandbox ? (run.sandbox?.evidence ?? []) : demo === undefined ? uploadedEvidence : demo.evidence;
    const docs = demo === undefined ? evidence.map(({ id, owner, tier }) => ({ id, owner, tier })) : demoDocs(demo);
    const model = this.modelClientFor();
    const checker = this.citationCheckerFor();
    const checked = async (source: CitationSource, citations: readonly string[]): Promise<CitationCheck[]> => [
      ...(await checkCitations(checker, source, citations)).checks,
    ];
    try {
      if (run.stage === "claimant" || run.stage === "respondent") {
        const side = run.stage === "claimant" ? "Claimant" : "Respondent";
        const built = advocateInput(docs, side, "Merits");
        const basePrompt = buildAdvocatePrompt(built, evidence);
        const prompt = isSandbox && run.sandbox !== undefined ? buildSandboxAdvocatePrompt(basePrompt, run.sandbox) : basePrompt;
        const output = await model.advocate({ input: built, prompt });
        const citationLog = [...(run.citationLog ?? []), ...(await checked(run.stage, output.citations))];
        const next: StoredRun =
          side === "Claimant"
            ? { ...run, claimantCase: output, stage: "respondent", citationLog }
            : { ...run, respondentCase: output, stage: "neutral", citationLog };
        this.saveRun(next);
        return this.runAnswer(await this.stateNow(), next);
      }
      const claimantCase = run.claimantCase;
      const respondentCase = run.respondentCase;
      if (claimantCase === undefined || respondentCase === undefined) {
        return this.runAnswer(await this.stateNow(), run, 409);
      }
      const input = meritsInput(docs);
      const basePrompt = buildNeutralPrompt(input, claimantCase, respondentCase, evidence);
      const prompt =
        isSandbox && run.sandbox !== undefined
          ? buildSandboxNeutralPrompt(basePrompt, run.sandbox)
          : run.demoId === "upload"
            ? `${basePrompt}\nAmount in dispute: $${((await store.amount()) ?? 0).toLocaleString("en-US")}`
            : basePrompt;
      const neutral = await model.neutral({
        input,
        claimantCase,
        respondentCase,
        prompt,
        ...(isSandbox && run.sandbox !== undefined ? { amountInDispute: run.sandbox.amount } : {}),
      });
      if (!citesOnlySharedRecord(docs, [...neutral.evidence])) {
        return json({ error: "the neutral step cited evidence outside the shared record" }, 500);
      }
      const citationLog = [...(run.citationLog ?? []), ...(await checked("neutral", neutral.citations))];
      let state = await this.stateNow();
      const events: unknown[] = [];
      if (state.phase === "Open") events.push({ type: "startRun" });
      if (state.phase === "Open" || state.phase === "Drafting") {
        events.push({ type: "draft", merits: neutral.merits, evidence: [...neutral.evidence], second: neutral.merits });
      }
      if (state.phase === "Open" || state.phase === "Drafting" || state.phase === "Proposed") {
        events.push({ type: "deliver" });
      }
      for (const event of events) {
        const applied = await this.apply(event, by);
        if ("error" in applied) return this.runAnswer(applied.state, run, applied.status);
        state = applied.state;
      }
      const next: StoredRun = { ...run, neutral, stage: "done", citationLog };
      this.saveRun(next);
      return this.runAnswer(state, next);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "the demo run failed" }, 500);
    }
  }

  private proposalDeliveredFor(state: Dispute, version: number | undefined): boolean {
    if (version === undefined || version <= 0) return false;
    if (state.phase === "Awarded") {
      return state.log.some((entry) => entry.tag === "ClosedEntry" && entry.phase === "Awarded" && entry.day === state.closedOn);
    }
    if (!(state.phase === "Delivered" || state.phase === "Settled" || state.phase === "Released")) return false;
    return state.log.some((entry) => entry.tag === "DeliveredEntry" && entry.version === version);
  }

  private partyRunView(state: Dispute, run: StoredLiveRun | undefined): StoredLiveRun | undefined {
    if (run === undefined) return undefined;
    const { crossCheck: _crossCheck, ...withoutCrossCheck } = run;
    if (this.proposalDeliveredFor(state, run.proposalVersion)) return withoutCrossCheck;
    const { dealTerms: _dealTerms, neutral: _neutral, limitsSignal: _limitsSignal, proposalHash: _proposalHash, proposalVersion: _proposalVersion, heldDealTerms: _heldDealTerms, ...rest } = withoutCrossCheck;
    return rest;
  }

  private partyStateView(state: Dispute): Dispute {
    if (this.proposalDeliveredFor(state, state.current.version)) return state;
    return { ...state, current: { ...state.current, merits: 0 } };
  }

  /** Runs the second model's symmetric merits run for the reviewer only, or answers why nothing was drafted: the gate first (the second provider switched off for real disputes), then the other provider's recorded client over tier 1 alone. */
  private async crossCheckFor(
    state: Dispute,
    documents: Awaited<ReturnType<EncryptedDocumentStore["listDocuments"]>>,
    firstMerits: number,
  ): Promise<{ readonly ok: true; readonly crossCheck: StoredCrossCheck } | { readonly ok: false; readonly message: string }> {
    const gate = crossCheckRunGate(state, uploadGate.realAllowed("Gemini"));
    if (!gate.ok) return { ok: false, message: gate.message };
    const second = otherProvider(state.model);
    const outcome = await runCrossCheck({
      documents,
      model: this.modelClientFor(second, uploadGate.providerStatus(second).termsConfirmed),
      provider: second,
      firstMerits,
      amount: state.amount,
    });
    if (!outcome.ok) return { ok: false, message: `The cross-check could not complete: ${outcome.message}. Nothing was drafted.` };
    const run: CrossCheckRun = outcome.run;
    return { ok: true, crossCheck: { provider: run.provider, model: run.model, merits: run.merits, escalated: run.escalated } };
  }

  private async liveAnswer(state: Dispute, run: StoredLiveRun | undefined, status = 200): Promise<Response> {
    return json({ accepted: status === 200, state: this.partyStateView(state), run: this.partyRunView(state, run) ?? null, review: await this.reviewView(state, run), config: this.configFor(state), geminiRealAllowed: uploadGate.realAllowed("Gemini") }, status);
  }

  private async proposalView(request: Request): Promise<Response> {
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "the proposal is served to a party of this dispute" }, 403);
    const stored = await this.readLiveProposal();
    if (stored === undefined) return json({ proposal: null, proposalBytes: null, hash: null, version: 0 });
    if (!this.proposalDeliveredFor(await this.stateNow(), stored.version)) return json({ proposal: null, proposalBytes: null, hash: null, version: 0 });
    return json({ proposal: JSON.parse(stored.bytes) as ProposalContent, proposalBytes: stored.bytes, hash: stored.hash, version: stored.version });
  }

  private async agreementFor(state: Dispute): Promise<SettlementAgreement | undefined> {
    const stored = await this.readLiveProposal();
    if (stored === undefined || stored.version !== state.current.version || !this.proposalDeliveredFor(state, stored.version)) return undefined;
    const disputeId = this.ctx.id.toString();
    const provider = new NativeESignProvider(this.documentStore().encryptedAdapter());
    const records = (
      await Promise.all(
        (["Claimant", "Respondent"] as const).map((party) => provider.recordFor({ disputeId, party, version: stored.version, documentHash: stored.hash })),
      )
    ).filter((record) => record !== undefined);
    return buildSettlementAgreement({
      disputeId,
      state,
      proposal: JSON.parse(stored.bytes) as ProposalContent,
      documentHash: stored.hash,
      records,
      companyNames: await this.passedCompanyNames(),
    });
  }

  private async signing(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "only a party signs this dispute's proposal" }, 403);
    const party = by as unknown as Party;
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let authority: unknown;
    let signerName: string | undefined;
    let signerTitle: string | undefined;
    let signerEmail: string | undefined;
    try {
      const parsedBody = JSON.parse(raw) as { authority?: unknown; signerName?: unknown; signerTitle?: unknown; signerEmail?: unknown };
      authority = parsedBody.authority;
      if (typeof parsedBody.signerName === "string" && parsedBody.signerName.trim() !== "") signerName = parsedBody.signerName.trim();
      if (typeof parsedBody.signerTitle === "string" && parsedBody.signerTitle.trim() !== "") signerTitle = parsedBody.signerTitle.trim();
      if (typeof parsedBody.signerEmail === "string" && parsedBody.signerEmail.trim() !== "") signerEmail = parsedBody.signerEmail.trim();
    } catch {
      authority = undefined;
    }
    const before = await this.stateNow();
    if (authority !== true) {
      return json(
        { accepted: false, error: `Signing needs your statement: "${AUTHORITY_STATEMENT}" Nothing was signed.`, state: this.partyStateView(before) },
        400,
      );
    }
    if (!canSign(before, party, true, "PersonSession")) {
      return json(
        {
          accepted: false,
          error: !signerVerified(before, party)
            ? "You cannot sign yet: for an amount this large, your company's verification must pass before your signature counts. Run the company check (POST company-verification) before signing; if it fails, it tells you how to fix it — correct your company's exact legal name as registered and run the check again. Nothing was signed."
            : "The rules do not allow you to sign this version now: the proposal must be delivered and you must not have signed it already. Nothing was signed.",
          state: this.partyStateView(before),
        },
        409,
      );
    }
    const stored = await this.readLiveProposal();
    if (stored === undefined || stored.version !== before.current.version || !this.proposalDeliveredFor(before, stored.version)) {
      return json(
        { accepted: false, error: "There is no delivered proposal version here for you to sign. Nothing was signed.", state: this.partyStateView(before) },
        409,
      );
    }
    const clientIp = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
    const userAgent = request.headers.get("user-agent") ?? undefined;
    const signature = await new NativeESignProvider(this.documentStore().encryptedAdapter(), this.sealAuthorities()).signEnvelope({
      disputeId: this.ctx.id.toString(),
      party,
      version: stored.version,
      documentHash: stored.hash,
      nowMs: Date.now(),
      signerName,
      signerTitle,
      signerEmail,
      clientIp,
      userAgent,
    });
    const applied = await this.apply({ type: "sign", authority: true, channel: "PersonSession" }, by);
    if ("error" in applied) {
      return json(
        {
          accepted: false,
          error: "Your signature was recorded by the signing provider for this version, but the dispute rules refused to record it; signing again retries the same envelope. Nothing beyond that signature was changed.",
          state: this.partyStateView(applied.state),
          signature,
        },
        applied.status,
      );
    }
    const agreement = applied.state.phase === "Settled" ? await this.agreementFor(applied.state) : undefined;
    return json({ accepted: true, state: this.partyStateView(applied.state), signature, ...(agreement === undefined ? {} : { agreement }) });
  }

  private async readCompanyChecks(): Promise<StoredCompanyCheck[]> {
    const raw = await this.documentStore().encryptedText(COMPANY_CHECKS_KEY);
    if (raw === undefined) return [];
    try {
      const parsed = JSON.parse(raw) as StoredCompanyCheck[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async appendCompanyCheck(record: StoredCompanyCheck): Promise<void> {
    await this.documentStore().putEncryptedText(COMPANY_CHECKS_KEY, JSON.stringify([...(await this.readCompanyChecks()), record]));
  }

  /** The latest passed company name per party, for the signed documents to name the companies that were checked. */
  private async passedCompanyNames(): Promise<{ claimant?: string; respondent?: string }> {
    const checks = await this.readCompanyChecks();
    const latest = (party: string): string | undefined =>
      [...checks].reverse().find((check) => check.party === party && check.status === "passed" && check.companyName !== "")?.companyName;
    const claimant = latest("Claimant");
    const respondent = latest("Respondent");
    return { ...(claimant !== undefined ? { claimant } : {}), ...(respondent !== undefined ? { respondent } : {}) };
  }

  /** The platform's company check for one party (spec/dispute.md, "Above the threshold, a Mode B signature waits for that party's company verification"; spec/dispute.md, "A Mode D award waits for both companies' verification or the arbitrator's recorded decision"): a party runs it on their own company, the assigned Mode D arbitrator on either company, a respondent who took no part included. A party may set or correct their own company's legal name with the check — stored beside the dispute here and used by every later check — since a failure must be fixable; the arbitrator may not supply a name. Otherwise the name on file arrives from the outer worker, read from the filing. The lookup runs at the registry boundary (src/verification.ts) and the result is recorded through the machine's verifyCompany event, sender Platform, pass or fail, and in this dispute's own check record beside it, naming the company checked. */
  private async companyVerification(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const caller = actingAs(request.headers.get(ACTING_AS));
    if (caller === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: { party?: unknown; companyName?: unknown; companyNameOnFile?: unknown };
    try {
      body = JSON.parse(raw) as { party?: unknown; companyName?: unknown; companyNameOnFile?: unknown };
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    const party = body.party === "Claimant" || body.party === "Respondent" ? body.party : undefined;
    if (party === undefined) return json({ error: "name the party whose company is being checked" }, 400);
    const onFile = typeof body.companyNameOnFile === "string" && body.companyNameOnFile.trim() !== "" ? body.companyNameOnFile : undefined;
    const suppliedName = body.companyName;
    if (suppliedName !== undefined && (typeof suppliedName !== "string" || suppliedName.trim() === "" || suppliedName.trim().length > 200)) {
      return json({ error: "That does not look like a company legal name: give the exact legal name as registered, at most 200 characters. Nothing was checked." }, 400);
    }
    const state = await this.stateNow();
    const run = this.readLiveRun();
    const reviewerEmail = request.headers.get(REVIEWER_EMAIL_HEADER) ?? "";
    const neutral = (caller as string) === "Neutral";
    if (neutral) {
      const readRefusal = await this.reviewReadRefusal(state, reviewerEmail);
      if (readRefusal !== undefined) return json({ error: readRefusal }, 403);
      if (suppliedName !== undefined) {
        return await this.reviewAnswer(state, run, 403, {
          error: "Only the party themselves sets or corrects their company's legal name; the arbitrator runs the check on the name on file or the party's correction. Nothing was checked.",
        });
      }
      if (state.terms.mode !== "ModeD" || state.neutral < 0) {
        return await this.reviewAnswer(state, run, 403, {
          error: "Only the assigned arbitrator of a Mode D dispute runs a company check on either party; nothing was checked.",
        });
      }
    } else if ((caller as string) === "Claimant" || (caller as string) === "Respondent") {
      if ((caller as string) !== party) {
        return json({ accepted: false, error: "A party runs the company check only on their own company; nothing was checked.", state: this.partyStateView(state) }, 403);
      }
    } else {
      return json({ error: "only a party of this dispute, or its assigned Mode D arbitrator, runs a company check" }, 403);
    }
    if (!canVerifyCompany(state, "Platform", party, true)) {
      const message = "The company check cannot run now: the dispute is a demo, not yet filed, or already closed. Nothing was checked.";
      return neutral ? this.reviewAnswer(state, run, 409, { error: message }) : json({ accepted: false, error: message, state: this.partyStateView(state) }, 409);
    }
    const correctedBefore = await this.documentStore().encryptedText(companyNameKey(party));
    if (!neutral && suppliedName !== undefined) await this.documentStore().putEncryptedText(companyNameKey(party), (suppliedName as string).trim());
    const companyName = (await this.documentStore().encryptedText(companyNameKey(party))) ?? onFile;
    const nameSource: StoredCompanyCheck["nameSource"] =
      !neutral && suppliedName !== undefined ? "corrected" : correctedBefore !== undefined ? "corrected" : onFile !== undefined ? "on-file" : "none";
    const result: CompanyCheckResult = await new LocalFakeCompanyRegistry().checkCompany({ party, companyName });
    const platform = actingAs("Platform");
    if (platform === undefined) return json({ error: "no platform sender" }, 500);
    const applied = await this.apply({ type: "verifyCompany", party, passed: result.passed }, platform);
    if ("error" in applied) {
      return neutral
        ? this.reviewAnswer(applied.state, run, applied.status, { error: "The check ran, but the dispute rules refused to record it; nothing was verified." })
        : json({ accepted: false, error: "The check ran, but the dispute rules refused to record it; nothing was verified.", state: this.partyStateView(applied.state) }, applied.status);
    }
    await this.appendCompanyCheck({ party, companyName: result.companyName, nameOnFile: onFile ?? "", status: result.status, reason: result.reason, nameSource, atMs: Date.now() });
    return neutral
      ? this.reviewAnswer(applied.state, run, 200, { verification: result })
      : json({ accepted: true, state: this.partyStateView(applied.state), verification: result });
  }

  private async settlementAgreement(request: Request): Promise<Response> {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "the settlement agreement is for a party of this dispute" }, 403);
    const state = await this.stateNow();
    if (state.phase !== "Settled") {
      return json({ error: "This dispute has not settled, so there is no signed agreement to download yet.", agreement: null, state: this.partyStateView(state) }, 409);
    }
    const agreement = await this.agreementFor(state);
    if (agreement === undefined) {
      return json({ error: "This dispute settled, but no signed agreement can be built from its record here; nothing was revealed beyond the settled state.", agreement: null, state: this.partyStateView(state) }, 409);
    }
    return json({ agreement });
  }

  private async readAwardDisclosure(): Promise<StoredAwardDisclosure | undefined> {
    const raw = await this.documentStore().encryptedText(AWARD_DISCLOSURE_KEY);
    if (raw === undefined) return undefined;
    try {
      const parsed = JSON.parse(raw) as StoredAwardDisclosure;
      return typeof parsed.version === "number" && Array.isArray(parsed.items) && typeof parsed.arbitratorEmail === "string" ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  /** The signed award built from this dispute's awarded record alone, or undefined where no award stands. */
  private async awardFor(state: Dispute): Promise<ArbitratorAward | undefined> {
    const stored = await this.readLiveProposal();
    if (stored === undefined || stored.version !== state.current.version || !this.proposalDeliveredFor(state, stored.version)) return undefined;
    const disclosure = await this.readAwardDisclosure();
    if (disclosure === undefined || disclosure.version !== state.current.version) return undefined;
    const profile = profileById(state.neutral);
    const signature = await awardSignatureFor(this.documentStore().encryptedAdapter(), {
      disputeId: this.ctx.id.toString(),
      version: stored.version,
      documentHash: stored.hash,
    });
    return buildAwardDocument({
      disputeId: this.ctx.id.toString(),
      state,
      proposal: JSON.parse(stored.bytes) as ProposalContent,
      documentHash: stored.hash,
      arbitratorName: profile?.name ?? signature?.arbitratorEmail ?? "the assigned arbitrator",
      signature,
      outsideMaterial: disclosure.items,
      companyNames: await this.passedCompanyNames(),
    });
  }

  /** The outside-material disclosure for this award version, as either party reads it before adoption. */
  private async awardDisclosureView(request: Request): Promise<Response> {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "the award disclosure is for a party of this dispute" }, 403);
    const state = await this.stateNow();
    const disclosure = await this.readAwardDisclosure();
    return json({
      disclosure: disclosure !== undefined && disclosure.version === state.current.version ? disclosure : null,
      state: this.partyStateView(state),
    });
  }

  private async awardDocument(request: Request): Promise<Response> {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant" && (by as string) !== "Respondent") return json({ error: "the award is for a party of this dispute" }, 403);
    const state = await this.stateNow();
    if (state.phase !== "Awarded") {
      return json({ error: "This dispute has no award yet: a Mode D award stands only once the named arbitrator adopts and signs it.", award: null, state: this.partyStateView(state) }, 409);
    }
    const award = await this.awardFor(state);
    if (award === undefined) {
      return json({ error: "This dispute was awarded, but no signed award can be built from its record here; nothing was revealed beyond the awarded state.", award: null, state: this.partyStateView(state) }, 409);
    }
    return json({ award });
  }

  /** The assigned arbitrator's Mode D steps: disclose outside material, confirm a personal California decision, record the verification decision, then adopt and sign the award. Each is the arbitrator's own act through their verified reviewer session, and adoption is refused until the earlier steps stand. */
  private async awardAction(request: Request, action: string): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const neutralSender = actingAs(request.headers.get(ACTING_AS));
    if (neutralSender === undefined || (neutralSender as string) !== "Neutral") {
      return json({ error: "An arbitrator award step can only be taken by the assigned arbitrator." }, 403);
    }
    const reviewerEmail = request.headers.get(REVIEWER_EMAIL_HEADER) ?? "";
    const state = await this.stateNow();
    const run = this.readLiveRun();
    const refused = (message: string, status = 409) => this.reviewAnswer(state, run, status, { error: message });
    const readRefusal = await this.reviewReadRefusal(state, reviewerEmail);
    if (readRefusal !== undefined) return json({ error: readRefusal }, 403);
    const modeDRefusal =
      state.terms.mode !== "ModeD"
        ? "This dispute uses a settlement proposal rather than an arbitrator award: it binds only when both parties sign the same version. Nothing was changed."
        : state.neutral < 0
          ? "No arbitrator is assigned yet: an arbitrator award needs a named arbitrator from roster selection (a checked profile, a passed conflict check and disclosures shown to both parties). Nothing was changed."
          : undefined;
    if (action === "adopt" && state.phase === "Awarded") {
      if (modeDRefusal !== undefined) return refused(modeDRefusal);
      if (await this.assignedMismatch(reviewerEmail)) {
        return await this.reviewAnswer(state, run, 403, { error: "Only the assigned arbitrator's reviewer account may adopt this award; nothing was changed." });
      }
      const award = await this.awardFor(state);
      if (award === undefined) return refused("This dispute was awarded, but no signed award stands for it here; nothing was changed.");
      return await this.reviewAnswer(state, run, 200, { award });
    }
    if (modeDRefusal !== undefined) return refused(modeDRefusal);
    if (await this.assignedMismatch(reviewerEmail)) {
      return await this.reviewAnswer(state, run, 403, { error: "Only the assigned arbitrator's reviewer account may take this award step; nothing was changed." });
    }
    if (action === "disclose-outside-material") {
      if (!canDiscloseOutsideMaterial(state, "Neutral")) {
        return refused("Outside material is disclosed by the assigned arbitrator while the AI-drafted award is proposed, before they rely on it; nothing was changed.");
      }
      const stored = await this.readLiveProposal();
      if (stored === undefined || stored.version !== state.current.version) {
        return refused("No stored AI-drafted award stands to disclose material from; nothing was changed.");
      }
      const content = JSON.parse(stored.bytes) as ProposalContent;
      const items = content.citations.map((citation) => citation.citation);
      const applied = await this.apply({ type: "discloseOutsideMaterial" }, neutralSender);
      if ("error" in applied) return await this.reviewAnswer(applied.state, run, applied.status, { error: applied.error });
      const profile = profileById(state.neutral);
      const record: StoredAwardDisclosure = {
        version: state.current.version,
        items,
        arbitratorEmail: profile?.devReviewerEmail ?? reviewerEmail,
        disclosedAtMs: Date.now(),
      };
      await this.documentStore().putEncryptedText(AWARD_DISCLOSURE_KEY, JSON.stringify(record));
      return await this.reviewAnswer(applied.state, run, 200, { disclosure: record });
    }
    if (action === "confirm-personal-decision") {
      if (!state.california) return refused("The personal-decision confirmation is for a California seat or governing law; this dispute's seat is New York by default. Nothing was changed.");
      if (!canConfirmPersonalDecision(state, "Neutral")) return refused("The rules do not allow confirming a personal decision now; nothing was changed.");
      const applied = await this.apply({ type: "confirmPersonalDecision" }, neutralSender);
      if ("error" in applied) return await this.reviewAnswer(applied.state, run, applied.status, { error: applied.error });
      return await this.reviewAnswer(applied.state, run);
    }
    if (action === "decide-verification") {
      if (!canDecideVerification(state, "Neutral")) return refused("A verification decision records how unresolved company checks came out: run both companies' checks first, and only where a check is unresolved (logged as not passing for a party not yet verified) can the decision be recorded. Nothing was changed.");
      const applied = await this.apply({ type: "decideVerification" }, neutralSender);
      if ("error" in applied) return await this.reviewAnswer(applied.state, run, applied.status, { error: applied.error });
      return await this.reviewAnswer(applied.state, run);
    }
    if (action !== "adopt") return json({ error: "no such award action" }, 404);
    if (state.demo || state.phase !== "Proposed") {
      return refused("An award is adopted while the AI-drafted award is proposed; this dispute is not in that step, so nothing was adopted and no award was issued.");
    }
    if (state.current.evidence.length === 0) {
      return refused("The award rests on the evidence cited in the draft; a draft citing no evidence cannot be adopted. Nothing was changed.");
    }
    if (!state.outsideMaterialDisclosed) {
      return refused("AI-generated material from outside the record must be disclosed to the parties before the arbitrator relies on it: disclose it first, then adopt. No award was issued.");
    }
    const disclosureRecord = await this.readAwardDisclosure();
    if (disclosureRecord === undefined || disclosureRecord.version !== state.current.version) {
      return refused("The outside-material disclosure on record is not for this award version: disclose this version's material to the parties first, then adopt. No award was issued.");
    }
    if (state.california && !state.personalDecisionConfirmed) {
      return refused("California SB 574: a California arbitrator award needs the arbitrator's own confirmation that they decide personally before adoption. Confirm first; no award was issued.");
    }
    if (!(state.verified.includes("Claimant") && state.verified.includes("Respondent")) && !state.verificationDecided) {
      return refused("An arbitrator award waits for both companies' verification or the arbitrator's recorded decision on it: record the verification decision first. No award was issued.");
    }
    if (!canAdopt(state, "Neutral", "PersonSession")) return refused("The rules do not allow adopting this award now; no award was issued.");
    const stored = await this.readLiveProposal();
    if (stored === undefined || stored.version !== state.current.version) {
      return refused("No stored AI-drafted award stands for adoption on this dispute; nothing was changed.");
    }
    const profile = profileById(state.neutral);
    const arbitratorEmail = profile?.devReviewerEmail ?? (reviewerEmail !== "" ? reviewerEmail : undefined);
    if (arbitratorEmail === undefined) return refused("The assigned arbitrator's account could not be established; nothing was changed.", 403);
    const arbitratorName = profile?.name ?? arbitratorEmail;
    const content = JSON.parse(stored.bytes) as ProposalContent;
    const finalContent = withReviewLabel(content, `Adopted as their own award by ${arbitratorName}`);
    const bytes = canonicalProposalBytes(finalContent);
    const hash = await proposalHash(bytes);
    const clientIp = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
    const userAgent = request.headers.get("user-agent") ?? undefined;
    const signature = await signAwardEnvelope(this.documentStore().encryptedAdapter(), {
      disputeId: this.ctx.id.toString(),
      neutralId: state.neutral,
      arbitratorEmail,
      arbitratorName,
      version: finalContent.version,
      documentHash: hash,
      nowMs: Date.now(),
      provider: "native-esign",
      clientIp,
      userAgent,
      authorities: this.sealAuthorities(),
    });
    const applied = await this.apply({ type: "adopt", channel: "PersonSession" }, neutralSender);
    if ("error" in applied) {
      return await this.reviewAnswer(applied.state, run, applied.status, {
        error:
          "Your adoption signature was recorded by the signing provider for this exact draft, but the dispute rules refused to record the adoption; adopting again retries the same envelope. No award was issued.",
        signature,
      });
    }
    await this.saveLiveProposal({ bytes, hash, version: finalContent.version } satisfies StoredProposal);
    const record = await this.readReview();
    await this.saveReview({
      ...(record !== undefined && record.version === state.current.version ? record : {}),
      version: finalContent.version,
      reviewerEmail: arbitratorEmail,
      outcome: "adopted",
    });
    const award = await this.awardFor(applied.state);
    if (run !== undefined) {
      const next: StoredLiveRun = { ...run, stage: "done", proposalHash: hash, proposalVersion: finalContent.version };
      this.saveLiveRun(next);
      return await this.reviewAnswer(applied.state, next, 200, { award: award ?? null, signature });
    }
    return await this.reviewAnswer(applied.state, run, 200, { award: award ?? null, signature });
  }

  private async liveRun(request: Request, action: string | undefined): Promise<Response> {
    if (request.method === "GET" && action === undefined) {
      return await this.liveAnswer(await this.stateNow(), this.readLiveRun());
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Platform") return json({ error: "the live run is the platform's step" }, 403);
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    if (text.trim() !== "") {
      try {
        JSON.parse(text) as unknown;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
    }
    const store = this.documentStore();
    const documents = await store.listDocuments();
    if (action === "start") {
      const state = await this.stateNow();
      const existing = this.readLiveRun();
      if (existing !== undefined && existing.stage !== "done" && existing.stage !== "held-for-reviewer") {
        const settledRound = existing.stage === "awaiting-review" && state.phase === "Open";
        if (!settledRound) return await this.liveAnswer(state, existing, 409);
      }
      if (existing !== undefined && existing.stage === "done" && state.phase !== "Open") {
        return await this.liveAnswer(state, existing, 409);
      }
      const limitOwners: SubmissionParty[] = [];
      for (const owner of ["Claimant", "Respondent"] as const) {
        if ((await store.privateLimitOf(owner)) !== undefined) limitOwners.push(owner);
      }
      const gate = liveRunStartGate(state, documents, limitOwners, { geminiRealAllowed: uploadGate.realAllowed("Gemini") });
      if (!gate.ok) return json({ accepted: false, error: gate.message, state: this.partyStateView(state), run: this.partyRunView(state, existing) ?? null, config: this.configFor(state) }, 409);
      const run: StoredLiveRun = { stage: "claimant-merits", citationLog: [] };
      this.saveLiveRun(run);
      return await this.liveAnswer(state, run);
    }
    if (action !== "step") return json({ error: "method not allowed" }, 405);
    const run = this.readLiveRun();
    if (run === undefined) return json({ error: "no live run was started for this dispute" }, 404);
    if (run.stage === "done" || run.stage === "held-for-reviewer") return await this.liveAnswer(await this.stateNow(), run);
    const runState = await this.stateNow();
    const modelCallStage =
      run.stage === "claimant-merits" || run.stage === "respondent-merits" || run.stage === "neutral-merits" || run.stage === "deal-terms";
    const providerGate = providerRunGate(runState, uploadGate.realAllowed("Gemini"));
    const crossGate = crossCheckRunGate(runState, uploadGate.realAllowed("Gemini"));
    if (modelCallStage && !crossGate.ok) {
      return json(
        {
          accepted: false,
          error: crossGate.message,
          state: this.partyStateView(runState),
          run: this.partyRunView(runState, run) ?? null,
          config: this.configFor(runState),
        },
        409,
      );
    }
    if (modelCallStage && !providerGate.ok) {
      return json(
        {
          accepted: false,
          error: providerGate.message,
          state: this.partyStateView(runState),
          run: this.partyRunView(runState, run) ?? null,
          config: this.configFor(runState),
        },
        409,
      );
    }
    const model = this.modelClientFor(runState.model, uploadGate.providerStatus(runState.model).termsConfirmed);
    const checker = this.citationCheckerFor();
    const checked = async (source: CitationSource, citations: readonly string[]): Promise<CitationCheck[]> => [
      ...(await checkCitations(checker, source, citations)).checks,
    ];
    try {
      const state0 = await this.stateNow();
      if (run.stage === "awaiting-review") {
        if (state0.phase === "Delivered" || state0.phase === "Awarded") {
          const next: StoredLiveRun = { ...run, stage: "done" };
          this.saveLiveRun(next);
          return await this.liveAnswer(state0, next);
        }
        if (!canDeliver(state0, by)) return await this.liveAnswer(state0, run);
        const appliedDeliver = await this.apply({ type: "deliver" }, by);
        if ("error" in appliedDeliver) return await this.liveAnswer(appliedDeliver.state, run, appliedDeliver.status);
        const deliveredRecord = await this.readReview();
        if (deliveredRecord !== undefined) await this.saveReview({ ...deliveredRecord, outcome: "delivered" });
        const next: StoredLiveRun = { ...run, stage: "done" };
        this.saveLiveRun(next);
        return await this.liveAnswer(appliedDeliver.state, next);
      }
      if (run.stage === "claimant-merits" && state0.phase !== "Open" && state0.phase !== "Drafting") {
        return await this.liveAnswer(state0, run, 409);
      }
      if (run.stage === "claimant-merits" && state0.phase === "Open") {
        const started = await this.apply({ type: "startRun" }, by);
        if ("error" in started) return await this.liveAnswer(started.state, run, started.status);
      }
      if (run.stage === "claimant-merits" || run.stage === "respondent-merits") {
        const side = run.stage === "claimant-merits" ? "Claimant" : "Respondent";
        const stepState = await this.stateNow();
        if (stepState.phase !== "Drafting") return await this.liveAnswer(stepState, run, 409);
        const built = advocateRequest(documents, side, "Merits");
        const output = await model.advocate({ input: built.input, prompt: built.prompt, evidence: built.evidence });
        const citationLog = [...run.citationLog, ...(await checked(side === "Claimant" ? "claimant" : "respondent", output.citations))];
        const next: StoredLiveRun =
          side === "Claimant"
            ? { ...run, claimantCase: output, stage: "respondent-merits", citationLog }
            : { ...run, respondentCase: output, stage: "neutral-merits", citationLog };
        this.saveLiveRun(next);
        return await this.liveAnswer(await this.stateNow(), next);
      }
      if (run.stage === "neutral-merits") {
        const claimantCase = run.claimantCase;
        const respondentCase = run.respondentCase;
        if (claimantCase === undefined || respondentCase === undefined) return await this.liveAnswer(await this.stateNow(), run, 409);
        const state = await this.stateNow();
        if (state.phase !== "Drafting") return await this.liveAnswer(state, run, 409);
        const built = meritsRequest(documents, claimantCase, respondentCase);
        const prompt = `${built.prompt}\nAmount in dispute: $${state.amount.toLocaleString("en-US")}`;
        const neutral = await model.neutral({
          input: built.input,
          claimantCase,
          respondentCase,
          prompt,
          amountInDispute: state.amount,
          realSubmission: true,
        });
        if (!meritsEvidenceOnSharedRecord(documents, neutral.evidence) || neutral.evidence.length === 0) {
          const errorState = await this.stateNow();
          return json(
            {
              accepted: false,
              error: "the neutral step cited evidence outside the shared record, so nothing was drafted",
              state: this.partyStateView(errorState),
              run: this.partyRunView(errorState, run) ?? null,
              config: this.configFor(errorState),
            },
            409,
          );
        }
        const citationLog = [...run.citationLog, ...(await checked("neutral", neutral.citations))];
        let crossCheck = run.crossCheck;
        if (crossCheckAppliesTo(state)) {
          const outcome = await this.crossCheckFor(state, documents, neutral.merits);
          if (!outcome.ok) {
            const errorState = await this.stateNow();
            return json(
              {
                accepted: false,
                error: outcome.message,
                state: this.partyStateView(errorState),
                run: this.partyRunView(errorState, run) ?? null,
                config: this.configFor(errorState),
              },
              409,
            );
          }
          crossCheck = outcome.crossCheck;
        }
        const next: StoredLiveRun = { ...run, neutral, crossCheck, stage: "deal-terms", citationLog };
        this.saveLiveRun(next);
        return await this.liveAnswer(await this.stateNow(), next);
      }
      if (run.stage === "deal-terms") {
        const merits = run.neutral;
        const claimantCase = run.claimantCase;
        const respondentCase = run.respondentCase;
        if (merits === undefined || claimantCase === undefined || respondentCase === undefined) {
          return await this.liveAnswer(await this.stateNow(), run, 409);
        }
        const dealState = await this.stateNow();
        if (dealState.phase !== "Drafting") return await this.liveAnswer(dealState, run, 409);
        if (!meritsEvidenceOnSharedRecord(documents, merits.evidence) || merits.evidence.length === 0) {
          return json(
            { accepted: false, error: "the merits evidence is not all on the shared record, so nothing was drafted", state: this.partyStateView(dealState), run: this.partyRunView(dealState, run) ?? null, config: this.configFor(dealState) },
            409,
          );
        }
        let crossCheck = run.crossCheck;
        if (crossCheckAppliesTo(dealState) && crossCheck === undefined) {
          const outcome = await this.crossCheckFor(dealState, documents, merits.merits);
          if (!outcome.ok) {
            return json(
              { accepted: false, error: outcome.message, state: this.partyStateView(dealState), run: this.partyRunView(dealState, run) ?? null, config: this.configFor(dealState) },
              409,
            );
          }
          crossCheck = outcome.crossCheck;
        }
        const claimantDealBuilt = advocateRequest(documents, "Claimant", "DealTerms");
        const respondentDealBuilt = advocateRequest(documents, "Respondent", "DealTerms");
        const claimantDeal = await model.advocate({
          input: claimantDealBuilt.input,
          prompt: claimantDealBuilt.prompt,
          evidence: claimantDealBuilt.evidence,
        });
        const respondentDeal = await model.advocate({
          input: respondentDealBuilt.input,
          prompt: respondentDealBuilt.prompt,
          evidence: respondentDealBuilt.evidence,
        });
        const confidentialTexts = documents
          .filter((doc) => doc.tier === "Confidential")
          .flatMap((doc) => [doc.title, doc.extraction === "extracted" ? doc.extractedText : ""]);
        const sharedRecordTexts = documents
          .filter((doc) => doc.tier === "Shared")
          .flatMap((doc) => [doc.title, doc.extraction === "extracted" ? doc.extractedText : ""]);
        const resolution = await resolveDealTerms({
          model,
          merits,
          firstCases: { claimant: claimantDeal, respondent: respondentDeal },
          regeneratedCases: { claimant: claimantCase, respondent: respondentCase },
          confidentialTexts,
          sharedRecordTexts,
        });
        if (resolution.status === "held-for-reviewer" || resolution.dealText === null) {
          const stateNow = await this.stateNow();
          const next: StoredLiveRun = {
            ...run,
            crossCheck,
            stage: "held-for-reviewer",
            leakStatus: "held-for-reviewer",
            regenerated: resolution.regenerated,
            heldDealTerms: resolution.heldText,
          };
          this.saveLiveRun(next);
          const previous = await this.readReview();
          await this.saveReview({
            ...(previous !== undefined && previous.version === stateNow.current.version ? previous : {}),
            version: stateNow.current.version,
            heldCandidateDealTerms: resolution.heldText,
            outcome: "held-for-reviewer",
          });
          return await this.liveAnswer(stateNow, next);
        }
        const citationLog = [...run.citationLog, ...(await checked("neutral", resolution.citations))];
        const drafted = await this.apply({ type: "draft", merits: merits.merits, evidence: [...merits.evidence], second: crossCheck?.merits ?? merits.merits }, by);
        if ("error" in drafted) return await this.liveAnswer(drafted.state, run, drafted.status);
        if (drafted.state.current.merits !== merits.merits) {
          return json({ accepted: false, error: "the deal-terms step changed the merits number, so the proposal was not stored", state: this.partyStateView(drafted.state), run: this.partyRunView(drafted.state, run) ?? null, config: this.configFor(drafted.state) }, 500);
        }
        const limits = await store.privateLimits();
        const limitsSignal = proposalSignalFor(limits.claimant, limits.respondent, merits.merits);
        const content = buildProposalContent({
          version: drafted.state.current.version,
          merits,
          dealTerms: resolution.dealText,
          citations: citationLog.filter((check) => check.source === "neutral"),
          limitsSignal,
          respondentAbsent: drafted.state.respondentAbsent,
          reviewLabel: reviewLabelFor(false),
          crossCheckRan: drafted.state.current.crossCheckRan,
          escalated: drafted.state.current.escalated,
        });
        const bytes = canonicalProposalBytes(content);
        const hash = await proposalHash(bytes);
        await this.saveLiveProposal({ bytes, hash, version: content.version } satisfies StoredProposal);
        let afterDraft = drafted.state;
        let sampleDrawn = false;
        let sampled = false;
        if (shouldDrawSample(afterDraft)) {
          sampled = drawSampleOutcome();
          sampleDrawn = true;
          if (canSample(afterDraft, "Platform", sampled)) {
            const sampledState = await this.apply({ type: "sample", sampled }, by);
            if (!("error" in sampledState)) afterDraft = sampledState.state;
          }
        }
        await this.saveReview({
          version: content.version,
          originalBytes: bytes,
          originalHash: hash,
          sampleDrawn,
          sampled,
          outcome: afterDraft.approved ? "approved" : undefined,
        });
        const next: StoredLiveRun = {
          ...run,
          crossCheck,
          stage: "delivery",
          dealTerms: resolution.dealText,
          regenerated: resolution.regenerated,
          leakStatus: resolution.status,
          limitsSignal,
          proposalHash: hash,
          proposalVersion: content.version,
          citationLog,
        };
        this.saveLiveRun(next);
        return await this.liveAnswer(afterDraft, next);
      }
      const state = await this.stateNow();
      if (state.phase === "Delivered" || state.phase === "Awarded") {
        const next: StoredLiveRun = { ...run, stage: "done" };
        this.saveLiveRun(next);
        return await this.liveAnswer(state, next);
      }
      if (state.phase !== "Proposed" || !canDeliver(state, by)) {
        const next: StoredLiveRun = { ...run, stage: "awaiting-review" };
        this.saveLiveRun(next);
        return await this.liveAnswer(state, next);
      }
      const delivered = await this.apply({ type: "deliver" }, by);
      if ("error" in delivered) return await this.liveAnswer(delivered.state, run, delivered.status);
      const deliveredRecord = await this.readReview();
      if (deliveredRecord !== undefined) await this.saveReview({ ...deliveredRecord, outcome: "delivered" });
      const next: StoredLiveRun = { ...run, stage: "done" };
      this.saveLiveRun(next);
      return await this.liveAnswer(delivered.state, next);
    } catch (error) {
      const errorState = await this.stateNow().catch(() => undefined);
      const { crossCheck: _crossCheck, ...withoutCrossCheck } = run;
      const { dealTerms: _dealTerms, neutral: _neutral, limitsSignal: _limitsSignal, proposalHash: _proposalHash, proposalVersion: _proposalVersion, heldDealTerms: _heldDealTerms, ...partyRun } = withoutCrossCheck;
      return json({ error: error instanceof Error ? error.message : "the live run failed", run: errorState !== undefined && this.proposalDeliveredFor(errorState, run.proposalVersion) ? withoutCrossCheck : partyRun, config: this.configFor(errorState ?? runState) }, 500);
    }
  }

  private async queueState(request: Request): Promise<Response> {
    const state = await this.stateNow();
    const reviewerEmail = request.headers.get(REVIEWER_EMAIL_HEADER) ?? "";
    if (await this.reviewReadRefusal(state, reviewerEmail) !== undefined) return json({ entry: null });
    const run = this.readLiveRun();
    const record = await this.readReview();
    return json({
      entry:
        reviewQueueEntry({
          disputeId: this.ctx.id.toString(),
          state,
          stage: run?.stage,
          sampleDrawn: record?.sampleDrawn === true,
          ...this.neutralIdentity(state),
        }) ?? null,
    });
  }

  private async reviewDetail(request: Request): Promise<Response> {
    const state = await this.stateNow();
    const reviewerEmail = request.headers.get(REVIEWER_EMAIL_HEADER) ?? "";
    const refusal = await this.reviewReadRefusal(state, reviewerEmail);
    if (refusal !== undefined) return json({ error: refusal }, 403);
    const run = this.readLiveRun();
    const record = await this.readReview();
    const entry =
      reviewQueueEntry({
        disputeId: this.ctx.id.toString(),
        state,
        stage: run?.stage,
        sampleDrawn: record?.sampleDrawn === true,
        ...this.neutralIdentity(state),
      }) ?? null;
    return json({
      entry,
      state,
      review: await this.reviewView(state, run),
      original: record?.originalBytes !== undefined ? (JSON.parse(record.originalBytes) as ProposalContent) : null,
      originalBytes: record?.originalBytes ?? null,
      originalHash: record?.originalHash ?? null,
      editedBytes: record?.editedBytes ?? null,
      heldCandidateDealTerms: record?.heldCandidateDealTerms ?? run?.heldDealTerms ?? null,
      sampleDrawn: record?.sampleDrawn === true,
      sampled: state.sampled,
      assignedReviewerEmail: record?.assignedReviewerEmail ?? null,
      assignedNeutralName: this.neutralIdentity(state).neutralName,
      assignedVia: this.neutralIdentity(state).assignedVia,
      crossCheck:
        run?.crossCheck !== undefined
          ? {
              provider: run.crossCheck.provider,
              model: run.crossCheck.model,
              merits: run.crossCheck.merits,
              escalated: run.crossCheck.escalated,
              firstMerits: record?.originalBytes !== undefined ? (JSON.parse(record.originalBytes) as ProposalContent).merits.number : state.current.merits,
            }
          : null,
    });
  }

  private async assignedMismatch(reviewerEmail: string): Promise<boolean> {
    const assigned = (await this.readReview())?.assignedReviewerEmail;
    return assigned !== undefined && assigned !== "" && reviewerEmail !== assigned;
  }

  private async reviewReadRefusal(state: Dispute, reviewerEmail: string): Promise<string | undefined> {
    if (state.neutral >= 0) {
      if (await this.assignedMismatch(reviewerEmail)) {
        return "Only the assigned neutral's reviewer account may read this dispute's review material; nothing was revealed or changed.";
      }
      const assigned = (await this.readReview())?.assignedReviewerEmail;
      if (assigned === undefined || assigned === "") {
        const expected = this.neutralIdentity(state).neutralEmail ?? profileById(state.neutral)?.devReviewerEmail;
        if (expected !== undefined && expected !== null && expected !== "" && reviewerEmail !== expected) {
          return "Only the assigned neutral's reviewer account may read this dispute's review material; nothing was revealed or changed.";
        }
      }
      return undefined;
    }
    const profile = DEV_ROSTER.find((item) => item.devReviewerEmail === reviewerEmail);
    if (profile === undefined) return undefined;
    const checks = state.log.filter((entry) => entry.tag === "ConflictCheckedEntry" && entry.neutral === profile.id);
    const latest = checks[checks.length - 1];
    if (latest !== undefined && latest.tag === "ConflictCheckedEntry" && !latest.passed) {
      return "Your conflict check failed for this dispute, so its review material is not shown to you; nothing was revealed or changed.";
    }
    return undefined;
  }

  private async reviewAnswer(state: Dispute, run: StoredLiveRun | undefined, status = 200, extra: Record<string, unknown> = {}): Promise<Response> {
    return json({ accepted: status === 200, state, run: run ?? null, review: await this.reviewView(state, run), ...extra }, status);
  }

  private async reviewAction(request: Request, action: string): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const platform = actingAs("Platform");
    if (platform === undefined) return json({ error: "no platform sender" }, 500);
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: unknown = {};
    if (text.trim() !== "") {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
    }
    const reviewerEmail = request.headers.get(REVIEWER_EMAIL_HEADER) ?? "";
    const state = await this.stateNow();
    const run = this.readLiveRun();

    if (action === "assign") {
      const assignRefusal = await this.reviewReadRefusal(state, reviewerEmail);
      if (assignRefusal !== undefined) return json({ error: assignRefusal }, 403);
      return await this.reviewAnswer(state, run, 409, {
        error:
          state.neutral >= 0
            ? "A neutral is already assigned to this dispute through roster selection; the assignment never changes."
            : "A neutral is assigned only through roster selection: a checked profile, a passed conflict check against both parties and their related entities, and disclosures shown to both parties. Nothing was changed.",
      });
    }

    if (action === "flag" || action === "ask-off") {
      const by = actingAs(request.headers.get(ACTING_AS));
      if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
      if (action === "flag" && (state.phase === "Delivered" || !canFlag(state, by))) {
        return await this.reviewAnswer(this.partyStateView(state), this.partyRunView(state, run), 409, { error: "A party flags a case into review before it is delivered; this proposal is already delivered or closed, so nothing was flagged." });
      }
      if (action === "ask-off" && !canAskReviewOff(state, by)) {
        return await this.reviewAnswer(this.partyStateView(state), this.partyRunView(state, run), 409, { error: "Asking to turn review off is a party step before the dispute closes; nothing was recorded." });
      }
      const applied = await this.apply(action === "flag" ? { type: "flag" } : { type: "askReviewOff" }, by);
      if ("error" in applied) return await this.reviewAnswer(this.partyStateView(applied.state), this.partyRunView(applied.state, run), applied.status, { error: applied.error });
      if (action === "flag" && applied.state.phase === "Proposed" && run !== undefined && (run.stage === "delivery" || run.stage === "awaiting-review")) {
        const next: StoredLiveRun = { ...run, stage: "awaiting-review" };
        this.saveLiveRun(next);
        return await this.reviewAnswer(this.partyStateView(applied.state), this.partyRunView(applied.state, next));
      }
      return await this.reviewAnswer(this.partyStateView(applied.state), this.partyRunView(applied.state, run));
    }

    const neutralSender = actingAs(request.headers.get(ACTING_AS));
    if (neutralSender === undefined || (neutralSender as string) !== "Neutral") {
      return json({ error: "a review decision is sent by the assigned neutral" }, 403);
    }
    const readRefusal = await this.reviewReadRefusal(state, reviewerEmail);
    if (readRefusal !== undefined) return json({ error: readRefusal }, 403);

    if (action === "send-back") {
      if (run?.stage === "held-for-reviewer") {
        if (state.neutral >= 0 && await this.assignedMismatch(reviewerEmail)) {
          return await this.reviewAnswer(state, run, 403, {
            error: "Only the assigned neutral's reviewer account may send this held proposal back; nothing was changed.",
          });
        }
        const record = await this.readReview();
        await this.saveReview({
          ...(record !== undefined && record.version === state.current.version ? record : {}),
          version: state.current.version,
          outcome: "sent-back",
          reviewerEmail: reviewerEmail !== "" ? reviewerEmail : record?.reviewerEmail,
        });
        const next: StoredLiveRun = { ...run, crossCheck: undefined, stage: run.neutral !== undefined ? "deal-terms" : "claimant-merits", heldDealTerms: undefined, leakStatus: undefined };
        this.saveLiveRun(next);
        return await this.reviewAnswer(state, next);
      }
      if (!canSendBack(state, "Neutral")) {
        return await this.reviewAnswer(state, run, 409, {
          error:
            state.neutral < 0
              ? "No neutral is assigned yet: assign a neutral first (through roster selection), then send the proposal back. Nothing was changed and nothing was delivered."
              : "The rules do not allow sending this proposal back now; nothing was changed.",
        });
      }
      if (await this.assignedMismatch(reviewerEmail)) {
        return await this.reviewAnswer(state, run, 403, {
          error: "Only the assigned neutral's reviewer account may send this proposal back; nothing was changed and nothing was delivered.",
        });
      }
      const applied = await this.apply({ type: "sendBack" }, neutralSender);
      if ("error" in applied) return await this.reviewAnswer(applied.state, run, applied.status, { error: applied.error });
      const record = await this.readReview();
      await this.saveReview({
        ...(record !== undefined && record.version === state.current.version ? record : {}),
        version: state.current.version,
        outcome: "sent-back",
        reviewerEmail: reviewerEmail !== "" ? reviewerEmail : record?.reviewerEmail,
      });
      await this.documentStore().adapter.delete(LIVE_PROPOSAL_KEY);
      if (run !== undefined) {
        const next: StoredLiveRun = {
          ...run,
          crossCheck: undefined,
          stage: run.neutral !== undefined ? "deal-terms" : "claimant-merits",
          proposalHash: undefined,
          proposalVersion: undefined,
          heldDealTerms: undefined,
        };
        this.saveLiveRun(next);
        return await this.reviewAnswer(applied.state, next);
      }
      return await this.reviewAnswer(applied.state, run);
    }

    if (action !== "approve") return json({ error: "no such review action" }, 404);
    const parsed = parseReviewEdit(body);
    if (!parsed.ok) return await this.reviewAnswer(state, run, 400, { error: parsed.message });
    const edit = parsed.edit;
    const edited = edit.dealTerms !== undefined || edit.reasoning !== undefined;
    const label = reviewLabelFor(true, reviewerEmail !== "" ? reviewerEmail : undefined);
    const documents = await this.documentStore().listDocuments();
    const { confidentialTexts, sharedRecordTexts } = this.leakTexts(documents);

    if (run?.stage === "held-for-reviewer") {
      const merits = run.neutral;
      if (merits === undefined) return await this.reviewAnswer(state, run, 409, { error: "The held run has no merits output to draft from; nothing was changed." });
      if (edit.dealTerms === undefined) {
        return await this.reviewAnswer(state, run, 409, {
          error: "The leak-held candidate cannot be approved as it stands: edit the deal terms (the edit is leak-checked again) or send it back. Nothing was changed.",
        });
      }
      if (state.neutral < 0) {
        return await this.reviewAnswer(state, run, 409, { error: "No neutral is assigned yet: assign a neutral first (through roster selection), then decide. Nothing was changed and nothing was delivered." });
      }
      if (await this.assignedMismatch(reviewerEmail)) {
        return await this.reviewAnswer(state, run, 403, {
          error: "Only the assigned neutral's reviewer account may decide this held proposal; nothing was changed and nothing was delivered.",
        });
      }
      const decidedReasoning = edit.reasoning ?? merits.reasoning;
      const check = leakCheck([decidedReasoning, edit.dealTerms], confidentialTexts, sharedRecordTexts, [decidedReasoning]);
      if (check.flagged) {
        return await this.reviewAnswer(state, run, 409, { error: "The edited deal terms still flag against a party's confidential material, so nothing was drafted or approved. Edit further or send it back." });
      }
      let heldCrossCheck = run.crossCheck;
      if (crossCheckAppliesTo(state) && heldCrossCheck === undefined) {
        const outcome = await this.crossCheckFor(state, documents, merits.merits);
        if (!outcome.ok) return await this.reviewAnswer(state, run, 409, { error: outcome.message });
        heldCrossCheck = outcome.crossCheck;
      }
      const drafted = await this.apply({ type: "draft", merits: merits.merits, evidence: [...merits.evidence], second: heldCrossCheck?.merits ?? merits.merits }, platform);
      if ("error" in drafted) return await this.reviewAnswer(drafted.state, run, drafted.status, { error: drafted.error });
      let current = drafted.state;
      let sampleDrawn = false;
      let sampled = false;
      if (shouldDrawSample(current)) {
        sampled = drawSampleOutcome();
        sampleDrawn = true;
        if (canSample(current, "Platform", sampled)) {
          const sampledState = await this.apply({ type: "sample", sampled }, platform);
          if (!("error" in sampledState)) current = sampledState.state;
        }
      }
      const heldModeD = current.terms.mode === "ModeD";
      if (!heldModeD && !canApprove(current, "Neutral", true)) return await this.reviewAnswer(current, run, 409, { error: "The rules do not allow approving this proposal now; nothing was delivered." });
      const store = this.documentStore();
      const limits = await store.privateLimits();
      const limitsSignal = proposalSignalFor(limits.claimant, limits.respondent, merits.merits);
      const citations = run.citationLog.filter((check) => check.source === "neutral");
      const candidateText = run.heldDealTerms ?? edit.dealTerms;
      const originalContent = buildProposalContent({
        version: current.current.version,
        merits,
        dealTerms: candidateText,
        citations,
        limitsSignal,
        respondentAbsent: current.respondentAbsent,
        reviewLabel: reviewLabelFor(false),
        crossCheckRan: current.current.crossCheckRan,
        escalated: current.current.escalated,
      });
      const editedContent = withReviewEdit(originalContent, edit, heldModeD ? reviewLabelFor(false) : label);
      const originalBytes = canonicalProposalBytes(originalContent);
      const originalHash = await proposalHash(originalBytes);
      const editedBytes = canonicalProposalBytes(editedContent);
      const editedHash = await proposalHash(editedBytes);
      let appliedState = current;
      if (!heldModeD) {
        const approved = await this.apply({ type: "approve", edited: true }, neutralSender);
        if ("error" in approved) return await this.reviewAnswer(approved.state, run, approved.status, { error: approved.error });
        appliedState = approved.state;
      }
      await this.saveLiveProposal({ bytes: editedBytes, hash: editedHash, version: editedContent.version } satisfies StoredProposal);
      const previous = await this.readReview();
      await this.saveReview({
        version: editedContent.version,
        originalBytes,
        originalHash,
        editedBytes,
        editedHash,
        heldCandidateDealTerms: candidateText,
        sampleDrawn,
        sampled,
        assignedReviewerEmail: previous?.assignedReviewerEmail,
        reviewerEmail: reviewerEmail !== "" ? reviewerEmail : previous?.reviewerEmail,
        edited: true,
        outcome: heldModeD ? "award-draft" : "approved",
      });
      const next: StoredLiveRun = {
        ...run,
        crossCheck: heldCrossCheck,
        stage: "delivery",
        neutral: merits,
        dealTerms: editedContent.dealTerms,
        leakStatus: "passed",
        heldDealTerms: undefined,
        limitsSignal,
        proposalHash: editedHash,
        proposalVersion: editedContent.version,
      };
      this.saveLiveRun(next);
      return await this.reviewAnswer(appliedState, next);
    }

    if (!canApprove(state, "Neutral", edited)) {
      return await this.reviewAnswer(state, run, 409, {
        error:
          state.terms.mode === "ModeD"
            ? "For an arbitrator award, this draft is not approved for delivery: the arbitrator adopts it as their own award through the award steps below, and only adoption issues an award. Nothing was changed and nothing was delivered."
            : state.neutral < 0
              ? "No neutral is assigned yet: assign a neutral first (through roster selection), then approve. Nothing was changed and nothing was delivered."
              : state.approved
                ? "This proposal was already approved by a reviewer; it is delivered by the run's delivery step. Nothing was changed."
                : "The rules do not allow approving this proposal now; nothing was changed and nothing was delivered.",
      });
    }
    if (await this.assignedMismatch(reviewerEmail)) {
      return await this.reviewAnswer(state, run, 403, {
        error: "Only the assigned neutral's reviewer account may approve this proposal; nothing was changed and nothing was delivered.",
      });
    }
    const stored = await this.readLiveProposal();
    if (stored === undefined || stored.version !== state.current.version) {
      return await this.reviewAnswer(state, run, 409, { error: "No stored proposal stands for review on this dispute; nothing was changed." });
    }
    const content = JSON.parse(stored.bytes) as ProposalContent;
    const record = await this.readReview();
    const originalBytes = record?.originalBytes ?? stored.bytes;
    const originalHash = record?.originalHash ?? stored.hash;
    const decidedContent = edited ? withReviewEdit(content, edit, label) : withReviewLabel(content, label);
    if (edited) {
      const check = leakCheck([decidedContent.merits.reasoning, decidedContent.dealTerms], confidentialTexts, sharedRecordTexts, [decidedContent.merits.reasoning]);
      if (check.flagged) {
        return await this.reviewAnswer(state, run, 409, {
          error: "The edited proposal still flags against a party's confidential material, so it was not approved and nothing was delivered. Edit further or send it back.",
        });
      }
      if (decidedContent.merits.number !== content.merits.number || JSON.stringify(decidedContent.evidence) !== JSON.stringify(content.evidence)) {
        return await this.reviewAnswer(state, run, 409, { error: "An edit cannot change the merits number or the cited evidence; nothing was changed." });
      }
    }
    const applied = await this.apply({ type: "approve", edited }, neutralSender);
    if ("error" in applied) return await this.reviewAnswer(applied.state, run, applied.status, { error: applied.error });
    const bytes = canonicalProposalBytes(decidedContent);
    const hash = await proposalHash(bytes);
    await this.saveLiveProposal({ bytes, hash, version: decidedContent.version } satisfies StoredProposal);
    await this.saveReview({
      ...(record !== undefined && record.version === state.current.version ? record : {}),
      version: state.current.version,
      originalBytes,
      originalHash,
      ...(edited ? { editedBytes: bytes, editedHash: hash } : {}),
      edited,
      reviewerEmail: reviewerEmail !== "" ? reviewerEmail : record?.reviewerEmail,
      outcome: "approved",
    });
    if (run !== undefined && (run.stage === "awaiting-review" || run.stage === "delivery")) {
      const next: StoredLiveRun = { ...run, stage: "delivery", proposalHash: hash, proposalVersion: decidedContent.version };
      this.saveLiveRun(next);
      return await this.reviewAnswer(applied.state, next);
    }
    return await this.reviewAnswer(applied.state, run);
  }

  private contractTail: Promise<unknown> = Promise.resolve();

  private async contractUpload(request: Request): Promise<Response> {
    const prior = this.contractTail;
    let releaseCurrent: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    this.contractTail = prior.then(
      () => current,
      () => current,
    );
    await prior.catch(() => undefined);
    try {
      return await this.contractUploadOnce(request);
    } finally {
      releaseCurrent();
    }
  }

  private async contractUploadOnce(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    if ((by as string) !== "Claimant") return json({ error: "the contract is uploaded by the claimant filing under it" }, 403);
    const raw = await request.text();
    if (raw.length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    const body = (input ?? {}) as Record<string, unknown>;
    const title = typeof body.title === "string" && body.title !== "" ? body.title : "Contract";
    const bytes =
      typeof body.text === "string"
        ? textBytes(body.text)
        : typeof body.contentBase64 === "string"
          ? (() => {
              try {
                return base64ToBytes(body.contentBase64 as string);
              } catch {
                return undefined;
              }
            })()
          : undefined;
    if (bytes === undefined) return json({ error: "the contract needs text or base64 content" }, 400);
    const existingDocuments = await this.documentStore().listDocuments();
    const alreadyStored = existingDocuments.filter((doc) => doc.title === title && doc.owner === "Claimant" && doc.tier === "Shared");
    if (alreadyStored.length > 0) return json({ documents: alreadyStored, duplicate: true });
    const extraction = await extractText(bytes, title);
    const amount = typeof body.amount === "number" && Number.isSafeInteger(body.amount) && body.amount >= 0 ? body.amount : 0;
    const documents = await this.documentStore().addContractDocuments(
      [
        {
          title,
          owner: "Claimant",
          tier: "Shared",
          language: "en",
          bytes,
          extractedText: extraction.text,
          extraction: extraction.extracted ? "extracted" : "unavailable",
        },
      ],
      amount,
    );
    return json({ documents });
  }

  override async fetch(request: Request): Promise<Response> {
    const sealMode = request.headers.get("x-seal-mode");
    const modelProviderHeader = request.headers.get("x-model-provider")?.trim().toLowerCase();
    this.requestedModelProvider = modelProviderHeader && modelProviderHeader !== "" ? modelProviderHeader : undefined;
    const citationsProviderHeader = request.headers.get("x-citations-provider")?.trim().toLowerCase();
    this.requestedCitationsProvider = citationsProviderHeader && citationsProviderHeader !== "" ? citationsProviderHeader : undefined;
    const host = new URL(request.url).hostname;
    const internalForward = host === "dispute";
    this.sealRealMode =
      internalForward && sealMode === "fake"
        ? false
        : internalForward && sealMode === "real"
          ? true
          : !(host === "localhost" || host === "127.0.0.1");
    await this.retentionSweep().catch(() => undefined);
    const apiAuditRoute = /^\/api\/disputes\/[^/]+\/api-audit$/.exec(new URL(request.url).pathname);
    if (apiAuditRoute !== null) {
      const readAudit = async (): Promise<TokenAuditEntry[]> => {
        const raw = await this.documentStore().auditLogText(API_AUDIT_KEY);
        return raw === undefined ? [] : (JSON.parse(raw) as TokenAuditEntry[]);
      };
      if (request.method === "GET") return json({ entries: await readAudit() });
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const body = await readJsonBody(request, MAX_BODY_BYTES);
      if (!body.ok) return body.response;
      const entry = (body.value as { entry?: TokenAuditEntry } | null)?.entry;
      if (entry === undefined || typeof entry.tokenId !== "string" || typeof entry.action !== "string") return json({ error: "a token audit entry is required" }, 400);
      const entries = [...(await readAudit()), entry];
      await this.documentStore().saveAuditLogText(API_AUDIT_KEY, JSON.stringify(entries));
      return json({ recorded: true, entries }, 201);
    }
    const payment = /^\/api\/disputes\/[^/]+\/payments\/(checkout|fake-confirm|webhook|stripe-webhook)$/.exec(new URL(request.url).pathname);
    if (payment !== null) return this.payment(request, payment[1] ?? "");
    const quote = /^\/api\/disputes\/[^/]+\/quote$/.exec(new URL(request.url).pathname);
    if (quote !== null) return this.quote(request);
    const contract = /^\/api\/disputes\/[^/]+\/contract-upload$/.exec(new URL(request.url).pathname);
    if (contract !== null) return this.contractUpload(request);
    const submissions = /^\/api\/disputes\/[^/]+\/submissions$/.exec(new URL(request.url).pathname);
    if (submissions !== null) return this.submissions(request);
    const scoped = /^\/api\/disputes\/[^/]+\/submission-view$/.exec(new URL(request.url).pathname);
    if (scoped !== null) return this.scopedView(request);
    const withdrawRoute = /^\/api\/disputes\/[^/]+\/submissions\/(\d+)$/.exec(new URL(request.url).pathname);
    if (withdrawRoute !== null) {
      return request.method === "DELETE" ? this.withdrawSubmission(request, Number(withdrawRoute[1] ?? "0")) : json({ error: "method not allowed" }, 405);
    }
    const upload = /^\/api\/disputes\/[^/]+\/demo-upload$/.exec(new URL(request.url).pathname);
    if (upload !== null) return this.demoUpload(request);
    const demo = /^\/api\/disputes\/[^/]+\/demo-run(?:\/(start|step))?$/.exec(new URL(request.url).pathname);
    if (demo !== null) return this.demoRun(request, demo[1]);
    const liveRun = /^\/api\/disputes\/[^/]+\/live-run(?:\/(start|step))?$/.exec(new URL(request.url).pathname);
    if (liveRun !== null) return this.liveRun(request, liveRun[1]);
    const rosterRoute = /^\/api\/disputes\/[^/]+\/roster(?:\/(check-profile|conflict-check|disclose-view|choose|strike|finish-strikes|assign-after-strikes|assign-by-platform))?$/.exec(
      new URL(request.url).pathname,
    );
    if (rosterRoute !== null) return this.roster(request, rosterRoute[1]);
    const reviewStateRoute = /^\/api\/disputes\/[^/]+\/review-state$/.exec(new URL(request.url).pathname);
    if (reviewStateRoute !== null) return request.method === "GET" ? this.queueState(request) : json({ error: "method not allowed" }, 405);
    const reviewDetailRoute = /^\/api\/disputes\/[^/]+\/review$/.exec(new URL(request.url).pathname);
    if (reviewDetailRoute !== null) return request.method === "GET" ? this.reviewDetail(request) : json({ error: "method not allowed" }, 405);
    const reviewActionRoute = /^\/api\/disputes\/[^/]+\/review\/(assign|approve|send-back|flag|ask-off)$/.exec(new URL(request.url).pathname);
    if (reviewActionRoute !== null) return this.reviewAction(request, reviewActionRoute[1] ?? "");
    const liveProposal = /^\/api\/disputes\/[^/]+\/proposal$/.exec(new URL(request.url).pathname);
    if (liveProposal !== null) return request.method === "GET" ? this.proposalView(request) : json({ error: "method not allowed" }, 405);
    const signingRoute = /^\/api\/disputes\/[^/]+\/sign$/.exec(new URL(request.url).pathname);
    if (signingRoute !== null) return this.signing(request);
    const companyVerificationRoute = /^\/api\/disputes\/[^/]+\/company-verification$/.exec(new URL(request.url).pathname);
    if (companyVerificationRoute !== null) return this.companyVerification(request);
    const agreementRoute = /^\/api\/disputes\/[^/]+\/settlement-agreement$/.exec(new URL(request.url).pathname);
    if (agreementRoute !== null) return this.settlementAgreement(request);
    const awardDisclosureRoute = /^\/api\/disputes\/[^/]+\/award-disclosure$/.exec(new URL(request.url).pathname);
    if (awardDisclosureRoute !== null) return this.awardDisclosureView(request);
    const awardRoute = /^\/api\/disputes\/[^/]+\/award(?:\/(disclose-outside-material|confirm-personal-decision|decide-verification|adopt))?$/.exec(new URL(request.url).pathname);
    if (awardRoute !== null) {
      return awardRoute[1] !== undefined ? this.awardAction(request, awardRoute[1] ?? "") : this.awardDocument(request);
    }
    const releaseNotices = /^\/api\/disputes\/[^/]+\/release-notices$/.exec(new URL(request.url).pathname);
    if (releaseNotices !== null) {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const caller = request.headers.get(ACTING_AS);
      if (caller !== "Claimant" && caller !== "Respondent") return json({ error: "a release notice is read by a party of this dispute" }, 403);
      await this.issueReleaseNotices(await this.stateNow());
      const entry = await releaseNoticeFor(this.documentStore().encryptedAdapter(), this.ctx.id.toString(), caller);
      return json({ notices: entry === undefined ? [] : [entry] });
    }
    const sealedRoute = /^\/api\/disputes\/[^/]+\/sealed-record(?:\/(anchor-build|fake-wallet|anchor-record|ask-unseal|unseal-by-order))?$/.exec(new URL(request.url).pathname);
    if (sealedRoute !== null) return this.sealedRecord(request, sealedRoute[1]);
    const retentionRoute = /^\/api\/disputes\/[^/]+\/retention(?:\/(ask-keep))?$/.exec(new URL(request.url).pathname);
    if (retentionRoute !== null) return this.retention(request, retentionRoute[1]);
    if (request.method === "GET") return json({ state: this.partyStateView(await this.runtime.runPromise(current())) });
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    const by = actingAs(request.headers.get(ACTING_AS));
    if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return json({ error: "not JSON" }, 400);
    }
    const bindingTypes = new Set(["file", "agree", "acknowledge", "pay", "sign", "adopt", "consentModeD"]);
    const recordInput = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : undefined;
    const withoutCallerChannel: Record<string, unknown> = { ...(recordInput ?? {}) };
    delete withoutCallerChannel.channel;
    const headerChannel = request.headers.get(API_CHANNEL_HEADER);
    const derivedChannel =
      headerChannel === "ApiToken" || headerChannel === "PersonSession" ? headerChannel : internalForward ? "PersonSession" : "ApiToken";
    const withChannel =
      recordInput !== undefined && typeof recordInput.type === "string" && bindingTypes.has(recordInput.type)
        ? { ...withoutCallerChannel, type: recordInput.type === "consentModeD" ? "adopt" : recordInput.type, channel: derivedChannel }
        : recordInput !== undefined && "channel" in recordInput
          ? withoutCallerChannel
          : input;
    return this.runtime.runPromise(
      received(withChannel, by).pipe(
        Effect.tap(({ state }) => Effect.promise(async () => this.afterRecorded(state))),
        Effect.map(({ state, out }) => json({ accepted: true, state: this.partyStateView(state), out })),
        Effect.catchTags({
          Rejected: ({ state }) => Effect.succeed(json({ accepted: false, error: "the rules do not allow this event now", state: this.partyStateView(state) }, 409)),
          NotAnEvent: () => Effect.succeed(json({ accepted: false, error: "not an event" }, 400)),
        }),
      ),
    );
  }
}

const rateHeadersOf = (verdict: { readonly limit: number; readonly remaining: number; readonly resetAtMs: number }): Record<string, string> => ({
  "x-ratelimit-limit": String(verdict.limit),
  "x-ratelimit-remaining": String(verdict.remaining),
  "x-ratelimit-reset": String(Math.ceil(verdict.resetAtMs / 1000)),
});

const apiError = (code: string, message: string, status: number, rule?: string, hdrs?: Record<string, string>, extraBody?: Record<string, unknown>): Response => {
  const body = apiErrorBody(code, message, rule) as { error: Record<string, unknown> };
  return new Response(JSON.stringify({ error: { ...body.error, ...(extraBody ?? {}) } }), { status, headers: { ...headers, ...(hdrs ?? {}) } });
};

const withRateHeaders = (response: Response, hdrs: Record<string, string>): Response =>
  new Response(response.body, { status: response.status, headers: { ...headers, ...hdrs } });

const registryCall = async (env: AppEnv, path: string, init?: RequestInit): Promise<Response> =>
  registryOf(env).fetch(new Request(`http://registry${path}`, init));

const registryJson = async (env: AppEnv, path: string, init?: RequestInit): Promise<{ readonly status: number; readonly body: Record<string, unknown> }> => {
  const answer = await registryCall(env, path, init);
  return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
};

const authOfRequest = async (request: Request, env: AppEnv): Promise<TokenAuth | undefined> => {
  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : undefined;
  if (presented === undefined || presented === "") return undefined;
  const lookup = new URL("http://registry/apitoken-auth");
  lookup.searchParams.set("token", presented);
  const answer = await registryCall(env, lookup.pathname + lookup.search);
  if (!answer.ok) return undefined;
  return ((await answer.json()) as { auth?: TokenAuth }).auth;
};

const accountOf = async (env: AppEnv, email: string): Promise<SessionUser | undefined> => {
  const lookup = new URL("http://registry/account");
  lookup.searchParams.set("email", email);
  const answer = await registryCall(env, lookup.pathname + lookup.search);
  if (!answer.ok) return undefined;
  return ((await answer.json()) as { user?: SessionUser }).user;
};

const stubFor = (env: AppEnv, id: string): DurableObjectStub | undefined => {
  try {
    return env.DISPUTES.get(env.DISPUTES.idFromString(id));
  } catch {
    return undefined;
  }
};

const stateOfDispute = async (stub: DurableObjectStub): Promise<Dispute> => {
  const answer = await stub.fetch(new Request("http://dispute/api/disputes/x"));
  return ((await answer.json()) as { state: Dispute }).state;
};

type PartyContext =
  | { readonly party: ApiParty; readonly pending: boolean; readonly record?: FiledRecord }
  | { readonly response: Response };

async function partyContextOf(env: AppEnv, auth: TokenAuth, id: string, rate: Record<string, string>): Promise<PartyContext> {
  if (!DISPUTE_ID.test(id)) return { response: apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate) };
  const stub = stubFor(env, id);
  if (stub === undefined) return { response: apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate) };
  if (auth.demo) {
    const state = await stateOfDispute(stub);
    if (!state.demo) return { response: apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate) };
    return { party: "Claimant", pending: false };
  }
  const record = await registryLookup(env, id);
  if (record === undefined) {
    const lookup = new URL("http://registry/api-pending");
    lookup.searchParams.set("id", id);
    const pendingAnswer = await registryCall(env, lookup.pathname + lookup.search);
    if (pendingAnswer.ok) {
      const pending = ((await pendingAnswer.json()) as { pending?: { userId?: string } }).pending;
      if (pending !== undefined && pending.userId === auth.userId && tokenAllowsDispute(auth, id)) return { party: "Claimant", pending: true };
    }
    return { response: apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate) };
  }
  if (!tokenAllowsDispute(auth, id)) {
    return { response: apiError("token_scope", "This token is scoped to chosen disputes and this dispute is not among them. Nothing was revealed or changed.", 403, undefined, rate) };
  }
  const account = await accountOf(env, auth.email);
  if (account === undefined || !account.emailVerified) {
    return { response: apiError("email_not_verified", "Verify your email before acting over the API. Nothing was revealed or changed.", 403, undefined, rate) };
  }
  if (record.claimantUserId === auth.userId) return { party: "Claimant", pending: false, record };
  if (record.respondentEmail !== undefined && record.respondentEmail.toLowerCase() === auth.email.toLowerCase()) return { party: "Respondent", pending: false, record };
  return { response: apiError("forbidden", "This dispute is not listed for the person this token belongs to. Nothing was revealed or changed.", 403, undefined, rate) };
}

async function humanStepsWithLinks(
  env: AppEnv,
  id: string,
  steps: ReturnType<typeof humanStepsFor>,
  nowMs: number,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const step of steps) {
    if (step.demoCompleted === true) {
      out.push({ ...step, link: "/human-steps/demo", expiresAtMs: nowMs + HUMAN_STEP_MS });
      continue;
    }
    const minted = await registryJson(env, "/api-humanstep", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ disputeId: id, kind: step.kind, party: step.party, expiresAtMs: nowMs + HUMAN_STEP_MS, nowMs }),
    });
    const token = (minted.body as { token?: string }).token ?? "";
    const record = (minted.body as { record?: { expiresAtMs?: number } }).record;
    out.push({ ...step, link: `/human-steps/${token}?dispute=${id}&kind=${step.kind}&party=${step.party}`, expiresAtMs: record?.expiresAtMs ?? nowMs + HUMAN_STEP_MS });
  }
  return out;
}

async function statusBodyOf(env: AppEnv, auth: TokenAuth, id: string, party: ApiParty, pending: boolean, nowMs: number): Promise<Record<string, unknown>> {
  const stub = stubFor(env, id);
  if (stub === undefined) throw new Error("no such dispute");
  const state = await stateOfDispute(stub);
  let submissions: unknown = null;
  try {
    const scoped = await stub.fetch(new Request(`http://dispute/api/disputes/${id}/submission-view`, { headers: { [SUBMISSION_VIEWER]: party } }));
    if (scoped.ok) submissions = await scoped.json();
  } catch {
    submissions = null;
  }
  const ownViews = ((submissions as { submissions?: { tier?: string; owner?: string; given?: boolean }[] } | null)?.submissions ?? []) as { tier?: string; owner?: string; given?: boolean }[];
  const ownLimitGiven = ownViews.some((view) => view.tier === "Tier3PrivateLimit" && view.owner === party && view.given === true);
  const apiSubmissions =
    submissions === null || typeof submissions !== "object"
      ? submissions
      : {
          ...(submissions as Record<string, unknown>),
          submissions: apiSubmissionsList(ownViews as SubmissionView[]),
          submissionLog: (((submissions as { submissionLog?: { tier?: string }[] }).submissionLog ?? []) as { tier?: string }[]).filter((entry) => entry.tier !== "Tier3PrivateLimit"),
        };
  const steps = await humanStepsWithLinks(env, id, humanStepsFor(state, party, { ownLimitGiven, pendingFiling: pending }), nowMs);
  return {
    id,
    phase: state.phase,
    round: state.round,
    deadline: state.deadline >= 0 ? state.deadline : null,
    joinBy: state.joinBy >= 0 ? state.joinBy : null,
    fee: state.fee,
    feeState: { fee: state.fee, quoted: state.fee === QUOTED, paid: [...state.paid] },
    rulesVersion: state.rulesVersion,
    allowedActions: allowedActionsFor(state, party),
    humanSteps: steps,
    pending,
    state,
    submissions: apiSubmissions,
  };
}

const appendTokenAudit = async (
  env: AppEnv,
  id: string,
  auth: TokenAuth,
  party: string,
  action: string,
  accepted: boolean,
  beforeLogLength: number,
  afterLogLength: number,
): Promise<boolean> => {
  const stub = stubFor(env, id);
  if (stub === undefined) return false;
  const entry: TokenAuditEntry = {
    tokenId: auth.tokenId,
    personId: auth.userId,
    personEmail: auth.email,
    party,
    action,
    channel: "ApiToken",
    accepted,
    beforeLogLength,
    afterLogLength,
    atMs: Date.now(),
  };
  const recorded = await stub
    .fetch(
      new Request(`http://dispute/api/disputes/${id}/api-audit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entry }),
      }),
    )
    .catch(() => undefined);
  return recorded !== undefined && recorded.ok;
};

const personCanFor = (action: string, state: Dispute, party: ApiParty, body: Record<string, unknown>): boolean => {
  if (action === "pay") return canPay(state, party, "PersonSession");
  if (action === "sign") return canSign(state, party, body.authority === true, "PersonSession");
  if (action === "agree") return canAgree(state, party, "PersonSession");
  if (action === "acknowledge") return canAcknowledge(state, party, "PersonSession");
  if (action === "adopt" || action === "consentModeD") return canAdopt(state, "Neutral", "PersonSession");
  if (action === "setPrivateLimit") return canSetPrivateLimit("PersonSession", party) && state.phase !== "Draft" && !isClosed(state.phase);
  if (action === "file" || action === "file-dispute") return state.phase === "Draft";
  return true;
};

const canRuleFor = (action: string): string =>
  ({ pay: "canPay", sign: "canSign", agree: "canAgree", acknowledge: "canAcknowledge", adopt: "canAdopt", consentModeD: "canAdopt", setPrivateLimit: "canSetPrivateLimit" })[action] ?? "canRefuse";

type PartyContextOk = Extract<PartyContext, { readonly party: ApiParty }>;
type ParsedRoundResponse = Extract<ReturnType<typeof parseRoundResponse>, { readonly ok: true }>;

async function roundResponseOutcome(args: {
  readonly env: AppEnv;
  readonly auth: TokenAuth;
  readonly rate: Record<string, string>;
  readonly id: string;
  readonly ctx: PartyContextOk;
  readonly before: Dispute;
  readonly stub: DurableObjectStub;
  readonly sealMode: string;
  readonly parsed: ParsedRoundResponse;
}): Promise<Response> {
  const { env, auth, rate, id, ctx, before, stub, sealMode, parsed } = args;
  if (!canRespond(before, ctx.party)) {
    await appendTokenAudit(env, id, auth, ctx.party, "respond", false, before.log.length, before.log.length);
    return apiError(
      "precondition_refused",
      "A round response is sent only while a proposal stands delivered, within the round limits and before the deadline: the rules do not allow responding now. Nothing was stored and no round was opened.",
      409,
      "At most 3 rounds",
      rate,
    );
  }
  if (parsed.response.kind === "no-response") {
    await appendTokenAudit(env, id, auth, ctx.party, "noResponse", true, before.log.length, before.log.length);
    const status = await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now());
    return json({ accepted: true, action: "respond", responseKind: "no-response", ...status });
  }
  let submissionView: unknown;
  if (parsed.response.kind === "submission") {
    const submission = parsed.response.submission;
    if (isBindingApiAction("submit", submission)) {
      const steps = await humanStepsWithLinks(env, id, [{ kind: "set-private-limit", needed: "Set or change this party's private limit (optional, tier 3).", party: ctx.party, deadline: before.deadline >= 0 ? before.deadline : null }], Date.now());
      await appendTokenAudit(env, id, auth, ctx.party, "respond", false, before.log.length, before.log.length);
      return apiError("binding_act_requires_person", "Setting or changing a private limit comes from a verified person, never from an API token. Open the human-step link signed in as yourself and act in the web app; the link alone grants nothing.", 403, BINDING_RULE_NAME, rate, { humanSteps: steps });
    }
    const answer = await stub.fetch(
      new Request(`http://dispute/api/disputes/${id}/submissions`, {
        method: "POST",
        headers: { "content-type": "application/json", [ACTING_AS]: ctx.party, [API_CHANNEL_HEADER]: "ApiToken" },
        body: JSON.stringify(submission),
      }),
    );
    const subBody = (await answer.json()) as { error?: string; submission?: unknown };
    if (!answer.ok) {
      await appendTokenAudit(env, id, auth, ctx.party, "respond", false, before.log.length, before.log.length);
      return apiError("submission_refused", subBody.error ?? "The round-response submission was refused. Nothing was stored and no round was opened.", answer.status, "Story: Submit material in three tiers", rate);
    }
    submissionView = subBody.submission;
  }
  const answer = await stub.fetch(
    new Request(`http://dispute/api/disputes/${id}/events`, {
      method: "POST",
      headers: { "content-type": "application/json", [ACTING_AS]: ctx.party, [API_CHANNEL_HEADER]: "ApiToken", "x-seal-mode": sealMode },
      body: JSON.stringify({ type: "respond" }),
    }),
  );
  const body = (await answer.json()) as { accepted?: boolean; error?: string; state?: Dispute };
  const after = body.state ?? (await stateOfDispute(stub));
  await appendTokenAudit(env, id, auth, ctx.party, "respond", answer.ok && body.accepted !== false, before.log.length, after.log.length);
  if (!answer.ok || body.accepted === false) {
    return apiError("precondition_refused", body.error ?? "The rules do not allow responding now. Nothing was opened.", answer.status === 200 ? 409 : answer.status, "At most 3 rounds", rate);
  }
  if (ctx.record !== undefined) await syncRegistryState(env, id, after);
  const status = await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now());
  return json({ accepted: true, action: "respond", responseKind: parsed.response.kind, ...(submissionView === undefined ? {} : { submission: submissionView }), ...status });
}

const idemChains = new Map<string, Promise<unknown>>();

async function withIdempotency(
  env: AppEnv,
  request: Request,
  auth: TokenAuth,
  rate: Record<string, string>,
  raw: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  const chainKey = `${auth.tokenId}:${idempotencyKeyOf(request.headers.get("idempotency-key")) ?? ""}`;
  const prior = idemChains.get(chainKey) ?? Promise.resolve();
  let releaseCurrent: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const stored = prior.then(
    () => current,
    () => current,
  );
  idemChains.set(chainKey, stored);
  await prior.catch(() => undefined);
  try {
    return await withIdempotencyOnce(env, request, auth, rate, raw, handler);
  } finally {
    releaseCurrent();
    if (idemChains.get(chainKey) === stored) idemChains.delete(chainKey);
  }
}

async function withIdempotencyOnce(
  env: AppEnv,
  request: Request,
  auth: TokenAuth,
  rate: Record<string, string>,
  raw: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  const key = idempotencyKeyOf(request.headers.get("idempotency-key"));
  if (key === undefined) return apiError("idempotency_key_required", "Every POST to the party API takes an Idempotency-Key header. Nothing was changed.", 400, undefined, rate);
  const fingerprint = await fingerprintOf(request.method, new URL(request.url).pathname, raw);
  const claimOf = async (): Promise<{ state: string; record?: { fingerprint: string; status: number; body: string; claimedAtMs?: number } }> => {
    const claimed = await registryCall(env, "/apiidem/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tokenId: auth.tokenId, key, fingerprint, nowMs: Date.now() }),
    });
    if (!claimed.ok) return { state: "claimed" };
    return ((await claimed.json()) as { claim?: { state: string; record?: { fingerprint: string; status: number; body: string; claimedAtMs?: number } } }).claim ?? { state: "claimed" };
  };
  const replayOf = (record: { status: number; body: string }): Response =>
    new Response(record.body, { status: record.status, headers: { ...headers, ...rate, "idempotency-replayed": "true" } });
  let claim = await claimOf();
  for (let attempt = 0; claim.state === "in-flight" && attempt < 600; attempt++) {
    claim = await claimOf();
  }
  if (claim.state === "conflict") {
    return apiError("idempotency_key_conflict", "This Idempotency-Key was already used for a different request. Nothing was changed.", 409, undefined, rate);
  }
  if (claim.state === "done" && claim.record !== undefined) return replayOf(claim.record);
  if (claim.state === "in-flight") {
    return apiError("idempotency_in_progress", "This Idempotency-Key is already running; retry shortly with the same key to receive its first result. Nothing was changed twice.", 409, undefined, rate);
  }
  const answer = await handler();
  const text = await answer.clone().text();
  await registryCall(env, "/apiidem", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenId: auth.tokenId, key, record: { fingerprint, status: answer.status, body: text } }),
  });
  return new Response(text, { status: answer.status, headers: { ...headers, ...rate, ...Object.fromEntries(answer.headers.entries()) } });
}

const oauthError = (error: string, description: string, status: number): Response =>
  new Response(JSON.stringify({ error, error_description: description }), { status, headers: { ...headers, "content-type": "application/json" } });

const oauthClientFor = async (env: AppEnv, clientId: string): Promise<OAuthClientRecord | undefined> => {
  const lookup = new URL("http://registry/oauth-clients");
  lookup.searchParams.set("clientId", clientId);
  const answer = await registryCall(env, lookup.pathname + lookup.search);
  if (!answer.ok) return undefined;
  return ((await answer.json()) as { client?: OAuthClientRecord }).client;
};

async function handleMcp(request: Request, env: AppEnv, url: URL): Promise<Response> {
  const auth = await authOfRequest(request, env);
  const challenge = `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource", scope="${MCP_SCOPES.join(" ")}"`;
  if (auth === undefined) {
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "A valid bearer token is required. Sign in with OAuth (see /.well-known/oauth-protected-resource) or use the demo token; nothing was revealed or changed." } }), {
      status: 401,
      headers: { ...headers, "content-type": "application/json", "www-authenticate": challenge },
    });
  }
  const presented = (request.headers.get("authorization") ?? "").slice("Bearer ".length).trim();
  const callApi = async (call: McpApiCall): Promise<{ status: number; body: unknown }> => {
    const target = new URL(call.path, url.origin);
    const answer = await partyApi(
      new Request(target, {
        method: call.method,
        headers: {
          authorization: `Bearer ${presented}`,
          ...((request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")) ? { "cf-connecting-ip": request.headers.get("cf-connecting-ip") ?? (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "" } : {}),
          ...(call.method === "POST" ? { "content-type": "application/json", "idempotency-key": call.idempotencyKey ?? crypto.randomUUID() } : {}),
        },
        body: call.method === "POST" ? JSON.stringify(call.body ?? {}) : undefined,
      }),
      env,
      target,
    );
    const body: unknown = await answer.json().catch(() => ({ error: { code: "api_unreadable", message: "The API answer was not JSON." } }));
    return { status: answer.status, body };
  };
  const server = createMcpServer(callApi);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, {
      authInfo: {
        token: presented,
        clientId: auth.tokenId,
        scopes: auth.access === "read-write" ? [...MCP_SCOPES] : [MCP_SCOPES[0]],
      },
    });
  } finally {
    await server.close().catch(() => undefined);
  }
}

async function handleOAuth(request: Request, env: AppEnv, url: URL): Promise<Response> {
  const origin = url.origin;
  if (url.pathname === "/oauth/register") {
    if (request.method !== "POST") return oauthError("method_not_allowed", "Registration is a POST.", 405);
    const registerIp = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const registerRateAnswer = await registryCall(env, "/apirate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tokenId: `oauth-register:${registerIp}`, nowMs: Date.now() }) });
    const registerRate = (await registerRateAnswer.json().catch(() => ({ ok: true }))) as { ok?: boolean };
    if (registerRate.ok === false) return oauthError("rate_limited", "Too many assistant registrations from here for now. Nothing was registered.", 429);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return oauthError("invalid_client_metadata", "The registration body is too large.", 413);
    let input: { client_name?: unknown; clientName?: unknown; redirect_uris?: unknown; redirectUris?: unknown; scope?: unknown } = {};
    try {
      input = JSON.parse(raw) as typeof input;
    } catch {
      return oauthError("invalid_client_metadata", "The registration body is not JSON.", 400);
    }
    const answer = await registryCall(env, "/oauth-clients", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientName: input.clientName ?? input.client_name, redirectUris: input.redirectUris ?? input.redirect_uris, scope: input.scope }),
    });
    const body = (await answer.json()) as { client?: OAuthClientRecord; error?: string };
    if (!answer.ok || body.client === undefined) return oauthError("invalid_client_metadata", body.error ?? "The client could not be registered.", answer.status === 200 ? 400 : answer.status);
    return json(
      {
        client_id: body.client.clientId,
        client_name: body.client.clientName,
        redirect_uris: body.client.redirectUris,
        grant_types: ["authorization_code"],
        response_types: ["code"],
        scope: body.client.scope,
        token_endpoint_auth_method: "none",
      },
      201,
    );
  }
  if (url.pathname === "/oauth/authorize") {
    if (request.method !== "GET") return oauthError("method_not_allowed", "Authorization is a GET.", 405);
    const params = url.searchParams;
    const clientId = params.get("client_id") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const codeChallenge = params.get("code_challenge") ?? "";
    if (params.get("response_type") !== "code" || clientId === "" || redirectUri === "" || !isValidCodeChallenge(codeChallenge) || params.get("code_challenge_method") !== "S256") {
      return oauthError("invalid_request", "An authorization request needs response_type=code, a client_id, a redirect_uri and a PKCE S256 code_challenge.", 400);
    }
    const client = await oauthClientFor(env, clientId);
    if (client === undefined || !client.redirectUris.includes(redirectUri)) {
      return oauthError("invalid_request", "This client or redirect URI is not registered. Register the assistant first; nothing was approved.", 400);
    }
    const scopes = parseRequestedScopes(params.get("scope"));
    if (!scopes.ok) return oauthError("invalid_scope", scopes.message, 400);
    return new Response(null, { status: 302, headers: { location: `/#mcp-authorize?${url.search.slice(1)}` } });
  }
  if (url.pathname === "/oauth/token") {
    if (request.method !== "POST") return oauthError("method_not_allowed", "The token endpoint is a POST.", 405);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return oauthError("invalid_request", "The token request is too large.", 413);
    let form: URLSearchParams;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        form = new URLSearchParams(JSON.parse(raw) as Record<string, string>);
      } catch {
        return oauthError("invalid_request", "The token request is not JSON.", 400);
      }
    } else {
      form = new URLSearchParams(raw);
    }
    if (form.get("grant_type") !== "authorization_code") return oauthError("unsupported_grant_type", "Only the authorization_code grant is offered; a token is revoked in the web app like any other.", 400);
    const clientId = form.get("client_id") ?? "";
    const consumed = await registryCall(env, "/oauth-codes/consume", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: form.get("code") ?? "", clientId, redirectUri: form.get("redirect_uri") ?? "", codeVerifier: form.get("code_verifier") ?? "", nowMs: Date.now() }),
    });
    const consumedBody = (await consumed.json()) as { record?: { userId: string; email: string; access: "read-only" | "read-write"; scope: "all" | "chosen"; disputeIds: readonly string[]; grantedScope: string }; error?: string };
    if (!consumed.ok || consumedBody.record === undefined) return oauthError("invalid_grant", consumedBody.error ?? "The authorization code could not be used. No token was issued.", 400);
    const record = consumedBody.record;
    const client = await oauthClientFor(env, clientId);
    const created = await registryCall(env, "/apitokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        userId: record.userId,
        email: record.email,
        tokenInput: { name: `MCP assistant (${(client?.clientName ?? clientId).slice(0, 84)})`, access: record.access, scope: record.scope, disputeIds: record.disputeIds },
      }),
    });
    const createdBody = (await created.json()) as { token?: string; error?: string };
    if (!created.ok || createdBody.token === undefined) return oauthError("server_error", createdBody.error ?? "The token could not be created.", 500);
    return json({ access_token: createdBody.token, token_type: "Bearer", scope: record.grantedScope || grantedScopeOf(record.access) });
  }
  return oauthError("not_found", "No such OAuth endpoint.", 404);
}

const clientIpOf = (request: Request): string =>
  request.headers.get("cf-connecting-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

const ipRateTokenIdOf = async (purpose: string, ip: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${purpose}:${hex.slice(0, 32)}`;
};

const clauseRateTokenIdOf = async (request: Request): Promise<string> => ipRateTokenIdOf("clause-api", clientIpOf(request));

const PUBLIC_DISPUTE_CREATE_LIMIT = 20;

const publicDisputeCreateRateTokenIdOf = async (request: Request): Promise<string | undefined> => {
  const ip = request.headers.get("cf-connecting-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  if (ip !== "") return ipRateTokenIdOf("public-dispute-create", ip);
  const hostname = new URL(request.url).hostname;
  return hostname === "localhost" || hostname === "127.0.0.1" ? undefined : ipRateTokenIdOf("public-dispute-create", "unknown");
};

const consumePublicDisputeCreateRate = async (request: Request, env: AppEnv): Promise<{ readonly ok: boolean; readonly headers: Record<string, string> } | undefined> => {
  const tokenId = await publicDisputeCreateRateTokenIdOf(request);
  if (tokenId === undefined) return undefined;
  const answer = await registryCall(env, "/apirate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenId, nowMs: Date.now(), limit: PUBLIC_DISPUTE_CREATE_LIMIT }),
  });
  const verdict = (await answer.json()) as { ok: boolean; limit: number; remaining: number; resetAtMs: number };
  return { ok: verdict.ok, headers: rateHeadersOf(verdict) };
};

async function handleClause(request: Request, env: AppEnv, url: URL): Promise<Response> {
  const rateAnswer = await registryCall(env, "/apirate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenId: await clauseRateTokenIdOf(request), nowMs: Date.now() }),
  });
  const rateVerdict = (await rateAnswer.json()) as { ok: boolean; limit: number; remaining: number; resetAtMs: number };
  const rate = rateHeadersOf(rateVerdict);
  if (request.method !== "GET") {
    return apiError("method_not_allowed", "The clause endpoint is a read-only GET. Nothing was returned.", 405, undefined, rate);
  }
  if (!rateVerdict.ok) {
    return apiError("rate_limited", "This address is rate-limited for the clause endpoint for now; the rate-limit headers say when it resets. Nothing was returned.", 429, undefined, rate);
  }
  const parsed = parseClauseOptions(Object.fromEntries(url.searchParams));
  if (!parsed.ok) {
    return apiError("invalid_clause_options", parsed.message, 400, "A clause sets the mode, the cost penalty, the fee allocation, the model and review", rate);
  }
  const rulesAnswer = await registryCall(env, "/rules");
  const rulesBody = (await rulesAnswer.json().catch(() => ({}))) as {
    version?: number;
    versions?: readonly { readonly number: number; readonly textHash: number; readonly text?: string }[];
  };
  const version = rulesBody.version;
  const entry = version === undefined ? undefined : rulesBody.versions?.find((item) => item.number === version);
  if (!rulesAnswer.ok || version === undefined || entry === undefined) {
    return apiError("rules_unavailable", "The published Platform Rules in force could not be read, so no clause referring to them is returned.", 502, "A published Rules version never changes, and earlier versions stay readable", rate);
  }
  if (typeof entry.text === "string" && rulesTextHash(entry.text) !== entry.textHash) {
    return apiError("rules_integrity", "The Rules text served for the published version does not match its published hash, so no clause referring to that version is returned.", 502, "A published Rules version never changes, and earlier versions stay readable", rate);
  }
  const body = clauseApiBody(parsed, { rulesVersion: version, rulesTextHash: entry.textHash, rulesUrl: `${url.origin}/api/rules?version=${version}` });
  const etag = clauseCacheTag(body);
  const cacheHeaders = { ...rate, "cache-control": "public, max-age=300", etag };
  if (request.headers.get("if-none-match")?.trim() === etag) {
    return new Response(null, { status: 304, headers: { ...headers, ...cacheHeaders } });
  }
  return new Response(JSON.stringify(body), { status: 200, headers: { ...headers, ...cacheHeaders } });
}

async function partyApi(request: Request, env: AppEnv, url: URL): Promise<Response> {
  if (url.pathname === "/v1/clause") return handleClause(request, env, url);
  if (url.pathname === "/v1/openapi.json" && request.method === "GET") return json(partyApiOpenApi());
  if (url.pathname === "/v1/demo-token" && request.method === "GET") {
    const named = demoTokenFor(url.searchParams.get("user") ?? url.searchParams.get("demoUser") ?? url.searchParams.get("demoId") ?? "");
    return json({ token: named.token, tokenId: named.tokenId, user: named.user, note: "Demo token: no sign-up. It runs only demo disputes, and nothing in demo can bind. Name yourself with ?user= to get your own demo rate limit and idempotency namespace." });
  }
  const auth = await authOfRequest(request, env);
  if (auth === undefined) return apiError("unauthorized", "A valid Bearer token is required. Nothing was revealed or changed.", 401);
  const rateAnswer = await registryCall(env, "/apirate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenId: auth.tokenId, nowMs: Date.now() }),
  });
  const rateVerdict = (await rateAnswer.json()) as { ok: boolean; limit: number; remaining: number; resetAtMs: number };
  const rate = rateHeadersOf(rateVerdict);
  if (!rateVerdict.ok) return apiError("rate_limited", "This token is rate-limited for now; the rate-limit headers say when it resets. Nothing was changed.", 429, undefined, rate);
  const sealMode = url.hostname === "localhost" || url.hostname === "127.0.0.1" ? "fake" : "real";

  const readRaw = async (): Promise<{ raw: string; value: Record<string, unknown> } | { response: Response }> => {
    const raw = await request.text();
    if (raw.length > MAX_UPLOAD_BYTES) return { response: apiError("too_large", "The request body is too large. Nothing was changed.", 413, undefined, rate) };
    if (raw.trim() === "") return { raw, value: {} };
    try {
      const parsed = JSON.parse(raw) as unknown;
      return { raw, value: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} };
    } catch {
      return { response: apiError("not_json", "The request body is not JSON. Nothing was changed.", 400, undefined, rate) };
    }
  };

  const disputeMatch = /^\/v1\/disputes\/([^/]+)$/.exec(url.pathname);
  if (disputeMatch !== null && request.method === "GET") {
    const id = disputeMatch[1] ?? "";
    const ctx = await partyContextOf(env, auth, id, rate);
    if ("response" in ctx) return ctx.response;
    return withRateHeaders(json(await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now())), rate);
  }
  const eventsMatch = /^\/v1\/disputes\/([^/]+)\/events$/.exec(url.pathname);
  if (eventsMatch !== null && request.method === "GET") {
    const id = eventsMatch[1] ?? "";
    const ctx = await partyContextOf(env, auth, id, rate);
    if ("response" in ctx) return ctx.response;
    const stub = stubFor(env, id);
    if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
    const state = await stateOfDispute(stub);
    const auditAnswer = await stub.fetch(new Request(`http://dispute/api/disputes/${id}/api-audit`));
    const audit = auditAnswer.ok ? ((await auditAnswer.json()) as { entries?: TokenAuditEntry[] }).entries ?? [] : [];
    const cursorParam = url.searchParams.get("cursor") ?? url.searchParams.get("after") ?? "0";
    const cursor = Number(cursorParam);
    if (!Number.isSafeInteger(cursor) || cursor < 0) return apiError("invalid_cursor", "The cursor must be a whole number of events already seen.", 400, undefined, rate);
    const merged = mergeEvents(state.log, audit, cursor, ctx.party);
    return withRateHeaders(
      json({
        events: merged.events,
        nextCursor: merged.nextCursor,
        cursor,
        phase: state.phase,
        round: state.round,
        deadline: state.deadline >= 0 ? state.deadline : null,
        joinBy: state.joinBy >= 0 ? state.joinBy : null,
      }),
      rate,
    );
  }

  if (url.pathname === "/v1/disputes" && request.method === "POST") {
    const read = await readRaw();
    if ("response" in read) return read.response;
    return withIdempotency(env, request, auth, rate, read.raw, async () => {
      if (auth.demo) return apiError("demo_token_scope", "The demo token runs demo disputes only; a real filing needs a token from a verified person. Nothing was filed.", 403, undefined, rate);
      if (auth.access === "read-only") return apiError("read_only_token", "This token is read-only. Nothing was filed.", 403, undefined, rate);
      if (!tokenAllowsDispute(auth, "__new__") && auth.scope !== "all") {
        return apiError("token_scope", "A token scoped to chosen disputes cannot file a new dispute; create an all-disputes token to file. Nothing was filed.", 403, undefined, rate);
      }
      const account = await accountOf(env, auth.email);
      if (account === undefined || !account.emailVerified) return apiError("email_not_verified", "Verify your email before filing, then sign in again. Nothing was filed.", 403, undefined, rate);
      const rulesAnswer = await registryCall(env, "/rules");
      const rulesVersion = ((await rulesAnswer.json()) as { version?: number }).version ?? 0;
      const verdict = parseFiling(read.value, { emailVerified: true, rulesVersion, viaToken: true });
      if (!verdict.ok) return apiError("filing_refused", verdict.message, 400, "Only eligible v1 dispute types between US parties can be filed", rate);
      const accepted = verdict.accepted;
      const idObject = env.DISPUTES.newUniqueId();
      const id = idObject.toString();
      await registryCall(env, "/api-pending", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pending: { disputeId: id, userId: auth.userId, email: auth.email, raw: read.value, createdAtMs: Date.now() } }) });
      await appendTokenAudit(env, id, auth, "Claimant", "file", true, 0, 0);
      const body = await statusBodyOf(env, auth, id, "Claimant", true, Date.now());
      return json({ ...body, disputeId: id, pending: true, tier: accepted.tier, accepted: true }, 201);
    });
  }

  if (url.pathname === "/v1/demo/disputes" && request.method === "POST") {
    const read = await readRaw();
    if ("response" in read) return read.response;
    return withIdempotency(env, request, auth, rate, read.raw, async () => {
      const publicCreateRate = await consumePublicDisputeCreateRate(request, env);
      if (publicCreateRate?.ok === false) {
        return apiError("rate_limited", "Too many new disputes from this address for now; the rate-limit headers say when it resets. Nothing was created.", 429, undefined, publicCreateRate.headers);
      }
      if (!auth.demo && auth.scope !== "all") return apiError("token_scope", "Demo disputes over the API use the demo token or an all-disputes token. Nothing was created.", 403, undefined, rate);
      if (auth.access === "read-only" && !auth.demo) return apiError("read_only_token", "This token is read-only. Nothing was created.", 403, undefined, rate);
      const demoId = typeof read.value.demoId === "string" ? read.value.demoId : "";
      if (demoCase(demoId) === undefined) return apiError("no_such_demo", "No such ready-made demo dispute; name safe, saas or services. Nothing was created.", 400, undefined, rate);
      const idObject = env.DISPUTES.newUniqueId();
      const id = idObject.toString();
      const stub = env.DISPUTES.get(idObject);
      const modelProviderHeader = request.headers.get("x-model-provider");
      const citationsProviderHeader = request.headers.get("x-citations-provider");
      const post = (suffix: string, bodyValue: unknown) =>
        stub.fetch(
          new Request(`http://dispute/api/disputes/${id}${suffix}`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              [ACTING_AS]: "Platform",
              ...(modelProviderHeader ? { "x-model-provider": modelProviderHeader } : {}),
              ...(citationsProviderHeader ? { "x-citations-provider": citationsProviderHeader } : {}),
            },
            body: JSON.stringify(bodyValue),
          }),
        );
      const started = await post("/demo-run/start", { demoId });
      const startedBody = (await started.json()) as { run?: { stage?: string }; error?: string };
      if (!started.ok) return apiError("demo_refused", startedBody.error ?? "the demo dispute could not be opened", started.status, undefined, rate);
      let stage = startedBody.run?.stage;
      for (let step = 0; step < 6 && stage !== "done"; step++) {
        const answered = await post("/demo-run/step", {});
        const body = (await answered.json()) as { run?: { stage?: string }; error?: string };
        if (!answered.ok) return apiError("demo_refused", body.error ?? "the demo run could not continue", answered.status, undefined, rate);
        stage = body.run?.stage;
      }
      await appendTokenAudit(env, id, auth, "Claimant", "createDemoDispute", true, 0, (await stateOfDispute(stub)).log.length);
      const body = await statusBodyOf(env, auth, id, "Claimant", false, Date.now());
      return json({ ...body, disputeId: id, accepted: true }, 201);
    });
  }

  const actionsMatch = /^\/v1\/disputes\/([^/]+)\/actions$/.exec(url.pathname);
  if (actionsMatch !== null && request.method === "POST") {
    const id = actionsMatch[1] ?? "";
    const read = await readRaw();
    if ("response" in read) return read.response;
    return withIdempotency(env, request, auth, rate, read.raw, async () => {
      const ctx = await partyContextOf(env, auth, id, rate);
      if ("response" in ctx) return ctx.response;
      if (auth.access === "read-only") return apiError("read_only_token", "This token is read-only. Nothing was changed.", 403, undefined, rate);
      const action = typeof read.value.action === "string" ? read.value.action : "";
      const stub = stubFor(env, id);
      if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
      const before = await stateOfDispute(stub);
      const binding = isBindingApiAction(action, read.value);
      if (binding) {
        const personCan = personCanFor(action, before, ctx.party, read.value);
        if (personCan) {
          const steps = await humanStepsWithLinks(env, id, humanStepsFor(before, ctx.party, { pendingFiling: ctx.pending }), Date.now());
          await appendTokenAudit(env, id, auth, ctx.party, action, false, before.log.length, before.log.length);
          return apiError("binding_act_requires_person", "A binding act comes from a verified person, never from an API token. Open the human-step link signed in as yourself and act in the web app; the link alone grants nothing.", 403, BINDING_RULE_NAME, rate, { humanSteps: steps });
        }
        return apiError("precondition_refused", "The rules do not allow this act now, for a person either. Nothing was changed.", 409, canRuleFor(action), rate);
      }
      if (action === "respond") {
        const roundRaw: Record<string, unknown> = { ...read.value };
        delete roundRaw.action;
        const parsed = parseRoundResponse(roundRaw);
        if (!parsed.ok) return apiError("invalid_round_response", parsed.message, 400, "At most 3 rounds", rate);
        return roundResponseOutcome({ env, auth, rate, id, ctx, before, stub, sealMode, parsed });
      }
      const eventFor = (): unknown => {
        if (action === "askExtension") return typeof read.value.until === "number" ? { type: "askExtension", until: read.value.until } : undefined;
        if (action === "chooseModel") return read.value.provider === "Claude" || read.value.provider === "Gemini" ? { type: "chooseModel", provider: read.value.provider } : undefined;
        const types: Record<string, string> = { join: "join", giveFailureNotice: "giveFailureNotice", flag: "flag", askReviewOff: "askReviewOff", askCrossCheck: "askCrossCheck", withdrawCrossCheck: "withdrawCrossCheck" };
        const type = types[action];
        return type === undefined ? undefined : { type };
      };
      if (action === "startLiveRun" || action === "stepLiveRun") {
        const suffix = action === "startLiveRun" ? "/live-run/start" : "/live-run/step";
        const modelProviderHeader = request.headers.get("x-model-provider");
        const citationsProviderHeader = request.headers.get("x-citations-provider");
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}${suffix}`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              [ACTING_AS]: "Platform",
              "x-seal-mode": sealMode,
              ...(modelProviderHeader ? { "x-model-provider": modelProviderHeader } : {}),
              ...(citationsProviderHeader ? { "x-citations-provider": citationsProviderHeader } : {}),
            },
            body: "{}",
          }),
        );
        const body = (await answer.json()) as { error?: string; state?: Dispute };
        const after = body.state ?? (await stateOfDispute(stub));
        const audited = await appendTokenAudit(env, id, auth, ctx.party, action, answer.ok, before.log.length, after.log.length);
        if (!audited) return apiError("audit_failed", "The act was taken but its token audit entry could not be recorded; retrying with the same Idempotency-Key returns the first result.", 502, undefined, rate);
        if (!answer.ok) return apiError("precondition_refused", body.error ?? "The rules do not allow this act now.", answer.status === 200 ? 409 : answer.status, canRuleFor(action), rate);
        if (after !== undefined && ctx.record !== undefined) await syncRegistryState(env, id, after);
        const status = await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now());
        return json({ accepted: true, action, ...status });
      }
      const event = eventFor();
      if (event === undefined) return apiError("invalid_action", "Name a dispute action this party may send: join, respond (with new material, or {response: \"no-response\"}), askExtension (with until), giveFailureNotice, flag, askReviewOff, chooseModel (with provider), askCrossCheck, withdrawCrossCheck, startLiveRun or stepLiveRun.", 400, undefined, rate);
      if (action === "flag" || action === "askReviewOff") {
        const suffix = action === "flag" ? "/review/flag" : "/review/ask-off";
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}${suffix}`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: ctx.party, "x-seal-mode": sealMode },
            body: "{}",
          }),
        );
        const body = (await answer.json()) as { accepted?: boolean; error?: string; state?: Dispute };
        const after = await stateOfDispute(stub);
        const audited = await appendTokenAudit(env, id, auth, ctx.party, action, answer.ok && body.accepted !== false, before.log.length, after.log.length);
        if (!audited) return apiError("audit_failed", "The act was taken but its token audit entry could not be recorded; retrying with the same Idempotency-Key returns the first result.", 502, undefined, rate);
        if (!answer.ok || body.accepted === false) {
          return apiError("precondition_refused", body.error ?? "The rules do not allow this act now. Nothing was changed.", answer.status === 200 ? 409 : answer.status, canRuleFor(action), rate);
        }
        await syncRegistryState(env, id, after);
        const status = await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now());
        return json({ accepted: true, action, ...status });
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: ctx.party, [API_CHANNEL_HEADER]: "ApiToken", "x-seal-mode": sealMode },
          body: JSON.stringify(event),
        }),
      );
      const body = (await answer.json()) as { accepted?: boolean; error?: string; state?: Dispute };
      const after = body.state ?? (await stateOfDispute(stub));
      const audited = await appendTokenAudit(env, id, auth, ctx.party, action, answer.ok && body.accepted !== false, before.log.length, after.log.length);
      if (!audited) return apiError("audit_failed", "The act was taken but its token audit entry could not be recorded; retrying with the same Idempotency-Key returns the first result.", 502, undefined, rate);
      if (!answer.ok || body.accepted === false) {
        return apiError("precondition_refused", body.error ?? "The rules do not allow this act now. Nothing was changed.", answer.status === 200 ? 409 : answer.status, canRuleFor(action), rate);
      }
      await syncRegistryState(env, id, after);
      const status = await statusBodyOf(env, auth, id, ctx.party, ctx.pending, Date.now());
      return json({ accepted: true, action, ...status });
    });
  }

  const submissionsMatch = /^\/v1\/disputes\/([^/]+)\/submissions$/.exec(url.pathname);
  if (submissionsMatch !== null && request.method === "GET") {
    const id = submissionsMatch[1] ?? "";
    const ctx = await partyContextOf(env, auth, id, rate);
    if ("response" in ctx) return ctx.response;
    const stub = stubFor(env, id);
    if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
    const answer = await stub.fetch(new Request(`http://dispute/api/disputes/${id}/submission-view`, { headers: { [SUBMISSION_VIEWER]: ctx.party } }));
    if (!answer.ok) return apiError("submission_refused", "The submissions could not be read for this party. Nothing was revealed.", answer.status, "Story: Submit material in three tiers", rate);
    const scoped = (await answer.json()) as {
      submissions?: SubmissionView[];
      submissionLog?: { tier?: string }[];
      privilegeWarning?: string;
    };
    return withRateHeaders(
      json({
        submissions: apiSubmissionsList(scoped.submissions ?? []),
        submissionLog: (scoped.submissionLog ?? []).filter((entry) => entry.tier !== "Tier3PrivateLimit"),
        privilegeWarning: scoped.privilegeWarning,
      }),
      rate,
    );
  }
  const withdrawMatch = /^\/v1\/disputes\/([^/]+)\/submissions\/(\d+)$/.exec(url.pathname);
  if (withdrawMatch !== null && request.method === "DELETE") {
    const id = withdrawMatch[1] ?? "";
    const subId = Number(withdrawMatch[2] ?? "0");
    const handler = async (): Promise<Response> => {
      const ctx = await partyContextOf(env, auth, id, rate);
      if ("response" in ctx) return ctx.response;
      if (auth.access === "read-only") return apiError("read_only_token", "This token is read-only. Nothing was withdrawn.", 403, undefined, rate);
      const stub = stubFor(env, id);
      if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
      const before = await stateOfDispute(stub);
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/submissions/${subId}`, {
          method: "DELETE",
          headers: { [ACTING_AS]: ctx.party, [API_CHANNEL_HEADER]: "ApiToken" },
        }),
      );
      const body = (await answer.json()) as { error?: string; accepted?: boolean; withdrawn?: unknown; submissions?: unknown; entry?: unknown; submissionLog?: unknown };
      const after = await stateOfDispute(stub);
      await appendTokenAudit(env, id, auth, ctx.party, "withdrawSubmission", answer.ok && body.accepted !== false, before.log.length, after.log.length);
      if (!answer.ok || body.accepted === false) {
        return apiError("withdrawal_refused", body.error ?? "The submission could not be withdrawn. Nothing was withdrawn.", answer.status === 200 ? 409 : answer.status, "Story: Submit material in three tiers", rate);
      }
      return withRateHeaders(json({ accepted: true, withdrawn: body.withdrawn, entry: body.entry, submissions: body.submissions, submissionLog: body.submissionLog }), rate);
    };
    if (idempotencyKeyOf(request.headers.get("idempotency-key")) !== undefined) {
      return withIdempotency(env, request, auth, rate, "", handler);
    }
    return handler();
  }
  if (submissionsMatch !== null && request.method === "POST") {
    const id = submissionsMatch[1] ?? "";
    const read = await readRaw();
    if ("response" in read) return read.response;
    return withIdempotency(env, request, auth, rate, read.raw, async () => {
      const ctx = await partyContextOf(env, auth, id, rate);
      if ("response" in ctx) return ctx.response;
      if (auth.access === "read-only") return apiError("read_only_token", "This token is read-only. Nothing was stored.", 403, undefined, rate);
      const stub = stubFor(env, id);
      if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
      const before = await stateOfDispute(stub);
      if (isBindingApiAction("submit", read.value)) {
        const personCan = canSetPrivateLimit("PersonSession", ctx.party) && before.phase !== "Draft" && !isClosed(before.phase);
        if (personCan) {
          const steps = await humanStepsWithLinks(env, id, [{ kind: "set-private-limit", needed: "Set or change this party's private limit (optional, tier 3).", party: ctx.party, deadline: before.deadline >= 0 ? before.deadline : null }], Date.now());
          await appendTokenAudit(env, id, auth, ctx.party, "setPrivateLimit", false, before.log.length, before.log.length);
          return apiError("binding_act_requires_person", "Setting or changing a private limit comes from a verified person, never from an API token. Open the human-step link signed in as yourself and act in the web app; the link alone grants nothing.", 403, BINDING_RULE_NAME, rate, { humanSteps: steps });
        }
        return apiError("precondition_refused", "Submissions are open for a filed dispute before it closes. Nothing was stored.", 409, "canSetPrivateLimit", rate);
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/submissions`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: ctx.party, [API_CHANNEL_HEADER]: "ApiToken" },
          body: read.raw,
        }),
      );
      const body = (await answer.json()) as { error?: string; accepted?: boolean };
      await appendTokenAudit(env, id, auth, ctx.party, "submit", answer.ok, before.log.length, before.log.length);
      if (!answer.ok) return apiError("submission_refused", body.error ?? "The submission was refused. Nothing was stored.", answer.status, "Story: Submit material in three tiers", rate);
      return json({ accepted: true, ...(body as Record<string, unknown>) }, 201);
    });
  }

  const proposalMatch = /^\/v1\/disputes\/([^/]+)\/proposal$/.exec(url.pathname);
  if (proposalMatch !== null && request.method === "GET") {
    const id = proposalMatch[1] ?? "";
    const ctx = await partyContextOf(env, auth, id, rate);
    if ("response" in ctx) return ctx.response;
    const stub = stubFor(env, id);
    if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
    const answer = await stub.fetch(new Request(`http://dispute/api/disputes/${id}/proposal`, { headers: { [ACTING_AS]: ctx.party } }));
    const body = (await answer.json()) as { proposal: ProposalContent | null; hash: string | null; version: number };
    const state = await stateOfDispute(stub);
    const signSteps = await humanStepsWithLinks(
      env,
      id,
      humanStepsFor(state, ctx.party).filter((step) => step.kind === "sign"),
      Date.now(),
    );
    const signingLink = typeof signSteps[0]?.link === "string" ? signSteps[0].link : null;
    const webLink = `/#${id}`;
    if (body.proposal === null) {
      return withRateHeaders(
        json({
          proposal: null,
          version: body.version ?? 0,
          hash: null,
          quotedPassages: [],
          limitsSignal: null,
          reviewStatus: { label: null, reviewedByPerson: state.current.reviewedByPerson, status: state.current.reviewedByPerson ? "reviewed" : "not-reviewed-by-a-person" },
          links: { web: webLink, signing: signingLink },
          humanSteps: signSteps,
        }),
        rate,
      );
    }
    const scopedAnswer = await stub.fetch(new Request(`http://dispute/api/disputes/${id}/submission-view`, { headers: { [SUBMISSION_VIEWER]: "Neutral" } }));
    const allDocuments = scopedAnswer.ok ? (((await scopedAnswer.json()) as { submissions?: SubmissionView[] }).submissions ?? []) : [];
    const view = proposalApiView({
      proposal: body.proposal,
      documents: allDocuments,
      viewer: ctx.party,
      reviewedByPerson: state.current.reviewedByPerson,
      webLink,
      signingLink,
    });
    return withRateHeaders(json({ proposal: view, hash: body.hash, humanSteps: signSteps }), rate);
  }

  const roundMatch = /^\/v1\/disputes\/([^/]+)\/rounds\/respond$/.exec(url.pathname);
  if (roundMatch !== null && request.method === "POST") {
    const id = roundMatch[1] ?? "";
    const read = await readRaw();
    if ("response" in read) return read.response;
    return withIdempotency(env, request, auth, rate, read.raw, async () => {
      const ctx = await partyContextOf(env, auth, id, rate);
      if ("response" in ctx) return ctx.response;
      if (auth.access === "read-only") return apiError("read_only_token", "This token is read-only. Nothing was stored and no round was opened.", 403, undefined, rate);
      const parsed = parseRoundResponse(read.value);
      if (!parsed.ok) return apiError("invalid_round_response", parsed.message, 400, "At most 3 rounds", rate);
      const stub = stubFor(env, id);
      if (stub === undefined) return apiError("dispute_not_found", "No such dispute for this token.", 404, undefined, rate);
      const before = await stateOfDispute(stub);
      return roundResponseOutcome({ env, auth, rate, id, ctx, before, stub, sealMode, parsed });
    });
  }

  return apiError("not_found", "No such party-API operation.", 404, undefined, rate);
}

async function completePendingFiling(env: AppEnv, user: SessionUser, disputeId: string, raw: unknown): Promise<Response> {
  const rulesAnswer = await registryCall(env, "/rules");
  const rulesVersion = ((await rulesAnswer.json()) as { version?: number }).version ?? 0;
  const body = { ...(typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}), noticeAcknowledged: true };
  const verdict = parseFiling(body, { emailVerified: user.emailVerified, rulesVersion });
  if (!verdict.ok) return json({ error: verdict.message }, user.emailVerified ? 400 : 403);
  const accepted = verdict.accepted;
  const by = claimantSender(user);
  if (by === undefined) return json({ error: "Verify your email before filing. Nothing was filed." }, 403);
  const stub = stubFor(env, disputeId);
  if (stub === undefined) return json({ error: "no such dispute" }, 404);
  const internal = (suffix: string, bodyValue: unknown) =>
    stub.fetch(new Request(`http://dispute/api/disputes/${disputeId}${suffix}`, { method: "POST", headers: { "content-type": "application/json", [ACTING_AS]: by as string, [API_CHANNEL_HEADER]: "PersonSession" }, body: JSON.stringify(bodyValue) }));
  const currentAnswer = await stub.fetch(new Request(`http://dispute/api/disputes/${disputeId}`));
  const currentBody = (await currentAnswer.json().catch(() => ({}))) as { state?: Dispute };
  let state: Dispute;
  if (currentBody.state !== undefined && currentBody.state.phase !== "Draft") {
    state = currentBody.state;
  } else {
    if (accepted.contract !== undefined) {
      const stored = await internal("/contract-upload", { title: accepted.contract.title, text: accepted.contract.text, contentBase64: accepted.contract.contentBase64, amount: accepted.filing.amount });
      if (!stored.ok) {
        const failed = (await stored.json()) as { error?: string };
        return json({ error: failed.error ?? "the contract could not be stored" }, stored.status);
      }
    }
    const filed = await internal("/events", { type: "file", channel: "PersonSession", filing: accepted.filing });
    const filedBody = (await filed.json()) as { state?: Dispute; error?: string };
    if (!filed.ok || filedBody.state === undefined) return json({ error: "the rules do not allow this filing now" }, filed.status === 200 ? 409 : filed.status);
    state = filedBody.state;
  }
  const record: FiledRecord = {
    id: disputeId,
    claimantUserId: user.id,
    claimantEmail: user.email,
    claimantName: accepted.claimantName,
    claimantCompany: accepted.claimantCompany,
    respondentName: accepted.respondentName,
    respondentCompany: accepted.respondentCompany,
    relatedEntities: accepted.relatedEntities,
    respondentEmail: accepted.respondentEmail,
    kind: accepted.filing.kind,
    amount: accepted.filing.amount,
    fee: state.fee,
    rulesVersion: state.rulesVersion,
    phase: state.phase,
    underClause: accepted.filing.underClause,
    clauseReference: accepted.clauseReference,
    contractTitle: accepted.contract?.title,
    createdAtMs: Date.now(),
  };
  const indexed = await registryCall(env, "/index", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(record) });
  if (!indexed.ok) return json({ error: `the dispute was filed (id ${disputeId}) but could not be added to your dashboard; keep this id`, id: disputeId, state }, 502);
  await registryCall(env, "/api-pending/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: disputeId }) });
  return json({ accepted: true, completed: true, message: "Notice acknowledged and the dispute filed and recorded. Open it from your dashboard to continue.", id: disputeId, state });
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/disputes" && request.method === "POST") {
      const publicCreateRate = await consumePublicDisputeCreateRate(request, env);
      if (publicCreateRate?.ok === false) {
        return apiError("rate_limited", "Too many new disputes from this address for now; the rate-limit headers say when it resets. Nothing was created.", 429, undefined, publicCreateRate.headers);
      }
      const id = env.DISPUTES.newUniqueId();
      const answer = await env.DISPUTES.get(id).fetch(new Request(url, { method: "GET" }));
      const { state } = (await answer.json()) as { state: unknown };
      const created = json({ id: id.toString(), state }, 201);
      return publicCreateRate === undefined ? created : withRateHeaders(created, publicCreateRate.headers);
    }
    const localOnly = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.pathname === "/.well-known/oauth-protected-resource" || url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      return json({ resource: `${url.origin}/mcp`, authorization_servers: [url.origin], scopes_supported: [...MCP_SCOPES], bearer_methods_supported: ["header"] });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      return json({
        issuer: url.origin,
        authorization_endpoint: `${url.origin}/oauth/authorize`,
        token_endpoint: `${url.origin}/oauth/token`,
        registration_endpoint: `${url.origin}/oauth/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: [...MCP_SCOPES],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (url.pathname === "/mcp") return handleMcp(request, env, url);
    if (url.pathname.startsWith("/oauth/")) return handleOAuth(request, env, url);
    if (url.pathname.startsWith("/v1/")) return partyApi(request, env, url);
    if (
      url.pathname === "/api/auth/signup" ||
      url.pathname === "/api/auth/login" ||
      url.pathname === "/api/auth/verify" ||
      url.pathname === "/api/auth/logout" ||
      url.pathname === "/api/auth/me"
    ) {
      return registryOf(env).fetch(request);
    }
    if (url.pathname === "/api/dev-reviewer") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!localOnly) return json({ error: "Reviewer role switching is only available in local preview mode." }, 403);
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      return registryOf(env).fetch(new Request("http://registry/dev-reviewer", { method: "POST", headers: { "content-type": "application/json" }, body: raw }));
    }
    if (url.pathname === "/api/review-queue") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const gate = await reviewerGate(request, env);
      if ("response" in gate) return gate.response;
      const all = await registryOf(env).fetch(new Request("http://registry/all"));
      const records = (((await all.json()) as { disputes?: FiledRecord[] }).disputes ?? []) as FiledRecord[];
      const queue: unknown[] = [];
      for (const record of records) {
        try {
          const stub = env.DISPUTES.get(env.DISPUTES.idFromString(record.id));
          const answer = await stub.fetch(
            new Request(`http://dispute/api/disputes/${record.id}/review-state`, {
              headers: { [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: gate.user.email },
            }),
          );
          if (!answer.ok) continue;
          const entry = ((await answer.json()) as { entry?: unknown }).entry;
          if (entry !== null && entry !== undefined) queue.push(entry);
        } catch {
          // A dispute that cannot be read waits beside the others; the queue answer stays usable.
        }
      }
      return json({ queue });
    }
    if (url.pathname === "/api/dev-inbox") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      if (!localOnly) return json({ error: "The preview inbox is only available in local preview mode." }, 403);
      return registryOf(env).fetch(request);
    }
    if (url.pathname === "/api/roster") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const profiles = await registryRosterProfiles(env);
      return json({ roster: profiles.map(publicProfile) });
    }
    if (url.pathname === "/api/rules") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const version = url.searchParams.get("version");
      const asOf = url.searchParams.get("asOf");
      const registryUrl = new URL("http://registry/rules");
      if (version !== null) registryUrl.searchParams.set("version", version);
      if (asOf !== null) registryUrl.searchParams.set("asOf", asOf);
      return registryOf(env).fetch(new Request(registryUrl.toString()));
    }
    if (url.pathname === "/api/rules/publish") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!localOnly) return json({ error: "Publishing Platform Rules is restricted to platform administration." }, 403);
      return registryOf(env).fetch(request);
    }
    if (url.pathname === "/api/prompts") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const versionParam = url.searchParams.get("version");
      const asOfParam = url.searchParams.get("asOf");
      if (versionParam !== null) {
        const parsed = Number(versionParam);
        const found = Number.isSafeInteger(parsed) ? promptSetVersion(parsed) : undefined;
        if (found === undefined) return json({ error: `Prompt template version ${versionParam} was not found.` }, 404);
        const record = await toPromptSetRecord(found);
        return json(record);
      }
      const catalog = await promptSetCatalog();
      if (asOfParam !== null) {
        if (!isIsoDate(asOfParam)) {
          return json({ error: `"${asOfParam}" is not a valid ISO date (YYYY-MM-DD).` }, 400);
        }
        const matched = promptSetAsOf(catalog.versions, asOfParam);
        return json({
          inForceVersion: catalog.inForceVersion,
          asOf: asOfParam,
          matched: matched ?? null,
          versions: catalog.versions,
        });
      }
      return json(catalog);
    }
    if (url.pathname === "/api/dashboard") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      const mine = new URL("http://registry/mine");
      mine.searchParams.set("userId", user.id);
      if (user.emailVerified) mine.searchParams.set("email", user.email);
      const answer = await registryOf(env).fetch(mine);
      const body = (await answer.json()) as { disputes?: FiledRecord[] };
      const disputes = (body.disputes ?? []).map(({ claimantUserId, claimantEmail: _claimantEmail, ...entry }) => ({
        ...entry,
        role: claimantUserId === user.id ? "claimant" : "respondent",
      }));
      return json({ user, disputes });
    }
    if (url.pathname === "/api/tokens") {
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      if (request.method === "GET") {
        const lookup = new URL("http://registry/apitokens");
        lookup.searchParams.set("userId", user.id);
        const answer = await registryCall(env, lookup.pathname + lookup.search);
        return answer;
      }
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!user.emailVerified) return json({ error: "Verify your email before creating a token, then sign in again. Nothing was created." }, 403);
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let input: unknown;
      try { input = JSON.parse(raw); } catch { return json({ error: "not JSON" }, 400); }
      const answer = await registryCall(env, "/apitokens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, email: user.email, tokenInput: input }) });
      return answer;
    }
    if (url.pathname === "/api/mcp/approve") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      if (!user.emailVerified) return json({ error: "Verify your email before approving an assistant. Nothing was approved." }, 403);
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let input: Record<string, unknown>;
      try {
        input = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
      const clientId = typeof input.clientId === "string" ? input.clientId : "";
      const redirectUri = typeof input.redirectUri === "string" ? input.redirectUri : "";
      const codeChallenge = typeof input.codeChallenge === "string" ? input.codeChallenge : "";
      const client = await oauthClientFor(env, clientId);
      if (client === undefined) return json({ error: "This assistant is not registered. Nothing was approved." }, 400);
      const access = input.access === "read-write" ? "read-write" : input.access === "read-only" ? "read-only" : "";
      const tokenScope = input.tokenScope === "chosen" ? "chosen" : input.tokenScope === "all" ? "all" : "";
      const disputeIds = Array.isArray(input.disputeIds) ? input.disputeIds.filter((id): id is string => typeof id === "string") : [];
      if (access === "" || tokenScope === "" || (tokenScope === "chosen" && (disputeIds.length === 0 || disputeIds.length > 100 || !disputeIds.every((id) => DISPUTE_ID.test(id)))) || input.codeChallengeMethod !== "S256") {
        return json({ error: "Choose read-only or read-write, all your disputes or chosen dispute ids, and send the assistant's PKCE challenge. Nothing was approved." }, 400);
      }
      const requestedScopes = parseRequestedScopes(typeof input.scope === "string" ? input.scope : null);
      if (!requestedScopes.ok || (access === "read-write" && !requestedScopes.scopes.includes(MCP_SCOPE_WRITE))) {
        return json({ error: "The assistant did not ask for read-write access in this request, so approve read-only or nothing. Nothing was approved." }, 400);
      }
      if (tokenScope === "chosen") {
        for (const chosenId of disputeIds) {
          const filed = await registryLookup(env, chosenId);
          let theirs = filed !== undefined && (filed.claimantUserId === user.id || (filed.respondentEmail !== undefined && filed.respondentEmail.toLowerCase() === user.email.toLowerCase()));
          if (!theirs) {
            const pendingLookup = new URL("http://registry/api-pending");
            pendingLookup.searchParams.set("id", chosenId);
            const pendingAnswer = await registryCall(env, pendingLookup.pathname + pendingLookup.search);
            const pending = pendingAnswer.ok ? ((await pendingAnswer.json()) as { pending?: { userId?: string } }).pending : undefined;
            theirs = pending !== undefined && pending.userId === user.id;
          }
          if (!theirs) return json({ error: "One of the chosen disputes is not yours, so the assistant could not act on it. Choose only your disputes. Nothing was approved." }, 400);
        }
      }
      const issued = await registryCall(env, "/oauth-codes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, userId: user.id, email: user.email, redirectUri, access, tokenScope, disputeIds, codeChallenge, nowMs: Date.now() }),
      });
      const issuedBody = (await issued.json()) as { code?: string; error?: string };
      if (!issued.ok || issuedBody.code === undefined) return json({ error: issuedBody.error ?? "The assistant could not be approved." }, issued.status === 200 ? 400 : issued.status);
      const separator = redirectUri.includes("?") ? "&" : "?";
      const state = typeof input.state === "string" ? input.state : "";
      return json({ redirectUrl: `${redirectUri}${separator}code=${encodeURIComponent(issuedBody.code)}${state === "" ? "" : `&state=${encodeURIComponent(state)}`}` });
    }
    if (url.pathname === "/api/mcp/deny") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let input: Record<string, unknown>;
      try {
        input = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return json({ error: "not JSON" }, 400);
      }
      const clientId = typeof input.clientId === "string" ? input.clientId : "";
      const redirectUri = typeof input.redirectUri === "string" ? input.redirectUri : "";
      const client = await oauthClientFor(env, clientId);
      if (client === undefined || !client.redirectUris.includes(redirectUri)) {
        return json({ error: "This assistant or redirect URI is not registered, so there is nowhere safe to send the denial. Nothing was approved or sent." }, 400);
      }
      const separator = redirectUri.includes("?") ? "&" : "?";
      const state = typeof input.state === "string" ? input.state : "";
      return json({ redirectUrl: `${redirectUri}${separator}error=access_denied${state === "" ? "" : `&state=${encodeURIComponent(state)}`}` });
    }
    if (url.pathname === "/api/mcp/client-info") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      const client = await oauthClientFor(env, url.searchParams.get("clientId") ?? "");
      if (client === undefined) return json({ error: "no such client" }, 404);
      return json({ clientName: client.clientName, redirectUris: client.redirectUris, scope: client.scope });
    }
    const tokenRevokeMatch = /^\/api\/tokens\/([^/]+)\/revoke$/.exec(url.pathname);
    if (tokenRevokeMatch) {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      const answer = await registryCall(env, "/apitokens/revoke", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, id: tokenRevokeMatch[1] ?? "" }) });
      return answer;
    }
    const humanStepMatch = /^\/api\/human-steps\/([^/]+)(?:\/(consume|complete))?$/.exec(url.pathname);
    if (humanStepMatch) {
      if (request.method !== "GET" && request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const stepToken = humanStepMatch[1] ?? "";
      const mode = humanStepMatch[2] ?? "preview";
      const lookup = new URL("http://registry/api-humanstep");
      lookup.searchParams.set("token", stepToken);
      lookup.searchParams.set("nowMs", String(Date.now()));
      const found = await registryCall(env, lookup.pathname + lookup.search);
      if (!found.ok) return json({ error: "This human-step link is not valid, has already been used, or has expired. Nothing was revealed or changed; the link alone grants nothing." }, 404);
      const record = ((await found.json()) as { record: { disputeId: string; kind: string; party: string; expiresAtMs: number } }).record;
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      if (!user.emailVerified) return json({ error: "Verify your email, then open this link signed in as yourself. Nothing was revealed or changed." }, 403);
      const filed = await registryLookup(env, record.disputeId);
      const pendingLookup = new URL("http://registry/api-pending");
      pendingLookup.searchParams.set("id", record.disputeId);
      const pendingAnswer = await registryCall(env, pendingLookup.pathname + pendingLookup.search);
      const pending = pendingAnswer.ok ? ((await pendingAnswer.json()) as { pending?: { userId?: string; raw?: unknown } }).pending : undefined;
      const isStepPerson =
        record.party === "Neutral"
          ? user.role === "reviewer"
          : pending !== undefined
            ? pending.userId === user.id
            : filed !== undefined && (record.party === "Claimant" ? filed.claimantUserId === user.id : filed.respondentEmail !== undefined && filed.respondentEmail.toLowerCase() === user.email.toLowerCase());
      if (!isStepPerson) return json({ error: "This human step belongs to another person; open it signed in as yourself. Nothing was revealed or changed." }, 403);
      const stub = stubFor(env, record.disputeId);
      const state = stub === undefined ? undefined : await stateOfDispute(stub).catch(() => undefined);
      const rawFiling = pending !== undefined && typeof pending.raw === "object" && pending.raw !== null ? (pending.raw as Record<string, unknown>) : undefined;
      const rawContract = rawFiling !== undefined && typeof rawFiling.contract === "object" && rawFiling.contract !== null ? (rawFiling.contract as Record<string, unknown>) : undefined;
      const preview = {
        disputeId: record.disputeId,
        kind: record.kind,
        party: record.party,
        expiresAtMs: record.expiresAtMs,
        notice: NOTICE_TEXT,
        pending: pending !== undefined,
        phase: state?.phase,
        fee: state?.fee,
        proposalVersion: state?.current.version,
        proposalMerits: state?.current.merits,
        filing: {
          kind: typeof rawFiling?.kind === "string" ? rawFiling.kind : filed?.kind,
          respondentName: typeof rawFiling?.respondentName === "string" ? rawFiling.respondentName : filed?.respondentName,
          amount: typeof rawFiling?.amount === "number" ? rawFiling.amount : filed?.amount,
          contractTitle: typeof rawContract?.title === "string" ? rawContract.title : filed?.contractTitle,
          clauseReference: typeof rawFiling?.clauseReference === "string" ? rawFiling.clauseReference : filed?.clauseReference,
          underClause: typeof rawFiling?.underClause === "boolean" ? rawFiling.underClause : filed?.underClause,
        },
      };
      if (request.method === "GET" || mode === "preview" || mode === "consume") {
        return json({ ...preview, consumed: false, message: "Link opened as you. The link alone grants nothing and has not been used: take the step named here, in the web app." });
      }
      const markUsed = async (): Promise<void> => {
        await registryCall(env, "/api-humanstep/used", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: stepToken }) });
      };
      if (pending !== undefined && (record.kind === "acknowledge-notice" || record.kind === "file-dispute")) {
        const completed = await completePendingFiling(env, user, record.disputeId, pending.raw);
        if (completed.ok) {
          await markUsed();
          const siblingKind = record.kind === "acknowledge-notice" ? "file-dispute" : "acknowledge-notice";
          await registryCall(env, "/api-humanstep/invalidate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ disputeId: record.disputeId, kind: siblingKind, party: record.party }) });
        }
        return completed;
      }
      const sealModeHere = localOnly ? "fake" : "real";
      const postEvent = async (type: string, acting: string): Promise<Response> => {
        if (stub === undefined) return json({ error: "no such dispute" }, 404);
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${record.disputeId}/events`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: acting, [API_CHANNEL_HEADER]: "PersonSession", "x-seal-mode": sealModeHere },
            body: JSON.stringify({ type }),
          }),
        );
      };
      const finishFrom = async (answer: Response, message: string): Promise<Response> => {
        const body = (await answer.json().catch(() => ({}))) as { accepted?: boolean; error?: string; state?: Dispute };
        if (!answer.ok || body.accepted === false) {
          return json({ completed: false, message: body.error ?? "The step could not be recorded now; this link has not been used.", error: body.error ?? "the step could not be recorded" }, answer.status === 200 ? 409 : answer.status);
        }
        if (body.state !== undefined) await syncRegistryState(env, record.disputeId, body.state);
        await markUsed();
        return json({ completed: true, message, disputeId: record.disputeId, kind: record.kind, party: record.party, state: body.state });
      };
      if (record.kind === "acknowledge-notice" && pending === undefined) {
        if (record.party !== "Respondent") {
          return json({ completed: false, message: "This link does not belong to the respondent, so it cannot record the respondent's acknowledgement. Nothing was recorded and this link has not been used." }, 403);
        }
        return finishFrom(await postEvent("acknowledge", record.party), "Notice acknowledged and recorded. Open the dispute from your dashboard to continue.");
      }
      if (record.kind === "agree-process") {
        if (record.party !== "Respondent") {
          return json({ completed: false, message: "This link does not belong to the respondent, so it cannot record the respondent's agreement. Nothing was recorded and this link has not been used." }, 403);
        }
        return finishFrom(await postEvent("agree", record.party), "Agreement to the process recorded. Open the dispute from your dashboard to continue.");
      }
      if (record.kind === "sign") {
        const parsed = await readJsonBody(request, MAX_BODY_BYTES);
        const authority = parsed.ok ? (parsed.value as { authority?: unknown } | null)?.authority === true : false;
        if (!authority) {
          return json(
            {
              completed: false,
              error: `Signing needs your statement: "${AUTHORITY_STATEMENT}" Tick the box on this page to sign. Nothing was signed and this link has not been used.`,
              message: `Signing needs your statement: "${AUTHORITY_STATEMENT}" Tick the box on this page to sign. Nothing was signed and this link has not been used.`,
            },
            400,
          );
        }
        if (stub === undefined) return json({ error: "no such dispute" }, 404);
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${record.disputeId}/sign`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: record.party },
            body: JSON.stringify({ authority: true }),
          }),
        );
        return finishFrom(answer, "Signed and recorded. Open the dispute from your dashboard to continue.");
      }
      if (record.kind === "adopt-award") {
        if (stub === undefined) return json({ error: "no such dispute" }, 404);
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${record.disputeId}/award/adopt`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: user.email, "x-seal-mode": sealModeHere },
            body: "{}",
          }),
        );
        return finishFrom(answer, "Award adopted and recorded. Open the dispute from your dashboard to continue.");
      }
      if (record.kind === "pay-fee") {
        return json({
          completed: false,
          continueInWebApp: true,
          message: "Paying your share happens at checkout, not through this link: nothing was charged and this link has not been used. Open the dispute from your dashboard and pay there.",
          disputeId: record.disputeId,
          kind: record.kind,
          party: record.party,
        });
      }
      if (record.kind === "set-private-limit") {
        return json({
          completed: false,
          continueInWebApp: true,
          message: "Your private limit is set in the web app, where only you enter the amount: nothing was set through this link and this link has not been used. Open the dispute from your dashboard to set it.",
          disputeId: record.disputeId,
          kind: record.kind,
          party: record.party,
        });
      }
      if (record.kind === "file-dispute" && filed !== undefined) {
        return json({ completed: false, message: "This dispute is already filed, so there is nothing left to file through this link. Nothing was changed.", disputeId: record.disputeId, kind: record.kind, party: record.party });
      }
      return json({ completed: false, message: "This link names no step that can be taken here. Nothing was recorded and this link has not been used; open the dispute from your dashboard.", disputeId: record.disputeId, kind: record.kind, party: record.party }, 400);
    }
    if (url.pathname === "/api/filings") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      const by = claimantSender(user);
      if (by === undefined) {
        return json({ error: "Verify your email before filing, then sign in again. Nothing was filed." }, 403);
      }
      const raw = await request.text();
      if (raw.length > MAX_UPLOAD_BYTES + MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let input: unknown;
      try {
        input = JSON.parse(raw);
      } catch {
        return json({ error: "not JSON" }, 400);
      }
      const rulesAnswer = await registryOf(env).fetch(new Request("http://registry/rules"));
      const rulesVersion = ((await rulesAnswer.json()) as { version?: number }).version ?? 0;
      const verdict = parseFiling(input, { emailVerified: user.emailVerified, rulesVersion });
      if (!verdict.ok) return json({ error: verdict.message }, user.emailVerified ? 400 : 403);
      const accepted = verdict.accepted;
      const idObject = env.DISPUTES.newUniqueId();
      const id = idObject.toString();
      const stub = env.DISPUTES.get(idObject);
      const internal = (suffix: string, bodyValue: unknown) =>
        stub.fetch(
          new Request(`http://dispute/api/disputes/${id}${suffix}`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: by as string, [API_CHANNEL_HEADER]: "PersonSession" },
            body: JSON.stringify(bodyValue),
          }),
        );
      if (accepted.contract !== undefined) {
        const stored = await internal("/contract-upload", {
          title: accepted.contract.title,
          text: accepted.contract.text,
          contentBase64: accepted.contract.contentBase64,
          amount: accepted.filing.amount,
        });
        if (!stored.ok) {
          const failed = (await stored.json()) as { error?: string };
          return json({ error: failed.error ?? "the contract could not be stored" }, stored.status);
        }
      }
      const filed = await internal("/events", { type: "file", channel: "PersonSession", filing: accepted.filing });
      const filedBody = (await filed.json()) as { state?: Dispute; error?: string };
      if (!filed.ok || filedBody.state === undefined) {
        return json({ error: "the rules do not allow this filing now" }, filed.status === 200 ? 409 : filed.status);
      }
      const state = filedBody.state;
      const record: FiledRecord = {
        id,
        claimantUserId: user.id,
        claimantEmail: user.email,
        claimantName: accepted.claimantName,
        claimantCompany: accepted.claimantCompany,
        respondentName: accepted.respondentName,
        respondentCompany: accepted.respondentCompany,
        relatedEntities: accepted.relatedEntities,
        respondentEmail: accepted.respondentEmail,
        kind: accepted.filing.kind,
        amount: accepted.filing.amount,
        fee: state.fee,
        rulesVersion: state.rulesVersion,
        phase: state.phase,
        underClause: accepted.filing.underClause,
        clauseReference: accepted.clauseReference,
        contractTitle: accepted.contract?.title,
        createdAtMs: Date.now(),
      };
      const indexed = await registryOf(env).fetch(
        new Request("http://registry/index", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(record),
        }),
      );
      if (!indexed.ok) {
        return json(
          { error: `the dispute was filed (id ${id}) but could not be added to your dashboard; keep this id`, id, state },
          502,
        );
      }
      return json(
        {
          id,
          state,
          fee: state.fee,
          tier: accepted.tier,
          rulesVersion: state.rulesVersion,
          phase: state.phase,
          kind: accepted.filing.kind,
          amount: accepted.filing.amount,
          underClause: accepted.filing.underClause,
          clauseReference: accepted.clauseReference ?? null,
          contractTitle: accepted.contract?.title ?? null,
        },
        201,
      );
    }
    if (url.pathname === "/api/sandbox/status") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const openRouterKey = typeof env.OPENROUTER_API_KEY === "string" ? env.OPENROUTER_API_KEY.trim() : "";
      const liveModelProvider = typeof env.LIVE_MODEL_PROVIDER === "string" ? env.LIVE_MODEL_PROVIDER.trim().toLowerCase() : "";
      const liveModel = openRouterKey !== "" && liveModelProvider === "openrouter";
      const configuredModel = typeof env.OPENROUTER_MODEL === "string" ? env.OPENROUTER_MODEL.trim() : "";
      const modelName = liveModel ? (configuredModel !== "" ? configuredModel : DEFAULT_OPENROUTER_MODEL) : "Offline recorded model";
      const courtListenerToken = typeof env.COURTLISTENER_API_TOKEN === "string" ? env.COURTLISTENER_API_TOKEN.trim() : "";
      const liveCitationsProvider = typeof env.LIVE_CITATIONS_PROVIDER === "string" ? env.LIVE_CITATIONS_PROVIDER.trim().toLowerCase() : "";
      const liveCitations = courtListenerToken !== "" && liveCitationsProvider === "courtlistener";
      const citationsProvider = liveCitations ? "CourtListener v4" : "Offline citation fixture";
      return json({ liveModel, modelName, liveCitations, citationsProvider });
    }
    if (url.pathname === "/api/uploads/status") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      return json({ uploads: uploadGate.status(), notice: NOTICE_TEXT, privilegeWarning: PRIVILEGE_WARNING_TEXT });
    }
    if (url.pathname === "/api/uploads/switch") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
        return json({ error: "the upload switch is a local operator step, not a public endpoint" }, 403);
      }
      const by = actingAs(request.headers.get(ACTING_AS));
      if (by === undefined) return json({ error: `the ${ACTING_AS} header names no party` }, 401);
      let input: unknown;
      try {
        input = JSON.parse(await request.text());
      } catch {
        return json({ error: "not JSON" }, 400);
      }
      const body = (input ?? {}) as Record<string, unknown>;
      const provider = body.provider === "Gemini" ? "Gemini" : body.provider === "Claude" ? "Claude" : undefined;
      const types = ["confirmTerms", "setUsOnly", "switchUploadsOn", "switchRealOn", "switchOff"] as const;
      const type = types.find((name) => name === body.event);
      if (provider === undefined || type === undefined) return json({ error: "no such switch step" }, 400);
      if (!uploadGate.apply({ type, p: provider }, by)) {
        return json({ error: "the provider rules do not allow this switch step now", uploads: uploadGate.status() }, 403);
      }
      return json({ uploads: uploadGate.status(), notice: NOTICE_TEXT, privilegeWarning: PRIVILEGE_WARNING_TEXT });
    }
    const paymentMatch = /^\/api\/disputes\/([^/]+)\/payments\/(checkout|fake-confirm|webhook|stripe-webhook)$/.exec(url.pathname);
    if (paymentMatch) {
      const [, id = "", action = ""] = paymentMatch;
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (action === "webhook" || action === "stripe-webhook") {
        const stripeSigned = action === "stripe-webhook" || (request.headers.get("stripe-signature") !== null && stripeWebhookSecretFor(env as PaymentEnv) !== "");
        if (!stripeSigned && !localOnly) return json({ error: "Simulated payment webhooks are only available in local preview mode; live payment processing is not enabled on this deployment." }, 403);
        const answer = await stub.fetch(request);
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      }
      const user = await sessionUserFor(request, env);
      if (user === undefined) return json({ error: "sign in required" }, 401);
      if (!user.emailVerified) {
        return json({ error: "Verify your email before paying, then sign in again. Nothing was charged." }, 403);
      }
      if (action === "fake-confirm" && !localOnly) {
        return json({ error: "confirming a test payment at the fake checkout is a local dev step; no charge is made anywhere" }, 403);
      }
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; only a filed dispute's parties pay its fee here" }, 404);
      let party: Party | undefined;
      if (record.claimantUserId === user.id) party = "Claimant";
      else if (record.respondentEmail !== undefined && record.respondentEmail.toLowerCase() === user.email.toLowerCase()) party = "Respondent";
      if (party === undefined) {
        return json(
          { error: "this dispute was filed by another claimant; only its claimant or the respondent named in the filing pays its share here, and nothing was charged" },
          403,
        );
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let requestedParty: unknown;
      if (raw.trim() !== "") {
        try {
          requestedParty = (JSON.parse(raw) as { party?: unknown } | null)?.party;
        } catch {
          return json({ error: "not JSON" }, 400);
        }
      }
      if (requestedParty !== undefined && requestedParty !== party) {
        return json({ error: `you can only pay your own share as the ${party.toLowerCase()} of this dispute; nothing was charged` }, 403);
      }
      const forwardedPaymentProvider = request.headers.get("x-payment-provider");
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/payments/${action}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [ACTING_AS]: party,
            "x-payment-origin": url.origin,
            ...(forwardedPaymentProvider !== null ? { "x-payment-provider": forwardedPaymentProvider } : {}),
            ...(action === "fake-confirm" ? { [LOCAL_HEADER]: "1" } : {}),
          },
          body: raw,
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const quoteMatch = /^\/api\/disputes\/([^/]+)\/quote$/.exec(url.pathname);
    if (quoteMatch) {
      const id = quoteMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!localOnly) return json({ error: "Setting a quoted fee is restricted to platform administration." }, 403);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const answer = await stub.fetch(request);
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const serveMatch = /^\/api\/disputes\/([^/]+)\/respondent-notice\/serve$/.exec(url.pathname);
    if (serveMatch) {
      const id = serveMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!localOnly) {
        return json({ error: "Serving notices is currently only available in local preview mode; live email delivery is not enabled on this deployment." }, 403);
      }
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute to serve on" }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let body: { method?: unknown; recipient?: unknown } = {};
      if (raw.trim() !== "") {
        try {
          body = (JSON.parse(raw) as { method?: unknown; recipient?: unknown } | null) ?? {};
        } catch {
          return json({ error: "not JSON" }, 400);
        }
      }
      const method = parseNoticeMethod(body.method) ?? (record.respondentEmail !== undefined ? "email" : "postal");
      const internalEvent = (event: unknown) =>
        stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/events`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: "Platform" },
            body: JSON.stringify(event),
          }),
        );
      const served = await internalEvent({ type: "serve" });
      const servedBody = (await served.json()) as { state?: Dispute; out?: unknown; error?: string };
      const preState = servedBody.state;
      if (!served.ok || preState === undefined) {
        return json(
          {
            accepted: false,
            error: "the rules do not allow serving this respondent now: the claimant's share must be paid first, and a dispute is served once. No notice was recorded and no deadline has started.",
            state: preState ?? null,
          },
          served.status === 200 ? 409 : served.status,
        );
      }
      let recipient: string;
      if (method === "email") {
        const email = record.respondentEmail ?? normalizeEmail(body.recipient);
        if (email === undefined) {
          return json({ accepted: false, error: "this filing names no respondent email to serve by email; name the contract notice method and address instead. No notice was recorded and no deadline has started.", state: preState }, 400);
        }
        recipient = email;
      } else {
        recipient = `${record.respondentName} at the contract notice address (dev/manual completion)`;
      }
      let entry = buildDevNotice({
        disputeId: id,
        respondentName: record.respondentName,
        recipient,
        method,
        rulesVersion: preState.rulesVersion,
        servedDay: preState.today,
        respondentShare: preState.fee === QUOTED ? undefined : shareFor(preState, "Respondent"),
        clauseSettings: `${preState.terms.mode === "ModeD" ? "Arbitrator award" : "Settlement proposal"}, ${preState.terms.costPenalty ? "cost penalty on" : "no cost penalty"}, fee allocation ${preState.terms.claimantPercent}% claimant / ${100 - preState.terms.claimantPercent}% respondent, model ${preState.terms.model.tag === "Pick" ? preState.terms.model.provider : "the default model (none named)"}, human review ${preState.terms.review === "ReviewAlways" ? "always required" : preState.terms.review === "ReviewOff" ? "off under the clause" : "as the Platform Rules require"}`,
        servedAtMs: Date.now(),
      });
      let emailDelivery: EmailSendResult | undefined;
      if (method === "email") {
        const transport = liveEmailTransportFor(env, request);
        if (transport !== undefined) {
          emailDelivery = await transport.send(buildNoticeEmail(entry, { origin: url.origin }));
          if (emailDelivery.ok) {
            entry = {
              ...entry,
              deliveryEvidence: `resend email ${emailDelivery.id} to ${emailDelivery.to} from ${emailDelivery.from} at ${new Date(emailDelivery.sentAtMs).toISOString()} (${entry.id})`,
            };
          }
        }
      }
      await registryRecordNotice(env, entry);
      const recorded = await internalEvent({
        type: "recordService",
        method: entry.method,
        recipient: entry.recipient,
        servedAtMs: entry.servedAtMs,
        deliveryEvidence: entry.deliveryEvidence,
      });
      const recordedBody = (await recorded.json()) as { state?: Dispute; error?: string };
      if (!recorded.ok || recordedBody.state === undefined) {
        return json(
          { accepted: false, error: "The notice was recorded, but proof of service could not be logged, so no joining deadline has started.", notice: entry },
          recorded.status === 200 ? 409 : recorded.status,
        );
      }
      await syncRegistryState(env, id, recordedBody.state);
      return json({
        accepted: true,
        state: recordedBody.state,
        out: servedBody.out ?? [],
        notice: entry,
        ...(emailDelivery !== undefined ? { emailDelivery } : {}),
      });
    }
    const deadlineMatch = /^\/api\/disputes\/([^/]+)\/(clock|go-ahead-without)$/.exec(url.pathname);
    if (deadlineMatch) {
      const id = deadlineMatch[1] ?? "";
      const action = deadlineMatch[2] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      if (!localOnly) {
        return json(
          {
            error:
              action === "clock"
                ? "Advancing a filed dispute's clock is restricted to operator administration."
                : "Proceeding without a respondent is restricted to platform administration once the joining deadline has passed on proof of service.",
          },
          403,
        );
      }
      if ((await registryLookup(env, id)) === undefined) return json({ error: "no such filed dispute" }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      let body: { today?: unknown } = {};
      if (raw.trim() !== "") {
        try {
          body = (JSON.parse(raw) as { today?: unknown } | null) ?? {};
        } catch {
          return json({ error: "not JSON" }, 400);
        }
      }
      let event: unknown;
      let refused: string;
      if (action === "clock") {
        const today = body.today;
        if (typeof today !== "number" || !Number.isSafeInteger(today) || today < 0) {
          return json({ error: "the local operator clock needs a whole-number today day to advance this dispute's clock to" }, 400);
        }
        event = { type: "clock", today };
        refused = "the rules do not allow advancing this dispute's clock to that day now: the day must move forwards. Nothing was recorded.";
      } else {
        event = { type: "goAheadWithout" };
        refused =
          "the rules do not allow going ahead without the respondent now: the joining deadline must have passed on proof of service under a clause, with the claimant's share paid and a positive amount actually paid by a party. Nothing was recorded.";
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: "Platform", "x-seal-mode": localOnly ? "fake" : "real" },
          body: JSON.stringify(event),
        }),
      );
      const answerBody = (await answer.json()) as { state?: Dispute; error?: string };
      if (!answer.ok || answerBody.state === undefined) {
        return json({ accepted: false, error: refused, state: answerBody.state ?? null }, answer.status === 200 ? 409 : answer.status);
      }
      await syncRegistryState(env, id, answerBody.state);
      return json({ accepted: true, state: answerBody.state });
    }
    const noticeMatch = /^\/api\/disputes\/([^/]+)\/respondent-notice$/.exec(url.pathname);
    if (noticeMatch) {
      const id = noticeMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const user = await sessionUserFor(request, env);
      if (user !== undefined) {
        const gate = await respondentGate(request, env, id);
        if ("response" in gate) return gate.response;
        return json({ notices: await registryNoticesFor(env, id) });
      }
      if (!localOnly) return json({ error: "sign in required" }, 401);
      return json({ notices: await registryNoticesFor(env, id) });
    }
    const respondentMatch = /^\/api\/disputes\/([^/]+)\/respondent\/(acknowledge|join|agree)$/.exec(url.pathname);
    if (respondentMatch) {
      const id = respondentMatch[1] ?? "";
      const action = respondentMatch[2] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const gate = await respondentGate(request, env, id);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: "Respondent" },
          body: JSON.stringify({ type: action }),
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const submissionsMatch = /^\/api\/disputes\/([^/]+)\/submissions$/.exec(url.pathname);
    if (submissionsMatch) {
      const id = submissionsMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "GET" && request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; submissions are for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (request.method === "GET") {
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/submissions`, {
            method: "GET",
            headers: { [ACTING_AS]: gate.party },
          }),
        );
      }
      const raw = await request.text();
      if (raw.length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/submissions`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
          body: raw,
        }),
      );
    }
    const liveRunMatch = /^\/api\/disputes\/([^/]+)\/live-run(?:\/(start|step))?$/.exec(url.pathname);
    if (liveRunMatch) {
      const id = liveRunMatch[1] ?? "";
      const action = liveRunMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if ((action === undefined && request.method !== "GET") || (action !== undefined && request.method !== "POST")) {
        return json({ error: "method not allowed" }, 405);
      }
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; a live run is for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (request.method === "GET") {
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/live-run`, {
            method: "GET",
            headers: { [ACTING_AS]: gate.party },
          }),
        );
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      const modelProviderHeader = request.headers.get("x-model-provider");
      const citationsProviderHeader = request.headers.get("x-citations-provider");
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/live-run/${action ?? ""}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [ACTING_AS]: "Platform",
            ...(modelProviderHeader ? { "x-model-provider": modelProviderHeader } : {}),
            ...(citationsProviderHeader ? { "x-citations-provider": citationsProviderHeader } : {}),
          },
          body: raw,
        }),
      );
      if (answer.ok) {
        try {
          const answerState = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (answerState !== undefined) await syncRegistryState(env, id, answerState);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const rosterMatch = /^\/api\/disputes\/([^/]+)\/roster(?:\/(check-profile|conflict-check|disclose-view|choose|strike|finish-strikes|assign-after-strikes|assign-by-platform))?$/.exec(url.pathname);
    if (rosterMatch) {
      const id = rosterMatch[1] ?? "";
      const action = rosterMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; roster selection is for a filed dispute's parties" }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const syncFrom = async (answer: Response): Promise<Response> => {
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      };
      const operatorActions = action === "check-profile";
      const platformActions = action === "conflict-check" || action === "assign-after-strikes" || action === "assign-by-platform";
      if (operatorActions || platformActions) {
        if (!localOnly) {
          return json(
            {
              error: operatorActions
                ? "Checking a neutral's profile is restricted to platform administration and is only available in local preview mode."
                : "Platform neutral assignment is restricted to platform administration and is only available in local preview mode.",
            },
            403,
          );
        }
        if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
        const wanted = operatorActions ? "Operator" : "Platform";
        if (request.headers.get(ACTING_AS) !== wanted) {
          return json(
            { error: operatorActions ? "only the operator checks a roster profile here; nothing was changed" : "only the platform runs this roster step here; nothing was changed" },
            403,
          );
        }
        const text = await request.text();
        if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
        let body: Record<string, unknown> = {};
        if (text.trim() !== "") {
          try {
            body = (JSON.parse(text) as Record<string, unknown>) ?? {};
          } catch {
            return json({ error: "not JSON" }, 400);
          }
        }
        if (action === "conflict-check") {
          const neutral = typeof body.neutral === "number" ? body.neutral : -1;
          const profiles = await registryRosterProfiles(env);
          const profile = profiles.find((item) => item.id === neutral);
          if (profile === undefined) return json({ error: "no such roster neutral" }, 400);
          const checkedAgainst = checkedAgainstFor(record);
          const outcome = runConflictCheck(profile, checkedAgainst);
          const answer = await stub.fetch(
            new Request(`http://dispute/api/disputes/${id}/roster/conflict-check`, {
              method: "POST",
              headers: { "content-type": "application/json", [ACTING_AS]: "Platform" },
              body: JSON.stringify({ neutral, passed: outcome.passed, checkedAgainst: outcome.checkedAgainst, matchedAgainst: outcome.matchedAgainst }),
            }),
          );
          return syncFrom(answer);
        }
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/roster/${action}`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: wanted },
            body: JSON.stringify(body),
          }),
        );
        return syncFrom(answer);
      }
      if (action === undefined) {
        if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
        if (localOnly && request.headers.get(ACTING_AS) === "Operator") {
          return stub.fetch(new Request(`http://dispute/api/disputes/${id}/roster`, { headers: { [ACTING_AS]: "Operator" } }));
        }
        const gate = partyForRecord(await sessionUserFor(request, env), record);
        if ("response" in gate) return gate.response;
        return stub.fetch(new Request(`http://dispute/api/disputes/${id}/roster`, { headers: { [ACTING_AS]: gate.party } }));
      }
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/roster/${action}`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
          body: text,
        }),
      );
      return syncFrom(answer);
    }
    const reviewMatch = /^\/api\/disputes\/([^/]+)\/review(?:\/(assign|approve|send-back|flag|ask-off))?$/.exec(url.pathname);
    if (reviewMatch) {
      const id = reviewMatch[1] ?? "";
      const action = reviewMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if ((action === undefined && request.method !== "GET") || (action !== undefined && request.method !== "POST")) {
        return json({ error: "method not allowed" }, 405);
      }
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; review is for a filed dispute's proposal" }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const isPartyAction = action === "flag" || action === "ask-off";
      if (isPartyAction) {
        const gate = partyForRecord(await sessionUserFor(request, env), record);
        if ("response" in gate) return gate.response;
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/review/${action}`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
            body: "{}",
          }),
        );
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      }
      const gate = await reviewerGate(request, env);
      if ("response" in gate) return gate.response;
      if (action === undefined) {
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/review`, {
            headers: { [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: gate.user.email },
          }),
        );
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/review/${action}`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: gate.user.email },
          body: raw,
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const awardDisclosureMatch = /^\/api\/disputes\/([^/]+)\/award-disclosure$/.exec(url.pathname);
    if (awardDisclosureMatch) {
      const id = awardDisclosureMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; the award disclosure is for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/award-disclosure`, {
          method: "GET",
          headers: { [ACTING_AS]: gate.party },
        }),
      );
    }
    const awardMatch = /^\/api\/disputes\/([^/]+)\/award(?:\/(disclose-outside-material|confirm-personal-decision|decide-verification|adopt))?$/.exec(url.pathname);
    if (awardMatch) {
      const id = awardMatch[1] ?? "";
      const action = awardMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if ((action === undefined && request.method !== "GET") || (action !== undefined && request.method !== "POST")) {
        return json({ error: "method not allowed" }, 405);
      }
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "No such filed dispute; an arbitrator award is for a filed dispute's parties and its arbitrator." }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const syncAnswer = async (answer: Response): Promise<Response> => {
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      };
      if (action === undefined) {
        const gate = partyForRecord(await sessionUserFor(request, env), record);
        if ("response" in gate) return gate.response;
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/award`, {
            method: "GET",
            headers: { [ACTING_AS]: gate.party },
          }),
        );
      }
      const gate = await reviewerGate(request, env);
      if ("response" in gate) return gate.response;
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/award/${action}`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: gate.user.email },
          body: raw,
        }),
      );
      return syncAnswer(answer);
    }
    const proposalMatch = /^\/api\/disputes\/([^/]+)\/proposal$/.exec(url.pathname);
    if (proposalMatch) {
      const id = proposalMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; a proposal is for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/proposal`, {
          method: "GET",
          headers: { [ACTING_AS]: gate.party },
        }),
      );
    }
    const signingMatch = /^\/api\/disputes\/([^/]+)\/(sign|settlement-agreement)$/.exec(url.pathname);
    if (signingMatch) {
      const id = signingMatch[1] ?? "";
      const action = signingMatch[2] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; signing and the settlement agreement are for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (action === "sign") {
        if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
        const parsed = await readJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) return parsed.response;
        if ((parsed.value as { authority?: unknown } | null)?.authority !== true) {
          return json({ error: `Signing needs your statement: "${AUTHORITY_STATEMENT}" Nothing was signed.` }, 400);
        }
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/sign`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
            body: JSON.stringify({ authority: true }),
          }),
        );
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      }
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/settlement-agreement`, {
          method: "GET",
          headers: { [ACTING_AS]: gate.party },
        }),
      );
    }
    const companyVerificationMatch = /^\/api\/disputes\/([^/]+)\/company-verification$/.exec(url.pathname);
    if (companyVerificationMatch) {
      const id = companyVerificationMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; a company check is for a filed dispute's parties and its arbitrator" }, 404);
      const parsed = await readJsonBody(request, MAX_BODY_BYTES);
      if (!parsed.ok) return parsed.response;
      const requested = (parsed.value as { party?: unknown } | null)?.party;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const forward = async (headers: Record<string, string>, party: string, suppliedName?: unknown): Promise<Response> => {
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/company-verification`, {
            method: "POST",
            headers: { "content-type": "application/json", ...headers },
            body: JSON.stringify({
              party,
              companyNameOnFile: party === "Claimant" ? record.claimantCompany : record.respondentCompany,
              ...(suppliedName === undefined ? {} : { companyName: suppliedName }),
            }),
          }),
        );
        if (answer.ok) {
          try {
            const state = ((await answer.clone().json()) as { state?: Dispute }).state;
            if (state !== undefined) await syncRegistryState(env, id, state);
          } catch {
            // The dashboard index sync is best-effort beside the dispute's own answer.
          }
        }
        return answer;
      };
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("party" in gate) {
        if (requested !== undefined && requested !== gate.party) {
          return json({ error: "A party runs the company check only on their own company; nothing was checked." }, 403);
        }
        const supplied = (parsed.value as { companyName?: unknown } | null)?.companyName;
        if (supplied !== undefined && (typeof supplied !== "string" || supplied.trim() === "" || supplied.trim().length > 200)) {
          return json({ error: "That does not look like a company legal name: give the exact legal name as registered, at most 200 characters. Nothing was checked." }, 400);
        }
        return forward({ [ACTING_AS]: gate.party }, gate.party, typeof supplied === "string" ? supplied.trim() : undefined);
      }
      const reviewer = await reviewerGate(request, env);
      if ("response" in reviewer) return reviewer.response;
      if (requested !== "Claimant" && requested !== "Respondent") {
        return json({ error: "Name the party whose company is being checked: Claimant or Respondent." }, 400);
      }
      return forward({ [ACTING_AS]: "Neutral", [REVIEWER_EMAIL_HEADER]: reviewer.user.email }, requested, (parsed.value as { companyName?: unknown } | null)?.companyName);
    }
    const modelMatch = /^\/api\/disputes\/([^/]+)\/model$/.exec(url.pathname);
    if (modelMatch) {
      const id = modelMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; choosing a model is for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      const parsed = await readJsonBody(request, MAX_BODY_BYTES);
      if (!parsed.ok) return parsed.response;
      const provider = (parsed.value as { provider?: unknown } | null)?.provider;
      if (provider !== "Claude" && provider !== "Gemini") {
        return json({ error: "choose a model provider: Claude (the default) or Gemini; nothing was recorded" }, 400);
      }
      if (provider === "Gemini" && !uploadGate.realAllowed("Gemini")) {
        return json(
          {
            accepted: false,
            error:
              "Gemini is not offered for real disputes until its data terms are confirmed and the provider is switched on; nothing was recorded. Claude is the default model.",
          },
          409,
        );
      }
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
          body: JSON.stringify({ type: "chooseModel", provider }),
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const crossCheckMatch = /^\/api\/disputes\/([^/]+)\/cross-check$/.exec(url.pathname);
    if (crossCheckMatch) {
      const id = crossCheckMatch[1] ?? "";
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; a cross-check is asked for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      const parsed = await readJsonBody(request, MAX_BODY_BYTES);
      if (!parsed.ok) return parsed.response;
      const action = (parsed.value as { action?: unknown } | null)?.action;
      if (action !== "ask" && action !== "withdraw") {
        return json({ error: "ask for a cross-check or withdraw the ask: nothing was recorded" }, 400);
      }
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
          body: JSON.stringify({ type: action === "ask" ? "askCrossCheck" : "withdrawCrossCheck" }),
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const sealedMatch = /^\/api\/disputes\/([^/]+)\/sealed-record(?:\/(anchor-build|fake-wallet|anchor-record|ask-unseal|unseal-by-order))?$/.exec(url.pathname);
    if (sealedMatch) {
      const id = sealedMatch[1] ?? "";
      const action = sealedMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; the sealed record is for a filed dispute's parties" }, 404);
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      const suffix = action === undefined ? "" : `/${action}`;
      if (action === "unseal-by-order") {
        if (!localOnly) {
          return json(
            { error: "Recording a tribunal order is restricted to platform administration and is only available in local preview mode." },
            403,
          );
        }
        if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
        if (request.headers.get(ACTING_AS) !== "Operator") {
          return json({ error: "only the operator records a tribunal's order here; nothing was released" }, 403);
        }
        const text = await request.text();
        if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
        return stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/sealed-record/unseal-by-order`, {
            method: "POST",
            headers: { "content-type": "application/json", [ACTING_AS]: "Operator", "x-seal-mode": localOnly ? "fake" : "real" },
            body: text,
          }),
        );
      }
      if (action === "fake-wallet" && !localOnly) {
        return json({ error: "Simulated wallet anchoring is only available in local preview mode; sign the built anchor transaction in your own wallet." }, 403);
      }
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      if (action === undefined) {
        if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
        return stub.fetch(new Request(`http://dispute/api/disputes/${id}/sealed-record`, { headers: { [ACTING_AS]: gate.party, "x-seal-mode": localOnly ? "fake" : "real" } }));
      }
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/sealed-record${suffix}`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party, "x-seal-mode": localOnly ? "fake" : "real" },
          body: text,
        }),
      );
    }
    const retentionMatch = /^\/api\/disputes\/([^/]+)\/retention(?:\/(ask-keep))?$/.exec(url.pathname);
    if (retentionMatch) {
      const id = retentionMatch[1] ?? "";
      const action = retentionMatch[2];
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; retention is for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (action === undefined) {
        if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
        return stub.fetch(new Request(`http://dispute/api/disputes/${id}/retention`, { headers: { [ACTING_AS]: gate.party } }));
      }
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      return stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/retention/ask-keep`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party },
          body: "{}",
        }),
      );
    }
    const roundsMatch = /^\/api\/disputes\/([^/]+)\/(rounds|release)\/(respond|extension|failure-notice|notices)$/.exec(url.pathname);
    if (roundsMatch) {
      const id = roundsMatch[1] ?? "";
      const section = roundsMatch[2] ?? "";
      const action = roundsMatch[3] ?? "";
      const sectionFor = action === "respond" || action === "extension" ? "rounds" : "release";
      if (section !== sectionFor) return json({ error: "no such rounds or release step" }, 404);
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const record = await registryLookup(env, id);
      if (record === undefined) return json({ error: "no such filed dispute; rounds and release are for a filed dispute's parties" }, 404);
      const gate = partyForRecord(await sessionUserFor(request, env), record);
      if ("response" in gate) return gate.response;
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      if (action === "notices") {
        if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
        const answer = await stub.fetch(
          new Request(`http://dispute/api/disputes/${id}/release-notices`, {
            method: "GET",
            headers: { [ACTING_AS]: gate.party, "x-seal-mode": localOnly ? "fake" : "real" },
          }),
        );
        if (!answer.ok) return answer;
        const body = (await answer.json()) as { notices?: { party?: string }[] };
        const recipient =
          gate.party === "Claimant"
            ? record.claimantEmail
            : record.respondentEmail ?? `${record.respondentName} at the contract notice address (dev/manual completion)`;
        const notices = (body.notices ?? []).filter((entry) => entry.party === gate.party).map((entry) => ({ ...entry, recipient }));
        return json({ notices });
      }
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      let event: unknown;
      if (action === "respond") {
        event = { type: "respond" };
      } else if (action === "failure-notice") {
        event = { type: "giveFailureNotice" };
      } else {
        const parsed = await readJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) return parsed.response;
        const until = (parsed.value as { until?: unknown } | null)?.until;
        if (typeof until !== "number" || !Number.isSafeInteger(until) || until < 0) {
          return json({ error: "an extension ask needs a whole-number until day for the new deadline; nothing was recorded" }, 400);
        }
        event = { type: "askExtension", until };
      }
      const answer = await stub.fetch(
        new Request(`http://dispute/api/disputes/${id}/events`, {
          method: "POST",
          headers: { "content-type": "application/json", [ACTING_AS]: gate.party, "x-seal-mode": localOnly ? "fake" : "real" },
          body: JSON.stringify(event),
        }),
      );
      if (answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    const match = /^\/api\/disputes\/([^/]+)((?:\/events)|(?:\/demo-run(?:\/(?:start|step))?)|(?:\/demo-upload))?$/.exec(url.pathname);
    if (match) {
      const [, id = "", suffix] = match;
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const postOnly = suffix === "/events" || suffix === "/demo-run/start" || suffix === "/demo-run/step";
      const getOnly = suffix === undefined || suffix === "/demo-run";
      if ((postOnly && request.method !== "POST") || (getOnly && request.method !== "GET")) {
        return json({ error: "method not allowed" }, 405);
      }
      if (suffix === "/demo-upload" && request.method !== "GET" && request.method !== "POST") {
        return json({ error: "method not allowed" }, 405);
      }
      if (suffix === "/demo-upload" && (await registryLookup(env, id)) !== undefined) {
        return json({ error: "a filed dispute is never a demo dispute; the demo upload store is for demo disputes only" }, 403);
      }
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      let eventsForward: Request | undefined;
      if (suffix === "/events" && request.method === "POST") {
        let eventType: unknown;
        let parsedBody: Record<string, unknown> | undefined;
        try {
          const parsed = JSON.parse(await request.clone().text()) as unknown;
          eventType = (parsed as { type?: unknown } | null)?.type;
          if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) parsedBody = parsed as Record<string, unknown>;
        } catch {
          eventType = undefined;
        }
        const pendingLookup = new URL("http://registry/api-pending");
        pendingLookup.searchParams.set("id", id);
        const pendingAnswer = await registryCall(env, pendingLookup.pathname + pendingLookup.search);
        const pending = pendingAnswer.ok ? ((await pendingAnswer.json()) as { pending?: unknown }).pending : undefined;
        const registered = await registryLookup(env, id);
        const bindingEventTypes = new Set(["file", "agree", "acknowledge", "pay", "sign", "adopt", "consentModeD"]);
        if (pending !== undefined && typeof eventType === "string" && bindingEventTypes.has(eventType)) {
          const forged = parsedBody !== undefined && "channel" in parsedBody;
          const current = await stub.fetch(new Request(`http://dispute/api/disputes/${id}`, { method: "GET" }));
          const state = ((await current.json()) as { state?: Dispute }).state;
          return json(
            {
              accepted: false,
              error: forged
                ? "the channel is set by the server from the signed-in session, never from the request body; a caller-supplied channel is refused and nothing was recorded. This pending filing is completed only by its person through the human-step link, signed in as themselves."
                : "a pending token filing is completed only by its person through the human-step link, signed in as themselves; a direct binding event on this route records nothing",
              state,
            },
            409,
          );
        }
        const gatedMessages: Record<string, string> = {
          pay: "a filed dispute's fee is paid through the payment checkout, where the signed webhook records the payment; a direct pay event records nothing and charges nothing",
          acknowledge:
            "a filed dispute's respondent acknowledges through their verified-account session route, after the notice is served; a direct acknowledge event records nothing",
          join: "a filed dispute's respondent joins through their verified-account session route, after acknowledging the notice and paying their share; a direct join event records nothing",
          agree:
            "a filed dispute's respondent agrees through their verified-account session route; a direct agree event records nothing, and without their agreement nothing proceeds",
          serve: "A filed dispute's respondent must be served through the service route, which records the notice before proof of service starts the joining deadline; a direct serve event records nothing.",
          recordService:
            "Proof of service for a filed dispute is recorded only by the service route after the notice is sent; a direct recordService event records nothing and starts no deadline.",
          approve:
            "a filed dispute's proposal is approved only by the assigned neutral's signed-in reviewer account through the review route, after a neutral is assigned (through roster selection); a direct approve event records nothing and delivers nothing",
          sendBack:
            "a filed dispute's proposal is sent back only by the assigned neutral's signed-in reviewer account through the review route; a direct sendBack event records nothing",
          assignNeutral:
            "the neutral for a filed dispute is assigned only through roster selection (a checked profile, a passed conflict check and disclosures shown to both parties); a direct assignNeutral event records nothing",
          recordConflictCheck:
            "a filed dispute's roster conflict-check result is recorded only by the platform step of roster selection, after the check runs against both parties and their related entities; a direct recordConflictCheck event records nothing",
          recordDisclosuresShown:
            "a filed dispute's disclosures-shown record is made only by roster selection once both parties have each viewed the disclosures, with no exception when the respondent is absent; a direct recordDisclosuresShown event records nothing",
          sample:
            "the random sample for a filed dispute is drawn server-side at draft time and recorded; a direct sample event records nothing and no party can set it",
          flag:
            "a party flags a filed dispute into review through their verified-account review route; a direct flag event records nothing",
          askReviewOff:
            "turning review off for a filed dispute is asked through the party's verified-account review route and takes both parties or the clause; a direct askReviewOff event records nothing",
          deliver:
            "a filed dispute's proposal is delivered by the live run's delivery step once the rules allow it (review approved when required); a direct deliver event records nothing and delivers nothing",
          clock:
            "a filed dispute's clock is advanced only through the local operator clock route, so no caller can expire the joining deadline or the round deadline on the public events route; a direct clock event records nothing and moves no day",
          goAheadWithout:
            "a filed dispute goes ahead without the respondent only through the local operator go-ahead route, after the joining deadline has passed on proof of service under a clause; a direct goAheadWithout event records nothing and shuts nobody out",
          setQuote:
            "a quoted fee for a filed dispute is set only through the local operator quote route before anyone pays; a direct setQuote event records nothing and sets no fee",
          chooseModel:
            "the model for a filed dispute is chosen through a party's verified session and takes both parties or the clause; a direct chooseModel event records nothing and chooses no model for anyone",
          startRun:
            "a filed dispute's run is started only by the live run (or a demo run of a demo dispute) from a party's verified session; a direct startRun event records nothing and starts no round",
          respond:
            "a party responds to a delivered proposal for a filed dispute through their verified session; a direct respond event records nothing and opens no new round",
          draft:
            "a filed dispute's proposal is drafted only by the live run's model steps over the shared record; a direct draft event records nothing and injects no merits number",
          askCrossCheck:
            "a cross-check for a filed dispute is asked through a party's verified session; a direct askCrossCheck event records nothing",
          withdrawCrossCheck:
            "a cross-check ask for a filed dispute is withdrawn through a party's verified session before the first run; a direct withdrawCrossCheck event records nothing",
          giveFailureNotice:
            "written notice of failure for a filed dispute is given through the giving party's verified session; a direct giveFailureNotice event records nothing and releases nothing",
          askExtension:
            "an extension of a filed dispute's deadline takes both parties through their verified sessions; a direct askExtension event records nothing and moves no deadline",
          verifyCompany:
            "a party's company is verified for a filed dispute only by the platform's own check through POST /api/disputes/:id/company-verification, never by a caller-supplied header or a direct event; a direct verifyCompany event records nothing and verifies nobody",
          sign:
            "a filed dispute's proposal is signed only by each party through their own verified session, stating their authority; a direct sign event records nothing and binds nobody",
          adopt:
            "An arbitrator award for a filed dispute is adopted only by the assigned neutral through their verified session; a direct adopt event records nothing and awards nothing.",
          discloseOutsideMaterial:
            "outside material for a filed dispute is disclosed only by the assigned neutral through their verified session; a direct discloseOutsideMaterial event records nothing",
          confirmPersonalDecision:
            "the California personal-decision confirmation for a filed dispute is given only by the assigned neutral through their verified session; a direct confirmPersonalDecision event records nothing",
          decideVerification:
            "the verification decision for a filed dispute is recorded only by the assigned neutral through their verified session; a direct decideVerification event records nothing and waives no check",
        };
        if (typeof eventType === "string" && gatedMessages[eventType] !== undefined && registered !== undefined) {
          const current = await stub.fetch(new Request(`http://dispute/api/disputes/${id}`, { method: "GET" }));
          const state = ((await current.json()) as { state?: Dispute }).state;
          return json({ accepted: false, error: gatedMessages[eventType], state }, 409);
        }
        if (parsedBody !== undefined) {
          const stripped: Record<string, unknown> = { ...parsedBody };
          delete stripped.channel;
          const acting = request.headers.get(ACTING_AS);
          eventsForward = new Request(`http://dispute/api/disputes/${id}/events`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              ...(acting === null ? {} : { [ACTING_AS]: acting }),
              [API_CHANNEL_HEADER]: registered !== undefined || pending !== undefined ? "ApiToken" : "PersonSession",
              "x-seal-mode": localOnly ? "fake" : "real",
            },
            body: JSON.stringify(stripped),
          });
        }
      }
      const answer = await stub.fetch(eventsForward ?? request);
      if (suffix === undefined && request.method === "GET" && answer.ok) {
        const record = await registryLookup(env, id);
        if (record !== undefined) {
          const gate = partyForRecord(await sessionUserFor(request, env), record);
          if ("party" in gate) {
            const scoped = await stub.fetch(
              new Request(`http://dispute/api/disputes/${id}/submission-view`, {
                method: "GET",
                headers: { [SUBMISSION_VIEWER]: gate.party },
              }),
            );
            if (scoped.ok) {
              const body = (await answer.json()) as { state?: Dispute };
              const scopedBody = (await scoped.json()) as Record<string, unknown>;
              return json({ state: body.state, ...scopedBody });
            }
          }
        }
        return answer;
      }
      if (suffix === "/events" && request.method === "POST" && answer.ok) {
        try {
          const state = ((await answer.clone().json()) as { state?: Dispute }).state;
          if (state !== undefined) await syncRegistryState(env, id, state);
        } catch {
          // The dashboard index sync is best-effort beside the dispute's own answer.
        }
      }
      return answer;
    }
    return json({ error: "not found" }, 404);
  },
} satisfies ExportedHandler<AppEnv>;
