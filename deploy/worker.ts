// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/providers.md, "Story: Switch a provider on for customer data"; spec/records.md, "A demo upload is deleted within 7 days"
// The Cloudflare Worker: one durable object per dispute (design doc section 14), each holding that dispute's state
// machine in its own SQLite-backed storage through the shell of src/dispute.vibe.
//
//   POST /api/disputes             a new dispute, still a blank draft; answers its id and state
//   GET  /api/disputes/:id         the dispute's state, audit log included
//   POST /api/disputes/:id/events  an event, sent by the party the `x-acting-as` header names (src/acting.auth.vibe)
//   POST /api/disputes/:id/demo-run/start  open a ready-made demo dispute; the advocates and neutral step run
//   POST /api/disputes/:id/demo-run/step   one step of that run at a time, so progress shows between steps; each
//                                          step's legal citations are checked and logged before the step is shown
//   GET  /api/disputes/:id/demo-run        the run kept so far, for a page that comes back to it
//   POST /api/disputes/:id/demo-upload     a visitor's own demo documents, behind the providers switch; stored
//                                          encrypted in this dispute's object and deleted within 7 days
//   GET  /api/disputes/:id/demo-upload     the switch state and this dispute's uploaded documents
//   GET  /api/uploads/status               the upload switch state, with the notice and privilege warning
//   POST /api/uploads/switch               the operator's switch steps, through the providers machine, local only
import { DurableObject } from "cloudflare:workers";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type { AppEnv } from "../alchemy.run.ts";
import type { Dispute } from "../gen/dispute.ts";
import { advocateInput, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import { ACTING_AS, actingAs } from "../src/acting.auth.vibe";
import { checkCitations, recordedCitationChecker, type CitationCheck, type CitationSource } from "../src/citations.ts";
import { demoCase, demoDocs, type DemoEvidence, type DemoId } from "../src/demo.ts";
import { EncryptedDocumentStore, base64ToBytes, kvAdapter, textBytes } from "../src/documents.ts";
import { current, dispute, received } from "../src/dispute.vibe";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT, submitDemoUpload, uploadGate } from "../src/uploads.ts";
import {
  buildAdvocatePrompt,
  buildNeutralPrompt,
  recordedModel,
  modelConfig,
  type AdvocateOutput,
  type NeutralOutput,
} from "../src/model.ts";

const MAX_BODY_BYTES = 16 * 1024;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const DISPUTE_ID = /^[0-9a-f]{64}$/;
const RUN_KEY = "demoRun";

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
  demoId: DemoId | "upload";
  stage: Stage;
  claimantCase?: AdvocateOutput;
  respondentCase?: AdvocateOutput;
  neutral?: NeutralOutput;
  citationLog?: CitationCheck[];
}

type Sender = NonNullable<ReturnType<typeof actingAs>>;

/** The durable object's synchronous key-value storage, seen as the Web Storage that Effect's KeyValueStore reads. */
const storageOver = (kv: SyncKvStorage): Storage => {
  const keys = () => [...kv.list<string>()].map(([key]) => key);
  return {
    getItem: (key) => kv.get<string>(key) ?? null,
    setItem: (key, value) => kv.put(key, value),
    removeItem: (key) => void kv.delete(key),
    clear: () => keys().forEach((key) => kv.delete(key)),
    key: (index) => keys()[index] ?? null,
    get length() {
      return keys().length;
    },
  };
};

/** One dispute: its state machine, kept in this object's storage, changed only by an event the rules allow. */
export class DisputeObject extends DurableObject<AppEnv> {
  private readonly runtime = ManagedRuntime.make(
    Layer.provide(dispute, KeyValueStore.layerStorage(() => storageOver(this.ctx.storage.kv))),
  );

  private readRun(): StoredRun | undefined {
    const raw = this.ctx.storage.kv.get<string>(RUN_KEY);
    return raw === undefined ? undefined : (JSON.parse(raw) as StoredRun);
  }

  private saveRun(run: StoredRun): void {
    this.ctx.storage.kv.put(RUN_KEY, JSON.stringify(run));
  }

  private documentStore(): EncryptedDocumentStore {
    return new EncryptedDocumentStore(kvAdapter(this.ctx.storage.kv));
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
    const outcome = await submitDemoUpload(
      store,
      uploadGate,
      recordedModel(),
      {
        amount: typeof body.amount === "number" ? body.amount : 0,
        language: typeof body.language === "string" ? body.language : undefined,
        noticeAcknowledged: body.noticeAcknowledged === true,
        privilegeWarningSeen: body.privilegeWarningSeen === true,
        documents,
      },
      Date.now(),
    );
    if (!outcome.ok) {
      const status = outcome.reason === "uploads-off" || outcome.reason === "already-deleted" ? 409 : 400;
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

  override async alarm(): Promise<void> {
    await this.documentStore().sweep(Date.now());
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
    if (result.ok) return { state: result.state };
    return { error: result.error, status: result.status, state: result.state ?? (await this.stateNow()) };
  }

  private runAnswer(state: Dispute, run: StoredRun | undefined, status = 200): Response {
    const config =
      run?.demoId === "upload" ? { ...modelConfig, termsConfirmed: uploadGate.status().termsConfirmed } : modelConfig;
    return json({ accepted: status === 200, state, run: run ?? null, config, uploads: uploadGate.status() }, status);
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
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return json({ error: "not JSON" }, 400);
    }

    if (action === "start") {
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
      const opened = await this.apply({ type: "openDemo", amount: upload ? (await store.amount()) ?? 0 : demo?.amount ?? 0 }, by);
      if ("error" in opened) return this.runAnswer(opened.state, undefined, opened.status);
      const run: StoredRun = { demoId: upload ? "upload" : demo?.id ?? "upload", stage: "claimant" };
      this.saveRun(run);
      return this.runAnswer(opened.state, run);
    }

    if (action !== "step") return json({ error: "method not allowed" }, 405);
    const run = this.readRun();
    if (run === undefined) return json({ error: "no demo run was started for this dispute" }, 404);
    if (run.stage === "done") return this.runAnswer(await this.stateNow(), run);
    const store = this.documentStore();
    await store.sweep(Date.now());
    const demo = run.demoId === "upload" ? undefined : demoCase(run.demoId);
    if (run.demoId !== "upload" && demo === undefined) return json({ error: "no such demo dispute" }, 400);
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
    const evidence: readonly DemoEvidence[] = demo === undefined ? uploadedEvidence : demo.evidence;
    const docs = demo === undefined ? evidence.map(({ id, owner, tier }) => ({ id, owner, tier })) : demoDocs(demo);
    const model = recordedModel();
    const checker = recordedCitationChecker();
    const checked = async (source: CitationSource, citations: readonly string[]): Promise<CitationCheck[]> => [
      ...(await checkCitations(checker, source, citations)).checks,
    ];
    try {
      if (run.stage === "claimant" || run.stage === "respondent") {
        const side = run.stage === "claimant" ? "Claimant" : "Respondent";
        const built = advocateInput(docs, side, "Merits");
        const prompt = buildAdvocatePrompt(built, evidence);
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
        run.demoId === "upload"
          ? `${basePrompt}\nAmount in dispute: $${((await store.amount()) ?? 0).toLocaleString("en-US")}`
          : basePrompt;
      const neutral = await model.neutral({ input, claimantCase, respondentCase, prompt });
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

  override async fetch(request: Request): Promise<Response> {
    const upload = /^\/api\/disputes\/[^/]+\/demo-upload$/.exec(new URL(request.url).pathname);
    if (upload !== null) return this.demoUpload(request);
    const demo = /^\/api\/disputes\/[^/]+\/demo-run(?:\/(start|step))?$/.exec(new URL(request.url).pathname);
    if (demo !== null) return this.demoRun(request, demo[1]);
    if (request.method === "GET") return json({ state: await this.runtime.runPromise(current()) });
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
    return this.runtime.runPromise(
      received(input, by).pipe(
        Effect.map(({ state, out }) => json({ accepted: true, state, out })),
        Effect.catchTags({
          Rejected: ({ state }) => Effect.succeed(json({ accepted: false, error: "the rules do not allow this event now", state }, 409)),
          NotAnEvent: () => Effect.succeed(json({ accepted: false, error: "not an event" }, 400)),
        }),
      ),
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/disputes" && request.method === "POST") {
      const id = env.DISPUTES.newUniqueId();
      const answer = await env.DISPUTES.get(id).fetch(new Request(url, { method: "GET" }));
      const { state } = (await answer.json()) as { state: unknown };
      return json({ id: id.toString(), state }, 201);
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
      let stub: DurableObjectStub;
      try {
        stub = env.DISPUTES.get(env.DISPUTES.idFromString(id));
      } catch {
        return json({ error: "no such dispute" }, 404);
      }
      return stub.fetch(request);
    }
    return json({ error: "not found" }, 404);
  },
} satisfies ExportedHandler<AppEnv>;
