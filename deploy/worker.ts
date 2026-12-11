// spec/dispute.md, "Story: File a dispute"
// The Cloudflare Worker: one durable object per dispute (design doc section 14), each holding that dispute's state
// machine in its own SQLite-backed storage through the shell of src/dispute.vibe.
//
//   POST /api/disputes             a new dispute, still a blank draft; answers its id and state
//   GET  /api/disputes/:id         the dispute's state, audit log included
//   POST /api/disputes/:id/events  an event, sent by the party the `x-acting-as` header names (src/acting.auth.vibe)
import { DurableObject } from "cloudflare:workers";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type { AppEnv } from "../alchemy.run.ts";
import { ACTING_AS, actingAs } from "../src/acting.auth.vibe";
import { current, dispute, received } from "../src/dispute.vibe";

const MAX_BODY_BYTES = 16 * 1024;
const DISPUTE_ID = /^[0-9a-f]{64}$/;

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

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

  override async fetch(request: Request): Promise<Response> {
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
    const match = /^\/api\/disputes\/([^/]+)(\/events)?$/.exec(url.pathname);
    if (match) {
      const [, id = "", events] = match;
      if (!DISPUTE_ID.test(id)) return json({ error: "no such dispute" }, 404);
      if ((events !== undefined) !== (request.method === "POST")) return json({ error: "method not allowed" }, 405);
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
