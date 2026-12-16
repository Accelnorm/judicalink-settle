// spec/clause.md, "Story: Tick the options of a clause"; spec/clause.md, "A clause sets the mode, the cost penalty, the fee allocation, the model and review"; spec/rulebook.md, "Story: Publish the Platform Rules"; spec/rulebook.md, "A published Rules version never changes, and earlier versions stay readable"; spec/dispute.md, "A dispute filed under a clause takes the clause's settings"; spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Cross-check a large dispute with a second model"; spec/dispute.md, "The cross-check runs only above $1M, when a party or the clause turned it on"; spec/dispute.md, "A gap above X% reaches the reviewer before approval"; spec/models.md, "Story: A second model checks large disputes"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "The respondent's unpaid share is never a debt"; spec/dispute.md, "The audit log is append-only"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/fees.md, "The fee tier is set by the amount in dispute"; spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/submissions.md, "Story: Submit material in three tiers"; spec/submissions.md, "Story: Private limits"; spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "At most 3 rounds"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "An extension takes both parties"; spec/dispute.md, "A release is recorded in the log with its close date"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "A new version cancels partial signatures"; spec/dispute.md, "A fully signed version never changes"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "Non-participation leads to an award on the evidence, never a default award"; spec/dispute.md, "AI-generated material from outside the record is disclosed before the arbitrator relies on it"; spec/dispute.md, "A California seat or governing law needs the arbitrator's confirmation that they decide personally, or filing is refused"; spec/records.md, "Story: Seal the rejected proposal for a later tribunal"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
// Citations are shown per the spec's rules: a citation is presented as established law only when the checker
// verified it, and a checker failure is unverified and logged, never a pass.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Dispute } from "../gen/dispute.ts";
import { enabled } from "../gen/dispute.ts";
import { modelVersion } from "../gen/models.ts";
import type { ClauseTerms, ReviewSetting } from "../gen/clause.ts";
import { buildModelClause, type ClauseVariant } from "./clauseContent.ts";
import { BrowserInjectedWallet, WalletStandardSolanaWallet, discoverWalletStandardWallets, type EthereumInjectedProvider, type SolanaMemoInstruction } from "./sealed.ts";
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
  loadPromptsCatalog,
  loadRulesCatalog,
  loadRulesVersion,
  type PlatformRulesCatalog,
  type PromptSetCatalog,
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
import { Badge, Button, Eyebrow, PartyDot, Section, Steps, panel } from "./components.tsx";
import { failedChecks } from "./citations.ts";
import { demoCase, type DemoCase } from "./demo.ts";
import { steps, type Step } from "./lifecycle.ts";
import { NOTICE_TEXT } from "./uploads.ts";

import { disputeSteps, fileBase64, money, stage } from "./helpers.tsx";
import type { ScreenContext } from "./appContext.ts";
import { HumanStepScreen } from "./screens/HumanStep.tsx";
import { AiAssistantApprovalScreen } from "./screens/AiAssistantApproval.tsx";
import { ClauseBuilderScreen } from "./screens/ClauseBuilder.tsx";
import { FilingScreen } from "./screens/Filing.tsx";
import { DemoCasesScreen } from "./screens/DemoCases.tsx";
import { UploadDemoScreen } from "./screens/UploadDemo.tsx";
import { PaymentScreen } from "./screens/Payment.tsx";
import { ServiceScreen } from "./screens/Service.tsx";
import { RespondentNoticeScreen } from "./screens/RespondentNotice.tsx";
import { SubmissionsScreen } from "./screens/Submissions.tsx";
import { LiveRunScreen } from "./screens/LiveRun.tsx";
import { RoundsScreen } from "./screens/Rounds.tsx";
import { SigningScreen } from "./screens/Signing.tsx";
import { NeutralChoiceScreen } from "./screens/NeutralChoice.tsx";
import { ReviewQueueScreen } from "./screens/ReviewQueue.tsx";
import { DemoRunScreen } from "./screens/DemoRun.tsx";
import { AuditLogScreen } from "./screens/AuditLog.tsx";
import { AiTransparencyScreen } from "./screens/AiTransparency.tsx";
import { HomeScreen } from "./screens/Home.tsx";
import { RulesScreen } from "./screens/Rules.tsx";
import { VerificationScreen } from "./screens/Verification.tsx";
export { describe } from "./helpers.tsx";

type Route =
  | { readonly kind: "home" }
  | { readonly kind: "walkthrough" }
  | { readonly kind: "demo" }
  | { readonly kind: "verification" }
  | { readonly kind: "clause" }
  | { readonly kind: "rules"; readonly version?: number; readonly asOf?: string }
  | { readonly kind: "ai-transparency"; readonly version?: number; readonly asOf?: string }
  | { readonly kind: "file" }
  | { readonly kind: "review" }
  | { readonly kind: "dispute"; readonly id: string }
  | { readonly kind: "human-step"; readonly token: string }
  | { readonly kind: "not-found"; readonly path: string };

const titleFor = (route: Route): string =>
  route.kind === "walkthrough"
    ? "Walkthrough — Judicalink Settle"
    : route.kind === "demo"
      ? "Demo — Judicalink Settle"
    : route.kind === "verification"
      ? "Formal Verification — Judicalink Settle"
    : route.kind === "clause"
      ? "Clause builder — Judicalink Settle"
      : route.kind === "rules"
        ? route.version !== undefined
          ? `Platform Rules v${route.version} — Judicalink Settle`
          : "Platform Rules — Judicalink Settle"
        : route.kind === "ai-transparency"
          ? route.version !== undefined
            ? `AI Transparency (Prompts v${route.version}) — Judicalink Settle`
            : "AI Transparency — Judicalink Settle"
        : route.kind === "file"
          ? "Settle with AI — Judicalink Settle"
          : route.kind === "review"
            ? "Neutral review — Judicalink Settle"
            : route.kind === "dispute"
              ? "Dispute — Judicalink Settle"
              : route.kind === "human-step"
                ? "Human step — Judicalink Settle"
                : route.kind === "not-found"
                  ? "Page not found — Judicalink Settle"
                  : "Judicalink Settle";

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const parseRoute = (pathname: string, search: string, hash: string): Route => {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/") {
    const legacy = /^#([0-9a-f]{64})$/.exec(hash)?.[1];
    return legacy === undefined ? { kind: "home" } : { kind: "dispute", id: legacy };
  }
  if (path === "/walkthrough") return { kind: "walkthrough" };
  if (path === "/demo") return { kind: "demo" };
  if (path === "/verification") return { kind: "verification" };
  if (path === "/clause") return { kind: "clause" };
  if (path === "/rules") {
    const params = new URLSearchParams(search);
    const vRaw = params.get("version");
    const asOfRaw = params.get("asOf")?.trim();
    if (vRaw !== null && /^\d+$/.test(vRaw) && Number(vRaw) > 0) {
      return { kind: "rules", version: Number(vRaw) };
    }
    if (asOfRaw !== undefined && asOfRaw !== "") {
      return { kind: "rules", asOf: asOfRaw };
    }
    return { kind: "rules" };
  }
  const rulesVersionMatch = /^\/rules\/v?(\d+)$/.exec(path);
  if (rulesVersionMatch !== null && Number(rulesVersionMatch[1]) > 0) {
    return { kind: "rules", version: Number(rulesVersionMatch[1]) };
  }
  if (path === "/ai-transparency" || path === "/prompts") {
    const params = new URLSearchParams(search);
    const vRaw = params.get("version");
    const asOfRaw = params.get("asOf")?.trim();
    if (vRaw !== null && /^\d+$/.test(vRaw) && Number(vRaw) > 0) {
      return { kind: "ai-transparency", version: Number(vRaw) };
    }
    if (asOfRaw !== undefined && asOfRaw !== "") {
      return { kind: "ai-transparency", asOf: asOfRaw };
    }
    return { kind: "ai-transparency" };
  }
  const promptsVersionMatch = /^\/prompts\/v?(\d+)$/.exec(path);
  if (promptsVersionMatch !== null && Number(promptsVersionMatch[1]) > 0) {
    return { kind: "ai-transparency", version: Number(promptsVersionMatch[1]) };
  }
  if (path === "/file") return { kind: "file" };
  if (path === "/review") return { kind: "review" };
  const humanStep = /^\/human-steps\/([^/]+)$/.exec(path);
  if (humanStep !== null) {
    const token = decodeSegment(humanStep[1] ?? "");
    return token === "demo" ? { kind: "walkthrough" } : { kind: "human-step", token };
  }
  const dispute = /^\/disputes\/([^/]+)$/.exec(path);
  if (dispute !== null) return { kind: "dispute", id: decodeSegment(dispute[1] ?? "") };
  return { kind: "not-found", path };
};

let cachedRouteKey = "";
let cachedRoute: Route = { kind: "home" };
const currentRoute = (): Route => {
  if (typeof window === "undefined") return cachedRoute;
  const key = `${location.pathname}${location.search}${location.hash}`;
  if (key !== cachedRouteKey) {
    cachedRouteKey = key;
    cachedRoute = parseRoute(location.pathname, location.search, location.hash);
  }
  return cachedRoute;
};

const routeSubscribers = new Set<() => void>();
let routeEffect: ((route: Route) => void) | undefined;
const subscribeToRoute = (onChange: () => void) => {
  const handler = () => {
    const parsed = currentRoute();
    if (parsed.kind === "dispute" && location.pathname === "/") history.replaceState(null, "", `/disputes/${parsed.id}`);
    routeEffect?.(currentRoute());
    onChange();
  };
  window.addEventListener("popstate", handler);
  window.addEventListener("hashchange", handler);
  routeSubscribers.add(handler);
  return () => {
    window.removeEventListener("popstate", handler);
    window.removeEventListener("hashchange", handler);
    routeSubscribers.delete(handler);
  };
};
const notifyRouteSubscribers = () => {
  routeSubscribers.forEach((handler) => handler());
};
const navigateTo = (path: string) => {
  if (typeof window === "undefined") return;
  if (`${location.pathname}${location.search}${location.hash}` === path) {
    window.scrollTo(0, 0);
    return;
  }
  history.pushState(null, "", path);
  document.title = titleFor(currentRoute());
  window.scrollTo(0, 0);
  notifyRouteSubscribers();
};


/**
 * A dispute's page: create one, then send it the events of the lifecycle; each button is offered exactly when the
 * rules allow its event, and the state and the audit log shown are what the dispute's durable object keeps.
 * @model spec/dispute.md
 */
export function App() {
  const route = useSyncExternalStore(subscribeToRoute, currentRoute);
  const [id, setId] = useState<string | undefined>(() => {
    const initial = currentRoute();
    return initial.kind === "dispute" ? initial.id : undefined;
  });
  const [dispute, setDispute] = useState<Dispute>();
  const [demoRun, setDemoRun] = useState<DemoRun>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [openMenu, setOpenMenu] = useState<"explore" | "resources" | undefined>(undefined);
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
  const [mcpAccess, setMcpAccess] = useState<"read-only" | "read-write">("read-only");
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
  const [rulesCatalog, setRulesCatalog] = useState<PlatformRulesCatalog>();
  const [promptsCatalog, setPromptsCatalog] = useState<PromptSetCatalog>();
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
  const runFor = useRef<string | undefined>(undefined);
  const loadDisputeData = (forId: string) => {
    const before = changes.current;
    load(forId).then(
      (d) => changes.current === before && setDispute(d),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoRun(forId).then(
      (r) => changes.current === before && setDemoRun(r),
      (e: unknown) => changes.current === before && setError(String(e)),
    );
    loadDemoUpload(forId).then(
      (u) => {
        if (changes.current !== before) return;
        setUploaded(u.documents);
        setDeletionLog(u.deletionLog);
        setUploadStatus({ uploads: u.uploads, notice: u.notice, privilegeWarning: u.privilegeWarning });
      },
      () => undefined,
    );
    loadSubmissions(forId).then(
      (view) => changes.current === before && setScoped(view),
      () => undefined,
    );
    loadLiveRun(forId).then(
      (stored) => changes.current === before && setLiveRun(stored),
      () => undefined,
    );
    loadGeminiRealAllowed(forId).then(
      (allowed) => changes.current === before && setGeminiAllowed(allowed),
      () => undefined,
    );
    loadProposal(forId).then(
      (stored) => changes.current === before && setLiveProposal(stored),
      () => undefined,
    );
    loadReleaseNotices(forId).then(
      (notices) => changes.current === before && setReleaseNotices(notices),
      () => undefined,
    );
  };
  const clearDisputeState = () => {
    setDispute(undefined);
    setDemoRun(undefined);
    setUploaded([]);
    setDeletionLog([]);
    setScoped(undefined);
    setLiveRun(undefined);
    setGeminiAllowed(false);
    setLiveProposal(undefined);
    setRespondentNotices([]);
    setRoster(undefined);
    setReviewDetail(undefined);
    setReleaseNotices([]);
    setPaymentCheckout(undefined);
    setPaymentMessage(undefined);
    setServeMessage(undefined);
    setRespondentMessage(undefined);
    setSubMessage(undefined);
    setSubTitle("");
    setSubText("");
    setSubLimit("");
    setSubPrivilegeSeen(false);
    setLiveMessage(undefined);
    setReviewMessage(undefined);
    setReviewEditDealTerms("");
    setReviewEditReasoning("");
    setRosterMessage(undefined);
    setConfirmingFailure(false);
    setExtensionUntil("");
    setRoundsMessage(undefined);
    setSealedView(undefined);
    setSealedMessage(undefined);
    setAnchorBuildText(undefined);
    setAnchorTxId("");
    setReleasedProposalBytes(undefined);
    setAuthorityConfirmed(false);
    setCompanyLegalName("");
    setSignMessage(undefined);
    setSettlementAgreement(undefined);
    setAwardView(undefined);
    setAwardDisclosure(undefined);
    setAwardMessage(undefined);
  };
  const handleRouteChange = (nextRoute: Route) => {
    document.title = titleFor(nextRoute);
    window.scrollTo(0, 0);
    if (nextRoute.kind !== "dispute") return;
    setId(nextRoute.id);
    if (nextRoute.id === opened.current) return;
    opened.current = nextRoute.id;
    changes.current += 1;
    setError(undefined);
    clearDisputeState();
    loadDisputeData(nextRoute.id);
  };
  const navigate = (path: string) => navigateTo(path);
  const openDispute = (disputeId: string) => {
    if (disputeId === opened.current) {
      setId(disputeId);
      navigateTo(`/disputes/${disputeId}`);
      return;
    }
    opened.current = disputeId;
    changes.current += 1;
    setId(disputeId);
    setError(undefined);
    clearDisputeState();
    loadDisputeData(disputeId);
    navigateTo(`/disputes/${disputeId}`);
  };
  useEffect(() => {
    history.scrollRestoration = "manual";
    routeEffect = handleRouteChange;
    const initial = currentRoute();
    document.title =
      initial.kind === "home" && typeof window !== "undefined" && location.hash.startsWith("#mcp-authorize?")
        ? "Approve an AI assistant — Judicalink Settle"
        : titleFor(initial);
    if (initial.kind === "dispute" && location.pathname === "/") {
      history.replaceState(null, "", `/disputes/${initial.id}`);
      notifyRouteSubscribers();
    }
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
        if (me.role === "reviewer") {
          loadReviewQueue().then(
            (queue) => changes.current === before && setReviewQueue(queue),
            () => undefined,
          );
        }
      },
      () => undefined,
    );
    loadRulesCatalog().then(
      (catalog) => {
        if (changes.current !== before || catalog === undefined) return;
        setRulesCatalog(catalog);
        setRulesVersion(catalog.inForceVersion);
        const current = catalog.versions.find((item) => item.version === catalog.inForceVersion);
        if (current !== undefined) setRulesText(current);
      },
      () => undefined,
    );
    loadPromptsCatalog().then(
      (catalog) => {
        if (changes.current !== before || catalog === undefined) return;
        setPromptsCatalog(catalog);
      },
      () => undefined,
    );
    const first = opened.current;
    if (first !== undefined) loadDisputeData(first);
    return () => {
      if (routeEffect === handleRouteChange) routeEffect = undefined;
    };
  }, []);

  // While an event is on its way, the events are not offered and another click does nothing; New dispute stays offered.
  const pending = useRef(false);
  const run = async (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    runFor.current = opened.current;
    changes.current += 1;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (opened.current !== runFor.current && opened.current !== undefined) {
        clearDisputeState();
        setError(undefined);
        loadDisputeData(opened.current);
      }
      pending.current = false;
      setBusy(false);
    }
  };

  const open = () =>
    run(async () => {
      const openedAtCreate = opened.current;
      const made = await create();
      if (opened.current !== openedAtCreate) return;
      setId(made.id);
      opened.current = made.id;
      runFor.current = made.id;
      clearDisputeState();
      setDispute(made.state);
      navigateTo(`/disputes/${made.id}`);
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
      setAccountMessage("Account created, not verified yet. Open the preview inbox below, follow its verification link, then sign in.");
    });

  const doLogIn = () =>
    run(async () => {
      const answer = await logIn(accountEmail, accountPassword);
      setAccount(answer.user);
      setSignedIn(answer.user);
      setAccountMessage(answer.user.emailVerified ? "Signed in." : "Signed in, but your email is not verified yet: follow the verification link in the preview inbox, then sign in again.");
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
      setClauseCopied("Copied: paste the clause into your contract. It is marked DRAFT until legal review is complete.");
    } catch {
      setClauseCopied("Copying was blocked in this browser: select the clause text and copy it yourself. It is marked DRAFT until legal review is complete.");
    }
  };

  const doFile = () =>
    run(async () => {
      setFilingMessage(undefined);
      const openedAtFiling = opened.current;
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
      if (opened.current !== openedAtFiling) {
        await refreshDashboard();
        return;
      }
      setId(filed.id);
      opened.current = filed.id;
      runFor.current = filed.id;
      clearDisputeState();
      setDispute(filed.state);
      const filedTerms = filed.state.terms;
      const clauseModelLabel =
        filedTerms.model.tag === "DefaultModel" ? "the default model" : `${filedTerms.model.provider} (${modelVersion(filedTerms.model.provider)}) named by the clause`;
      const clauseReviewLabel =
        filedTerms.review === "ReviewAlways" ? "human review always" : filedTerms.review === "ReviewOff" ? "human review off under the clause" : "human review as the Rules require";
      setFilingMessage(
        filingBasis === "clause"
          ? `Filed under the clause as ${filingMode === "ModeD" ? "an arbitrator award (a named human arbitrator adopts and signs the award)" : "a settlement proposal (binding when both parties sign)"}, seat ${filingSeat}${filingSeat === "California" ? " (restricted under SB 574)" : " (the default seat)"}, with the clause's settings applied: ${filedTerms.costPenalty ? "cost penalty on" : "no cost penalty"}, ${clauseModelLabel}, ${clauseReviewLabel}. Fee ${filed.fee === QUOTED ? "quoted (over $5M; the operator sets it before anyone pays)" : `shares fixed at filing — claimant $${claimantShare(filed.fee, filedTerms.claimantPercent)}, respondent $${respondentShare(filed.fee, filedTerms.claimantPercent)} (${filedTerms.claimantPercent}%/${100 - filedTerms.claimantPercent} of the total $${2 * filed.fee})`}${filingMode === "ModeD" ? ", including the fixed arbitrator fee for this tier" : ""} (tier ${filed.tier}), Platform Rules v${filed.rulesVersion} pinned, phase ${filed.phase}.`
          : `Filed as an invitation: nothing proceeds until the respondent records agreement. Fee per party ${filed.fee === QUOTED ? "quoted (over $5M; the operator sets it before anyone pays)" : `$${filed.fee}`} (tier ${filed.tier}), Platform Rules v${filed.rulesVersion} pinned, phase ${filed.phase}.`,
      );
      navigateTo(`/disputes/${filed.id}`);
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
          : "Submitted. The other side sees only shared-record material; your confidential submission is shown only to you, your own advocate for deal terms, the neutral step and the reviewer.",
      );
    });

  const doStartLive = () =>
    run(async () => {
      if (id === undefined) return;
      const progress = await startLiveRun(id);
      changes.current += 1;
      setDispute(progress.state);
      setLiveRun(progress.run);
      setLiveMessage("Live run started. Run the next step to build the claimant's merits case from the shared record only.");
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
          ? "Held for a human reviewer: the leak check flagged the candidate, regeneration without confidential inputs still flagged, and nothing was drafted or delivered."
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
          "No injected Ethereum wallet was found in this browser. Open this page in a wallet browser, or sign the built transaction in your own wallet app and paste its transaction id below. Nothing was sent.",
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

  const doSignProposal = (details?: { readonly signerName?: string; readonly signerTitle?: string }) =>
    run(async () => {
      if (id === undefined) return;
      if (!authorityConfirmed) throw new Error("Tick the authority statement first; nothing was signed.");
      const answer = await signProposal(id, {
        signerName: details?.signerName,
        signerTitle: details?.signerTitle,
        signerEmail: signedIn?.email,
      });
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

  const doLoadReviewQueue = () =>
    run(async () => {
      setReviewQueue(await loadReviewQueue());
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
      applyRosterAnswer(await checkRosterProfile(id, neutral), "Profile checked and recorded for this dispute.");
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
        `Checkout started for your share: $${checkout.amountCents / 100} (${checkout.currency}). Confirm the preview payment below to record it; no real charge is made.`,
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
        `Served on the respondent by ${served.notice.method} (preview mode — no external email was sent): ${served.notice.deliveryEvidence}. Proof of service is in the audit log below before the joining deadline starts: join by day ${served.state.joinBy}. The notice links Platform Rules v${served.notice.rulesVersion}, pinned at filing.`,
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
    if (opened.current !== forId) return;
    let currentRun = first;
    setDemoRun(currentRun);
    while (currentRun.stage !== "done") {
      const progress = await stepDemo(forId);
      if (opened.current !== forId) return;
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
        const openedAtCreate = opened.current;
        const made = await create();
        if (opened.current !== openedAtCreate) return;
        targetId = made.id;
        targetState = made.state;
        opened.current = made.id;
        runFor.current = made.id;
        clearDisputeState();
        setId(made.id);
        setDispute(made.state);
        setDemoRun(undefined);
      }
      const started = await startDemo(targetId, demo.id);
      if (opened.current !== targetId) return;
      changes.current += 1;
      setDispute(started.state);
      opened.current = targetId;
      navigateTo(`/disputes/${targetId}`);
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
        const openedAtCreate = opened.current;
        const made = await create();
        if (opened.current !== openedAtCreate) return;
        targetId = made.id;
        targetState = made.state;
        opened.current = made.id;
        runFor.current = made.id;
        clearDisputeState();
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
      if (opened.current !== targetId) return;
      setUploaded(reply.documents);
      setDeletionLog(reply.deletionLog);
      setUploadStatus({ uploads: reply.uploads, notice: reply.notice, privilegeWarning: reply.privilegeWarning });
      const started = await startUploadDemo(targetId);
      if (opened.current !== targetId) return;
      changes.current += 1;
      setDispute(started.state);
      opened.current = targetId;
      navigateTo(`/disputes/${targetId}`);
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
                  ? "Adopt the arbitrator award"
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


  const screenContext: ScreenContext = {
    id,
    setId,
    dispute,
    setDispute,
    demoRun,
    setDemoRun,
    busy,
    setBusy,
    error,
    setError,
    uploadStatus,
    setUploadStatus,
    uploaded,
    setUploaded,
    deletionLog,
    setDeletionLog,
    files,
    setFiles,
    amountText,
    setAmountText,
    language,
    setLanguage,
    uploader,
    setUploader,
    noticeSeen,
    setNoticeSeen,
    privilegeSeen,
    setPrivilegeSeen,
    account,
    setAccount,
    signedIn,
    setSignedIn,
    accountEmail,
    setAccountEmail,
    accountPassword,
    setAccountPassword,
    inbox,
    setInbox,
    dashboard,
    setDashboard,
    mcpAccess,
    setMcpAccess,
    mcpScopeMode,
    setMcpScopeMode,
    mcpDisputes,
    setMcpDisputes,
    mcpMessage,
    setMcpMessage,
    mcpClientInfo,
    setMcpClientInfo,
    apiTokens,
    setApiTokens,
    tokenName,
    setTokenName,
    tokenAccess,
    setTokenAccess,
    tokenScope,
    setTokenScope,
    tokenDisputes,
    setTokenDisputes,
    tokenSecretOnce,
    setTokenSecretOnce,
    tokenMessage,
    setTokenMessage,
    humanStepMessage,
    setHumanStepMessage,
    humanStepPreview,
    setHumanStepPreview,
    humanStepAuthority,
    setHumanStepAuthority,
    rulesVersion,
    setRulesVersion,
    accountMessage,
    setAccountMessage,
    filingKind,
    setFilingKind,
    claimantName,
    setClaimantName,
    claimantCompany,
    setClaimantCompany,
    respondentCompany,
    setRespondentCompany,
    relatedEntities,
    setRelatedEntities,
    respondentName,
    setRespondentName,
    respondentEmail,
    setRespondentEmail,
    claimantPlace,
    setClaimantPlace,
    respondentPlace,
    setRespondentPlace,
    filingAmount,
    setFilingAmount,
    filingBasis,
    setFilingBasis,
    filingMode,
    setFilingMode,
    filingCostPenalty,
    setFilingCostPenalty,
    filingFeeAllocation,
    setFilingFeeAllocation,
    filingClauseModel,
    setFilingClauseModel,
    filingReview,
    setFilingReview,
    clauseVariant,
    setClauseVariant,
    builderMode,
    setBuilderMode,
    builderCostPenalty,
    setBuilderCostPenalty,
    builderFeeAllocation,
    setBuilderFeeAllocation,
    builderModel,
    setBuilderModel,
    builderReview,
    setBuilderReview,
    clauseCopied,
    setClauseCopied,
    rulesText,
    setRulesText,
    filingSeat,
    setFilingSeat,
    filingCaSafeguards,
    setFilingCaSafeguards,
    clauseReference,
    setClauseReference,
    contractFile,
    setContractFile,
    filingNoticeSeen,
    setFilingNoticeSeen,
    filingMessage,
    setFilingMessage,
    paymentCheckout,
    setPaymentCheckout,
    paymentMessage,
    setPaymentMessage,
    respondentNotices,
    setRespondentNotices,
    serveMessage,
    setServeMessage,
    respondentMessage,
    setRespondentMessage,
    scoped,
    setScoped,
    subTier,
    setSubTier,
    subKind,
    setSubKind,
    subTitle,
    setSubTitle,
    subText,
    setSubText,
    subFile,
    setSubFile,
    subLimit,
    setSubLimit,
    subPrivilegeSeen,
    setSubPrivilegeSeen,
    subMessage,
    setSubMessage,
    liveRun,
    setLiveRun,
    geminiAllowed,
    setGeminiAllowed,
    liveProposal,
    setLiveProposal,
    liveMessage,
    setLiveMessage,
    reviewQueue,
    setReviewQueue,
    reviewDetail,
    setReviewDetail,
    reviewEditDealTerms,
    setReviewEditDealTerms,
    reviewEditReasoning,
    setReviewEditReasoning,
    reviewMessage,
    setReviewMessage,
    roster,
    setRoster,
    rosterMessage,
    setRosterMessage,
    confirmingFailure,
    setConfirmingFailure,
    extensionUntil,
    setExtensionUntil,
    roundsMessage,
    setRoundsMessage,
    releaseNotices,
    setReleaseNotices,
    sealedView,
    setSealedView,
    sealedMessage,
    setSealedMessage,
    anchorBuildText,
    setAnchorBuildText,
    anchorChain,
    setAnchorChain,
    ethereumWalletAddress,
    setEthereumWalletAddress,
    solanaWalletAddress,
    setSolanaWalletAddress,
    anchorTxId,
    setAnchorTxId,
    releasedProposalBytes,
    setReleasedProposalBytes,
    authorityConfirmed,
    setAuthorityConfirmed,
    companyLegalName,
    setCompanyLegalName,
    signMessage,
    setSignMessage,
    settlementAgreement,
    setSettlementAgreement,
    awardView,
    setAwardView,
    awardDisclosure,
    setAwardDisclosure,
    awardMessage,
    setAwardMessage,
    mcpAuthorizeParams,
    builderTerms,
    modelClause,
    shownDemo,
    isUploadRun,
    shownTitle,
    shownClaimant,
    shownRespondent,
    shownEvidence,
    uploadsOn,
    uploadSwitchText,
    isFiledReal,
    myRole,
    gatedForFiled,
    shownSteps,
    latestNotice,
    claimantChecks,
    respondentChecks,
    neutralChecks,
    failures,
    humanStepToken,
    humanStepKind,
    humanStepFiling,
    humanStepText,
    humanStepActionLabel,
    run,
    navigate,
    openDispute,
    open,
    take,
    refreshDashboard,
    refreshReview,
    doSignUp,
    doLogIn,
    doLogOut,
    showInbox,
    doVerify,
    copyModelClause,
    doFile,
    doSubmitSubmission,
    doStartLive,
    doStepLive,
    doFlagForReview,
    doAskReviewOff,
    doChooseModel,
    doAskCrossCheck,
    doWithdrawCrossCheck,
    doRespondToProposal,
    doAskExtension,
    doGiveFailureNotice,
    doLoadSealedRecord,
    doBuildAnchor,
    doInjectedEthereumAnchor,
    doWalletStandardSolanaAnchor,
    doFakeWalletAnchor,
    doRecordAnchorTx,
    doAskToUnseal,
    doSignProposal,
    doLoadAgreement,
    downloadAgreement,
    doLoadReview,
    doLoadReviewQueue,
    doApproveReview,
    doSendBackReview,
    doAwardStep,
    doDiscloseOutsideMaterial,
    doConfirmPersonalDecision,
    doDecideVerification,
    doRunMyCompanyCheck,
    doRunBothCompanyChecks,
    doAdoptAward,
    doLoadAward,
    doLoadAwardDisclosure,
    applyRosterAnswer,
    doViewDisclosures,
    doChooseNeutral,
    doStrikeNeutral,
    doFinishStrikes,
    doCheckRosterProfile,
    doRunConflictCheck,
    doAssignRosterByPlatform,
    doAssignRosterAfterStrikes,
    doStartPayment,
    doConfirmPayment,
    doServe,
    doRespondentStep,
    doShowNotice,
    continueDemo,
    openDemoCase,
    resumeDemo,
    uploadOwn,
    refreshTokens,
    doCreateToken,
    doRevokeToken,
    doApproveMcp,
    doDenyMcp,
    doHumanStep,
  };
  const go = (path: string, basis?: "clause" | "invitation") => (event: { preventDefault: () => void; readonly button?: number; readonly metaKey?: boolean; readonly ctrlKey?: boolean; readonly shiftKey?: boolean; readonly altKey?: boolean }) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.metaKey === true || event.ctrlKey === true || event.shiftKey === true || event.altKey === true) return;
    event.preventDefault();
    setOpenMenu(undefined);
    if (basis !== undefined) setFilingBasis(basis);
    navigateTo(path);
  };
  const isFullBleed = (route.kind === "home" || route.kind === "verification") && mcpAuthorizeParams === undefined;
  const navLinkClass = (current: boolean) =>
    `rounded-sm no-underline hover:text-white ${current ? "font-semibold text-white underline underline-offset-4" : "text-soft"}`;
  const dropdownTriggerClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-sm text-sm transition-colors hover:text-white ${active ? "font-semibold text-white" : "text-soft"}`;
  const dropdownItemClass = (current: boolean) =>
    `flex flex-col gap-0.5 rounded-lg px-3 py-2 no-underline transition-colors ${current ? "bg-white/12 text-white" : "text-soft hover:bg-white/8 hover:text-white"}`;
  const pageHeadingClass = "font-display text-[32px] leading-[1.15] font-normal tracking-[-0.01em] sm:text-[40px]";
  return (
    <>
      <header className="site-header relative z-40 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex w-full max-w-wrap flex-wrap items-center gap-7 px-page-x py-4 max-md:px-4">
          <a href="/" onClick={go("/")} className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.01em] text-white no-underline">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />
            </svg>
            Judicalink Settle
          </a>
          <nav aria-label="Main" className="flex flex-grow flex-wrap items-center gap-[22px] text-sm">
            <a className={navLinkClass(route.kind === "home")} href="/" aria-current={route.kind === "home" ? "page" : undefined} onClick={go("/")}>Home</a>

            <div
              className="relative"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setOpenMenu((m) => (m === "explore" ? undefined : m));
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setOpenMenu(undefined);
              }}
            >
              <button
                type="button"
                aria-expanded={openMenu === "explore"}
                aria-haspopup="true"
                onClick={() => setOpenMenu((m) => (m === "explore" ? undefined : "explore"))}
                className={dropdownTriggerClass(route.kind === "walkthrough" || route.kind === "demo" || route.kind === "verification" || route.kind === "ai-transparency")}
              >
                <span>Explore</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`transition-transform ${openMenu === "explore" ? "rotate-180" : ""}`}
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {openMenu === "explore" && (
                <div className="absolute left-0 top-full z-50 w-64 pt-2">
                  <div className="flex flex-col gap-1 rounded-xl border border-night-line bg-night-2 p-1.5 shadow-2xl">
                    <a
                      href="/walkthrough"
                      aria-current={route.kind === "walkthrough" ? "page" : undefined}
                      onClick={go("/walkthrough")}
                      className={dropdownItemClass(route.kind === "walkthrough")}
                    >
                      <span className="text-[13px] font-semibold text-white">Walkthrough</span>
                      <span className="text-[11.5px] text-faint">Guided sample settlement conference</span>
                    </a>
                    <a
                      href="/demo"
                      aria-current={route.kind === "demo" ? "page" : undefined}
                      onClick={go("/demo")}
                      className={dropdownItemClass(route.kind === "demo")}
                    >
                      <span className="text-[13px] font-semibold text-white">Demo</span>
                      <span className="text-[11.5px] text-faint">Interactive live sandbox (coming soon)</span>
                    </a>
                    <a
                      href="/verification"
                      aria-current={route.kind === "verification" ? "page" : undefined}
                      onClick={go("/verification")}
                      className={dropdownItemClass(route.kind === "verification")}
                    >
                      <span className="text-[13px] font-semibold text-white">Formal Verification</span>
                      <span className="text-[11.5px] text-faint">Process rules checked in VibeStack</span>
                    </a>
                    <a
                      href="/ai-transparency"
                      aria-current={route.kind === "ai-transparency" ? "page" : undefined}
                      onClick={go("/ai-transparency")}
                      className={dropdownItemClass(route.kind === "ai-transparency")}
                    >
                      <span className="text-[13px] font-semibold text-white">AI Transparency</span>
                      <span className="text-[11.5px] text-faint">Run receipts, prompts &amp; verifiability</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            <div
              className="relative"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setOpenMenu((m) => (m === "resources" ? undefined : m));
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setOpenMenu(undefined);
              }}
            >
              <button
                type="button"
                aria-expanded={openMenu === "resources"}
                aria-haspopup="true"
                onClick={() => setOpenMenu((m) => (m === "resources" ? undefined : "resources"))}
                className={dropdownTriggerClass(route.kind === "clause" || route.kind === "rules")}
              >
                <span>Resources</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`transition-transform ${openMenu === "resources" ? "rotate-180" : ""}`}
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {openMenu === "resources" && (
                <div className="absolute left-0 top-full z-50 w-64 pt-2">
                  <div className="flex flex-col gap-1 rounded-xl border border-night-line bg-night-2 p-1.5 shadow-2xl">
                    <a
                      href="/clause"
                      aria-current={route.kind === "clause" ? "page" : undefined}
                      onClick={go("/clause")}
                      className={dropdownItemClass(route.kind === "clause")}
                    >
                      <span className="text-[13px] font-semibold text-white">Clause builder</span>
                      <span className="text-[11.5px] text-faint">Draft a pre-litigation contract clause</span>
                    </a>
                    <a
                      href="/rules"
                      aria-current={route.kind === "rules" ? "page" : undefined}
                      onClick={go("/rules")}
                      className={dropdownItemClass(route.kind === "rules")}
                    >
                      <span className="text-[13px] font-semibold text-white">Platform Rules</span>
                      <span className="text-[11.5px] text-faint">Versioned rules &amp; as-of date lookup</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {signedIn?.role === "reviewer" && (
              <a className={navLinkClass(route.kind === "review")} href="/review" aria-current={route.kind === "review" ? "page" : undefined} onClick={go("/review")}>Neutral review</a>
            )}
          </nav>
          {signedIn !== undefined ? (
            <a
              href="/file"
              onClick={go("/file")}
              className="flex items-center gap-2 rounded-sm text-[13px] text-soft no-underline hover:text-white"
              title="Open your account and dashboard"
            >
              {signedIn.role === "reviewer" ? (
                <PartyDot party="neutral" />
              ) : myRole === "claimant" ? (
                <PartyDot party="claimant" />
              ) : myRole === "respondent" ? (
                <PartyDot party="respondent" />
              ) : null}
              <span>{signedIn.email}</span>
            </a>
          ) : (
            <a
              href="/file"
              onClick={go("/file")}
              className="rounded-sm text-sm text-soft no-underline hover:text-white"
            >
              Sign in
            </a>
          )}
          <a
            href="/file"
            aria-current={route.kind === "file" ? "page" : undefined}
            onClick={go("/file")}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-btn bg-white px-4 py-2 text-sm font-semibold text-ink no-underline transition-colors hover:bg-paper"
          >
            <span>Settle with AI</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </a>
        </div>
      </header>
      <main
        className={
          isFullBleed
            ? "flex w-full flex-1 flex-col"
            : "mx-auto flex w-full max-w-wrap flex-1 flex-col gap-7 px-page-x py-page-y max-md:px-4 max-md:py-6"
        }
      >
      {error !== undefined && (
        <div className={isFullBleed ? "mx-auto w-full max-w-wrap px-page-x pt-6 max-md:px-4" : ""}>
          <p role="alert" className="rounded-xl border border-respondent-line bg-white px-[18px] py-3.5 text-sm text-[#9c430a]">
            {error}
          </p>
        </div>
      )}
      {route.kind === "human-step" ? (
        <>
          <HumanStepScreen context={screenContext} />
          <FilingScreen context={screenContext} />
        </>
      ) : mcpAuthorizeParams !== undefined ? (
        <>
          <AiAssistantApprovalScreen context={screenContext} />
          <FilingScreen context={screenContext} />
        </>
      ) : route.kind === "home" ? (
        <HomeScreen context={screenContext} />
      ) : route.kind === "walkthrough" ? (
        <>
          <h1 className="sr-only">Walkthrough</h1>
          <DemoCasesScreen context={screenContext} />
          <UploadDemoScreen context={screenContext} />
        </>
      ) : route.kind === "demo" ? (
        <Section label="Live demo" className={panel}>
          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <Eyebrow>Live sandbox</Eyebrow>
              <Badge variant="default">Coming soon</Badge>
            </div>
            <h1 className="font-display text-m leading-[1.06] sm:text-l">Live Demo</h1>
            <p className="max-w-[600px] text-lede leading-[1.5] text-ink-2">
              An interactive sandbox for your own documents opens once zero-retention, US-only AI terms are finalized. Try the walkthrough in the meantime.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="/walkthrough"
                onClick={go("/walkthrough")}
                className="rounded-btn bg-ink px-4 py-2.5 text-sm font-semibold text-white no-underline hover:opacity-90"
              >
                Explore the walkthrough →
              </a>
              <a
                href="/clause"
                onClick={go("/clause")}
                className="rounded-btn border border-line-2 bg-card px-4 py-2.5 text-sm font-semibold text-ink no-underline hover:bg-[#f8f9fb]"
              >
                Build a contract clause
              </a>
              <a
                href="/rules"
                onClick={go("/rules")}
                className="rounded-btn border border-line-2 bg-card px-4 py-2.5 text-sm font-semibold text-ink no-underline hover:bg-[#f8f9fb]"
              >
                Read Platform Rules
              </a>
            </div>
          </div>
        </Section>
      ) : route.kind === "verification" ? (
        <VerificationScreen
          onNavigate={(path, basis) => {
            if (basis !== undefined) setFilingBasis(basis);
            navigateTo(path);
          }}
        />
      ) : route.kind === "clause" ? (
        <ClauseBuilderScreen context={screenContext} onNavigate={navigateTo} />
      ) : route.kind === "rules" ? (
        <RulesScreen catalog={rulesCatalog} selectedVersion={route.version} asOf={route.asOf} onNavigate={navigateTo} />
      ) : route.kind === "ai-transparency" ? (
        <AiTransparencyScreen catalog={promptsCatalog} selectedVersion={route.version} asOf={route.asOf} onNavigate={navigateTo} />
      ) : route.kind === "file" ? (
        <FilingScreen context={screenContext} titleLevel={1} />
      ) : route.kind === "review" ? (
        <>
          <h1 className={pageHeadingClass}>Neutral review</h1>
          {signedIn?.role === "reviewer" ? (
            <ReviewQueueScreen context={screenContext} queueOnly />
          ) : (
            <Section label="Neutral review" className={panel}>
              <p>The review queue is for a signed-in reviewer.</p>
              <p>
                <a href="/file" onClick={go("/file")} className="font-semibold underline underline-offset-4">Sign in on the Settle with AI page</a>{" "}
                <span className="text-ink-2">if you have a reviewer account, or</span>{" "}
                <a href="/" onClick={go("/")} className="font-semibold underline underline-offset-4">go to the home page</a>.
              </p>
            </Section>
          )}
        </>
      ) : route.kind === "dispute" ? (
        <>
          {!(dispute?.demo === true && demoRun !== undefined) && (
            <h1 className={pageHeadingClass}>Dispute</h1>
          )}
          {dispute === undefined ? (
            <Section label="Dispute unavailable" className={panel}>
              {error === undefined ? (
                <p>Opening this dispute…</p>
              ) : (
                <>
                  <p>We could not open a dispute with this id. It may not exist, or you may not be signed in as a party to it.</p>
                  <p>
                    <a href="/" onClick={go("/")} className="font-semibold underline underline-offset-4">Go to the home page</a>{" "}
                    <span className="text-ink-2">or</span>{" "}
                    <a href="/file" onClick={go("/file")} className="font-semibold underline underline-offset-4">sign in on the Settle with AI page</a>.
                  </p>
                </>
              )}
            </Section>
          ) : (
            <>
          {!(dispute.demo && demoRun !== undefined) && (
            <Section label="State" id="dispute-state" className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex flex-wrap items-baseline gap-2">
                  <Eyebrow>Dispute reference</Eyebrow>
                  <code className="text-[12px] break-all text-muted" data-testid="dispute-id">{id}</code>
                </p>
                <Badge variant={dispute.phase === "Settled" || dispute.phase === "Awarded" ? "ok" : dispute.phase === "Released" ? "warn" : "claimant"}>
                  <span data-testid="stage">{stage(dispute)}</span>
                  <span className="sr-only"> (<code data-testid="phase">{dispute.phase}</code>)</span>
                </Badge>
              </div>
              {!dispute.demo && dispute.phase !== "Draft" && myRole !== undefined && (
                <Steps
                  label="Dispute progress"
                  steps={disputeSteps(dispute, myRole === "respondent" ? "Respondent" : "Claimant")}
                />
              )}
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Status</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-ink">{stage(dispute)}</dd>
                </div>
                <div className="rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Fee per party</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-ink">
                    {dispute.fee === QUOTED ? "Quoted (over $5M)" : dispute.fee === 0 ? "No fee set" : money(dispute.fee)}
                  </dd>
                </div>
                <div className="rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Proposal</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-ink">
                    {dispute.current.version === 0 ? "Not issued yet" : `Version ${dispute.current.version}`}
                  </dd>
                </div>
                <div className="rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Signatures</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-ink">
                    {dispute.signatures.length === 0 ? "None yet" : dispute.signatures.join(", ")}
                  </dd>
                </div>
              </dl>
              {dispute.demo && (
                <Badge variant="warn" data-testid="demo-stamp">
                  <strong>Sample run · non-binding.</strong> Nothing in this sample dispute can bind anyone, and signing is not offered.
                </Badge>
              )}
            </Section>
          )}
          {!dispute.demo && dispute.phase !== "Draft" && signedIn === undefined && (
            <Section label="Sign in" className={panel}>
              <p>Sign in to act on this dispute.</p>
              <p>
                <a href="/file" onClick={go("/file")} className="font-semibold underline underline-offset-4">Sign in on the Settle with AI page</a>{" "}
                <span className="text-ink-2">— then open this dispute from your list there.</span>
              </p>
            </Section>
          )}
          <PaymentScreen context={screenContext} />
          <ServiceScreen context={screenContext} />
          <RespondentNoticeScreen context={screenContext} />
          <SubmissionsScreen context={screenContext} />
          <LiveRunScreen context={screenContext} />
          <RoundsScreen context={screenContext} />
          <SigningScreen context={screenContext} />
          <NeutralChoiceScreen context={screenContext} />
          <ReviewQueueScreen context={screenContext} />
          <DemoRunScreen context={screenContext} onNavigate={navigateTo} />
          {!dispute.demo && (
            <details className="rounded-card border border-line bg-card p-5 shadow-card">
              <summary className="cursor-pointer text-sm font-semibold text-ink-2">
                Advanced state transitions (developer controls)
              </summary>
              <Section label="Events" className="mt-4 flex flex-row flex-wrap gap-2">
                {shownSteps.map((step) => (
                  <Button
                    key={step.label}
                    type="button"
                    disabled={busy || !enabled(dispute, step.event, step.by)}
                    onClick={() => void take(step)}
                  >
                    {step.label} ({step.by.toLowerCase()})
                  </Button>
                ))}
              </Section>
            </details>
          )}
          {dispute.demo ? (
            <details className="rounded-card border border-line bg-card p-5 shadow-card">
              <summary className="cursor-pointer text-sm font-semibold text-ink">
                View audit log ({dispute.log.length} {dispute.log.length === 1 ? "entry" : "entries"})
              </summary>
              <div className="mt-4">
                <AuditLogScreen context={screenContext} />
              </div>
            </details>
          ) : (
            <AuditLogScreen context={screenContext} />
          )}
            </>
          )}
        </>
      ) : (
        <Section label="Page not found" className={panel}>
          <h1 className={pageHeadingClass}>Page not found</h1>
          <p>
            There is no page at <code className="break-all">{route.path}</code>.
          </p>
          <p>
            <a href="/" onClick={go("/")} className="font-semibold underline underline-offset-4">Go to the home page</a>.
          </p>
        </Section>
      )}
      </main>
      <footer className="site-footer on-dark border-t border-white/10 bg-[#0a0c18] text-soft">
        <div className="mx-auto flex w-full max-w-wrap flex-col gap-10 px-page-x py-14 max-md:px-4 max-md:py-10">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
            <div className="flex flex-col gap-4 lg:col-span-4">
              <a
                href="/"
                onClick={go("/")}
                className="inline-flex items-center gap-2.5 self-start text-[17px] font-semibold tracking-[-0.01em] text-white no-underline"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />
                </svg>
                Judicalink Settle
              </a>
              <p className="max-w-[300px] text-[13px] leading-relaxed text-soft">
                Automated AI settlement conferences for US commercial disputes. Equal AI advocacy, human-only binding signatures.
              </p>
              <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[12px] font-medium text-soft">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ok" />
                US commercial &amp; investment disputes
              </span>
            </div>

            <div className="flex flex-col gap-3 lg:col-span-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Platform</h2>
              <ul className="flex flex-col gap-2.5 text-[13px]">
                <li>
                  <a href="/" onClick={go("/")} className="text-soft no-underline transition-colors hover:text-white">
                    Home
                  </a>
                </li>
                <li>
                  <a href="/walkthrough" onClick={go("/walkthrough")} className="text-soft no-underline transition-colors hover:text-white">
                    Interactive walkthrough
                  </a>
                </li>
                <li>
                  <a href="/demo" onClick={go("/demo")} className="text-soft no-underline transition-colors hover:text-white">
                    Live demo
                  </a>
                </li>
                <li>
                  <a href="/verification" onClick={go("/verification")} className="text-soft no-underline transition-colors hover:text-white">
                    Formal Verification
                  </a>
                </li>
                <li>
                  <a href="/clause" onClick={go("/clause")} className="text-soft no-underline transition-colors hover:text-white">
                    Clause builder
                  </a>
                </li>
                <li>
                  <a href="/rules" onClick={go("/rules")} className="text-soft no-underline transition-colors hover:text-white">
                    Platform Rules
                  </a>
                </li>
                <li>
                  <a href="/ai-transparency" onClick={go("/ai-transparency")} className="text-soft no-underline transition-colors hover:text-white">
                    AI Transparency
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 lg:col-span-3">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Start a Conference</h2>
              <ul className="flex flex-col gap-2.5 text-[13px]">
                <li>
                  <a href="/file" onClick={go("/file", "clause")} className="text-soft no-underline transition-colors hover:text-white">
                    Pre-litigation process
                  </a>
                </li>
                <li>
                  <a href="/file" onClick={go("/file", "invitation")} className="text-soft no-underline transition-colors hover:text-white">
                    Settlement conference for a live case
                  </a>
                </li>
                <li>
                  <a href="/file" onClick={go("/file")} className="text-soft no-underline transition-colors hover:text-white">
                    Sign in / Account dashboard
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 lg:col-span-3">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Disclosures</h2>
              <p className="text-[12px] leading-relaxed text-faint">
                Not a law firm or legal advice. Draft clauses require counsel review. Proposals bind only when every party signs the same version.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-white/10 pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
            <p>&copy; {new Date().getFullYear()} Judicalink Settle. All rights reserved.</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <a href="/rules" onClick={go("/rules")} className="text-faint no-underline transition-colors hover:text-white">
                Versioned Platform Rules
              </a>
              <span>Exportable Run Receipts</span>
              <span>90-day auto-deletion</span>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
