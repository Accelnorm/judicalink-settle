// The app on Cloudflare: the page (Vite) and the Worker of deploy/worker.ts, with one durable object per dispute.
// `pnpm dev` runs it locally in workerd and needs no Cloudflare account; `pnpm run deploy` puts it on Cloudflare.
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Website from "@alchemy.run/cloudflare/Website";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Alchemy from "alchemy";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { assertStageGuard, resolveAlchemyStateLayer, resolveStage, verifyDeploymentEndpoints, workerOnlyProviders, type EndpointCheck } from "vibestack/alchemy";
import type { DisputeObject, RegistryObject } from "./deploy/worker.ts";
import { documentKekStageRequiresSecret } from "./src/documents.ts";

interface DocumentKekSecrets {
  readonly DOCUMENT_KEK_V1_SECRET: string;
  readonly DOCUMENT_KEK_V2_SECRET: string;
  readonly DOCUMENT_KEK_V3_SECRET: string;
}

export const workerNameForStage = (stage: string): string | undefined => (stage === "staging" ? "judicalink-settle-demo" : undefined);

export const deploymentEndpointChecks: readonly EndpointCheck[] = [
  { path: "/", expectedStatus: 200, bodyIncludes: ['id="root"'] },
  { path: "/demo", expectedStatus: 200, bodyIncludes: ['id="root"'] },
  { path: "/v1/clause", expectedStatus: 200, bodyIncludes: ['"clauseText"', '"rulesVersion"'] },
  { path: "/v1/demo-token", expectedStatus: 200, bodyIncludes: ["jlk_demo_token_"] },
  { path: "/v1/openapi.json", expectedStatus: 200, bodyIncludes: ['"/v1/clause"'] },
  { path: "/api/disputes/not-an-id", expectedStatus: 404 },
];

const makeApp = (stage: string, documentKeks: DocumentKekSecrets) =>
  Website.Vite("App", {
    rootDir: import.meta.dirname,
    main: "./deploy/worker.ts",
    name: workerNameForStage(stage),
    workersDev: true,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*", "/v1/*", "/mcp", "/oauth/*", "/.well-known/*"] },
    env: {
      DISPUTES: Workers.DurableObject<DisputeObject>("DisputeObject", { className: "DisputeObject" }),
      REGISTRY: Workers.DurableObject<RegistryObject>("RegistryObject", { className: "RegistryObject" }),
      APP_STAGE: stage,
      DOCUMENT_KEK_V1_SECRET: Redacted.make(documentKeks.DOCUMENT_KEK_V1_SECRET),
      DOCUMENT_KEK_V2_SECRET: Redacted.make(documentKeks.DOCUMENT_KEK_V2_SECRET),
      DOCUMENT_KEK_V3_SECRET: Redacted.make(documentKeks.DOCUMENT_KEK_V3_SECRET),
    },
  });

export type AppEnv = Workers.InferEnv<ReturnType<typeof makeApp>>;

const VerifyApp = Alchemy.Action("VerifyApp", (input: { readonly url: string | undefined }) =>
  Effect.tryPromise(async () => {
    if (!input.url) throw new Error("The deployed worker returned no URL");
    return verifyDeploymentEndpoints(input.url, deploymentEndpointChecks);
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
    const documentKeks: DocumentKekSecrets = {
      DOCUMENT_KEK_V1_SECRET: process.env.DOCUMENT_KEK_V1_SECRET?.trim() ?? "",
      DOCUMENT_KEK_V2_SECRET: process.env.DOCUMENT_KEK_V2_SECRET?.trim() ?? "",
      DOCUMENT_KEK_V3_SECRET: process.env.DOCUMENT_KEK_V3_SECRET?.trim() ?? "",
    };
    if ((!ctx.dev || documentKekStageRequiresSecret(stageTarget.stage)) && documentKeks.DOCUMENT_KEK_V1_SECRET === "" && documentKeks.DOCUMENT_KEK_V2_SECRET === "" && documentKeks.DOCUMENT_KEK_V3_SECRET === "") {
      throw new Error("refusing to deploy: set DOCUMENT_KEK_V1_SECRET (the current DOCUMENT_KEK_V<n>_SECRET, 32 random bytes in base64) in the deploy environment; a production stage never falls back to a dev KEK");
    }
    const app = yield* makeApp(stageTarget.stage, documentKeks).pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) return { url: app.url, stage: stageTarget.stage };
    const receipt = yield* VerifyApp({ url: app.url });
    return { url: app.url, stage: stageTarget.stage, receipt };
  }),
);
