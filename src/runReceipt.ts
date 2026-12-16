import type { Actor } from "../gen/submissions.ts";
import { advocateInput, meritsInput } from "../gen/submissions.ts";
import type { CitationCheck } from "./citations.ts";
import { buildAdvocatePrompt, buildNeutralPrompt, type AdvocateOutput, type ModelConfig } from "./model.ts";
import { CURRENT_PROMPT_SET_VERSION, promptSetSha256, promptSetVersion } from "./promptRegistry.ts";

export interface ReceiptDocumentInput {
  readonly id: number;
  readonly owner: Actor;
  readonly title: string;
  readonly text: string;
}

export interface ReceiptDocumentDigest {
  readonly id: number;
  readonly owner: Actor;
  readonly title: string;
  readonly sha256: string;
}

export interface ReceiptPromptEntry {
  readonly step: "claimant-merits" | "respondent-merits" | "neutral-merits";
  readonly label: string;
  readonly prompt: string;
  readonly sha256: string;
}

export interface ReceiptPromptSetRef {
  readonly version: number;
  readonly effectiveDate: string;
  readonly sha256: string;
  readonly path: string;
}

export interface AiRunReceiptData {
  readonly schemaVersion: 1;
  readonly mode: "demo" | "live";
  readonly promptSet: ReceiptPromptSetRef;
  readonly model: {
    readonly provider: ModelConfig["provider"];
    readonly version: string;
    readonly region: "US-only";
    readonly termsConfirmed: boolean;
  };
  readonly proposalVersion?: number;
  readonly proposalHash?: string;
  readonly retries: {
    readonly count: number;
    readonly detail: string;
  };
  readonly leakCheck?: {
    readonly status: "passed" | "regenerated-passed" | "held-for-reviewer";
    readonly summary: string;
  };
  readonly crossCheck?: {
    readonly ran: boolean;
    readonly escalated: boolean;
  };
  readonly sharedInputs: readonly ReceiptDocumentDigest[];
  readonly prompts: readonly ReceiptPromptEntry[];
  readonly symmetricAdvocatePrompts: boolean;
  readonly citations: {
    readonly total: number;
    readonly verified: number;
    readonly unverified: number;
  };
}

export interface BuildReceiptArgs {
  readonly mode: "demo" | "live";
  readonly config: ModelConfig;
  readonly sharedDocuments: readonly ReceiptDocumentInput[];
  readonly claimantCase?: AdvocateOutput;
  readonly respondentCase?: AdvocateOutput;
  readonly amountInDispute?: number;
  readonly citations: readonly CitationCheck[];
  readonly proposalVersion?: number;
  readonly proposalHash?: string;
  readonly regenerated?: boolean;
  readonly leakStatus?: "passed" | "regenerated-passed" | "held-for-reviewer";
  readonly crossCheckRan?: boolean;
  readonly escalated?: boolean;
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Builds an inspectable, SHA-256-hashed AI Run Receipt for the merits pipeline using the exact same
 * prompt builders (`buildAdvocatePrompt` / `buildNeutralPrompt`) that execute on the server.
 * Only shared-record inputs enter the merits prompts; confidential materials and private limits are never included.
 */
export async function buildAiRunReceipt(args: BuildReceiptArgs): Promise<AiRunReceiptData> {
  const sortedDocs = [...args.sharedDocuments].sort((a, b) => a.id - b.id);
  const docsMeta = sortedDocs.map((doc) => ({
    id: doc.id,
    owner: doc.owner,
    tier: "Shared" as const,
  }));
  const evidenceForPrompt = sortedDocs.map((doc) => ({
    id: doc.id,
    owner: doc.owner,
    tier: "Shared" as const,
    title: doc.title,
    text: doc.text,
  }));

  const sharedInputs: ReceiptDocumentDigest[] = await Promise.all(
    sortedDocs.map(async (doc) => ({
      id: doc.id,
      owner: doc.owner,
      title: doc.title,
      sha256: await sha256Hex(`${doc.id}\n${doc.owner}\n${doc.title}\n${doc.text}`),
    })),
  );

  const claimantInput = advocateInput(docsMeta, "Claimant", "Merits");
  const respondentInput = advocateInput(docsMeta, "Respondent", "Merits");
  const claimantPrompt = buildAdvocatePrompt(claimantInput, evidenceForPrompt);
  const respondentPrompt = buildAdvocatePrompt(respondentInput, evidenceForPrompt);

  const normalizeAdvocateRole = (prompt: string, side: "Claimant" | "Respondent"): string =>
    prompt.replace(
      `You are the advocate for the ${side}. Build the strongest case for the ${side}`,
      "You are the advocate for the <SIDE>. Build the strongest case for the <SIDE>",
    );
  const symmetricAdvocatePrompts =
    normalizeAdvocateRole(claimantPrompt, "Claimant") === normalizeAdvocateRole(respondentPrompt, "Respondent");

  const prompts: ReceiptPromptEntry[] = [
    {
      step: "claimant-merits",
      label: "Claimant advocate (merits)",
      prompt: claimantPrompt,
      sha256: await sha256Hex(claimantPrompt),
    },
    {
      step: "respondent-merits",
      label: "Respondent advocate (merits)",
      prompt: respondentPrompt,
      sha256: await sha256Hex(respondentPrompt),
    },
  ];

  if (args.claimantCase !== undefined && args.respondentCase !== undefined) {
    const meritsIn = meritsInput(docsMeta);
    const baseNeutral = buildNeutralPrompt(meritsIn, args.claimantCase, args.respondentCase, evidenceForPrompt);
    const neutralPrompt =
      args.amountInDispute !== undefined && args.mode === "live"
        ? `${baseNeutral}\nAmount in dispute: $${args.amountInDispute.toLocaleString("en-US")}`
        : baseNeutral;
    prompts.push({
      step: "neutral-merits",
      label: "Neutral step (merits)",
      prompt: neutralPrompt,
      sha256: await sha256Hex(neutralPrompt),
    });
  }

  const verified = args.citations.filter((c) => c.result === "Verified").length;
  const total = args.citations.length;
  const unverified = total - verified;

  const retryCount = args.regenerated === true || args.leakStatus === "regenerated-passed" ? 1 : 0;
  const retryDetail =
    retryCount === 0
      ? "0 regenerations (first candidate passed)"
      : "1 regeneration (first deal-terms candidate flagged by leak check and regenerated without confidential inputs)";

  const leakCheck =
    args.leakStatus === undefined
      ? undefined
      : {
          status: args.leakStatus,
          summary:
            args.leakStatus === "passed"
              ? "Passed on the first candidate"
              : args.leakStatus === "regenerated-passed"
                ? "Flagged first candidate; regenerated without confidential inputs and passed"
                : "Held for human reviewer (not delivered)",
        };

  const activePromptSet = promptSetVersion(CURRENT_PROMPT_SET_VERSION)!;
  const promptSetHash = await promptSetSha256(activePromptSet);

  return {
    schemaVersion: 1,
    mode: args.mode,
    promptSet: {
      version: activePromptSet.version,
      effectiveDate: activePromptSet.effectiveDate,
      sha256: promptSetHash,
      path: `/prompts/v${activePromptSet.version}`,
    },
    model: {
      provider: args.config.provider,
      version: args.config.model,
      region: "US-only",
      termsConfirmed: args.config.termsConfirmed,
    },
    proposalVersion: args.proposalVersion,
    proposalHash: args.proposalHash,
    retries: {
      count: retryCount,
      detail: retryDetail,
    },
    leakCheck,
    crossCheck:
      args.crossCheckRan === undefined
        ? undefined
        : {
            ran: args.crossCheckRan,
            escalated: args.escalated === true,
          },
    sharedInputs,
    prompts,
    symmetricAdvocatePrompts,
    citations: {
      total,
      verified,
      unverified,
    },
  };
}
