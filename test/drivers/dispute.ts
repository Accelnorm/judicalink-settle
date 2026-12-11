// SPEC.md, "Conformance": spec/dispute.md against the shell of src/dispute.vibe, which the durable object of
// deploy/worker.ts runs over its own storage; observed as what the store holds, and its effects as the last event's.
import { Context, Effect, Layer, Ref } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/dispute.conformance.ts";
import type { Machine } from "../../gen/dispute.effect.vibe";
import type { Dispute, Event, Outcome } from "../../gen/dispute.ts";
import { actingAs } from "../../src/acting.auth.vibe";
import { dispute, KEY, received } from "../../src/dispute.vibe";

class Said extends Context.Service<Said, Ref.Ref<Outcome["out"]>>()("Said") {}
const saidLayer = Layer.effect(Said, Ref.make<Outcome["out"]>([]));

const refused = () => Said.use((said) => Ref.set(said, [])).pipe(Effect.as("refused" as const));

/** What the shell did with `input` from `by`, named as the auth module names it: a refusal is "refused". */
const receive = (_key: string, input: unknown, by?: unknown) => {
  const sender = actingAs(typeof by === "string" ? by : null);
  if (sender === undefined) return refused();
  return received(input, sender).pipe(
    Effect.flatMap(({ out }) => Said.use((said) => Ref.set(said, out)).pipe(Effect.as("accepted" as const))),
    Effect.catchTags({ Rejected: refused, NotAnEvent: refused }),
  );
};

/** The dispute as stored; nothing is stored until an event is accepted. */
const observe = () =>
  Effect.map(KeyValueStore.KeyValueStore.use((store) => store.get(KEY)), (found) =>
    found === undefined ? null : (JSON.parse(found) as Dispute),
  );

export const driver = effectDriver<Event, Dispute | null, Machine | KeyValueStore.KeyValueStore | Said, unknown>(
  Layer.merge(Layer.provideMerge(dispute, KeyValueStore.layerMemory), saidLayer),
  { dispatch: receive, receive, observe, observeOutput: () => Said.use((said) => Ref.get(said)) },
);

/** One durable object holds one dispute, so one key; the blank draft is the empty store. */
export const options: Options<Dispute | null> = {
  keys: [KEY],
  view: (d) => (d.phase === "Draft" && d.log.length === 0 && d.amount === 0 && d.today === 0 ? null : d),
};
