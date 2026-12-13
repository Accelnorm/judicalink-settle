// The app on Cloudflare: the page (Vite) and the Worker of deploy/worker.ts, with one durable object per dispute.
// `pnpm dev` runs it locally in workerd and needs no Cloudflare account; `pnpm run deploy` puts it on Cloudflare.
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Website from "@alchemy.run/cloudflare/Website";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Alchemy from "alchemy";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import { assertStageGuard, resolveAlchemyStateLayer, resolveStage, verifyDeploymentEndpoints, workerOnlyProviders } from "vibestack/alchemy";
import type { DisputeObject, RegistryObject } from "./deploy/worker.ts";

const makeApp = () =>
  Website.Vite("App", {
    rootDir: import.meta.dirname,
    main: "./deploy/worker.ts",
    workersDev: true,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*", "/v1/*", "/mcp", "/oauth/*", "/.well-known/*"] },
    env: {
      DISPUTES: Workers.DurableObject<DisputeObject>("DisputeObject", { className: "DisputeObject" }),
      REGISTRY: Workers.DurableObject<RegistryObject>("RegistryObject", { className: "RegistryObject" }),
    },
  });

export type AppEnv = Workers.InferEnv<ReturnType<typeof makeApp>>;

const VerifyApp = Alchemy.Action("VerifyApp", (input: { readonly url: string | undefined }) =>
  Effect.tryPromise(async () => {
    if (!input.url) throw new Error("The deployed worker returned no URL");
    return verifyDeploymentEndpoints(input.url, [
      { path: "/", expectedStatus: 200, bodyIncludes: ['id="root"'] },
      { path: "/api/disputes/not-an-id", expectedStatus: 404 },
    ]);
  }),
);

const providers = await workerOnlyProviders<Providers>({ from: import.meta.url, includeCommands: true });
const state = await resolveAlchemyStateLayer<State>({ from: import.meta.url, defaultPrefix: "alchemy/judicalink-settle/" });

export default Alchemy.Stack(
  "JudicalinkSettle",
  { providers, state },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageTarget = resolveStage({ stage: yield* Alchemy.Stage, cwd: import.meta.dirname });
    assertStageGuard(stageTarget, {});
    const app = yield* makeApp().pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) return { url: app.url, stage: stageTarget.stage };
    const receipt = yield* VerifyApp({ url: app.url });
    return { url: app.url, stage: stageTarget.stage, receipt };
  }),
);
