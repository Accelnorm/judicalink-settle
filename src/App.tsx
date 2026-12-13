// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"; spec/models.md, "Story: A second model checks large disputes"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "The respondent's unpaid share is never a debt"; spec/dispute.md, "The audit log is append-only"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/fees.md, "The fee tier is set by the amount in dispute"; spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Story: Private limits"; spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "At most 3 rounds"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "An extension takes both parties"; spec/dispute.md, "A release is recorded in the log with its close date"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/records.md, "Story: Seal the rejected proposal for a later tribunal"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
// Citations are shown per the spec's rules: a citation is presented as established law only when the checker
// verified it, and a checker failure is unverified and logged, never a pass.
import { useEffect, useRef, useState } from "react";
import type { Dispute, Entry } from "../gen/dispute.ts";
import { canAskCrossCheck, canChooseModel, canSign, canWithdrawCrossCheck, enabled, isClosed } from "../gen/dispute.ts";
import { modelVersion } from "../gen/models.ts";
import type { ClauseTerms, ReviewSetting } from "../gen/clause.ts";
import { buildModelClause, DRAFT_MARKER, type ClauseVariant } from "./clauseContent.ts";
import { AUTHORITY_STATEMENT } from "./signatures.ts";
import { BrowserInjectedWallet, WalletStandardSolanaWallet, discoverWalletStandardWallets, type EthereumAnchorTransaction, type EthereumInjectedProvider, type SolanaMemoInstruction } from "./sealed.ts";
import { QUOTED, claimantShare, respondentShare } from "../gen/fees.ts";
import {
  confirmFakePayment,
  create,
  fileDispute,
  load,
  loadDashboard,
  loadDemoRun,
  loadApiTokens,
  createApiToken as createWebApiToken,
  revokeApiToken as revokeWebApiToken,
  approveMcpAssistant,
  denyMcpAssistant,
  loadMcpClientInfo,
  completeHumanStep,
  loadHumanStep,
  type ApiTokenView,
  loadDemoUpload,
  loadDevInbox,
  loadMe,
  loadRespondentNotices,
  loadRulesText,
  loadRulesVersion,
  loadUploadStatus,
  logIn,
  logOut,
  askCrossCheck,
  askExtension,
  giveFailureNotice,
  withdrawCrossCheck,
  loadLiveRun,
  loadGeminiRealAllowed,
  loadProposal,
  loadReleaseNotices,
  askToUnseal,
  buildChainAnchor,
  fakeWalletAnchor,
  loadSealedRecord,
  recordChainAnchor,
  loadSettlementAgreement,
  loadAward,
  loadAwardDisclosure,
  adoptAward,
  confirmPersonalDecision,
  decideVerification,
  discloseOutsideMaterial,
  respondToProposal,
  signProposal,
  runCompanyCheck,
  loadSubmissions,
  approveReview,
  askReviewOff,
  chooseModel,
  assignRosterAfterStrikes,
  assignRosterByPlatform,
  checkRosterProfile,
  chooseNeutral,
  finishStrikes,
  loadRoster,
  runRosterConflictCheck,
  strikeNeutral,
  viewDisclosures,
  flagForReview,
  loadReviewDetail,
  loadReviewQueue,
  respondentStep,
  send,
  sendBackReview,
  submitOneSubmission,
  serveRespondentNotice,
  startLiveRun,
  startPaymentCheckout,
  stepLiveRun,
  signUp,
  startDemo,
  startUploadDemo,
  stepDemo,
  uploadDemoDocuments,
  verifyEmail,
  type DashboardEntry,
  type DemoRun,
  type LiveRun,
  type ProposalView,
  type ReviewDetailView,
  type ReviewQueueEntryView,
  type RosterView,
  type PaymentCheckout,
  type PublishedRulesText,
  type ReleaseNotice,
  type SealedRecordView,
  type RespondentNotice,
  type SettlementAgreementView,
  type AwardView,
  type AwardDisclosureView,
  type DevInboxEntry,
  type SessionUser,
  type SubmissionKindName,
  type SubmissionTierName,
  type SubmissionsView,
  type UploadStatus,
  type UploadedDocument,
} from "./api.ts";
import { citationLabel, failedChecks, presentsAsEstablished, type CitationCheck } from "./citations.ts";
import { DEMO_CASES, demoCase, type DemoCase } from "./demo.ts";
import { steps, type Step } from "./lifecycle.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT } from "./uploads.ts";

const idFromHash = () => (/^#([0-9a-f]{64})$/.exec(location.hash)?.[1]);

/** One audit log entry, as a line of text. */
export function describe(entry: Entry): string {
  const { tag, ...fields } = entry;
  const details = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return details.length > 0 ? `${tag} (${details.join(", ")})` : tag;
}

const tierLabel = (tier: string): string =>
  tier === "Tier1Shared" ? "Tier 1, shared record" : tier === "Tier2Confidential" ? "Tier 2, confidential to the neutral" : "Tier 3, private limit";

/** What the page calls the phase: filed, proposal pending or closed, with the spec's own phase beside it. */
function stage(d: Dispute): string {
  if (d.phase === "Draft") return "not filed yet";
  if (isClosed(d.phase)) return "closed";
  if (d.phase === "Proposed" || d.phase === "Delivered") return "proposal pending";
  return "filed";
}

const money = (n: number): string => `$${n.toLocaleString("en-US")}`;

const fileBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};

/** What the page says while the advocates and the neutral step run, one step at a time. */
function runLabel(run: DemoRun): string {
  if (run.stage === "claimant") return "Building the claimant's case\u2026";
  if (run.stage === "respondent") return "Building the respondent's case\u2026";
  if (run.stage === "neutral") return "Running the neutral step and checking its citations\u2026";
  return "Demo complete \u2014 demo, not a proposal";
}

/** What the page says while a live run works through its steps, one step at a time. */
function liveRunLabel(run: LiveRun): string {
  if (run.stage === "claimant-merits") return "Next step: build the claimant's merits case from tier 1 only.";
  if (run.stage === "respondent-merits") return "Next step: build the respondent's merits case from tier 1 only.";
  if (run.stage === "neutral-merits") return "Next step: run the neutral merits step from tier 1 and both merits cases.";
  if (run.stage === "deal-terms") return "Next step: deal terms from each side's own tier 2, then the leak check before anything is drafted.";
  if (run.stage === "delivery") return "Next step: deliver the proposal if the rules allow delivery now.";
  if (run.stage === "awaiting-review") return "Proposal drafted and waiting: delivery follows only when the rules allow it (human review may be required).";
  if (run.stage === "held-for-reviewer") return "Held for a human reviewer and not delivered: the leak check flagged the candidate twice.";
  return "Live run complete.";
}

/** One step's legal citations, each with the checker's answer beside it: checked only when verified. */
function citationList(checks: readonly CitationCheck[]) {
  if (checks.length === 0) return null;
  return (
    <ul className="list-disc pl-6" data-testid="legal-citation-list">
      {checks.map((check) => (
        <li key={`${check.source}:${check.citation}`}>
          {check.citation} — <strong>{citationLabel(check)}</strong>
        </li>
      ))}
    </ul>
  );
}

/**
 * A dispute's page: create one, then send it the events of the lifecycle; each button is offered exactly when the
 * rules allow its event, and the state and the audit log shown are what the dispute's durable object keeps.
 * @model spec/dispute.md
 */
export function App() {
  const [id, setId] = useState(idFromHash);
  const [dispute, setDispute] = useState<Dispute>();
  const [demoRun, setDemoRun] = useState<DemoRun>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>();
  const [uploaded, setUploaded] = useState<readonly UploadedDocument[]>([]);
  const [deletionLog, setDeletionLog] = useState<readonly unknown[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [amountText, setAmountText] = useState("25000");
  const [language, setLanguage] = useState("en");
  const [uploader, setUploader] = useState<"Claimant" | "Respondent">("Claimant");
  const [noticeSeen, setNoticeSeen] = useState(false);
  const [privilegeSeen, setPrivilegeSeen] = useState(false);
  const [account, setAccount] = useState<SessionUser>();
  const [signedIn, setSignedIn] = useState<SessionUser>();
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [inbox, setInbox] = useState<readonly DevInboxEntry[]>([]);
  const [dashboard, setDashboard] = useState<readonly DashboardEntry[]>([]);
  const mcpAuthorizeParams = typeof window !== "undefined" && window.location.hash.startsWith("#mcp-authorize?") ? new URLSearchParams(window.location.hash.slice("#mcp-authorize?".length)) : undefined;
  const [mcpAccess, setMcpAccess] = useState<"read-only" | "read-write">(() => ((mcpAuthorizeParams?.get("scope") ?? "").includes("disputes:write") ? "read-write" : "read-only"));
  const [mcpScopeMode, setMcpScopeMode] = useState<"all" | "chosen">("all");
  const [mcpDisputes, setMcpDisputes] = useState("");
  const [mcpMessage, setMcpMessage] = useState<string>();
  const [mcpClientInfo, setMcpClientInfo] = useState<{ readonly clientName: string; readonly redirectUris: readonly string[] }>();
  const [apiTokens, setApiTokens] = useState<readonly ApiTokenView[]>([]);
  const [tokenName, setTokenName] = useState("My agent");
  const [tokenAccess, setTokenAccess] = useState<"read-only" | "read-write">("read-write");
  const [tokenScope, setTokenScope] = useState<"all" | "chosen">("all");
  const [tokenDisputes, setTokenDisputes] = useState("");
  const [tokenSecretOnce, setTokenSecretOnce] = useState<string>();
  const [tokenMessage, setTokenMessage] = useState<string>();
  const [humanStepMessage, setHumanStepMessage] = useState<string>();
  const [humanStepPreview, setHumanStepPreview] = useState<Record<string, unknown>>();
  const [humanStepAuthority, setHumanStepAuthority] = useState(false);
  const [rulesVersion, setRulesVersion] = useState<number>();
  const [accountMessage, setAccountMessage] = useState<string>();
  const [filingKind, setFilingKind] = useState("Saas");
  const [claimantName, setClaimantName] = useState("");
  const [claimantCompany, setClaimantCompany] = useState("");
  const [respondentCompany, setRespondentCompany] = useState("");
  const [relatedEntities, setRelatedEntities] = useState("");
  const [respondentName, setRespondentName] = useState("");
  const [respondentEmail, setRespondentEmail] = useState("");
  const [claimantPlace, setClaimantPlace] = useState("US");
  const [respondentPlace, setRespondentPlace] = useState("US");
  const [filingAmount, setFilingAmount] = useState("25000");
  const [filingBasis, setFilingBasis] = useState<"clause" | "invitation">("clause");
  const [filingMode, setFilingMode] = useState<"ModeB" | "ModeD">("ModeB");
  const [filingCostPenalty, setFilingCostPenalty] = useState(false);
  const [filingFeeAllocation, setFilingFeeAllocation] = useState("50");
  const [filingClauseModel, setFilingClauseModel] = useState<"DefaultModel" | "Claude" | "Gemini">("DefaultModel");
  const [filingReview, setFilingReview] = useState<ReviewSetting>("ReviewAsRequired");
  const [clauseVariant, setClauseVariant] = useState<ClauseVariant>("TermSheetSafe");
  const [builderMode, setBuilderMode] = useState<"ModeB" | "ModeD">("ModeB");
  const [builderCostPenalty, setBuilderCostPenalty] = useState(false);
  const [builderFeeAllocation, setBuilderFeeAllocation] = useState("50");
  const [builderModel, setBuilderModel] = useState<"DefaultModel" | "Claude" | "Gemini">("DefaultModel");
  const [builderReview, setBuilderReview] = useState<ReviewSetting>("ReviewAsRequired");
  const [clauseCopied, setClauseCopied] = useState<string>();
  const [rulesText, setRulesText] = useState<PublishedRulesText>();
  const [filingSeat, setFilingSeat] = useState("New York");
  const [filingCaSafeguards, setFilingCaSafeguards] = useState(false);
  const [clauseReference, setClauseReference] = useState("");
  const [contractFile, setContractFile] = useState<File>();
  const [filingNoticeSeen, setFilingNoticeSeen] = useState(false);
  const [filingMessage, setFilingMessage] = useState<string>();
  const [paymentCheckout, setPaymentCheckout] = useState<PaymentCheckout>();
  const [paymentMessage, setPaymentMessage] = useState<string>();
  const [respondentNotices, setRespondentNotices] = useState<readonly RespondentNotice[]>([]);
  const [serveMessage, setServeMessage] = useState<string>();
  const [respondentMessage, setRespondentMessage] = useState<string>();
  const [scoped, setScoped] = useState<SubmissionsView>();
  const [subTier, setSubTier] = useState<SubmissionTierName>("Tier1Shared");
  const [subKind, setSubKind] = useState<SubmissionKindName>("document");
  const [subTitle, setSubTitle] = useState("");
  const [subText, setSubText] = useState("");
  const [subFile, setSubFile] = useState<File>();
  const [subLimit, setSubLimit] = useState("");
  const [subPrivilegeSeen, setSubPrivilegeSeen] = useState(false);
  const [subMessage, setSubMessage] = useState<string>();
  const [liveRun, setLiveRun] = useState<LiveRun>();
  const [geminiAllowed, setGeminiAllowed] = useState(false);
  const [liveProposal, setLiveProposal] = useState<ProposalView>();
  const [liveMessage, setLiveMessage] = useState<string>();
  const [reviewQueue, setReviewQueue] = useState<readonly ReviewQueueEntryView[]>([]);
  const [reviewDetail, setReviewDetail] = useState<ReviewDetailView>();
  const [reviewEditDealTerms, setReviewEditDealTerms] = useState("");
  const [reviewEditReasoning, setReviewEditReasoning] = useState("");
  const [reviewMessage, setReviewMessage] = useState<string>();
  const [roster, setRoster] = useState<RosterView>();
  const [rosterMessage, setRosterMessage] = useState<string>();
  const [confirmingFailure, setConfirmingFailure] = useState(false);
  const [extensionUntil, setExtensionUntil] = useState("");
  const [roundsMessage, setRoundsMessage] = useState<string>();
  const [releaseNotices, setReleaseNotices] = useState<readonly ReleaseNotice[]>([]);
  const [sealedView, setSealedView] = useState<SealedRecordView>();
  const [sealedMessage, setSealedMessage] = useState<string>();
  const [anchorBuildText, setAnchorBuildText] = useState<string>();
  const [anchorChain, setAnchorChain] = useState<"Ethereum" | "Solana">("Ethereum");
  const [ethereumWalletAddress, setEthereumWalletAddress] = useState("");
  const [solanaWalletAddress, setSolanaWalletAddress] = useState("");
  const [anchorTxId, setAnchorTxId] = useState("");
  const [releasedProposalBytes, setReleasedProposalBytes] = useState<string>();
  const [authorityConfirmed, setAuthorityConfirmed] = useState(false);
  const [companyLegalName, setCompanyLegalName] = useState("");
  const [signMessage, setSignMessage] = useState<string>();
  const [settlementAgreement, setSettlementAgreement] = useState<SettlementAgreementView>();
  const [awardView, setAwardView] = useState<AwardView>();
  const [awardDisclosure, setAwardDisclosure] = useState<AwardDisclosureView | null>();
  const [awardMessage, setAwardMessage] = useState<string>();

  // The dispute the page was opened on, read once. Whatever the page did since wins over this answer when it comes
  // late, so that a slow read never shows an older state than the one the page already has.
  const changes = useRef(0);
  const opened = useRef(id);
  useEffect(() => {
    const before = changes.current;
    loadUploadStatus().then(
      (s) => changes.current === before && setUploadStatus(s),
      () => undefined,
    );
    loadMe().then(
      (me) => {
        if (changes.current !== before || me === undefined) return;
        setAccount(me);
        setSignedIn(me);
        loadDashboard().then(
          (entries) => changes.current === before && setDashboard(entries),
          () => undefined,
        );
      },
      () => undefined,
    );
    loadRulesVersion().then(
      (version) => changes.current === before && setRulesVersion(version),
      () => undefined,
    );
    loadRulesText().then(
      (published) => changes.current === before && setRulesText(published),
      () => undefined,
    );
    const first = opened.current;
    if (first === undefined) return;
    load(first).then(
      (d) => changes.current === before && setDispute(d),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoRun(first).then(
      (r) => changes.current === before && setDemoRun(r),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoUpload(first).then(
      (u) => {
        if (changes.current !== before) return;
        setUploaded(u.documents);
        setDeletionLog(u.deletionLog);
        setUploadStatus({ uploads: u.uploads, notice: u.notice, privilegeWarning: u.privilegeWarning });
      },
      () => undefined,
    );
    loadSubmissions(first).then(
      (view) => changes.current === before && setScoped(view),
      () => undefined,
    );
    loadLiveRun(first).then(
      (stored) => changes.current === before && setLiveRun(stored),
      () => undefined,
    );
    loadGeminiRealAllowed(first).then(
      (allowed) => changes.current === before && setGeminiAllowed(allowed),
      () => undefined,
    );
    loadProposal(first).then(
      (stored) => changes.current === before && setLiveProposal(stored),
      () => undefined,
    );
    loadReleaseNotices(first).then(
      (notices) => changes.current === before && setReleaseNotices(notices),
      () => undefined,
    );
  }, []);

  // The address names the dispute shown, so that a reload shows it again.
  useEffect(() => {
    if (id !== undefined && location.hash !== `#${id}`) history.replaceState(null, "", `#${id}`);
  }, [id]);

  // While an event is on its way, the events are not offered and another click does nothing; New dispute stays offered.
  const pending = useRef(false);
  const run = async (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    changes.current += 1;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const open = () =>
    run(async () => {
      const made = await create();
      setId(made.id);
      setDispute(made.state);
      setDemoRun(undefined);
      setUploaded([]);
      setDeletionLog([]);
      setScoped(undefined);
      setLiveRun(undefined);
      setGeminiAllowed(false);
      setLiveProposal(undefined);
      setLiveMessage(undefined);
    });

  const take = (step: Step) =>
    run(async () => {
      if (id === undefined) return;
      setDispute(await send(id, step.event, step.by));
    });

  const refreshDashboard = async () => {
    setDashboard(await loadDashboard());
    setRulesVersion(await loadRulesVersion());
    if (id !== undefined) {
      try {
        setScoped(await loadSubmissions(id));
      } catch {
        setScoped(undefined);
      }
    }
    if (id !== undefined) {
      try {
        setRespondentNotices(await loadRespondentNotices(id));
      } catch {
        setRespondentNotices([]);
      }
    }
    if (id !== undefined) {
      try {
        setLiveRun(await loadLiveRun(id));
        setLiveProposal(await loadProposal(id));
        setGeminiAllowed(await loadGeminiRealAllowed(id));
      } catch {
        setLiveRun(undefined);
        setLiveProposal(undefined);
      }
    }
    try {
      setReviewQueue(await loadReviewQueue());
    } catch {
      setReviewQueue([]);
    }
    if (id !== undefined) {
      try {
        setRoster(await loadRoster(id));
      } catch {
        setRoster(undefined);
      }
    }
  };

  const refreshReview = async () => {
    if (id !== undefined) {
      try {
        setDispute(await load(id));
      } catch {
        // The action's own answer already carried the state; a reload failure changes nothing here.
      }
      try {
        setLiveRun(await loadLiveRun(id));
        setLiveProposal(await loadProposal(id));
        setGeminiAllowed(await loadGeminiRealAllowed(id));
      } catch {
        setLiveRun(undefined);
        setLiveProposal(undefined);
      }
    }
    try {
      setReviewQueue(await loadReviewQueue());
    } catch {
      setReviewQueue([]);
    }
  };

  const doSignUp = () =>
    run(async () => {
      const answer = await signUp(accountEmail, accountPassword);
      setAccount(answer.user);
      setAccountMessage("Account created, not verified yet. Open the local dev inbox below, follow its verification link, then sign in.");
    });

  const doLogIn = () =>
    run(async () => {
      const answer = await logIn(accountEmail, accountPassword);
      setAccount(answer.user);
      setSignedIn(answer.user);
      setAccountMessage(answer.user.emailVerified ? "Signed in." : "Signed in, but your email is not verified yet: follow the dev-inbox link, then sign in again.");
      await refreshDashboard();
    });

  const doLogOut = () =>
    run(async () => {
      await logOut();
      setAccount(undefined);
      setSignedIn(undefined);
      setDashboard([]);
      setAccountMessage("Signed out.");
    });

  const showInbox = () =>
    run(async () => {
      setInbox(await loadDevInbox());
    });

  const doVerify = (token: string) =>
    run(async () => {
      const answer = await verifyEmail(token);
      setAccount(answer.user);
      setAccountMessage("Email verified. Sign in to file a dispute.");
      setInbox(await loadDevInbox().catch(() => [] as readonly DevInboxEntry[]));
    });

  const builderTerms: ClauseTerms = {
    mode: builderMode,
    costPenalty: builderCostPenalty,
    claimantPercent: Number(builderFeeAllocation),
    model: builderModel === "Claude" ? { tag: "Pick", provider: "Claude" } : builderModel === "Gemini" ? { tag: "Pick", provider: "Gemini" } : { tag: "DefaultModel" },
    review: builderReview,
    crossCheck: false,
  };
  const modelClause = buildModelClause(clauseVariant, builderTerms);

  const copyModelClause = async () => {
    try {
      await navigator.clipboard.writeText(modelClause);
      setClauseCopied("Copied: paste the clause into your contract. It is marked DRAFT until a lawyer approves the wording (ticket 26).");
    } catch {
      setClauseCopied("Copying was blocked in this browser: select the clause text and copy it yourself. It is marked DRAFT until a lawyer approves the wording (ticket 26).");
    }
  };

  const doFile = () =>
    run(async () => {
      setFilingMessage(undefined);
      const filed = await fileDispute({
        kind: filingKind,
        respondentName,
        respondentEmail: respondentEmail.trim() === "" ? undefined : respondentEmail.trim(),
        claimantName: claimantName.trim() === "" ? undefined : claimantName.trim(),
        claimantCompany: claimantCompany.trim() === "" ? undefined : claimantCompany.trim(),
        respondentCompany: respondentCompany.trim() === "" ? undefined : respondentCompany.trim(),
        relatedEntities:
          relatedEntities.trim() === ""
            ? undefined
            : relatedEntities
                .split(",")
                .map((item) => item.trim())
                .filter((item) => item !== ""),
        claimantInUs: claimantPlace === "US",
        respondentInUs: respondentPlace === "US",
        amount: Number(filingAmount) || 0,
        underClause: filingBasis === "clause",
        mode: filingBasis === "clause" ? filingMode : undefined,
        costPenalty: filingBasis === "clause" ? filingCostPenalty : undefined,
        claimantPercent: filingBasis === "clause" ? Number(filingFeeAllocation) || 0 : undefined,
        model: filingBasis === "clause" ? filingClauseModel : undefined,
        review: filingBasis === "clause" ? filingReview : undefined,
        seat: filingBasis === "clause" ? filingSeat : undefined,
        californiaSafeguards: filingBasis === "clause" && filingSeat === "California" ? filingCaSafeguards : undefined,
        clauseReference: filingBasis === "clause" ? clauseReference : undefined,
        noticeAcknowledged: filingNoticeSeen,
        contract:
          filingBasis === "clause" && contractFile !== undefined
            ? { title: contractFile.name, contentBase64: await fileBase64(contractFile) }
            : undefined,
      });
      setId(filed.id);
      setDispute(filed.state);
      const filedTerms = filed.state.terms;
      const clauseModelLabel =
        filedTerms.model.tag === "DefaultModel" ? "the default model" : `${filedTerms.model.provider} (${modelVersion(filedTerms.model.provider)}) named by the clause`;
      const clauseReviewLabel =
        filedTerms.review === "ReviewAlways" ? "human review always" : filedTerms.review === "ReviewOff" ? "human review off under the clause" : "human review as the Rules require";
      setFilingMessage(
        filingBasis === "clause"
          ? `Filed under the clause in ${filingMode === "ModeD" ? "Mode D (a named human arbitrator adopts and signs the award)" : "Mode B (bound when both parties sign)"}, seat ${filingSeat}${filingSeat === "California" ? " (restricted under SB 574)" : " (the default seat)"}, with the clause's settings applied: ${filedTerms.costPenalty ? "cost penalty on" : "no cost penalty"}, ${clauseModelLabel}, ${clauseReviewLabel}. Fee ${filed.fee === QUOTED ? "quoted (over $5M; the operator sets it before anyone pays)" : `shares fixed at filing — claimant $${claimantShare(filed.fee, filedTerms.claimantPercent)}, respondent $${respondentShare(filed.fee, filedTerms.claimantPercent)} (${filedTerms.claimantPercent}%/${100 - filedTerms.claimantPercent} of the total $${2 * filed.fee})`}${filingMode === "ModeD" ? ", including the fixed arbitrator fee for this tier" : ""} (tier ${filed.tier}), Platform Rules v${filed.rulesVersion} pinned, phase ${filed.phase}.`
          : `Filed as an invitation: nothing proceeds until the respondent records agreement. Fee per party ${filed.fee === QUOTED ? "quoted (over $5M; the operator sets it before anyone pays)" : `$${filed.fee}`} (tier ${filed.tier}), Platform Rules v${filed.rulesVersion} pinned, phase ${filed.phase}.`,
      );
      await refreshDashboard();
      try {
        setScoped(await loadSubmissions(filed.id));
      } catch {
        setScoped(undefined);
      }
    });

  const doSubmitSubmission = () =>
    run(async () => {
      if (id === undefined) return;
      const isLimit = subTier === "Tier3PrivateLimit";
      const view = await submitOneSubmission(id, {
        tier: subTier,
        kind: isLimit ? "private-limit" : subKind,
        title: subTitle.trim() === "" ? undefined : subTitle.trim(),
        text: isLimit || subFile !== undefined ? undefined : subText,
        contentBase64: subFile === undefined ? undefined : await fileBase64(subFile),
        amount: isLimit && subLimit.trim() !== "" ? Number(subLimit) : undefined,
        privilegeWarningSeen: subPrivilegeSeen,
      });
      setScoped(view);
      setSubText("");
      setSubTitle("");
      setSubFile(undefined);
      setSubLimit("");
      setSubPrivilegeSeen(false);
      setSubMessage(
        isLimit
          ? "Private limit stored for code alone. You see only that a limit was given; no amount is shown to you here or to the other side."
          : "Submitted. The other side sees only tier 1 material; your tier 2 submission is shown to you, your own advocate for deal terms, the neutral step and the reviewer only.",
      );
    });

  const doStartLive = () =>
    run(async () => {
      if (id === undefined) return;
      const progress = await startLiveRun(id);
      changes.current += 1;
      setDispute(progress.state);
      setLiveRun(progress.run);
      setLiveMessage("Live run started. Run the next step to build the claimant's merits case from tier 1 only.");
    });

  const doStepLive = () =>
    run(async () => {
      if (id === undefined) return;
      const progress = await stepLiveRun(id);
      changes.current += 1;
      setDispute(progress.state);
      setLiveRun(progress.run);
      setLiveMessage(
        progress.run.stage === "held-for-reviewer"
          ? "Held for a human reviewer: the leak check flagged the candidate, regeneration with tier-2-free inputs still flagged, and nothing was drafted or delivered."
          : progress.run.stage === "awaiting-review"
            ? "Proposal drafted. It is not delivered yet: delivery follows only when the rules allow it, which may mean a human reviewer must approve first."
            : progress.run.stage === "done"
              ? "Live run complete. The proposal below is the same stored content for both parties."
              : "Step complete. Run the next step to continue; the run is kept in this dispute if the page reloads.",
      );
      try {
        setLiveProposal(await loadProposal(id));
      } catch {
        setLiveProposal(undefined);
      }
      await refreshDashboard();
    });

  const doFlagForReview = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await flagForReview(id);
      changes.current += 1;
      setDispute(answer.state);
      setLiveMessage("Flagged by you into human review: no proposal is delivered until a reviewer approves it.");
      await refreshReview();
    });

  const doAskReviewOff = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await askReviewOff(id);
      changes.current += 1;
      setDispute(answer.state);
      setLiveMessage(
        answer.state.reviewOffAsks.includes("Claimant") && answer.state.reviewOffAsks.includes("Respondent")
          ? "Both parties have now asked to turn review off, so this proposal may be delivered without review and labelled accordingly."
          : "Your ask to turn review off is recorded. Review stays on until both parties have asked or the clause turned it off: neither party can do it alone.",
      );
      await refreshReview();
    });

  const doChooseModel = (provider: "Claude" | "Gemini") =>
    run(async () => {
      if (id === undefined) return;
      const answer = await chooseModel(id, provider);
      changes.current += 1;
      setDispute(answer);
      setLiveMessage(
        answer.model === provider && answer.modelAsks.length === 2
          ? `Both parties have now chosen ${provider}, so both advocates and the neutral step will use it (${modelVersion(provider)}), recorded in the audit log with its version.`
          : answer.terms.model.tag === "Pick"
            ? `The clause named ${answer.model} (${modelVersion(answer.model)}), so that model stays in place for both advocates and the neutral step and neither party can return to Claude alone.`
            : provider === "Claude"
              ? `Your choice of Claude, the default, takes effect at once: Claude (${modelVersion("Claude")}) is now in place for both advocates and the neutral step, and either party can choose it alone.`
              : answer.model === provider
                ? `Gemini (${modelVersion("Gemini")}) is the model in place for both advocates and the neutral step.`
                : `Your Gemini ask is recorded. Claude, the default, stays in place until both parties have asked for Gemini or the clause named it: neither party can choose Gemini alone.`,
      );
      setLiveRun(await loadLiveRun(id));
    });

  const doAskCrossCheck = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await askCrossCheck(id);
      changes.current += 1;
      setDispute(answer);
      setLiveMessage(
        `Your cross-check ask is recorded: above $1M a second model — the other provider (${answer.model === "Claude" ? "Gemini" : "Claude"}) — will produce a merits number beside the first model's, symmetrically within itself. If the two differ by more than 10% the proposal escalates to a human reviewer, who sees both numbers; the proposal you receive states only whether the cross-check ran and whether it escalated.`,
      );
      setLiveRun(await loadLiveRun(id));
    });

  const doWithdrawCrossCheck = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await withdrawCrossCheck(id);
      changes.current += 1;
      setDispute(answer);
      setLiveMessage("Your cross-check ask is withdrawn before the first run: only your own ask was removed, and this dispute runs on its first model alone unless the clause turned the cross-check on or the other party's ask remains.");
      setLiveRun(await loadLiveRun(id));
    });

  const doRespondToProposal = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await respondToProposal(id);
      changes.current += 1;
      setDispute(answer);
      setRoundsMessage("Response recorded: the dispute is open again for the next round. Submit any new evidence or arguments, then start the next round; at most 3 rounds run.");
      setLiveRun(await loadLiveRun(id));
    });

  const doAskExtension = () =>
    run(async () => {
      if (id === undefined) return;
      const until = Number(extensionUntil);
      if (!Number.isSafeInteger(until) || until < 0) throw new Error("Name the whole-number day the deadline should move to; nothing was recorded.");
      if (dispute !== undefined && dispute.deadline >= 0 && until <= dispute.deadline)
        throw new Error(`The new deadline must be after the current deadline (day ${dispute.deadline}); nothing was recorded.`);
      const answer = await askExtension(id, until);
      changes.current += 1;
      setDispute(answer);
      setRoundsMessage(
        answer.deadline === until
          ? `Both parties have asked for day ${until}: the deadline is extended to day ${until} and the extension is in the audit log.`
          : `Your ask to extend to day ${until} is recorded. The deadline moves only when both parties ask for the same day.`,
      );
    });

  const doGiveFailureNotice = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await giveFailureNotice(id);
      changes.current += 1;
      setConfirmingFailure(false);
      setDispute(answer);
      setRoundsMessage("Your written notice that the step has failed is recorded and releases the dispute: each party is free to go to arbitration or court.");
      setReleaseNotices(await loadReleaseNotices(id));
    });

  const doLoadSealedRecord = () =>
    run(async () => {
      if (id === undefined) return;
      setSealedView(await loadSealedRecord(id));
    });

  const doBuildAnchor = (chain: "Ethereum" | "Solana") =>
    run(async () => {
      if (id === undefined) return;
      setAnchorChain(chain);
      const built = await buildChainAnchor(id, chain, chain === "Ethereum" ? ethereumWalletAddress.trim() : solanaWalletAddress.trim() || undefined);
      setAnchorBuildText(
        `${chain} anchor built for your own wallet (sign and pay there; the platform holds no wallet and pays no fees), via ${built.walletRoutes.join(" or ")}:\n${JSON.stringify(built.tx)}\n${built.suggestion}`,
      );
      setSealedMessage(`The ${chain} anchor transaction is built above. Sign it in your own wallet, then record its transaction id below; nothing is recorded until the platform's own read-only query shows it finalized carrying exactly the seal hash.`);
    });

  const doInjectedEthereumAnchor = () =>
    run(async () => {
      if (id === undefined) return;
      setAnchorChain("Ethereum");
      const provider = (window as Window & { ethereum?: EthereumInjectedProvider }).ethereum;
      if (provider === undefined) {
        throw new Error(
          "No injected Ethereum wallet was found in this browser. A WalletConnect wallet used inside its own browser appears here as the injected provider; WalletConnect pairing from this page needs the WalletConnect SDK bundled with a configured project id, which is an owner setup step (see the ticket's Blocked on owner). Sign the built transaction in your own wallet app and paste its transaction id below. Nothing was sent.",
        );
      }
      const wallet = new BrowserInjectedWallet(provider);
      const from = await wallet.connect();
      if (from === undefined) throw new Error("The injected wallet gave no account, so no anchor was sent.");
      setEthereumWalletAddress(from);
      const built = await buildChainAnchor(id, "Ethereum", from);
      const data = (built.tx as { data?: unknown } | null)?.data;
      if (typeof data !== "string" || !data.startsWith("0x")) throw new Error("The server answered with no built Ethereum anchor data, so nothing was sent to the wallet.");
      const txId = await wallet.send({ chain: "Ethereum", from, to: from, value: "0x0", data });
      if (txId === undefined) throw new Error("Your wallet did not send the anchor transaction, so nothing was recorded.");
      setAnchorTxId(txId);
      setSealedView(await recordChainAnchor(id, "Ethereum", txId, from));
      setSealedMessage(`Your injected wallet's Ethereum anchor ${txId} is recorded for this party: the platform's own read-only query showed it finalized, sent by ${from}, carrying exactly the seal hash. You paid its fee in your own wallet; the platform paid nothing.`);
    });

  const doWalletStandardSolanaAnchor = () =>
    run(async () => {
      if (id === undefined) return;
      setAnchorChain("Solana");
      const discovered = discoverWalletStandardWallets()[0];
      if (discovered === undefined) {
        throw new Error("No wallet-standard Solana wallet was discovered in this browser (in the Expo app the same signing surface is Mobile Wallet Adapter). Sign the built Memo instruction in your own wallet and paste its signature below. Nothing was sent.");
      }
      const wallet = new WalletStandardSolanaWallet(discovered);
      const connectedAddress = await wallet.connect();
      if (connectedAddress !== undefined) setSolanaWalletAddress(connectedAddress);
      const built = await buildChainAnchor(id, "Solana", connectedAddress);
      const builtTx = built.tx as Partial<SolanaMemoInstruction> | null;
      if (builtTx === null || typeof builtTx.dataText !== "string" || typeof builtTx.dataBase64 !== "string" || typeof builtTx.programId !== "string") {
        throw new Error("The server answered with no built Solana anchor instruction, so nothing was sent to the wallet.");
      }
      const txId = await wallet.send({ chain: "Solana", programId: builtTx.programId, accounts: [], dataBase64: builtTx.dataBase64, dataText: builtTx.dataText });
      if (txId === undefined) throw new Error("Your Solana wallet did not send the anchor transaction, so nothing was recorded.");
      const signer = wallet.address ?? "";
      if (signer !== "") setSolanaWalletAddress(signer);
      setAnchorTxId(txId);
      setSealedView(await recordChainAnchor(id, "Solana", txId, signer === "" ? undefined : signer));
      setSealedMessage(`Your wallet-standard Solana anchor ${txId} is recorded for this party: the platform's own read-only query showed it finalized, sent by ${signer}, carrying exactly the seal hash as its Memo data. You paid its fee in your own wallet; the platform paid nothing.`);
    });

  const doFakeWalletAnchor = (chain: "Ethereum" | "Solana") =>
    run(async () => {
      if (id === undefined) return;
      setAnchorChain(chain);
      const txId = await fakeWalletAnchor(id, chain, chain === "Ethereum" ? ethereumWalletAddress.trim() : undefined);
      setAnchorTxId(txId);
      setSealedView(await recordChainAnchor(id, chain, txId, chain === "Ethereum" ? ethereumWalletAddress.trim() || undefined : solanaWalletAddress.trim() || undefined));
      setSealedMessage(
        `Dev fake wallet only: no real transaction was signed or sent. The fake ${chain} transaction ${txId} stands finalized in this local build and is recorded as this party's anchor. Anchoring is optional and blocks nothing.`,
      );
    });

  const doRecordAnchorTx = () =>
    run(async () => {
      if (id === undefined) return;
      const txId = anchorTxId.trim();
      if (txId === "") throw new Error("Paste the transaction id from your own wallet first; nothing was recorded.");
      setSealedView(
        await recordChainAnchor(
          id,
          anchorChain,
          txId,
          (anchorChain === "Ethereum" ? ethereumWalletAddress.trim() : solanaWalletAddress.trim()) || undefined,
        ),
      );
      setSealedMessage(`This party's ${anchorChain} anchor is recorded: the platform's own read-only query showed it finalized carrying exactly the seal hash.`);
    });

  const doAskToUnseal = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await askToUnseal(id);
      setSealedView(answer.sealed);
      if (answer.releasedProposalBytes !== undefined) setReleasedProposalBytes(answer.releasedProposalBytes);
      setSealedMessage(
        answer.releasedProposalBytes !== undefined
          ? "Both parties have now asked, so the sealed record is released below. It was released only after its timestamp tokens and every recorded anchor were re-verified."
          : "Your ask to release the sealed record is recorded. It is released only when both parties have asked, or on a tribunal's order after the merits are decided.",
      );
    });

  const doSignProposal = () =>
    run(async () => {
      if (id === undefined) return;
      if (!authorityConfirmed) throw new Error("Tick the authority statement first; nothing was signed.");
      const answer = await signProposal(id);
      changes.current += 1;
      setDispute(answer.state);
      setAuthorityConfirmed(false);
      if (answer.state.phase === "Settled") {
        setSettlementAgreement(answer.agreement ?? (await loadSettlementAgreement(id)));
        setSignMessage(
          `You signed version ${answer.signature.version}, stating your authority. Both parties have now signed the same version, so the dispute settled on day ${answer.state.closedOn} and the signed agreement is below for either party to download.`,
        );
      } else {
        setSignMessage(
          `Your signature on version ${answer.signature.version} is recorded, with your authority statement stored. It binds only when the other party signs the same version; a new version cancels it.`,
        );
      }
    });

  const doLoadAgreement = () =>
    run(async () => {
      if (id === undefined) return;
      setSettlementAgreement(await loadSettlementAgreement(id));
    });

  const downloadAgreement = () => {
    if (settlementAgreement === undefined || id === undefined) return;
    const url = URL.createObjectURL(new Blob([settlementAgreement.text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `settlement-agreement-${id}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const doLoadReview = () =>
    run(async () => {
      setReviewQueue(await loadReviewQueue());
      if (id !== undefined) {
        const detail = await loadReviewDetail(id);
        setReviewDetail(detail);
        setReviewEditDealTerms("");
        setReviewEditReasoning("");
      }
    });

  const doApproveReview = () =>
    run(async () => {
      if (id === undefined) return;
      const edit = {
        ...(reviewEditDealTerms.trim() !== "" ? { editedDealTerms: reviewEditDealTerms } : {}),
        ...(reviewEditReasoning.trim() !== "" ? { editedReasoning: reviewEditReasoning } : {}),
      };
      const answer = await approveReview(id, edit);
      changes.current += 1;
      setDispute(answer.state);
      setReviewMessage(
        edit.editedDealTerms !== undefined || edit.editedReasoning !== undefined
          ? "Approved with your edits, recorded beside the AI original in the audit record. The edited version is the one delivered, labelled reviewed by you."
          : "Approved without edits. The run's next delivery step now delivers it, labelled reviewed by you.",
      );
      setReviewDetail(await loadReviewDetail(id));
      await refreshReview();
    });

  const doSendBackReview = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await sendBackReview(id);
      changes.current += 1;
      setDispute(answer.state);
      setReviewMessage("Sent back: the proposal was not delivered and the dispute has returned to the run, where the next draft is a new version.");
      setReviewDetail(await loadReviewDetail(id));
      await refreshReview();
    });

  const doAwardStep = (step: (id: string) => Promise<{ state: Dispute; award: AwardView | null }>, message: string) =>
    run(async () => {
      if (id === undefined) return;
      const answer = await step(id);
      changes.current += 1;
      setDispute(answer.state);
      if (answer.award !== null) setAwardView(answer.award);
      setAwardMessage(message);
      setReviewDetail(await loadReviewDetail(id).catch(() => undefined));
      await refreshReview();
    });

  const doDiscloseOutsideMaterial = () =>
    doAwardStep(discloseOutsideMaterial, "Disclosed: AI-generated material from outside the record is now disclosed to the parties in the audit log, before you rely on it.");

  const doConfirmPersonalDecision = () =>
    doAwardStep(confirmPersonalDecision, "Confirmed: you have confirmed you decide personally, recorded for this California award (SB 574).");

  const doDecideVerification = () =>
    doAwardStep(decideVerification, "Recorded: your verification decision stands in the audit log, so the award no longer waits on the company checks.");

  const doRunMyCompanyCheck = () =>
    run(async () => {
      if (id === undefined) return;
      const party = myRole === "respondent" ? "Respondent" : "Claimant";
      const answer = await runCompanyCheck(id, party, companyLegalName.trim() === "" ? undefined : companyLegalName);
      changes.current += 1;
      setDispute(answer.state);
      setSignMessage(
        answer.verification.passed
          ? "Your company passed the registry check, recorded in the audit log. You can sign this version now."
          : `Your company check did not pass, and the result is recorded in the audit log. ${answer.verification.fixMessage}`,
      );
    });

  const doRunBothCompanyChecks = () =>
    run(async () => {
      if (id === undefined) return;
      const claimant = await runCompanyCheck(id, "Claimant");
      const respondent = await runCompanyCheck(id, "Respondent");
      changes.current += 1;
      setDispute(respondent.state);
      const describe = (label: string, passed: boolean, fixMessage: string) => (passed ? `${label} passed.` : `${label} did not pass: ${fixMessage}`);
      setAwardMessage(
        `Company checks recorded in the audit log. ${describe("The claimant's company", claimant.verification.passed, claimant.verification.fixMessage)} ${describe("The respondent's company", respondent.verification.passed, respondent.verification.fixMessage)}${claimant.verification.passed && respondent.verification.passed ? " The award no longer waits on verification." : " The award waits until both pass or you record your verification decision."}`,
      );
      setReviewDetail(await loadReviewDetail(id).catch(() => undefined));
      await refreshReview();
    });

  const doAdoptAward = () =>
    doAwardStep(
      adoptAward,
      "Adopted and signed: the AI-drafted award is now your own reasoned award, signed by you as the named arbitrator. Both parties can read the same award.",
    );

  const doLoadAward = () =>
    run(async () => {
      if (id === undefined) return;
      setAwardView(await loadAward(id));
    });

  const doLoadAwardDisclosure = () =>
    run(async () => {
      if (id === undefined) return;
      setAwardDisclosure(await loadAwardDisclosure(id));
    });

  const applyRosterAnswer = (answer: { roster?: RosterView; state?: Dispute }, message: string) => {
    if (answer.roster !== undefined) setRoster(answer.roster);
    if (answer.state !== undefined) {
      changes.current += 1;
      setDispute(answer.state);
    }
    setRosterMessage(message);
  };

  const doViewDisclosures = (neutral: number) =>
    run(async () => {
      if (id === undefined) return;
      applyRosterAnswer(
        await viewDisclosures(id, neutral),
        "Disclosures shown to you and recorded. A neutral can be assigned only once both parties have each viewed their disclosures.",
      );
    });

  const doChooseNeutral = (neutral: number) =>
    run(async () => {
      if (id === undefined) return;
      const answer = await chooseNeutral(id, neutral);
      applyRosterAnswer(
        answer,
        answer.roster?.assigned !== null && answer.roster?.assigned !== undefined
          ? `Assigned: ${answer.roster.assigned.name} (${answer.roster.assigned.how}). Exactly one neutral is assigned and it never changes.`
          : "Your choice is recorded. Assignment by joint choice needs the other party to choose the same eligible neutral.",
      );
    });

  const doStrikeNeutral = (neutral: number) =>
    run(async () => {
      if (id === undefined) return;
      applyRosterAnswer(await strikeNeutral(id, neutral), "Struck and recorded: a struck neutral is never assigned. Finish striking when you are done; assignment after strikes needs both parties to finish.");
    });

  const doFinishStrikes = () =>
    run(async () => {
      if (id === undefined) return;
      applyRosterAnswer(await finishStrikes(id), "Your strikes are finished and recorded. The platform assigns only once both parties have finished striking.");
    });

  const doCheckRosterProfile = (neutral: number) =>
    run(async () => {
      if (id === undefined) return;
      applyRosterAnswer(await checkRosterProfile(id, neutral), "Profile checked by the operator (local dev step) and recorded for this dispute.");
      try {
        setRoster(await loadRoster(id));
      } catch {
        setRoster(undefined);
      }
    });

  const doRunConflictCheck = (neutral: number) =>
    run(async () => {
      if (id === undefined) return;
      applyRosterAnswer(await runRosterConflictCheck(id, neutral), "Conflict check run against both parties' filing names and related entities; pass or fail is logged for this dispute.");
      try {
        setRoster(await loadRoster(id));
      } catch {
        setRoster(undefined);
      }
    });

  const doAssignRosterByPlatform = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await assignRosterByPlatform(id);
      applyRosterAnswer(
        answer,
        answer.roster?.assigned
          ? `Platform assigned ${answer.roster.assigned.name}. Exactly one neutral is assigned and it never changes.`
          : "No eligible neutral could be assigned by the platform yet; nothing was assigned.",
      );
    });

  const doAssignRosterAfterStrikes = () =>
    run(async () => {
      if (id === undefined) return;
      const answer = await assignRosterAfterStrikes(id);
      applyRosterAnswer(
        answer,
        answer.roster?.assigned
          ? `Assigned after strikes: ${answer.roster.assigned.name}. Exactly one neutral is assigned and it never changes.`
          : "Assignment after strikes needs both parties to finish striking and an eligible neutral neither struck; nothing was assigned.",
      );
    });

  const doStartPayment = () =>
    run(async () => {
      if (id === undefined) return;
      const checkout = await startPaymentCheckout(id);
      if (checkout.amountCents <= 0) {
        if (checkout.state !== undefined) setDispute(checkout.state);
        setPaymentCheckout(undefined);
        setPaymentMessage(
          "Your share is $0 under the clause allocation, so no checkout was started and nothing was charged; the $0 share is recorded as settled. No AI run starts on this dispute until a positive amount has actually been paid by a party whose share is positive.",
        );
        return;
      }
      setPaymentCheckout(checkout);
      setPaymentMessage(
        `Checkout started for your share: $${checkout.amountCents / 100} (${checkout.currency}). Confirm the test payment at the local fake checkout to record it; no real charge is made anywhere.`,
      );
    });

  const doConfirmPayment = () =>
    run(async () => {
      if (id === undefined || paymentCheckout === undefined) return;
      const answer = await confirmFakePayment(id, paymentCheckout.intentId);
      changes.current += 1;
      setDispute(answer.state);
      setPaymentMessage(
        answer.duplicate
          ? "That payment was already recorded once; a second payment is refused and nothing more was charged."
          : "Your share is paid and recorded in the audit log. Nothing runs until every share the rules require is paid.",
      );
      await refreshDashboard();
    });

  const doServe = () =>
    run(async () => {
      if (id === undefined) return;
      const served = await serveRespondentNotice(id);
      changes.current += 1;
      setDispute(served.state);
      setRespondentNotices([served.notice]);
      setServeMessage(
        `Served on the respondent by ${served.notice.method} through the local dev inbox (no email was sent anywhere): ${served.notice.deliveryEvidence}. Proof of service is in the audit log below before the joining deadline starts: join by day ${served.state.joinBy}. The notice links Platform Rules v${served.notice.rulesVersion}, pinned at filing.`,
      );
      await refreshDashboard();
    });

  const doRespondentStep = (action: "acknowledge" | "join" | "agree") =>
    run(async () => {
      if (id === undefined) return;
      const state = await respondentStep(id, action);
      changes.current += 1;
      setDispute(state);
      setRespondentMessage(
        action === "agree"
          ? "You have agreed to the process. Nothing proceeded before your agreement; the claimant's share is payable now, then yours, before you join."
          : action === "acknowledge"
            ? `Notice acknowledged: ${NOTICE_TEXT} Now pay your share, then join.`
            : "Joined. The dispute is open to both parties.",
      );
      await refreshDashboard();
    });

  const doShowNotice = () =>
    run(async () => {
      if (id === undefined) return;
      setRespondentNotices(await loadRespondentNotices(id));
    });

  // The advocates and the neutral step run as separate requests, one after another, so the page stays free to
  // show each answer as it arrives instead of waiting on one long run. Each step's answer replaces the last.
  const continueDemo = async (forId: string, first: DemoRun) => {
    let currentRun = first;
    setDemoRun(currentRun);
    while (currentRun.stage !== "done") {
      const progress = await stepDemo(forId);
      changes.current += 1;
      currentRun = progress.run;
      setDispute(progress.state);
      setDemoRun(currentRun);
    }
  };

  const openDemoCase = (demo: DemoCase) =>
    run(async () => {
      let targetId = id;
      let targetState = dispute;
      if (targetId === undefined || targetState === undefined || targetState.phase !== "Draft" || demoRun !== undefined) {
        const made = await create();
        targetId = made.id;
        targetState = made.state;
        setId(made.id);
        setDispute(made.state);
        setDemoRun(undefined);
      }
      const started = await startDemo(targetId, demo.id);
      changes.current += 1;
      setDispute(started.state);
      await continueDemo(targetId, started.run);
    });

  const resumeDemo = () =>
    run(async () => {
      if (id === undefined || demoRun === undefined) return;
      await continueDemo(id, demoRun);
    });

  const uploadOwn = () =>
    run(async () => {
      let targetId = id;
      let targetState = dispute;
      if (targetId === undefined || targetState === undefined || targetState.phase !== "Draft" || demoRun !== undefined) {
        const made = await create();
        targetId = made.id;
        targetState = made.state;
        setId(made.id);
        setDispute(made.state);
        setDemoRun(undefined);
      }
      const documents = [];
      for (const file of files) documents.push({ title: file.name, contentBase64: await fileBase64(file) });
      const reply = await uploadDemoDocuments(targetId, uploader, {
        amount: Number(amountText) || 0,
        language,
        noticeAcknowledged: noticeSeen,
        privilegeWarningSeen: privilegeSeen,
        documents,
      });
      setUploaded(reply.documents);
      setDeletionLog(reply.deletionLog);
      setUploadStatus({ uploads: reply.uploads, notice: reply.notice, privilegeWarning: reply.privilegeWarning });
      const started = await startUploadDemo(targetId);
      changes.current += 1;
      setDispute(started.state);
      await continueDemo(targetId, started.run);
    });

  const shownDemo = demoRun === undefined ? undefined : demoCase(demoRun.demoId);
  const isUploadRun = demoRun?.demoId === "upload";
  const shownTitle = shownDemo?.title ?? "Your demo upload (demo)";
  const shownClaimant = shownDemo?.claimant ?? "You (the uploading party, demo)";
  const shownRespondent = shownDemo?.respondent ?? "The other side (demo)";
  const shownEvidence = isUploadRun
    ? uploaded.map((doc) => ({
        id: doc.id,
        owner: doc.owner,
        tier: doc.tier,
        title: doc.title,
        text:
          doc.extraction === "extracted"
            ? doc.translation === undefined
              ? doc.extractedText
              : `${doc.extractedText} [AI translation: ${doc.translation}]`
            : "(text could not be extracted from this scanned or unreadable document)",
      }))
    : (shownDemo?.evidence ?? []);
  const uploadsOn = uploadStatus?.uploads.uploadsOn ?? false;
  const uploadSwitchText =
    uploadStatus === undefined
      ? "Uploads: checking whether uploads are on\u2026"
      : uploadsOn
        ? `Uploads are on for ${uploadStatus.uploads.provider} (data terms confirmed: yes; US-only processing: yes).`
        : `Uploads are off for ${uploadStatus.uploads.provider} (data terms confirmed: ${uploadStatus.uploads.termsConfirmed ? "yes" : "no"}; US-only processing: ${uploadStatus.uploads.usOnly ? "yes" : "no"}). Uploads are refused and nothing is stored until the operator switches them on.`;
  const isFiledReal = id !== undefined && dashboard.some((entry) => entry.id === id);
  const myRole = dashboard.find((entry) => entry.id === id)?.role;
  const gatedForFiled = ["pay", "acknowledge", "join", "recordService", "serve", "deliver", "startRun", "draft", "sign", "giveFailureNotice"];
  const shownSteps = (dispute?.demo === true ? steps.filter((step) => !step.label.startsWith("Sign as")) : steps).filter(
    (step) => !isFiledReal || !gatedForFiled.includes(step.event.type),
  );
  const latestNotice = respondentNotices[respondentNotices.length - 1];
  const claimantChecks = demoRun?.citationLog.filter((check) => check.source === "claimant") ?? [];
  const respondentChecks = demoRun?.citationLog.filter((check) => check.source === "respondent") ?? [];
  const neutralChecks = demoRun?.citationLog.filter((check) => check.source === "neutral") ?? [];
  const failures = demoRun === undefined ? [] : failedChecks(demoRun.citationLog);
  const humanStepToken = typeof window !== "undefined" ? window.location.pathname.match(/^\/human-steps\/([^/]+)/)?.[1] : undefined;
  const humanStepParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const humanStepKind = typeof humanStepPreview?.kind === "string" ? humanStepPreview.kind : (humanStepParams.get("kind") ?? "");
  const humanStepFiling =
    humanStepPreview?.filing !== null && typeof humanStepPreview?.filing === "object" ? (humanStepPreview.filing as Record<string, unknown>) : undefined;
  const humanStepText = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : typeof value === "number" ? String(value) : undefined);
  const humanStepActionLabel =
    humanStepKind === "acknowledge-notice"
      ? humanStepPreview?.pending === true
        ? "Acknowledge the notice and file this dispute"
        : "Acknowledge the notice"
      : humanStepKind === "file-dispute"
        ? "Acknowledge the notice and file this dispute"
        : humanStepKind === "pay-fee"
          ? "Continue to payment in the web app"
          : humanStepKind === "agree-process"
            ? "Agree to the process"
            : humanStepKind === "set-private-limit"
              ? "Continue in the web app to set your private limit"
              : humanStepKind === "sign"
                ? "Sign the delivered proposal"
                : humanStepKind === "adopt-award" || humanStepKind === "consent-mode-d"
                  ? "Adopt the Mode D award"
                  : "Continue in the web app";
  const refreshTokens = async (): Promise<void> => {
    try {
      setApiTokens(await loadApiTokens());
    } catch (loadError) {
      setTokenMessage(loadError instanceof Error ? loadError.message : "Your tokens could not be loaded.");
    }
  };
  useEffect(() => {
    if (signedIn?.emailVerified) void refreshTokens();
  }, [signedIn?.id, signedIn?.emailVerified]);
  useEffect(() => {
    if (humanStepToken === undefined || humanStepToken === "demo" || signedIn?.emailVerified !== true) return;
    void loadHumanStep(humanStepToken)
      .then(setHumanStepPreview)
      .catch(() => undefined);
  }, [humanStepToken, signedIn?.id, signedIn?.emailVerified]);
  const doCreateToken = async (): Promise<void> => {
    setBusy(true);
    try {
      const created = await createWebApiToken({
        name: tokenName,
        access: tokenAccess,
        scope: tokenScope,
        disputeIds: tokenScope === "chosen" ? tokenDisputes.split(",").map((item) => item.trim()).filter((item) => item !== "") : undefined,
      });
      setTokenSecretOnce(created.token);
      setTokenMessage("Token created. Copy it now: it is shown only once and stored only as a hash.");
      await refreshTokens();
    } catch (createError) {
      setTokenMessage(createError instanceof Error ? createError.message : "The token could not be created.");
    } finally {
      setBusy(false);
    }
  };
  const doRevokeToken = async (tokenId: string): Promise<void> => {
    setBusy(true);
    try {
      await revokeWebApiToken(tokenId);
      setTokenMessage("Token revoked.");
      await refreshTokens();
    } catch (revokeError) {
      setTokenMessage(revokeError instanceof Error ? revokeError.message : "The token could not be revoked.");
    } finally {
      setBusy(false);
    }
  };
  const doApproveMcp = async (): Promise<void> => {
    if (mcpAuthorizeParams === undefined) return;
    setBusy(true);
    try {
      const redirectUrl = await approveMcpAssistant({
        clientId: mcpAuthorizeParams.get("client_id") ?? "",
        redirectUri: mcpAuthorizeParams.get("redirect_uri") ?? "",
        state: mcpAuthorizeParams.get("state") ?? undefined,
        codeChallenge: mcpAuthorizeParams.get("code_challenge") ?? "",
        scope: mcpAuthorizeParams.get("scope") ?? undefined,
        access: mcpAccess,
        tokenScope: mcpScopeMode,
        disputeIds: mcpScopeMode === "chosen" ? mcpDisputes.split(",").map((item) => item.trim()).filter((item) => item !== "") : undefined,
      });
      window.location.assign(redirectUrl);
    } catch (approveError) {
      setMcpMessage(approveError instanceof Error ? approveError.message : "The assistant could not be approved. Nothing was approved.");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const clientId = mcpAuthorizeParams?.get("client_id");
    if (clientId === undefined || clientId === null || clientId === "" || signedIn?.emailVerified !== true) return;
    void loadMcpClientInfo(clientId)
      .then(setMcpClientInfo)
      .catch(() => undefined);
  }, [mcpAuthorizeParams?.get("client_id"), signedIn?.id, signedIn?.emailVerified]);
  const doDenyMcp = async (): Promise<void> => {
    if (mcpAuthorizeParams === undefined) return;
    setBusy(true);
    try {
      const redirectUrl = await denyMcpAssistant({
        clientId: mcpAuthorizeParams.get("client_id") ?? "",
        redirectUri: mcpAuthorizeParams.get("redirect_uri") ?? "",
        state: mcpAuthorizeParams.get("state") ?? undefined,
      });
      window.location.assign(redirectUrl);
    } catch (denyError) {
      setMcpMessage(denyError instanceof Error ? denyError.message : "The denial could not be sent safely. Nothing was approved or sent.");
    } finally {
      setBusy(false);
    }
  };
  const doHumanStep = async (): Promise<void> => {
    if (humanStepToken === undefined) return;
    setBusy(true);
    try {
      const result = await completeHumanStep(humanStepToken, humanStepKind === "sign" ? { authority: humanStepAuthority } : undefined);
      const message = typeof result.message === "string" ? result.message : result.completed === true ? "Done: the step is recorded. Open the dispute from your dashboard to continue." : "Nothing was recorded through this link. Open the dispute from your dashboard to take this step there.";
      setHumanStepMessage(message);
    } catch (stepError) {
      setHumanStepMessage(stepError instanceof Error ? stepError.message : "This human step could not be completed. Nothing was recorded through this link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Judicalink Settle</h1>
        <button type="button" className="rounded border px-3 py-1" onClick={() => void open()}>
          New dispute
        </button>
      </header>
      {error !== undefined && <p role="alert">{error}</p>}
      {humanStepToken !== undefined && humanStepToken !== "demo" && (
        <section aria-label="Human step" className="rounded border p-4" data-testid="human-step">
          <h2 className="font-semibold">A step only you can take</h2>
          <p>
            Your software asked for a person for this step. The link alone grants nothing: sign in below as yourself, then act here in the web
            app. Signing in as anyone else is refused.
          </p>
          <p data-testid="human-step-notice" className="mt-2">
            {NOTICE_TEXT}
          </p>
          {humanStepFiling !== undefined && (
            <div data-testid="human-step-filing" className="mt-2">
              <p>The filing your software made in your name:</p>
              <ul className="list-inside list-disc">
                {humanStepText(humanStepFiling.respondentName) !== undefined && <li>Respondent: {humanStepText(humanStepFiling.respondentName)}</li>}
                {humanStepText(humanStepFiling.amount) !== undefined && <li>Amount in dispute: ${humanStepText(humanStepFiling.amount)}</li>}
                {humanStepText(humanStepFiling.contractTitle) !== undefined && <li>Contract: {humanStepText(humanStepFiling.contractTitle)}</li>}
                {humanStepText(humanStepFiling.clauseReference) !== undefined && <li>Clause: {humanStepText(humanStepFiling.clauseReference)}</li>}
                {humanStepFiling.underClause === true && <li>Filed under the clause in that contract.</li>}
              </ul>
            </div>
          )}
          {humanStepKind === "sign" && (
            <p className="mt-2" data-testid="human-step-proposal">
              The proposal to sign is the delivered version{humanStepText(humanStepPreview?.proposalVersion) !== undefined ? ` ${humanStepText(humanStepPreview?.proposalVersion)}` : ""} of this dispute
              {humanStepText(humanStepPreview?.proposalMerits) !== undefined ? `, for $${humanStepText(humanStepPreview?.proposalMerits)}` : ""}.
            </p>
          )}
          {humanStepKind === "sign" && (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={humanStepAuthority} onChange={(event) => setHumanStepAuthority(event.target.checked)} />
              <span>{AUTHORITY_STATEMENT}</span>
            </label>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doHumanStep()}>
              {humanStepActionLabel}
            </button>
          </div>
          <p className="mt-2">Opening or reading this link records nothing and does not use it up. Only the button above can take this step, and its answer says exactly what it did.</p>
          {humanStepMessage !== undefined && (
            <p role="status" className="mt-2">
              {humanStepMessage}
            </p>
          )}
        </section>
      )}
      {mcpAuthorizeParams !== undefined && (
        <section aria-label="Approve an AI assistant" className="rounded border p-4" data-testid="mcp-approve">
          <h2 className="font-semibold">Approve an AI assistant</h2>
          <p className="mt-2">
            An assistant sign-in asked to act for you. Client:{" "}
            <code>{mcpClientInfo?.clientName ?? mcpAuthorizeParams.get("client_id") ?? ""}</code>
            {mcpClientInfo !== undefined && mcpClientInfo.redirectUris.length > 0 ? (
              <>
                , sending its answer to <code>{mcpClientInfo.redirectUris.join(", ")}</code>
              </>
            ) : (
              ""
            )}
            . Requested scope:{" "}
            <code>{mcpAuthorizeParams.get("scope") ?? "disputes:read"}</code>. Approving issues the same scoped token as your personal access tokens below —
            read-only or read-write over all your disputes or the disputes you choose — and you revoke it there, in the same list. Signing, consenting,
            setting private limits and paying still need you here; no assistant tool can do them.
          </p>
          {signedIn?.emailVerified ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label htmlFor="mcp-access">
                Access
                <select id="mcp-access" className="ml-2 rounded border px-2 py-1" value={mcpAccess} onChange={(event) => setMcpAccess(event.target.value === "read-only" ? "read-only" : "read-write")}>
                  <option value="read-only">Read-only</option>
                  <option value="read-write">Read-write</option>
                </select>
              </label>
              <label htmlFor="mcp-scope">
                Disputes
                <select id="mcp-scope" className="ml-2 rounded border px-2 py-1" value={mcpScopeMode} onChange={(event) => setMcpScopeMode(event.target.value === "chosen" ? "chosen" : "all")}>
                  <option value="all">All my disputes</option>
                  <option value="chosen">Chosen disputes</option>
                </select>
              </label>
              {mcpScopeMode === "chosen" && (
                <label htmlFor="mcp-disputes">
                  Dispute ids (comma separated)
                  <input id="mcp-disputes" className="ml-2 rounded border px-2 py-1" value={mcpDisputes} onChange={(event) => setMcpDisputes(event.target.value)} />
                </label>
              )}
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doApproveMcp()}>
                Approve assistant
              </button>
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doDenyMcp()}>
                Deny
              </button>
            </div>
          ) : (
            <p className="mt-2">Sign in below with a verified email first; only then can you approve — nobody else&apos;s approval counts.</p>
          )}
          {mcpMessage !== undefined && (
            <p role="status" className="mt-2">
              {mcpMessage}
            </p>
          )}
        </section>
      )}
      <section aria-label="Model clause builder" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Model clause builder</h2>
        <p>
          Tick the options and copy the resulting clause into your contract, so that Judicalink Settle — administered by Judicalink under the
          Judicalink Platform Rules — is the first step in a dispute. {DRAFT_MARKER} No sign-up is needed to use this builder.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label htmlFor="clause-variant">
            Clause for
            <select id="clause-variant" className="ml-2 rounded border px-2 py-1" value={clauseVariant} onChange={(e) => setClauseVariant(e.target.value === "MsaSaasServices" ? "MsaSaasServices" : "TermSheetSafe")}>
              <option value="TermSheetSafe">A term sheet or SAFE</option>
              <option value="MsaSaasServices">An MSA, SaaS or services agreement</option>
            </select>
          </label>
          <label htmlFor="clause-mode">
            Mode
            <select id="clause-mode" className="ml-2 rounded border px-2 py-1" value={builderMode} onChange={(e) => setBuilderMode(e.target.value === "ModeD" ? "ModeD" : "ModeB")}>
              <option value="ModeB">Mode B: a proposal, binding when both parties sign</option>
              <option value="ModeD">Mode D: an award adopted and signed by a human arbitrator</option>
            </select>
          </label>
          <label className="flex items-start gap-2" htmlFor="clause-cost-penalty">
            <input id="clause-cost-penalty" type="checkbox" data-testid="clause-cost-penalty" className="mt-1" checked={builderCostPenalty} onChange={(e) => setBuilderCostPenalty(e.target.checked)} />
            <span>Cost penalty on</span>
          </label>
          <label htmlFor="clause-fee-allocation">
            Who pays the fee
            <select id="clause-fee-allocation" className="ml-2 rounded border px-2 py-1" value={builderFeeAllocation} onChange={(e) => setBuilderFeeAllocation(e.target.value)}>
              <option value="50">Split 50/50</option>
              <option value="100">The claimant pays all of it</option>
              <option value="0">The respondent pays all of it</option>
            </select>
          </label>
          <label htmlFor="clause-model">
            Model (optional)
            <select id="clause-model" className="ml-2 rounded border px-2 py-1" value={builderModel} onChange={(e) => setBuilderModel(e.target.value === "Claude" || e.target.value === "Gemini" ? e.target.value : "DefaultModel")}>
              <option value="DefaultModel">No model named (the default applies)</option>
              <option value="Claude">Claude</option>
              <option value="Gemini">Gemini</option>
            </select>
          </label>
          <label htmlFor="clause-review">
            Human review (optional)
            <select id="clause-review" className="ml-2 rounded border px-2 py-1" value={builderReview} onChange={(e) => setBuilderReview(e.target.value === "ReviewAlways" || e.target.value === "ReviewOff" ? e.target.value : "ReviewAsRequired")}>
              <option value="ReviewAsRequired">As the Platform Rules require</option>
              <option value="ReviewAlways">Always required</option>
              <option value="ReviewOff">Off under this clause</option>
            </select>
          </label>
        </div>
        <label htmlFor="model-clause-text">
          Your clause
          <textarea id="model-clause-text" data-testid="model-clause-text" readOnly rows={16} className="mt-1 block w-full rounded border px-2 py-1 whitespace-pre-wrap" value={modelClause} />
        </label>
        <div>
          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void copyModelClause()}>
            Copy the clause
          </button>
          {clauseCopied !== undefined && (
            <p role="status" data-testid="clause-copy-result">
              {clauseCopied}
            </p>
          )}
        </div>
        <div>
          <h3 className="font-semibold">The Judicalink Platform Rules</h3>
          <p data-testid="platform-rules-version">
            {rulesText !== undefined ? `Version ${rulesText.version} is in force. ` : rulesVersion !== undefined ? `Version ${rulesVersion} is in force. ` : ""}
            {DRAFT_MARKER} A dispute pins the version in force at filing and it never changes for that dispute; a published version never changes, and
            earlier versions stay readable at /api/rules?version=1, /api/rules?version=2 and so on.
          </p>
          {rulesText?.text !== undefined && (
            <pre data-testid="platform-rules-text" className="mt-2 rounded border p-3 whitespace-pre-wrap">
              {rulesText.text}
            </pre>
          )}
        </div>
      </section>
      <section aria-label="Account and filing" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">File a real dispute</h2>
        <p>
          {rulesVersion !== undefined ? `Platform Rules v${rulesVersion} are in force; a filing pins the version in force and it never changes. ` : ""}
          v1 covers only term sheet and SAFE disputes and B2B commercial contracts (MSA, SaaS, services), between US parties.
        </p>
        {signedIn === undefined ? (
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor="account-email">
              Email
              <input id="account-email" type="email" className="ml-2 rounded border px-2 py-1" value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} />
            </label>
            <label htmlFor="account-password">
              Password
              <input id="account-password" type="password" className="ml-2 rounded border px-2 py-1" value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} />
            </label>
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doSignUp()}>
              Sign up
            </button>
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLogIn()}>
              Sign in
            </button>
          </div>
        ) : (
          <p>
            Signed in as {signedIn.email}
            {signedIn.emailVerified ? " (email verified)" : " (email not verified yet)"}{" "}
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLogOut()}>
              Sign out
            </button>
          </p>
        )}
        {account !== undefined && signedIn === undefined && (
          <p>
            Account for {account.email}
            {account.emailVerified ? " (email verified — sign in to file)" : " (email not verified yet — follow the dev-inbox link above, then sign in)"}
          </p>
        )}
        {accountMessage !== undefined && <p role="status">{accountMessage}</p>}
        {signedIn?.emailVerified && (
          <div aria-label="Personal access tokens" className="flex flex-col gap-2 rounded border p-3">
            <h3 className="font-semibold">Personal access tokens for your software</h3>
            <p className="text-sm">
              A token acts only as you, in your party role, scoped to the disputes you choose (or all of yours), read-only or read-write. It is
              shown once and stored only as a hash. Acts that bind you, pay, or set your private limit still need you in the web app. Tokens an AI
              assistant received when you approved it (OAuth) are listed here too and revoked here, in the same place.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label htmlFor="token-name">
                Token name
                <input id="token-name" className="ml-2 rounded border px-2 py-1" value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
              </label>
              <label htmlFor="token-access">
                Access
                <select id="token-access" className="ml-2 rounded border px-2 py-1" value={tokenAccess} onChange={(e) => setTokenAccess(e.target.value === "read-only" ? "read-only" : "read-write")}>
                  <option value="read-write">Read-write</option>
                  <option value="read-only">Read-only</option>
                </select>
              </label>
              <label htmlFor="token-scope">
                Disputes
                <select id="token-scope" className="ml-2 rounded border px-2 py-1" value={tokenScope} onChange={(e) => setTokenScope(e.target.value === "chosen" ? "chosen" : "all")}>
                  <option value="all">All my disputes</option>
                  <option value="chosen">Chosen disputes</option>
                </select>
              </label>
              {tokenScope === "chosen" && (
                <label htmlFor="token-disputes">
                  Dispute ids (comma separated)
                  <input id="token-disputes" className="ml-2 rounded border px-2 py-1" value={tokenDisputes} onChange={(e) => setTokenDisputes(e.target.value)} />
                </label>
              )}
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doCreateToken()}>
                Create token
              </button>
            </div>
            {tokenSecretOnce !== undefined && (
              <p role="status" data-testid="token-secret-once">
                Your new token (shown once): <code>{tokenSecretOnce}</code>
              </p>
            )}
            {tokenMessage !== undefined && <p role="status">{tokenMessage}</p>}
            <ul className="list-disc pl-6" data-testid="api-tokens">
              {apiTokens.map((token) => (
                <li key={token.id}>
                  {token.name} — {token.access}, {token.scope === "all" ? "all my disputes" : `chosen disputes (${token.disputeIds.length})`}
                  {token.revoked ? " (revoked)" : ""}{" "}
                  {!token.revoked && (
                    <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={busy} onClick={() => void doRevokeToken(token.id)}>
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void showInbox()}>
            Show the local dev inbox
          </button>
          <p className="text-sm">Local emulator only, on this machine: verification links are shown here and no email is sent anywhere.</p>
          {inbox.length > 0 && (
            <ul className="list-disc pl-6" data-testid="dev-inbox">
              {inbox.map((entry) => (
                <li key={entry.token}>
                  Verification for {entry.email}: <code>{entry.token}</code>{" "}
                  <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={busy} onClick={() => void doVerify(entry.token)}>
                    Verify this email
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {signedIn !== undefined && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label htmlFor="filing-kind">
                Dispute type
                <select id="filing-kind" className="ml-2 rounded border px-2 py-1" value={filingKind} onChange={(e) => setFilingKind(e.target.value)}>
                  <option value="TermSheet">Term sheet</option>
                  <option value="Safe">SAFE</option>
                  <option value="Msa">MSA</option>
                  <option value="Saas">SaaS agreement</option>
                  <option value="Services">Services agreement</option>
                </select>
              </label>
              <label htmlFor="respondent-name">
                Other party
                <input id="respondent-name" type="text" className="ml-2 rounded border px-2 py-1" value={respondentName} onChange={(e) => setRespondentName(e.target.value)} />
              </label>
              <label htmlFor="respondent-email">
                Other party&apos;s email (optional)
                <input id="respondent-email" type="email" className="ml-2 rounded border px-2 py-1" value={respondentEmail} onChange={(e) => setRespondentEmail(e.target.value)} />
              </label>
              <label htmlFor="claimant-name">
                Your name (optional, for the neutral conflict check)
                <input id="claimant-name" type="text" className="ml-2 rounded border px-2 py-1" value={claimantName} onChange={(e) => setClaimantName(e.target.value)} />
              </label>
              <label htmlFor="claimant-company">
                Your company (optional)
                <input id="claimant-company" type="text" className="ml-2 rounded border px-2 py-1" value={claimantCompany} onChange={(e) => setClaimantCompany(e.target.value)} />
              </label>
              <label htmlFor="respondent-company">
                Other party&apos;s company (optional)
                <input id="respondent-company" type="text" className="ml-2 rounded border px-2 py-1" value={respondentCompany} onChange={(e) => setRespondentCompany(e.target.value)} />
              </label>
              <label htmlFor="related-entities">
                Related entities, comma separated (optional)
                <input id="related-entities" type="text" className="ml-2 rounded border px-2 py-1" value={relatedEntities} onChange={(e) => setRelatedEntities(e.target.value)} />
              </label>
              <label htmlFor="claimant-place">
                You are
                <select id="claimant-place" className="ml-2 rounded border px-2 py-1" value={claimantPlace} onChange={(e) => setClaimantPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </label>
              <label htmlFor="respondent-place">
                The other party is
                <select id="respondent-place" className="ml-2 rounded border px-2 py-1" value={respondentPlace} onChange={(e) => setRespondentPlace(e.target.value)}>
                  <option value="US">In the US</option>
                  <option value="outside">Outside the US</option>
                </select>
              </label>
              <label htmlFor="filing-amount">
                Amount in dispute ($)
                <input id="filing-amount" type="number" min="0" className="ml-2 rounded border px-2 py-1" value={filingAmount} onChange={(e) => setFilingAmount(e.target.value)} />
              </label>
              <label htmlFor="filing-basis">
                Basis
                <select id="filing-basis" className="ml-2 rounded border px-2 py-1" value={filingBasis} onChange={(e) => setFilingBasis(e.target.value === "invitation" ? "invitation" : "clause")}>
                  <option value="clause">The contract contains the clause</option>
                  <option value="invitation">No clause: invite the other party to agree</option>
                </select>
              </label>
            </div>
            {filingBasis === "clause" && (
              <div className="flex flex-wrap items-end gap-3">
                <label htmlFor="contract-file">
                  Contract (upload)
                  <input id="contract-file" type="file" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" className="ml-2" onChange={(e) => setContractFile(e.target.files?.[0])} />
                </label>
                <label htmlFor="clause-reference">
                  Identify the clause (number or words)
                  <input id="clause-reference" type="text" className="ml-2 rounded border px-2 py-1" value={clauseReference} onChange={(e) => setClauseReference(e.target.value)} />
                </label>
                <label htmlFor="filing-mode">
                  The clause&apos;s mode
                  <select id="filing-mode" className="ml-2 rounded border px-2 py-1" value={filingMode} onChange={(e) => setFilingMode(e.target.value === "ModeD" ? "ModeD" : "ModeB")}>
                    <option value="ModeB">Mode B: a proposal, binding when both parties sign</option>
                    <option value="ModeD">Mode D: an award adopted and signed by a human arbitrator</option>
                  </select>
                </label>
                <label className="flex items-start gap-2" htmlFor="filing-cost-penalty">
                  <input
                    id="filing-cost-penalty"
                    type="checkbox"
                    data-testid="filing-cost-penalty"
                    className="mt-1"
                    checked={filingCostPenalty}
                    onChange={(e) => setFilingCostPenalty(e.target.checked)}
                  />
                  <span>The clause opted into the cost penalty</span>
                </label>
                <label htmlFor="filing-fee-allocation">
                  The clause allocates the fee
                  <select id="filing-fee-allocation" className="ml-2 rounded border px-2 py-1" value={filingFeeAllocation} onChange={(e) => setFilingFeeAllocation(e.target.value)}>
                    <option value="50">Split 50/50</option>
                    <option value="100">Claimant pays all of it</option>
                    <option value="0">Respondent pays all of it</option>
                  </select>
                </label>
                <label htmlFor="filing-clause-model">
                  The clause names the model
                  <select id="filing-clause-model" className="ml-2 rounded border px-2 py-1" value={filingClauseModel} onChange={(e) => setFilingClauseModel(e.target.value === "Claude" || e.target.value === "Gemini" ? e.target.value : "DefaultModel")}>
                    <option value="DefaultModel">No model named (the default applies)</option>
                    <option value="Claude">Claude</option>
                    <option value="Gemini">Gemini</option>
                  </select>
                </label>
                <label htmlFor="filing-review">
                  The clause&apos;s review setting
                  <select id="filing-review" className="ml-2 rounded border px-2 py-1" value={filingReview} onChange={(e) => setFilingReview(e.target.value === "ReviewAlways" || e.target.value === "ReviewOff" ? e.target.value : "ReviewAsRequired")}>
                    <option value="ReviewAsRequired">As the Platform Rules require</option>
                    <option value="ReviewAlways">Always required</option>
                    <option value="ReviewOff">Off under the clause</option>
                  </select>
                </label>
                <label htmlFor="filing-seat">
                  Seat / governing law
                  <select id="filing-seat" className="ml-2 rounded border px-2 py-1" value={filingSeat} onChange={(e) => setFilingSeat(e.target.value)}>
                    <option value="New York">New York (the default seat)</option>
                    <option value="California">California (restricted for Mode D)</option>
                  </select>
                </label>
                {filingSeat === "California" && filingMode === "ModeD" && (
                  <label className="flex items-start gap-2" htmlFor="filing-ca-safeguards">
                    <input
                      id="filing-ca-safeguards"
                      type="checkbox"
                      data-testid="filing-ca-safeguards"
                      className="mt-1"
                      checked={filingCaSafeguards}
                      onChange={(e) => setFilingCaSafeguards(e.target.checked)}
                    />
                    <span>California safeguards (SB 574): the arbitrator must confirm they decide personally, and AI use is disclosed to the parties. Without this, a California Mode D filing is refused.</span>
                  </label>
                )}
              </div>
            )}
            <p data-testid="filing-notice">{NOTICE_TEXT}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={filingNoticeSeen} className="rounded border px-3 py-1 disabled:opacity-40" onClick={() => setFilingNoticeSeen(!filingNoticeSeen)}>
                I acknowledge the notice above
              </button>
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || !filingNoticeSeen} onClick={() => void doFile()}>
                File the dispute
              </button>
            </div>
            {filingMessage !== undefined && <p role="status" data-testid="filing-result">{filingMessage}</p>}
          </>
        )}
        {signedIn !== undefined && (
          <div>
            <h3 className="font-semibold">Your dashboard</h3>
            {dashboard.length === 0 ? (
              <p>No disputes filed yet.</p>
            ) : (
              <ul className="list-disc pl-6" data-testid="dashboard">
                {dashboard.map((entry) => (
                  <li key={entry.id}>
                    {entry.role === "respondent" ? `${entry.kind} — you are the respondent (filed against you)` : `${entry.kind} v. ${entry.respondentName}`} — $
                    {entry.amount.toLocaleString("en-US")}, fee per party {entry.fee === QUOTED ? "quoted" : `$${entry.fee}`}, Platform Rules v{entry.rulesVersion}, phase{" "}
                    {entry.phase}
                    {entry.underClause ? `, filed under the clause${entry.clauseReference !== undefined ? ` (${entry.clauseReference})` : ""}` : ", invitation awaiting the respondent's agreement"}
                    {entry.role === "respondent" && entry.respondentPaid === true ? ", your share paid" : ""}
                    {entry.role !== "respondent" && entry.claimantPaid === true ? ", your share paid" : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <section aria-label="Demo disputes">
          <h2 className="text-lg font-semibold">Try a demo dispute — no sign-up</h2>
          <p>
            Pick a ready-made dispute. An advocate for each side and a neutral step run on recorded model responses, and
            the result is stamped demo, not a proposal: nothing in a demo can bind anyone.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {DEMO_CASES.map((demo) => (
              <article key={demo.id} className="rounded border p-3">
                <h3 className="font-semibold">{demo.title}</h3>
                <p>{demo.blurb}</p>
                <p>
                  Amount in dispute: {money(demo.amount)}
                </p>
                <p>
                  {demo.claimant} <span aria-hidden="true">v.</span> {demo.respondent}
                </p>
                <button
                  type="button"
                  className="mt-2 rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy}
                  onClick={() => void openDemoCase(demo)}
                >
                  Run this demo
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <section aria-label="Upload your own dispute" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Upload your own dispute — demo</h2>
          <p data-testid="upload-switch">{uploadSwitchText}</p>
          <p data-testid="upload-notice">{NOTICE_TEXT}</p>
          <p data-testid="privilege-warning">{PRIVILEGE_WARNING_TEXT}</p>
          <p>
            PDF and common document uploads are stored encrypted, separately for this demo dispute, and deleted automatically within 7 days.
            Documents in other languages are accepted: the AI translates them, and the original stays the authoritative text and is shown as
            such. The run that follows is the same advocate-and-neutral run as a ready-made dispute, stamped demo, not a proposal.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor="upload-amount">
              Amount in dispute
              <input
                id="upload-amount"
                type="number"
                min="0"
                className="ml-2 rounded border px-2 py-1"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </label>
            <label htmlFor="upload-language">
              Document language
              <input
                id="upload-language"
                type="text"
                placeholder="en, Spanish, Portuguese\u2026"
                className="ml-2 rounded border px-2 py-1"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </label>
            <label htmlFor="upload-owner">
              Uploading as
              <select
                id="upload-owner"
                className="ml-2 rounded border px-2 py-1"
                value={uploader}
                onChange={(e) => setUploader(e.target.value === "Respondent" ? "Respondent" : "Claimant")}
              >
                <option value="Claimant">Claimant</option>
                <option value="Respondent">Respondent</option>
              </select>
            </label>
            <label htmlFor="upload-files">
              Contract and documents
              <input
                id="upload-files"
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx"
                className="ml-2"
                onChange={(e) => setFiles([...(e.target.files ?? [])])}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={noticeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setNoticeSeen(!noticeSeen)}
            >
              I have read the notice above
            </button>
            <button
              type="button"
              aria-pressed={privilegeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setPrivilegeSeen(!privilegeSeen)}
            >
              I have read the privilege warning above
            </button>
          </div>
          <button
            type="button"
            className="self-start rounded border px-3 py-1 disabled:opacity-40"
            disabled={busy || !uploadsOn || !noticeSeen || !privilegeSeen || files.length === 0}
            onClick={() => void uploadOwn()}
          >
            Upload and run the demo
          </button>
          {files.length > 0 && (
            <p>
              Selected: {files.map((file) => file.name).join(", ")}
            </p>
          )}
        </section>
      )}
      {dispute === undefined ? (
        <p>Create a dispute to see its state and audit log, or run a demo dispute above.</p>
      ) : (
        <>
          <section aria-label="State">
            <p>
              Dispute <code className="break-all" data-testid="dispute-id">{id}</code>
            </p>
            <p>
              Stage: <strong data-testid="stage">{stage(dispute)}</strong> (phase <code data-testid="phase">{dispute.phase}</code>)
            </p>
            <p>
              Fee per party: {dispute.fee === QUOTED ? "quoted (over $5M)" : dispute.fee}; proposal version: {dispute.current.version}; signatures:{" "}
              {dispute.signatures.join(", ") || "none"}
            </p>
            {dispute.demo && (
              <p data-testid="demo-stamp">
                <strong>Demo, not a proposal.</strong> Nothing in this demo can bind anyone, and signing is not offered in a demo dispute.
              </p>
            )}
          </section>
          {!dispute.demo && dispute.phase !== "Draft" && (
            <section aria-label="Pay the fee" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">Pay your share of the fee</h2>
              {dispute.fee === QUOTED ? (
                <p data-testid="fee-quoted">
                  Fee: quoted, because the amount is over $5M. No payment can be taken on a guessed amount: the operator sets the quoted fee once,
                  before anyone pays, and payment opens for yours and the other party&apos;s shares only then. Nothing runs on this dispute meanwhile.
                </p>
              ) : (
                <>
                  <p>
                    The fee was fixed at filing from the amount, the mode and the allocation, and it never depends on a proposal or the outcome: total $
                    {2 * dispute.fee} ({dispute.terms.claimantPercent}% claimant / {100 - dispute.terms.claimantPercent}% respondent under the terms in
                    force)
                    {myRole === "respondent" ? (
                      <>
                        {" "}
                        — your share as respondent is ${respondentShare(dispute.fee, dispute.terms.claimantPercent)}, the claimant&apos;s share is $
                        {claimantShare(dispute.fee, dispute.terms.claimantPercent)}
                      </>
                    ) : (
                      <>
                        {" "}
                        — your share as claimant is ${claimantShare(dispute.fee, dispute.terms.claimantPercent)}, the respondent&apos;s share is $
                        {respondentShare(dispute.fee, dispute.terms.claimantPercent)}
                      </>
                    )}
                    . No AI run starts on this real dispute until the shares the rules require are paid.
                  </p>
                  {dispute.respondentAbsent && !dispute.paid.includes("Respondent") && (
                    <p data-testid="respondent-share-unpaid">
                      This dispute has gone ahead without the respondent on the claimant&apos;s paid share alone, after proper notice and the joining
                      deadline. The respondent&apos;s share
                      {dispute.fee === QUOTED ? "" : ` (${money(respondentShare(dispute.fee, dispute.terms.claimantPercent))})`} is unpaid: it is not a
                      debt and is never pursued for collection; recovering it later is possible only where the clause supports it.
                    </p>
                  )}
                  {dispute.paid.includes(myRole === "respondent" ? "Respondent" : "Claimant") ? (
                    <p data-testid="fee-paid">Your share is paid and recorded in the audit log below.</p>
                  ) : dispute.phase === "Filed" || dispute.phase === "Served" ? (
                    isFiledReal && signedIn?.emailVerified === true ? (
                      <>
                        {paymentCheckout === undefined ? (
                          <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStartPayment()}>
                            Start paying your share (local fake checkout)
                          </button>
                        ) : (
                          <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doConfirmPayment()}>
                            Confirm the test payment at the fake checkout
                          </button>
                        )}
                        <p className="text-sm">
                          Local fake only in this build: the checkout above makes no real charge anywhere, and confirming sends a signed webhook that
                          is verified against your fixed share before the payment is recorded. Live card payments are not wired up yet.
                        </p>
                      </>
                    ) : (
                      <p>Sign in as the party who owes this share (the claimant who filed, or the respondent named in the filing) to pay it.</p>
                    )
                  ) : dispute.respondentAbsent && myRole === "respondent" ? (
                    <p>Payment of your share does not open on this dispute; see the unpaid-share notice above.</p>
                  ) : (
                    <p>Payment of your share opens when this dispute is filed{dispute.phase === "Invited" ? ", after the respondent agrees to the process" : ""}.</p>
                  )}
                  {paymentMessage !== undefined && <p role="status" data-testid="payment-result">{paymentMessage}</p>}
                </>
              )}
            </section>
          )}
          {!dispute.demo && isFiledReal && myRole !== "respondent" && dispute.phase === "Filed" && dispute.paid.includes("Claimant") && dispute.joinBy < 0 && (
            <section aria-label="Serve the respondent" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">Serve the respondent</h2>
              <p>
                Your share is paid, so the platform now serves notice on the respondent by the method in the contract&apos;s notice clause, by email at
                minimum. In this local dev build the notice goes to the localhost dev inbox and no email is sent anywhere; proof of service (method,
                timestamp, recipient and the dev inbox delivery evidence) goes into the audit log before the joining deadline starts. Setting up a
                production sending domain is blocked on the owner.
              </p>
              <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doServe()}>
                Serve the respondent (local dev transport)
              </button>
              {serveMessage !== undefined && <p role="status" data-testid="serve-result">{serveMessage}</p>}
            </section>
          )}
          {!dispute.demo && dispute.joinBy >= 0 && (
            <p data-testid="service-proof">
              Proof of service is in the audit log below, recorded before the joining deadline started: the respondent may join by day {dispute.joinBy}.
            </p>
          )}
          {!dispute.demo && myRole === "respondent" && (
            <section aria-label="Respondent notice and joining" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">The notice served on you</h2>
              <p>
                You are the respondent in this dispute. {NOTICE_TEXT} After the notice is served you acknowledge it, pay your allocated share, and then
                join — in that order.
              </p>
              <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doShowNotice()}>
                Show the notice served on you
              </button>
              {latestNotice !== undefined && (
                <article data-testid="respondent-notice">
                  <h3 className="font-semibold">{latestNotice.subject}</h3>
                  <p className="whitespace-pre-wrap">{latestNotice.body}</p>
                  <p className="text-sm">Delivery evidence: {latestNotice.deliveryEvidence}</p>
                </article>
              )}
              <div className="flex flex-wrap gap-2">
                {dispute.phase === "Invited" && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("agree")}>
                    Agree to the process
                  </button>
                )}
                {(dispute.phase === "Served" || dispute.phase === "Filed") && !dispute.noticeAcknowledged.includes("Respondent") && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("acknowledge")}>
                    I acknowledge: {NOTICE_TEXT}
                  </button>
                )}
                {(dispute.phase === "Served" || (dispute.phase === "Filed" && !dispute.underClause)) && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondentStep("join")}>
                    Join the dispute
                  </button>
                )}
              </div>
              {respondentMessage !== undefined && <p role="status" data-testid="respondent-result">{respondentMessage}</p>}
            </section>
          )}
          {!dispute.demo && isFiledReal && signedIn?.emailVerified === true && myRole !== undefined && (
            <section aria-label="Submissions in three tiers" className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">Submissions in three tiers</h2>
              <p>
                Tier 1 is the shared record both sides see. Tier 2 is confidential to the neutral: you, your own advocate
                when arguing deal terms, the neutral step and the reviewer see it, and the other side never does. Tier 3 is
                a private limit only code sees: no model and no person sees the amount, and the only output is the boolean
                signal whether a proposal falls within both limits. This list is scoped to you as the signed-in party.
              </p>
              <p data-testid="submission-privilege-warning">{scoped?.privilegeWarning ?? PRIVILEGE_WARNING_TEXT}</p>
              <div className="flex flex-wrap items-end gap-3">
                <label htmlFor="submission-tier">
                  Tier
                  <select
                    id="submission-tier"
                    className="ml-2 rounded border px-2 py-1"
                    value={subTier}
                    onChange={(e) => setSubTier(e.target.value as SubmissionTierName)}
                  >
                    <option value="Tier1Shared">Tier 1: shared record</option>
                    <option value="Tier2Confidential">Tier 2: confidential to the neutral</option>
                    <option value="Tier3PrivateLimit">Tier 3: private limit</option>
                  </select>
                </label>
                {subTier !== "Tier3PrivateLimit" && (
                  <>
                    <label htmlFor="submission-kind">
                      Type
                      <select
                        id="submission-kind"
                        className="ml-2 rounded border px-2 py-1"
                        value={subKind}
                        onChange={(e) => setSubKind(e.target.value as SubmissionKindName)}
                      >
                        <option value="document">Document</option>
                        <option value="argument">Argument</option>
                      </select>
                    </label>
                    <label htmlFor="submission-title">
                      Title
                      <input id="submission-title" type="text" className="ml-2 rounded border px-2 py-1" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
                    </label>
                    <label htmlFor="submission-file">
                      Document file
                      <input id="submission-file" type="file" accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx" className="ml-2" onChange={(e) => setSubFile(e.target.files?.[0])} />
                    </label>
                  </>
                )}
              </div>
              {subTier === "Tier3PrivateLimit" ? (
                <label htmlFor="submission-limit">
                  Private limit amount ($, optional)
                  <input id="submission-limit" type="number" min="0" className="ml-2 rounded border px-2 py-1" value={subLimit} onChange={(e) => setSubLimit(e.target.value)} />
                </label>
              ) : (
                <label htmlFor="submission-text">
                  Document or argument text
                  <textarea id="submission-text" rows={4} className="ml-2 block w-full rounded border px-2 py-1" value={subText} onChange={(e) => setSubText(e.target.value)} />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={subPrivilegeSeen}
                  className="rounded border px-3 py-1 disabled:opacity-40"
                  onClick={() => setSubPrivilegeSeen(!subPrivilegeSeen)}
                >
                  I have read the privilege warning above
                </button>
                <button
                  type="button"
                  className="rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy || !subPrivilegeSeen || (subTier !== "Tier3PrivateLimit" && subText.trim() === "" && subFile === undefined)}
                  onClick={() => void doSubmitSubmission()}
                >
                  Submit
                </button>
              </div>
              {subMessage !== undefined && <p role="status" data-testid="submission-result">{subMessage}</p>}
              {scoped !== undefined ? (
                <>
                  <div>
                    <h3 className="font-semibold">Your submissions</h3>
                    {scoped.submissions.length === 0 ? (
                      <p>No submissions yet.</p>
                    ) : (
                      <ul className="list-disc pl-6" data-testid="submissions-list">
                        {scoped.submissions.map((item) => (
                          <li key={`${item.tier}-${item.id}-${item.owner}`}>
                            {tierLabel(item.tier)} ({item.owner}, {item.kind})
                            {item.kind === "private-limit" ? `: ${item.given === true ? "limit given" : "no limit given"}` : `: ${item.title ?? ""}${item.text !== undefined && item.text !== "" ? ` — ${item.text}` : ""}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold">Submission log (scoped to you; no content)</h3>
                    {scoped.submissionLog.length === 0 ? (
                      <p>Nothing submitted yet.</p>
                    ) : (
                      <ul className="list-disc pl-6" data-testid="submission-log">
                        {scoped.submissionLog.map((entry) => (
                          <li key={entry.seq}>
                            #{entry.seq} {tierLabel(entry.tier)} ({entry.owner}, {entry.kind})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold">Derived outputs visible to both parties</h3>
                    <ul className="list-disc pl-6" data-testid="permitted-outputs">
                      {scoped.permittedDerivedOutputs.map((output) => (
                        <li key={output.id}>{output.label}</li>
                      ))}
                    </ul>
                    {scoped.limitsSignal !== null && (
                      <p data-testid="limits-signal">
                        Limits signal: {scoped.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"} (boolean only; no amount is shown).
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p>Sign in as a party to this dispute to see your scoped submissions.</p>
              )}
            </section>
          )}
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <section aria-label="Live proposal run" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Live proposal run on the real submissions</h2>
              <p>
                Once this dispute is open, the required fee shares are paid and both sides have submitted, the merits
                advocates and the neutral step run on tier 1 and advocate output built from tier 1 alone. A later deal-terms
                step may use each side&apos;s own tier 2 and cannot change the merits number. In this build the model calls are
                the recorded fake provider at the model boundary (deterministic, in-process; nothing leaves this machine and
                a live model is blocked on the owner), and every citation is checked before it is shown.
              </p>
              <p data-testid="live-leak-note">
                Before delivery, a leak check compares the proposal text and reasoning with each party&apos;s tier 2 text:
                normalised passages of 5 or more tokens flag verbatim, 30% or more of a tier 2 text&apos;s normalised
                3-token passages flags near-verbatim, and a tier 2 text shorter than 5 tokens flags when its whole
                normalised text appears verbatim. A flagged candidate is regenerated once with tier-2-free inputs, or held
                for a human reviewer and not delivered. This is a check, not a proof: it cannot catch every paraphrase,
                partial short phrase or other leak.
              </p>
              {liveRun === undefined ? (
                <p data-testid="live-progress">No live run yet. It starts only when the dispute is open, the required shares are paid and both sides have submitted.</p>
              ) : (
                <p role="status" data-testid="live-progress">
                  {liveRunLabel(liveRun)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {liveRun === undefined && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStartLive()}>
                    Start the live run
                  </button>
                )}
                {liveRun !== undefined &&
                  liveRun.stage !== "done" &&
                  liveRun.stage !== "held-for-reviewer" && (
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStepLive()}>
                      Run the next step
                    </button>
                  )}
                {liveRun?.stage === "done" && dispute.phase === "Open" && (
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doStartLive()}>
                    Start the next round
                  </button>
                )}
              </div>
              {liveMessage !== undefined && <p role="status" data-testid="live-result">{liveMessage}</p>}
              <p data-testid="review-status">
                Human review:{" "}
                {liveRun?.review?.status === "awaiting-review"
                  ? "this proposal is waiting for a reviewer and will not be delivered until they approve it."
                  : liveRun?.review?.status === "held-for-reviewer"
                    ? "this candidate is held for a human reviewer and has not been delivered."
                    : liveRun?.review?.status === "approved"
                      ? "a reviewer has approved this proposal; the run's delivery step delivers it next."
                      : liveRun?.review?.label !== null && liveRun?.review?.label !== undefined
                        ? `${liveRun.review.label}.`
                        : "no proposal is waiting for review on this dispute."}
              </p>
              {!dispute.demo && dispute.phase !== "Delivered" && !isClosed(dispute.phase) && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.flagged} onClick={() => void doFlagForReview()}>
                    Flag this case for human review
                  </button>
                  <button
                    type="button"
                    className="rounded border px-3 py-1 disabled:opacity-40"
                    disabled={busy || dispute.reviewOffAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                    onClick={() => void doAskReviewOff()}
                  >
                    Ask to turn review off (needs both parties)
                  </button>
                </div>
              )}
              {dispute.reviewOffAsks.length > 0 && (
                <p data-testid="review-off-asks">Turn review off asks recorded from: {dispute.reviewOffAsks.join(", ")}. It takes both parties or the clause; neither party can do it alone.</p>
              )}
              <p data-testid="model-choice">
                Model for every run of this dispute: {dispute.model} ({modelVersion(dispute.model)}). Both advocates and the neutral step use that same model and
                settings.{" "}
                {dispute.terms.model.tag === "Pick" ? (
                  <>
                    The clause named {dispute.model} ({modelVersion(dispute.model)}), so that model is in place for this dispute and neither party can return to Claude alone or change the model by their own ask: a party&apos;s
                    model choice cannot override the clause.
                  </>
                ) : (
                  <>
                    Choosing Gemini instead of the default Claude takes both parties or the clause, and is recorded in the audit log with its version; asking for Claude, the default, before the first run takes effect at once, so
                    either party can return to Claude alone then.
                  </>
                )}{" "}
                {geminiAllowed
                  ? "Gemini is switched on for real disputes by the operator."
                  : "Gemini is switched off for real disputes until its data terms are confirmed and the operator switches it on, so it is not offered here yet."}
              </p>
              {geminiAllowed && canChooseModel(dispute, myRole === "respondent" ? "Respondent" : "Claimant", "Gemini") && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded border px-3 py-1 disabled:opacity-40"
                    disabled={busy || (dispute.askedModel === "Gemini" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                    onClick={() => void doChooseModel("Gemini")}
                  >
                    Choose Gemini (needs both parties)
                  </button>
                </div>
              )}
              {(dispute.model === "Gemini" || dispute.askedModel === "Gemini") &&
                canChooseModel(dispute, myRole === "respondent" ? "Respondent" : "Claimant", "Claude") && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border px-3 py-1 disabled:opacity-40"
                      disabled={busy || (dispute.askedModel === "Claude" && dispute.modelAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant"))}
                      onClick={() => void doChooseModel("Claude")}
                    >
                      Choose Claude, the default (takes effect at once)
                    </button>
                  </div>
                )}
              {dispute.modelAsks.length > 0 && (dispute.askedModel !== dispute.model || dispute.modelAsks.length < 2) && (
                <p data-testid="model-asks">Model asks (for {dispute.askedModel}) recorded from: {dispute.modelAsks.join(", ")}. {dispute.terms.model.tag === "Pick" ? "The clause named the model, so a party's ask cannot change it or return this dispute to Claude alone." : dispute.askedModel === "Claude" ? "Asking for Claude, the default, takes effect at once, so Claude is already the model in place and either party can choose it alone." : "Choosing Gemini takes both parties or the clause; neither party can choose Gemini alone."}</p>
              )}
              {!dispute.demo && (
                <p data-testid="cross-check-choice">
                  Cross-check for disputes over $1M: {dispute.amount > 1000000 ? (dispute.terms.crossCheck ? "the clause turned it on, so the other provider runs as a second model beside this dispute's model" : dispute.crossCheckAsks.length > 0 ? `a party asked for it (recorded from: ${dispute.crossCheckAsks.join(", ")}), so the other provider will run as a second model beside this dispute's model` : "neither the clause nor a party has turned it on, so only this dispute's model runs") : "this dispute is not over $1M, so no cross-check runs on it"}
                  {dispute.amount > 1000000 && dispute.crossCheckAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant") ? ", and you can withdraw your own ask before the first run — neither party can withdraw the other's" : ""}
                  {dispute.amount > 1000000 ? `. If the two merits numbers differ by more than 10%, the proposal escalates to a human reviewer, who sees both numbers before approving; the one proposal both parties receive states whether the cross-check ran and whether it escalated, and carries no second number.` : ""}
                </p>
              )}
              {!dispute.demo && canAskCrossCheck(dispute, myRole === "respondent" ? "Respondent" : "Claimant") && !dispute.crossCheckAsks.includes(myRole === "respondent" ? "Respondent" : "Claimant") && !dispute.terms.crossCheck && (
                <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAskCrossCheck()}>
                  Ask for a cross-check (second model)
                </button>
              )}
              {!dispute.demo && canWithdrawCrossCheck(dispute, myRole === "respondent" ? "Respondent" : "Claimant") && (
                <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doWithdrawCrossCheck()}>
                  Withdraw my cross-check ask (before the first run)
                </button>
              )}
              {liveRun?.stage === "held-for-reviewer" && (
                <p data-testid="live-held">
                  Held for a human reviewer (visible here as a flag only, with no tier 2 text or passage): no proposal was
                  drafted from the flagged candidate and nothing was delivered.
                </p>
              )}
              {liveRun?.leakStatus !== undefined && liveRun.stage !== "held-for-reviewer" && (
                <p data-testid="live-leak-status">
                  Leak check: {liveRun.leakStatus === "passed" ? "passed on the first candidate." : "flagged the first candidate; the regenerated tier-2-free candidate passed."}{" "}
                  The check is not a proof that no tier 2 text leaked.
                </p>
              )}
              {liveRun?.claimantCase !== undefined && (
                <article>
                  <h3 className="font-semibold">Claimant merits case (built from tier 1 only)</h3>
                  <p>{liveRun.claimantCase.text}</p>
                  <p>Cites evidence: {liveRun.claimantCase.evidence.join(", ")}</p>
                </article>
              )}
              {liveRun?.respondentCase !== undefined && (
                <article>
                  <h3 className="font-semibold">Respondent merits case (built from tier 1 only)</h3>
                  <p>{liveRun.respondentCase.text}</p>
                  <p>Cites evidence: {liveRun.respondentCase.evidence.join(", ")}</p>
                </article>
              )}
              {liveProposal?.proposal !== null && liveProposal?.proposal !== undefined && (
                <article data-testid="live-proposal" className="flex flex-col gap-2 rounded border p-3">
                  <h3 className="font-semibold">Proposal version {liveProposal.proposal.version} — the same for both parties</h3>
                  <p>
                    This proposal content is stored once and served byte-identically to both parties. Its SHA-256 hash:{" "}
                    <code data-testid="proposal-hash">{liveProposal.hash}</code>
                  </p>
                  {liveProposal.proposal.respondentAbsent && <p>Respondent did not participate: this proposal is labelled accordingly and binds nobody while they are absent.</p>}
                  <p data-testid="review-label">
                    Review label: <strong>{liveProposal.proposal.reviewLabel}</strong> — this label is inside the canonical proposal bytes, so both parties receive the same one.
                  </p>
                  <p data-testid="cross-check-statement">
                    Cross-check:{" "}
                    <strong>
                      {liveProposal.proposal.crossCheckRan
                        ? liveProposal.proposal.escalated
                          ? "a second model checked this proposal and the gap between the two merits numbers escalated it to a human reviewer before approval"
                          : "a second model checked this proposal and did not escalate it"
                        : "no second-model cross-check ran on this proposal"}
                    </strong>{" "}
                    — this statement is inside the canonical proposal bytes, so both parties receive the same one, and no second merits number is in it.
                  </p>
                  <p>
                    Merits number: <strong data-testid="live-merits">{money(liveProposal.proposal.merits.number)}</strong>
                  </p>
                  <ul className="list-disc pl-6">
                    <li>Chance of the claimant prevailing: {liveProposal.proposal.merits.chancePercent}%</li>
                    <li>Damages if the claimant prevails: {money(liveProposal.proposal.merits.damages)}</li>
                    <li>Claimant&apos;s expected costs: {money(liveProposal.proposal.merits.claimantCosts)}</li>
                    <li>Respondent&apos;s expected costs: {money(liveProposal.proposal.merits.respondentCosts)}</li>
                    <li>
                      Time adjustment:{" "}
                      {liveProposal.proposal.merits.timeAdjustment < 0
                        ? `less ${money(-liveProposal.proposal.merits.timeAdjustment)}`
                        : money(liveProposal.proposal.merits.timeAdjustment)}
                    </li>
                  </ul>
                  <div data-testid="live-reasoning">
                    {liveProposal.proposal.merits.reasoning.split("\n").map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                  <div>
                    <h4 className="font-semibold">Deal terms</h4>
                    <p className="whitespace-pre-wrap" data-testid="live-deal-terms">
                      {liveProposal.proposal.dealTerms}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Evidence the merits number cites (all on the shared record)</h4>
                    <ul className="list-disc pl-6" data-testid="live-evidence">
                      {liveProposal.proposal.evidence.map((evidenceId) => {
                        const item = scoped?.submissions.find((entry) => entry.id === evidenceId && entry.tier === "Tier1Shared");
                        return (
                          <li key={evidenceId}>
                            Evidence {evidenceId}
                            {item === undefined ? "" : ` (${item.title ?? "shared record"}, submitted by ${item.owner})`}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div data-testid="live-citations">
                    <h4 className="font-semibold">Legal citations in this proposal, checked before it was shown</h4>
                    {liveProposal.proposal.citations.length === 0 ? (
                      <p>No legal citations were cited.</p>
                    ) : (
                      citationList(
                        liveProposal.proposal.citations.map((check) => ({
                          citation: check.citation,
                          source: "neutral" as CitationCheck["source"],
                          result: check.result as CitationCheck["result"],
                          shown: check.shown as CitationCheck["shown"],
                        })),
                      )
                    )}
                    {liveProposal.proposal.citations.length > 0 &&
                      (presentsAsEstablished(
                        liveProposal.proposal.citations.map((check) => ({
                          citation: check.citation,
                          source: "neutral" as CitationCheck["source"],
                          result: check.result as CitationCheck["result"],
                          shown: check.shown as CitationCheck["shown"],
                        })),
                      ) ? (
                        <p>Every legal citation above was verified, so this proposal presents them as established law.</p>
                      ) : (
                        <p>Not every legal citation was verified. Unverified citations are flagged above and are not presented as established law.</p>
                      ))}
                  </div>
                  <p data-testid="live-limits-signal">
                    Limits signal:{" "}
                    {liveProposal.proposal.limitsSignal === "WithinBothLimits" ? "within both private limits" : "not within both private limits"} — boolean
                    only, no amount is shown to either party, and both parties see this same wording.
                  </p>
                </article>
              )}
            </section>
          )}
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <section aria-label="Rounds, deadline and release" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Rounds, deadline and release</h2>
              <p data-testid="rounds-status">
                Round {dispute.round} of at most 3
                {dispute.deadline >= 0 ? `; the deadline is day ${dispute.deadline} (30 days from the first delivered proposal, unless both parties agreed an extension)` : "; no deadline is running yet, because no proposal has been delivered"}.
                Unless every party signs the same version by the deadline, the dispute is released and each party is free to go to arbitration or court.
              </p>
              {dispute.extensionAsks.length > 0 && (
                <p data-testid="extension-asks">
                  Extension asks recorded from: {dispute.extensionAsks.join(", ")} for day {dispute.extensionTo}. It takes both parties asking for the same day; neither party can extend it alone.
                </p>
              )}
              {!isClosed(dispute.phase) && dispute.phase !== "Draft" && (
                <div className="flex flex-wrap items-end gap-2">
                  {dispute.phase === "Delivered" && dispute.round < 3 && !(myRole === "respondent" && dispute.respondentAbsent) && (
                    <button type="button" data-testid="rounds-respond" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRespondToProposal()}>
                      Respond with new evidence or arguments
                    </button>
                  )}
                  {dispute.deadline >= 0 && !dispute.respondentAbsent && (
                    <>
                      <label className="flex flex-col gap-1">
                        Extend the deadline to day
                        <input
                          data-testid="extension-until"
                          type="number"
                          min="0"
                          className="rounded border px-2 py-1"
                          value={extensionUntil}
                          onChange={(e) => setExtensionUntil(e.target.value)}
                        />
                      </label>
                      <button type="button" data-testid="rounds-extension" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAskExtension()}>
                        Ask to extend the deadline (needs both parties)
                      </button>
                    </>
                  )}
                  {!(myRole === "respondent" && dispute.respondentAbsent) && (
                    <button
                      type="button"
                      data-testid="release-failure-notice"
                    className="rounded border px-3 py-1 disabled:opacity-40"
                    disabled={busy}
                    onClick={() => {
                      if (confirmingFailure) void doGiveFailureNotice();
                      else setConfirmingFailure(true);
                    }}
                  >
                      {confirmingFailure ? "Confirm: give notice that the step has failed and release the dispute" : "Give written notice that the step has failed"}
                    </button>
                  )}
                  {confirmingFailure && !(myRole === "respondent" && dispute.respondentAbsent) && <p role="status">This releases the dispute at once and cannot be undone: choose the button again only if you mean it.</p>}
                </div>
              )}
              {roundsMessage !== undefined && <p role="status" data-testid="rounds-result">{roundsMessage}</p>}
              {dispute.phase === "Released" && (
                <div className="flex flex-col gap-2">
                  <p data-testid="released-status">
                    This dispute was released on day {dispute.closedOn}. The step required by the clause has been completed, and each party is free to go to arbitration or court. The proposal is
                    confidential and inadmissible by default.
                  </p>
                  {releaseNotices.length > 0 ? (
                    releaseNotices.map((notice) => (
                      <article key={notice.id} data-testid="release-notice" className="flex flex-col gap-1">
                        <h3 className="font-semibold">{notice.subject}</h3>
                        <p>Issued to you ({notice.party}) at {notice.recipient}.</p>
                        <p style={{ whiteSpace: "pre-wrap" }}>{notice.body}</p>
                      </article>
                    ))
                  ) : (
                    <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void run(async () => { if (id !== undefined) setReleaseNotices(await loadReleaseNotices(id)); })}>
                      Show my release notice
                    </button>
                  )}
                  {dispute.terms.costPenalty && (
                    <div className="flex flex-col gap-2" data-testid="sealed-record">
                      <h3 className="font-semibold">Sealed record of the rejected proposal</h3>
                      <p>
                        This clause opted into the cost penalty, so the final proposal stands sealed for a later tribunal: its salted hash (SHA-256 of the proposal
                        with a random salt kept beside the seal) is in the audit log, timestamped by two independent authorities. Only that hash ever left the
                        platform. The sealed proposal itself is shown to nobody until it is released on both parties&apos; joint request, or on a tribunal&apos;s
                        order after the merits are decided.
                      </p>
                      {sealedView === undefined ? (
                        <button type="button" data-testid="load-sealed-record" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadSealedRecord()}>
                          Show the sealed record
                        </button>
                      ) : !sealedView.exists ? (
                        <p data-testid="sealed-record-none">No sealed record stands for this dispute.</p>
                      ) : sealedView.released ? (
                        <div className="flex flex-col gap-1">
                          <p data-testid="sealed-record-released">
                            The sealed record was released ({sealedView.releaseReason === "TribunalOrder" ? "tribunal's order after the merits" : "both parties' joint request"}).
                          </p>
                          {(releasedProposalBytes ?? sealedView.proposalBytes) !== undefined && (
                            <pre style={{ whiteSpace: "pre-wrap" }} data-testid="released-proposal">{releasedProposalBytes ?? sealedView.proposalBytes}</pre>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          <p data-testid="sealed-record-hash">
                            Salted seal hash: {sealedView.hashHex}. Timestamped by {sealedView.tsaAuthorities.join(" and ")}
                            {sealedView.devFakeTsa ? " (local dev fake authorities in this build; the real public timestamping authorities are an owner setup step)" : ""}.
                          </p>
                          {sealedView.anchors.length > 0 ? (
                            <ul className="list-disc pl-6" data-testid="sealed-anchors">
                              {sealedView.anchors.map((anchor) => (
                                <li key={`${anchor.chain}:${anchor.tx}`}>{anchor.chain} anchor by {anchor.party}: {anchor.tx} (finalized, carrying exactly the seal hash)</li>
                              ))}
                            </ul>
                          ) : (
                            <p>No on-chain anchor is recorded. Anchoring is optional and never blocks the seal or its release.</p>
                          )}
                          <label htmlFor="ethereum-wallet-address">
                            Your own Ethereum wallet address (for the self-send anchor; use a fresh wallet)
                            <input
                              id="ethereum-wallet-address"
                              data-testid="ethereum-wallet-address"
                              type="text"
                              className="ml-2 rounded border px-2 py-1"
                              value={ethereumWalletAddress}
                              onChange={(e) => setEthereumWalletAddress(e.target.value)}
                            />
                          </label>
                          <label htmlFor="solana-wallet-address">
                            Your own Solana wallet address (for the Memo anchor; use a fresh wallet)
                            <input
                              id="solana-wallet-address"
                              data-testid="solana-wallet-address"
                              type="text"
                              className="ml-2 rounded border px-2 py-1"
                              value={solanaWalletAddress}
                              onChange={(e) => setSolanaWalletAddress(e.target.value)}
                            />
                          </label>
                          <div className="flex flex-row flex-wrap gap-2">
                            <button type="button" data-testid="anchor-ethereum" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doBuildAnchor("Ethereum")}>
                              Anchor on Ethereum
                            </button>
                            <button type="button" data-testid="anchor-solana" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doBuildAnchor("Solana")}>
                              Anchor on Solana
                            </button>
                            <button type="button" data-testid="wallet-ethereum" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doInjectedEthereumAnchor()}>
                              Connect injected wallet and anchor on Ethereum
                            </button>
                            <button type="button" data-testid="wallet-solana" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doWalletStandardSolanaAnchor()}>
                              Connect Solana wallet and anchor on Solana
                            </button>
                          </div>
                          <p>
                            The platform builds the transaction (Ethereum: a zero-value self-send whose data is the hash; Solana: a Memo instruction) and you sign
                            and pay in your own wallet — Ethereum by an injected wallet or WalletConnect, Solana by a wallet-standard wallet or Mobile Wallet
                            Adapter. The platform holds no wallet and pays no fees. The transaction carries the salted hash only: no platform name and no
                            dispute id. Use a fresh wallet, because the transaction publicly ties that address to a timestamp.
                          </p>
                          <div className="flex flex-row flex-wrap gap-2">
                            <button type="button" data-testid="fake-wallet-ethereum" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doFakeWalletAnchor("Ethereum")}>
                              Dev only: fake-wallet Ethereum anchor
                            </button>
                            <button type="button" data-testid="fake-wallet-solana" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doFakeWalletAnchor("Solana")}>
                              Dev only: fake-wallet Solana anchor
                            </button>
                          </div>
                          {anchorBuildText !== undefined && <pre style={{ whiteSpace: "pre-wrap" }} data-testid="anchor-build">{anchorBuildText}</pre>}
                          <label htmlFor="anchor-tx-id">
                            Transaction id from your own wallet ({anchorChain})
                            <input
                              id="anchor-tx-id"
                              data-testid="anchor-tx-id"
                              type="text"
                              className="ml-2 rounded border px-2 py-1"
                              value={anchorTxId}
                              onChange={(e) => setAnchorTxId(e.target.value)}
                            />
                          </label>
                          <button type="button" data-testid="record-anchor" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRecordAnchorTx()}>
                            Record this anchor transaction
                          </button>
                          <button type="button" data-testid="ask-unseal" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAskToUnseal()}>
                            Ask to release the sealed record
                          </button>
                          <p>Release asks standing: {sealedView.unsealAsks.join(", ") || "none yet"}. A tribunal&apos;s order releases it instead, only after the merits are decided.</p>
                        </div>
                      )}
                      {sealedMessage !== undefined && <p role="status" data-testid="sealed-result">{sealedMessage}</p>}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <section aria-label="Accept and sign" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Accept and sign the same version</h2>
              <p data-testid="signing-status">
                {dispute.phase === "Awarded"
                  ? `Awarded on day ${dispute.closedOn}: the named arbitrator adopted version ${dispute.current.version} as their own reasoned award and signed it. There is nothing for either party to sign; the signed award below is the same for either party to read.`
                  : dispute.phase === "Settled"
                    ? `Settled on day ${dispute.closedOn}: both parties signed version ${dispute.current.version}, each stating their authority to bind their company. That version never changes now, and the signed agreement below is the same for either party to download.`
                    : dispute.phase === "Delivered"
                    ? `Proposal version ${dispute.current.version} is delivered. Signatures recorded on it: ${dispute.signatures.join(", ") || "none"}. A signature counts only for this version: a new version cancels partial signatures, and this proposal binds only when every party has signed the same version.`
                    : "Signing opens once a proposal is delivered. This proposal will bind only when every party has signed the same version, each stating their authority to bind their company."}
              </p>
              {dispute.respondentAbsent && dispute.phase !== "Settled" && (
                <p>
                  Respondent did not participate: this proposal is labelled accordingly
                  {dispute.terms.mode === "ModeD" ? ", and the arbitrator decides on the evidence — never a default award." : ", binds nobody in Mode B, and cannot be signed into a settlement."}
                </p>
              )}
              {dispute.terms.mode === "ModeD" && dispute.outsideMaterialDisclosed && (
                <div className="flex flex-col gap-2">
                  <p>AI-generated material from outside the shared record was disclosed to you before the arbitrator adopts the award:</p>
                  {awardDisclosure === undefined ? (
                    <button type="button" data-testid="load-award-disclosure" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAwardDisclosure()}>
                      Show the disclosed material
                    </button>
                  ) : awardDisclosure === null ? (
                    <p>No disclosure record stands yet for this version.</p>
                  ) : (
                    <ul className="list-disc pl-6" data-testid="award-disclosure">
                      {awardDisclosure.items.length > 0 ? (
                        awardDisclosure.items.map((item) => <li key={item}>{item}</li>)
                      ) : (
                        <li>No AI-generated material from outside the shared record was identified in this draft.</li>
                      )}
                    </ul>
                  )}
                </div>
              )}
              {dispute.phase === "Delivered" && !dispute.respondentAbsent && canSign(dispute, myRole === "respondent" ? "Respondent" : "Claimant", true, "PersonSession") && (
                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="authority-statement"
                      className="mt-1"
                      checked={authorityConfirmed}
                      onChange={(e) => setAuthorityConfirmed(e.target.checked)}
                    />
                    <span>{AUTHORITY_STATEMENT}</span>
                  </label>
                  <div>
                    <button type="button" data-testid="sign-proposal" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || !authorityConfirmed} onClick={() => void doSignProposal()}>
                      Sign this version
                    </button>
                  </div>
                  <p>
                    Signing completes at the local fake e-signature provider in this dev build: an envelope bound to these exact proposal bytes, with
                    your statement stored in the audit log. No real signature is made and nothing is sent anywhere; the real provider account is an owner
                    step.
                  </p>
                </div>
              )}
              {dispute.phase === "Delivered" && !dispute.respondentAbsent && !dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && !canSign(dispute, myRole === "respondent" ? "Respondent" : "Claimant", true, "PersonSession") && (
                <div className="flex flex-col gap-2">
                  <p data-testid="signing-blocked">
                    You cannot sign this version yet: for an amount this large, your company&apos;s verification must pass before your signature counts, and the server refuses signatures until it has.
                  </p>
                  <label htmlFor="company-legal-name">
                    Your company&apos;s exact legal name (as registered — set or correct it here if the name on file is wrong)
                    <input
                      id="company-legal-name"
                      type="text"
                      className="ml-2 rounded border px-2 py-1"
                      value={companyLegalName}
                      onChange={(e) => setCompanyLegalName(e.target.value)}
                    />
                  </label>
                  <div>
                    <button type="button" data-testid="run-company-check" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunMyCompanyCheck()}>
                      Run my company check
                    </button>
                  </div>
                </div>
              )}
              {dispute.phase === "Delivered" && dispute.signatures.includes(myRole === "respondent" ? "Respondent" : "Claimant") && (
                <p data-testid="signed-waiting">You have signed version {dispute.current.version}, stating your authority. It binds only when the other party signs the same version.</p>
              )}
              {signMessage !== undefined && (
                <p role="status" data-testid="signing-result">
                  {signMessage}
                </p>
              )}
              {dispute.phase === "Settled" &&
                (settlementAgreement === undefined ? (
                  <button type="button" data-testid="load-agreement" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAgreement()}>
                    Show the signed settlement agreement
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p>
                      Signed settlement agreement (SHA-256 <code data-testid="agreement-hash">{settlementAgreement.hash}</code>), the same for either
                      party:
                    </p>
                    <div>
                      <button type="button" data-testid="download-agreement" className="rounded border px-3 py-1 disabled:opacity-40" onClick={downloadAgreement}>
                        Download the signed agreement
                      </button>
                    </div>
                    <pre data-testid="settlement-agreement" style={{ whiteSpace: "pre-wrap" }}>
                      {settlementAgreement.text}
                    </pre>
                  </div>
                ))}
              {dispute.phase === "Awarded" &&
                (awardView === undefined ? (
                  <button type="button" data-testid="load-award" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadAward()}>
                    Show the arbitrator&apos;s award
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p>
                      Arbitration award signed by {awardView.arbitratorName} (SHA-256 <code data-testid="award-hash">{awardView.hash}</code>), seat{" "}
                      {awardView.seat}, the same for either party:
                    </p>
                    {awardView.respondentAbsent && (
                      <p data-testid="award-absent-label">Respondent did not participate: this award was decided on the evidence, never by default.</p>
                    )}
                    <pre data-testid="mode-d-award" style={{ whiteSpace: "pre-wrap" }}>
                      {awardView.text}
                    </pre>
                  </div>
                ))}
            </section>
          )}
          {!dispute.demo && isFiledReal && (
            <section aria-label="Choose the neutral" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Choose the neutral</h2>
              <p>
                The dev roster holds fictional invented neutrals only, each with a licence and jurisdiction the operator checks.
                A neutral can be assigned only after their profile is checked, they pass a conflict check against both
                parties&apos; filing names and related entities, and their disclosures have been shown to both parties.
                You may jointly choose a neutral with the other party, each strike names, or leave the platform to assign
                one: each path ends with exactly one assigned neutral, and ineligible neutrals cannot be assigned.
              </p>
              {roster === undefined ? (
                <button
                  type="button"
                  className="self-start rounded border px-3 py-1 disabled:opacity-40"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (id !== undefined) setRoster(await loadRoster(id));
                    })
                  }
                >
                  Load the roster for this dispute
                </button>
              ) : (
                <>
                  {roster.assigned !== null ? (
                    <p data-testid="roster-assigned">
                      Assigned neutral: <strong>{roster.assigned.name}</strong> ({roster.assigned.kind}), by {roster.assigned.how}. Exactly one neutral is assigned.
                    </p>
                  ) : (
                    <p>No neutral is assigned yet. Your choice: {roster.claimantChoice >= 0 || roster.respondentChoice >= 0 ? "recorded" : "none"}; strikes done by: {roster.strikesDone.join(", ") || "nobody yet"}.</p>
                  )}
                  <ul className="flex flex-col gap-3" data-testid="roster-neutrals">
                    {roster.neutrals.map((neutral) => (
                      <li key={neutral.id} className="rounded border p-3" data-testid={`roster-neutral-${neutral.id}`}>
                        <p>
                          <strong>{neutral.name}</strong> — {neutral.kind}; licence: {neutral.licence}; jurisdiction: {neutral.jurisdiction}
                        </p>
                        <p>
                          Conflict check: {neutral.conflict === "passed" ? "passed" : neutral.conflict === "failed" ? "did not pass" : "not checked yet"}
                          {neutral.struck ? "; struck (never assigned)" : ""}
                          {neutral.eligible ? "; eligible" : "; not eligible yet"}
                        </p>
                        {neutral.disclosureText !== null ? (
                          <p data-testid={`roster-disclosure-${neutral.id}`}>{neutral.disclosureText}</p>
                        ) : (
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doViewDisclosures(neutral.id)}>
                            View disclosures
                          </button>
                        )}
                        <p className="text-sm">
                          Disclosures shown to you: {neutral.disclosuresShownToYou ? "yes" : "no"}; shown to both parties: {neutral.disclosuresShownToBoth ? "yes" : "no"}.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={busy || roster.assigned !== null || !neutral.eligible || neutral.struck}
                            onClick={() => void doChooseNeutral(neutral.id)}
                          >
                            Choose this neutral
                          </button>
                          <button
                            type="button"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={busy || roster.assigned !== null || neutral.struck || roster.strikesDone.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                            onClick={() => void doStrikeNeutral(neutral.id)}
                          >
                            Strike this neutral
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doCheckRosterProfile(neutral.id)}>
                            Operator: check this profile (local dev)
                          </button>
                          <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunConflictCheck(neutral.id)}>
                            Run conflict check (local dev)
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border px-3 py-1 disabled:opacity-40"
                      disabled={busy || roster.assigned !== null || roster.strikesDone.includes(myRole === "respondent" ? "Respondent" : "Claimant")}
                      onClick={() => void doFinishStrikes()}
                    >
                      Done striking
                    </button>
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doAssignRosterByPlatform()}>
                      Platform assigns the first eligible neutral (local dev step)
                    </button>
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || roster.assigned !== null} onClick={() => void doAssignRosterAfterStrikes()}>
                      Assign after strikes (local dev step)
                    </button>
                  </div>
                  <p className="text-sm">
                    The operator and platform buttons are local dev steps on this machine only; production admin
                    authentication and a real recruited roster are blocked on the owner. A party sees only conflict
                    pass/fail and disclosures here, never a neutral&apos;s affiliations.
                  </p>
                </>
              )}
              {rosterMessage !== undefined && <p role="status" data-testid="roster-result">{rosterMessage}</p>}
            </section>
          )}
          {signedIn?.role === "reviewer" && (
            <section aria-label="Reviewer queue" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Human review queue (local dev reviewer)</h2>
              <p>
                Proposals that need review wait here — $50k and over unless both parties or the clause turned review off, a
                sampled or flagged case below $50k, an escalated cross-check, or a leak-held candidate — and none is
                delivered until you approve it. Approve, edit, or send it back. The neutral for a dispute comes from
                roster selection, and only the assigned neutral&apos;s reviewer account may decide a dispute; parties never see this queue.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doLoadReview()}>
                  Load the review queue and this dispute&apos;s detail
                </button>
              </div>
              {reviewQueue.length === 0 ? (
                <p data-testid="review-queue-empty">No proposals are waiting for review.</p>
              ) : (
                <ul className="list-disc pl-6" data-testid="review-queue">
                  {reviewQueue.map((entry) => (
                    <li key={entry.disputeId}>
                      Dispute <code>{entry.disputeId}</code> — proposal version {entry.version}, ${entry.amount.toLocaleString("en-US")}, {entry.reason}
                      {entry.heldForReviewer ? " (leak-held, no draft yet)" : ""}, phase {entry.phase}
                      {entry.neutralName !== null ? `, assigned neutral ${entry.neutralName} (${entry.assignedVia})` : ""}
                    </li>
                  ))}
                </ul>
              )}
              {reviewDetail !== undefined && (
                <article data-testid="review-detail" className="flex flex-col gap-2 rounded border p-3">
                  <h3 className="font-semibold">This dispute&apos;s queued proposal</h3>
                  {reviewDetail.entry === null ? (
                    <p>Nothing on this dispute is waiting for review right now.</p>
                  ) : (
                    <p>
                      Waiting because: {reviewDetail.entry.reason}; version {reviewDetail.entry.version}
                      {reviewDetail.sampleDrawn ? `; sample drawn: ${reviewDetail.sampled ? "sampled for review" : "not sampled"}` : ""}.
                    </p>
                  )}
                  {reviewDetail.crossCheck !== null && (
                    <p data-testid="review-cross-check">
                      Cross-check (reviewer only): the second model {reviewDetail.crossCheck.provider} ({reviewDetail.crossCheck.model}) produced merits {money(reviewDetail.crossCheck.merits)} beside the first model&apos;s {money(reviewDetail.crossCheck.firstMerits)}
                      {reviewDetail.crossCheck.escalated ? "; the gap above 10% escalated this proposal to you before approval" : "; the gap did not exceed 10%"}. The second number is shown only here, never in the parties&apos; proposal.
                    </p>
                  )}
                  {reviewDetail.original !== null && (
                    <>
                      <div>
                        <h4 className="font-semibold">The AI original (preserved in the audit record)</h4>
                        <p className="whitespace-pre-wrap" data-testid="review-original-deal-terms">
                          {reviewDetail.original.dealTerms}
                        </p>
                        <p>Original bytes hash: <code>{reviewDetail.originalHash}</code></p>
                      </div>
                      <label htmlFor="review-edit-deal-terms">
                        Edited deal terms (optional; blank keeps the original)
                        <textarea id="review-edit-deal-terms" rows={3} className="ml-2 block w-full rounded border px-2 py-1" value={reviewEditDealTerms} onChange={(e) => setReviewEditDealTerms(e.target.value)} />
                      </label>
                      <label htmlFor="review-edit-reasoning">
                        Edited reasoning (optional; blank keeps the original)
                        <textarea id="review-edit-reasoning" rows={3} className="ml-2 block w-full rounded border px-2 py-1" value={reviewEditReasoning} onChange={(e) => setReviewEditReasoning(e.target.value)} />
                      </label>
                      <p className="text-sm">An edit is recorded beside the AI original, is leak-checked again before it can be approved, and cannot change the merits number or the cited evidence. The edited version is the one delivered.</p>
                    </>
                  )}
                  {reviewDetail.heldCandidateDealTerms !== null && reviewDetail.original === null && (
                    <p className="whitespace-pre-wrap" data-testid="review-held-candidate">
                      Leak-held candidate (reviewer only): {reviewDetail.heldCandidateDealTerms}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {dispute?.terms.mode === "ModeD" ? (
                      <p data-testid="mode-d-no-approve">
                        In Mode D this draft is not approved for delivery: adopt it as your own award with the Mode D steps below, or send it back.
                      </p>
                    ) : (
                      <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doApproveReview()}>
                        Approve{reviewEditDealTerms.trim() !== "" || reviewEditReasoning.trim() !== "" ? " with my edits" : ""}
                      </button>
                    )}
                    <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doSendBackReview()}>
                      Send back to the run
                    </button>
                  </div>
                  {dispute?.terms.mode === "ModeD" && (
                    <div className="flex flex-col gap-2" data-testid="mode-d-arbitrator">
                      <p>
                        Mode D: this AI draft becomes an award only when you, the assigned arbitrator, adopt it as your own reasoned award and sign it.
                        No award issues without your named adoption — and a missing party never makes it a default award.
                      </p>
                      <p data-testid="mode-d-status">
                        Outside material disclosed to the parties: {dispute.outsideMaterialDisclosed ? "yes" : "not yet"}.
                        {dispute.california ? ` California: personal decision confirmed: ${dispute.personalDecisionConfirmed ? "yes" : "not yet"}.` : ""}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) ? ` Verification decided by the arbitrator: ${dispute.verificationDecided ? "yes" : "not yet"}.` : ""}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" data-testid="disclose-outside-material" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.outsideMaterialDisclosed} onClick={() => void doDiscloseOutsideMaterial()}>
                          Disclose AI material from outside the record to the parties
                        </button>
                        {dispute.california && (
                          <button type="button" data-testid="confirm-personal-decision" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy || dispute.personalDecisionConfirmed} onClick={() => void doConfirmPersonalDecision()}>
                            Confirm I decide personally (SB 574)
                          </button>
                        )}
                        {!(dispute.verified.includes("Claimant") && dispute.verified.includes("Respondent")) && (
                          <>
                            <button type="button" data-testid="run-company-checks" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doRunBothCompanyChecks()}>
                              Run both companies&apos; checks
                            </button>
                            <button
                            type="button"
                            data-testid="decide-verification"
                            className="rounded border px-3 py-1 disabled:opacity-40"
                            disabled={
                              busy ||
                              dispute.verificationDecided ||
                              !((!dispute.verified.includes("Claimant") &&
                                dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Claimant" && entry.passed === false)) ||
                                (!dispute.verified.includes("Respondent") &&
                                  dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Respondent" && entry.passed === false))) ||
                                !dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Claimant") ||
                                !dispute.log.some((entry) => entry.tag === "CompanyVerifiedEntry" && entry.party === "Respondent")
                            }
                            onClick={() => void doDecideVerification()}
                          >
                              Record my verification decision
                            </button>
                          </>
                        )}
                        <button type="button" data-testid="adopt-award" className="rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void doAdoptAward()}>
                          Adopt as my own award and sign it
                        </button>
                      </div>
                      {awardMessage !== undefined && (
                        <p role="status" data-testid="award-result">
                          {awardMessage}
                        </p>
                      )}
                    </div>
                  )}
                  {reviewDetail.assignedNeutralName !== null && (
                    <p>
                      Assigned neutral (roster): {reviewDetail.assignedNeutralName} — {reviewDetail.assignedReviewerEmail}
                    </p>
                  )}
                </article>
              )}
              {reviewMessage !== undefined && <p role="status" data-testid="review-result">{reviewMessage}</p>}
            </section>
          )}
          {(dispute.demo || demoRun !== undefined) && (shownDemo !== undefined || isUploadRun) && demoRun !== undefined && (
            <section aria-label="Demo run" className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{shownTitle}</h2>
              <p role="status" data-testid="demo-progress">{runLabel(demoRun)}</p>
              <p>
                Model: {demoRun.config.provider} ({demoRun.config.model}), US-only processing requested (inference_geo: "us"); data terms
                confirmed: {demoRun.config.termsConfirmed ? "yes" : "no"}.{" "}
                {isUploadRun
                  ? "The demo answers are recorded responses over your uploaded documents, which are deleted within 7 days."
                  : "The demo answers are recorded responses; the demo dispute holds no customer data."}{" "}
                Legal citations are checked before a step is shown, and unverified ones are flagged, never presented as established law.
              </p>
              {demoRun.stage !== "done" && (
                <button type="button" className="self-start rounded border px-3 py-1 disabled:opacity-40" disabled={busy} onClick={() => void resumeDemo()}>
                  Continue the demo run
                </button>
              )}
              <div>
                <h3 className="font-semibold">Shared record</h3>
                <ol className="list-decimal pl-6">
                  {shownEvidence.map((item) => (
                    <li key={item.id}>
                      Evidence {item.id} ({item.title}, submitted by {item.owner}): {item.text}
                    </li>
                  ))}
                </ol>
              </div>
              {isUploadRun && uploaded.length > 0 && (
                <div>
                  <h3 className="font-semibold">Uploaded documents</h3>
                  <ul className="list-disc pl-6">
                    {uploaded.map((doc) => (
                      <li key={doc.id} data-testid="uploaded-document">
                        {doc.title} ({doc.language}) — Original (authoritative):{" "}
                        {doc.extraction === "extracted" ? doc.extractedText : "text could not be extracted from this scanned or unreadable document"}
                        {doc.translation !== undefined && <span> AI translation (recorded demo translation): {doc.translation}</span>}
                      </li>
                    ))}
                  </ul>
                  {deletionLog.length > 0 && (
                    <p data-testid="deletion-log">Deletion log (no document content): {deletionLog.map((entry) => JSON.stringify(entry)).join("; ")}</p>
                  )}
                </div>
              )}
              {demoRun.claimantCase !== undefined && (
                <article>
                  <h3 className="font-semibold">The claimant's case ({shownClaimant})</h3>
                  <p>{demoRun.claimantCase.text}</p>
                  <p>Cites evidence: {demoRun.claimantCase.evidence.join(", ")}</p>
                  {claimantChecks.length > 0 && (
                    <>
                      <p>Legal citations, checked before this case was shown:</p>
                      {citationList(claimantChecks)}
                    </>
                  )}
                </article>
              )}
              {demoRun.respondentCase !== undefined && (
                <article>
                  <h3 className="font-semibold">The respondent's case ({shownRespondent})</h3>
                  <p>{demoRun.respondentCase.text}</p>
                  <p>Cites evidence: {demoRun.respondentCase.evidence.join(", ")}</p>
                  {respondentChecks.length > 0 && (
                    <>
                      <p>Legal citations, checked before this case was shown:</p>
                      {citationList(respondentChecks)}
                    </>
                  )}
                </article>
              )}
              {demoRun.neutral !== undefined && (
                <article>
                  <h3 className="font-semibold">Neutral step — demo, not a proposal</h3>
                  <p>
                    Merits number: <strong data-testid="demo-merits">{money(demoRun.neutral.merits)}</strong>
                  </p>
                  <div data-testid="demo-reasoning">
                    {demoRun.neutral.reasoning.split("\n").map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                  <p data-testid="demo-citations">
                    Evidence citations recorded in the audit log:{" "}
                    {demoRun.neutral.evidence
                      .map((evidenceId) => {
                        const item = shownEvidence.find((doc) => doc.id === evidenceId);
                        return item === undefined ? `Evidence ${evidenceId}` : `Evidence ${evidenceId} (${item.title})`;
                      })
                      .join(", ")}
                  </p>
                  <div data-testid="legal-citations">
                    <p className="font-semibold">Legal citations in this proposal, checked before it was shown:</p>
                    {neutralChecks.length === 0 ? (
                      <p>No legal citations were cited.</p>
                    ) : (
                      citationList(neutralChecks)
                    )}
                    {neutralChecks.length > 0 &&
                      (presentsAsEstablished(neutralChecks) ? (
                        <p>Every legal citation above was verified, so this proposal presents them as established law.</p>
                      ) : (
                        <p>
                          Not every legal citation was verified. Unverified citations are flagged above and are not presented as
                          established law.
                        </p>
                      ))}
                  </div>
                </article>
              )}
              {failures.length > 0 && (
                <p data-testid="citation-failures">
                  Checker failures (logged) are unverified, not a pass:{" "}
                  {failures.map((check) => check.citation).join("; ")}
                </p>
              )}
            </section>
          )}
          <section aria-label="Events" className="flex flex-wrap gap-2">
            {shownSteps.map((step) => (
              <button
                key={step.label}
                type="button"
                className="rounded border px-3 py-1 disabled:opacity-40"
                disabled={busy || !enabled(dispute, step.event, step.by)}
                onClick={() => void take(step)}
              >
                {step.label} ({step.by.toLowerCase()})
              </button>
            ))}
          </section>
          <section aria-label="Audit log">
            <h2 className="text-lg font-semibold">Audit log</h2>
            {dispute.log.length === 0 ? (
              <p>Nothing has happened yet.</p>
            ) : (
              <ol className="list-decimal pl-6" data-testid="audit-log">
                {dispute.log.map((entry, index) => (
                  <li key={index}>{describe(entry)}</li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </main>
  );
}
