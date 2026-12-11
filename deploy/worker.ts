// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/citations.md, "Story: Check every citation before a proposal is shown"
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
import { DurableObject } from "cloudflare:workers";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type { AppEnv } from "../alchemy.run.ts";
import type { Dispute } from "../gen/dispute.ts";
import { advocateInput, citesOnlySharedRecord, meritsInput } from "../gen/submissions.ts";
import { ACTING_AS, actingAs } from "../src/acting.auth.vibe";
import { checkCitations, recordedCitationChecker, type CitationCheck, type CitationSource } from "../src/citations.ts";
import { demoCase, demoDocs, type DemoId } from "../src/demo.ts";
import { current, dispute, received } from "../src/dispute.vibe";
import {
  buildAdvocatePrompt,
  buildNeutralPrompt,
  recordedModel,
  modelConfig,
  type AdvocateOutput,
  type NeutralOutput,
} from "../src/model.ts";

const MAX_BODY_BYTES = 16 * 1024;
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
  demoId: DemoId;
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
    return json({ accepted: status === 200, state, run: run ?? null, config: modelConfig }, status);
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
      const demoId = (input as { demoId?: unknown } | null)?.demoId;
      const demo = typeof demoId === "string" ? demoCase(demoId) : undefined;
      if (demo === undefined) return json({ error: "no such demo dispute" }, 400);
      const existing = this.readRun();
      if (existing !== undefined) return this.runAnswer(await this.stateNow(), existing, 409);
      const opened = await this.apply({ type: "openDemo", amount: demo.amount }, by);
      if ("error" in opened) return this.runAnswer(opened.state, undefined, opened.status);
      const run: StoredRun = { demoId: demo.id, stage: "claimant" };
      this.saveRun(run);
      return this.runAnswer(opened.state, run);
    }

    if (action !== "step") return json({ error: "method not allowed" }, 405);
    const run = this.readRun();
    if (run === undefined) return json({ error: "no demo run was started for this dispute" }, 404);
    if (run.stage === "done") return this.runAnswer(await this.stateNow(), run);
    const demo = demoCase(run.demoId);
    if (demo === undefined) return json({ error: "no such demo dispute" }, 400);
    const docs = demoDocs(demo);
    const model = recordedModel();
    const checker = recordedCitationChecker();
    const checked = async (source: CitationSource, citations: readonly string[]): Promise<CitationCheck[]> => [
      ...(await checkCitations(checker, source, citations)).checks,
    ];
    try {
      if (run.stage === "claimant" || run.stage === "respondent") {
        const side = run.stage === "claimant" ? "Claimant" : "Respondent";
        const built = advocateInput(docs, side, "Merits");
        const prompt = buildAdvocatePrompt(built, demo.evidence);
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
      const prompt = buildNeutralPrompt(input, claimantCase, respondentCase, demo.evidence);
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
    const match = /^\/api\/disputes\/([^/]+)((?:\/events)|(?:\/demo-run(?:\/(?:start|step))?))?$/.exec(url.pathname);
    if (match) {
      const [, id = "", suffix] = match;
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      const postOnly = suffix === "/events" || suffix === "/demo-run/start" || suffix === "/demo-run/step";
      if (postOnly !== (request.method === "POST")) return json({ error: "method not allowed" }, 405);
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
