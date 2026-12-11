// spec/dispute.md, "Story: File a dispute"
// The page's client of the Worker in deploy/worker.ts. What comes back is read through the generated parseState.
import type { Dispute, Event } from "../gen/dispute.ts";
import { parseState } from "../gen/dispute.ts";
import type { Actor } from "../gen/submissions.ts";

export interface Opened {
  readonly id: string;
  readonly state: Dispute;
}

const stateOf = (body: unknown): Dispute => {
  const state = parseState((body as { state?: unknown } | null)?.state);
  if (state === undefined) throw new Error("The server answered something that is not a dispute");
  return state;
};

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init);
  const body: unknown = await response.json();
  if (!response.ok) throw new Error((body as { error?: string } | null)?.error ?? `HTTP ${response.status}`);
  return body;
}

/** A new dispute, in its own durable object. */
export async function create(): Promise<Opened> {
  const body = await call("/api/disputes", { method: "POST" });
  return { id: String((body as { id?: unknown }).id), state: stateOf(body) };
}

/** The dispute as its durable object keeps it. */
export async function load(id: string): Promise<Dispute> {
  return stateOf(await call(`/api/disputes/${id}`));
}

/** Sends `event` as `by`; the state it led to. */
export async function send(id: string, event: Event, by: Actor): Promise<Dispute> {
  return stateOf(
    await call(`/api/disputes/${id}/events`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-acting-as": by },
      body: JSON.stringify(event),
    }),
  );
}
