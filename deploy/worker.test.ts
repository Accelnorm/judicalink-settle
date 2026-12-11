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
import { CITATION_ERIE, CITATION_HOWEY, CITATION_MADE_UP } from "../src/citations.ts";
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

// spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "A demo dispute never reaches a signing or binding state"; spec/dispute.md, "Every proposal cites the evidence it relies on, all of it on the shared record"
test("a demo dispute runs step by step to a stamped proposal that cites its evidence and cannot be signed", Effect.gen(function* () {
  const outputs = yield* stack;
  const base = String(outputs?.url).replace(/\/$/, "");
  type RunBody = {
    id?: string;
    state?: Dispute;
    error?: string;
    run?: {
      stage?: string;
      claimantCase?: { text?: string };
      respondentCase?: { text?: string };
      neutral?: { merits?: number; evidence?: number[]; reasoning?: string };
      citationLog?: { citation?: string; source?: string; result?: string; shown?: string }[];
    } | null;
    config?: { provider?: string; model?: string; inferenceGeo?: string; termsConfirmed?: boolean };
  };
  const callRun = (url: string, init?: RequestInit) =>
    Effect.promise(async () => {
      const response = await fetch(url, init);
      return { status: response.status, body: (await response.json()) as RunBody };
    });
  const post = (path: string, by: string, body: unknown) =>
    callRun(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": by },
      body: JSON.stringify(body),
    });

  const made = yield* callRun(`${base}/api/disputes`, { method: "POST" });
  const id = made.body.id ?? "";
  expect((yield* post(`/api/disputes/${id}/demo-run/start`, "Claimant", { demoId: "saas" })).status).toBe(403);
  expect((yield* post(`/api/disputes/${id}/demo-run/start`, "Platform", { demoId: "no-such-demo" })).status).toBe(400);

  const started = yield* post(`/api/disputes/${id}/demo-run/start`, "Platform", { demoId: "saas" });
  expect(started.status).toBe(200);
  expect(started.body.state?.phase).toBe("Open");
  expect(started.body.state?.demo).toBe(true);
  expect(started.body.run?.stage).toBe("claimant");
  expect(started.body.config).toMatchObject({ provider: "Claude", model: "claude-opus-5-5", inferenceGeo: "us", termsConfirmed: false });

  const afterClaimant = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(afterClaimant.body.run?.stage).toBe("respondent");
  expect(afterClaimant.body.run?.claimantCase?.text).toContain("99.9%");
  expect(afterClaimant.body.run?.citationLog).toContainEqual({
    citation: CITATION_ERIE, source: "claimant", result: "Verified", shown: "Established",
  });
  const afterRespondent = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(afterRespondent.body.run?.stage).toBe("neutral");
  expect(afterRespondent.body.run?.respondentCase?.text).toContain("service credits the remedy");

  const subtle = yield* callRun(`${base}/api/disputes/${id}/demo-run`);
  expect(subtle.body.run?.stage).toBe("neutral");

  const done = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(done.status).toBe(200);
  expect(done.body.run?.stage).toBe("done");
  expect(done.body.run?.neutral?.merits).toBe(52500);
  expect(done.body.run?.neutral?.evidence).toEqual([1, 2, 4]);
  expect(done.body.run?.neutral?.reasoning).toContain("70%");
  expect(done.body.state?.phase).toBe("Delivered");
  expect(done.body.state?.current.demoStamp).toBe(true);
  expect(done.body.state?.current.merits).toBe(52500);
  expect(done.body.state?.log).toContainEqual({ tag: "ProposalEntry", version: 1, evidence: [1, 2, 4], respondentAbsent: false });
  expect(done.body.run?.citationLog?.filter((check) => check.source === "neutral")).toEqual([
    { citation: CITATION_ERIE, source: "neutral", result: "Verified", shown: "Established" },
  ]);
  expect(done.body.run?.citationLog?.every((check) => check.result === "Verified")).toBe(true);

  const signed = yield* send(base, id, "Claimant", { type: "sign", authority: true });
  expect(signed.status).toBe(409);
  expect(signed.body.state?.phase).not.toBe("Settled");
  expect(signed.body.state?.signatures).toEqual([]);

  const again = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(again.status).toBe(200);
  expect(again.body.run?.stage).toBe("done");
  expect(again.body.state).toEqual(done.body.state);
}));

// spec/citations.md, "Story: Check every citation before a proposal is shown"; spec/citations.md, "A citation is shown as established law only when the checker verified it"; spec/citations.md, "A proposal presents its citations as established only when every one was verified"
test("a made-up advocate citation is checked and flagged unverified before the proposal is shown, and the neutral cites only a verified one", Effect.gen(function* () {
  const outputs = yield* stack;
  const base = String(outputs?.url).replace(/\/$/, "");
  type RunBody = {
    id?: string;
    state?: Dispute;
    error?: string;
    run?: {
      stage?: string;
      citationLog?: { citation?: string; source?: string; result?: string; shown?: string }[];
    } | null;
  };
  const callRun = (url: string, init?: RequestInit) =>
    Effect.promise(async () => {
      const response = await fetch(url, init);
      return { status: response.status, body: (await response.json()) as RunBody };
    });
  const post = (path: string, by: string, body: unknown) =>
    callRun(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": by },
      body: JSON.stringify(body),
    });

  const made = yield* callRun(`${base}/api/disputes`, { method: "POST" });
  const id = made.body.id ?? "";
  expect((yield* post(`/api/disputes/${id}/demo-run/start`, "Platform", { demoId: "safe" })).status).toBe(200);

  const afterClaimant = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(afterClaimant.body.run?.citationLog).toContainEqual({
    citation: CITATION_HOWEY, source: "claimant", result: "Verified", shown: "Established",
  });
  expect(afterClaimant.body.run?.citationLog).toContainEqual({
    citation: CITATION_MADE_UP, source: "claimant", result: "NotFound", shown: "Unverified",
  });
  expect(afterClaimant.body.state?.phase).toBe("Open");

  yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  const done = yield* post(`/api/disputes/${id}/demo-run/step`, "Platform", {});
  expect(done.body.run?.stage).toBe("done");
  expect(done.body.state?.phase).toBe("Delivered");
  expect(done.body.run?.citationLog?.filter((check) => check.source === "neutral")).toEqual([
    { citation: CITATION_HOWEY, source: "neutral", result: "Verified", shown: "Established" },
  ]);
  expect(done.body.run?.citationLog?.some((check) => check.result === "CheckFailed")).toBe(false);
}));
