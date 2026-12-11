// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "The audit log is append-only"
// The Worker of deploy/worker.ts in local workerd, as `pnpm dev` runs it: two disputes, each in its own durable object,
// one filed and closed, the other untouched, and requests the Worker must refuse.
import path from "node:path";
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { resolveStage, workerOnlyProviders } from "vibestack/alchemy";
import Stack from "../alchemy.run.ts";
import type { Dispute } from "../gen/dispute.ts";
import { sampleFiling } from "../src/lifecycle.ts";

const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });
const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers, dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(Stack));
afterAll(destroy(Stack));

const call = (url: string, init?: RequestInit) =>
  Effect.promise(async () => {
    const response = await fetch(url, init);
    return { status: response.status, body: (await response.json()) as { id?: string; state?: Dispute; error?: string } };
  });

const send = (base: string, id: string, by: string, event: unknown) =>
  call(`${base}/api/disputes/${id}/events`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-acting-as": by },
    body: JSON.stringify(event),
  });

test("one durable object per dispute: a dispute is filed and closed, another stays a blank draft", Effect.gen(function* () {
  const outputs = yield* stack;
  const base = String(outputs?.url).replace(/\/$/, "");
  const first = yield* call(`${base}/api/disputes`, { method: "POST" });
  const second = yield* call(`${base}/api/disputes`, { method: "POST" });
  expect(first.status).toBe(201);
  expect(first.body.state?.phase).toBe("Draft");
  const id = first.body.id ?? "";
  expect(id).not.toBe(second.body.id);

  const filed = yield* send(base, id, "Claimant", { type: "file", filing: sampleFiling });
  expect(filed.status).toBe(200);
  expect(filed.body.state?.phase).toBe("Filed");
  const closed = yield* send(base, id, "Claimant", { type: "giveFailureNotice" });
  expect(closed.body.state?.phase).toBe("Released");
  expect(closed.body.state?.log.map((entry) => entry.tag)).toEqual(["FiledEntry", "FailureNoticeEntry"]);

  const refused = yield* send(base, id, "Claimant", { type: "pay" });
  expect(refused.status).toBe(409);
  expect(refused.body.state?.log).toEqual(closed.body.state?.log);
  expect((yield* send(base, id, "Nobody", { type: "pay" })).status).toBe(401);
  expect((yield* send(base, id, "Claimant", { type: "nonsense" })).status).toBe(400);
  expect((yield* call(`${base}/api/disputes/not-an-id`)).status).toBe(404);

  const kept = yield* call(`${base}/api/disputes/${id}`);
  expect(kept.body.state).toEqual(closed.body.state);
  const untouched = yield* call(`${base}/api/disputes/${second.body.id}`);
  expect(untouched.body.state?.phase).toBe("Draft");
  expect(untouched.body.state?.log).toEqual([]);
}));
