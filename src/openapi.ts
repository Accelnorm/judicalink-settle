// spec/dispute.md, "A binding act comes from a verified person, never from an API token"
// The OpenAPI document for the versioned party API, generated from the route table below: the single list of /v1
// operations the Worker in deploy/worker.ts serves, so the document and the running API are checked against each other.
export const OPENAPI_VERSION = "1.0.0";

export interface ApiRoute {
  readonly path: string;
  readonly method: "get" | "post";
  readonly operationId: string;
  readonly summary: string;
}

export const PARTY_API_ROUTES: readonly ApiRoute[] = [
  { path: "/v1/openapi.json", method: "get", operationId: "getOpenApi", summary: "This OpenAPI document" },
  { path: "/v1/demo-token", method: "get", operationId: "getDemoToken", summary: "The demo token (no sign-up; demo can never bind)" },
  { path: "/v1/disputes", method: "post", operationId: "fileDispute", summary: "File a dispute (the notice acknowledgement itself needs a person)" },
  { path: "/v1/demo/disputes", method: "post", operationId: "createDemoDispute", summary: "Run a ready-made demo dispute end to end over the API" },
  { path: "/v1/disputes/{id}", method: "get", operationId: "getDisputeStatus", summary: "Phase, round, deadlines, fee state, Rules version, allowedActions and humanSteps for this party" },
  { path: "/v1/disputes/{id}/events", method: "get", operationId: "listDisputeEvents", summary: "Audit-log events after a cursor, with no miss or repeat" },
  { path: "/v1/disputes/{id}/actions", method: "post", operationId: "postDisputeAction", summary: "A dispute action by this party (binding actions are refused to tokens)" },
  { path: "/v1/disputes/{id}/submissions", method: "post", operationId: "postSubmission", summary: "Submit tier 1 or tier 2 material (tier 3 private limits need a person)" },
];

const errorSchema = {
  type: "object",
  required: ["error"],
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      properties: {
        code: { type: "string" },
        message: { type: "string" },
        rule: { type: "string" },
      },
    },
  },
};

const idempotencyHeader = {
  name: "Idempotency-Key",
  in: "header",
  required: true,
  schema: { type: "string" },
  description: "Required on every POST; a repeat with the same key returns the first result and records no second event.",
};

const bearerAuth = [{ bearerAuth: [] }];

export function partyApiOpenApi(): Record<string, unknown> {
  const paths: Record<string, unknown> = {};
  for (const route of PARTY_API_ROUTES) {
    const isPost = route.method === "post";
    const operation: Record<string, unknown> = {
      operationId: route.operationId,
      summary: route.summary,
      security: route.path === "/v1/openapi.json" ? undefined : bearerAuth,
      parameters: [
        ...(route.path.includes("{id}") ? [{ name: "id", in: "path", required: true, schema: { type: "string" } }] : []),
        ...(route.path.endsWith("/events") ? [{ name: "cursor", in: "query", required: false, schema: { type: "integer", minimum: 0 } }] : []),
        ...(isPost ? [idempotencyHeader] : []),
      ],
      responses: {
        "200": { description: "OK" },
        "201": { description: "Created" },
        "400": { description: "The request was refused", content: { "application/json": { schema: errorSchema } } },
        "401": { description: "A valid token is required", content: { "application/json": { schema: errorSchema } } },
        "403": { description: "The token may not do this here (for example a binding act, which needs a person)", content: { "application/json": { schema: errorSchema } } },
        "404": { description: "No such dispute for this token", content: { "application/json": { schema: errorSchema } } },
        "409": { description: "The rules or a precondition refused the request", content: { "application/json": { schema: errorSchema } } },
        "429": { description: "Rate-limited per token; see the rate-limit headers", content: { "application/json": { schema: errorSchema } } },
      },
    };
    if (isPost) {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema:
              route.path.endsWith("/submissions")
                ? { $ref: "#/components/schemas/SubmissionRequest" }
                : route.path.includes("/actions")
                  ? { $ref: "#/components/schemas/ActionRequest" }
                  : route.path === "/v1/demo/disputes"
                    ? { $ref: "#/components/schemas/DemoRequest" }
                    : { $ref: "#/components/schemas/FilingRequest" },
          },
        },
      };
    }
    const existing = (paths[route.path] as Record<string, unknown> | undefined) ?? {};
    paths[route.path] = { ...existing, [route.method]: operation };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Judicalink Settle party API",
      version: OPENAPI_VERSION,
      description:
        "A party's own software acts for that party. Every act that binds the party, pays money or states the party's bottom line stays with a verified person: for those, responses carry single-use expiring human-step links. Errors are one JSON shape: {error:{code,message,rule?}}.",
    },
    servers: [{ url: "/" }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", description: "A personal access token created by a verified person in the web app, or the demo token for demo disputes." } },
      schemas: {
        Error: errorSchema,
        FilingRequest: {
          type: "object",
          required: ["kind", "amount", "respondentName"],
          properties: {
            kind: { type: "string", enum: ["Safe", "TermSheet", "Msa", "Saas", "Services"] },
            amount: { type: "integer", minimum: 0 },
            respondentName: { type: "string" },
            respondentEmail: { type: "string" },
            claimantInUs: { type: "boolean" },
            respondentInUs: { type: "boolean" },
            underClause: { type: "boolean" },
            contract: { type: "object" },
            clauseReference: { type: "string" },
            noticeAcknowledged: { type: "boolean", description: "Ignored from a token: the notice can only be acknowledged by a person." },
          },
        },
        DemoRequest: {
          type: "object",
          required: ["demoId"],
          properties: { demoId: { type: "string", enum: ["safe", "saas", "services"] } },
        },
        ActionRequest: {
          type: "object",
          required: ["action"],
          properties: {
            action: {
              type: "string",
              enum: ["join", "respond", "askExtension", "giveFailureNotice", "flag", "askReviewOff", "chooseModel", "askCrossCheck", "withdrawCrossCheck", "startLiveRun", "stepLiveRun", "acknowledge", "agree", "pay", "sign", "adopt", "setPrivateLimit"],
            },
            until: { type: "integer" },
            provider: { type: "string", enum: ["Claude", "Gemini"] },
            authority: { type: "boolean" },
          },
        },
        SubmissionRequest: {
          type: "object",
          required: ["tier"],
          properties: {
            tier: { type: "string", enum: ["Tier1Shared", "Tier2Confidential", "Tier3PrivateLimit"] },
            kind: { type: "string", enum: ["document", "argument", "private-limit"] },
            title: { type: "string" },
            text: { type: "string" },
            privilegeWarningSeen: { type: "boolean" },
          },
        },
        HumanStep: {
          type: "object",
          required: ["kind", "needed", "party", "link", "expiresAtMs"],
          properties: {
            kind: { type: "string" },
            needed: { type: "string" },
            party: { type: "string" },
            link: { type: "string", description: "Single-use expiring link; opening it signed in as the person grants nothing by itself." },
            expiresAtMs: { type: "integer" },
            deadline: { type: ["integer", "null"] },
            demoCompleted: { type: "boolean" },
          },
        },
        Status: {
          type: "object",
          required: ["id", "phase", "round", "fee", "rulesVersion", "allowedActions", "humanSteps"],
          properties: {
            id: { type: "string" },
            phase: { type: "string" },
            round: { type: "integer" },
            deadline: { type: ["integer", "null"] },
            joinBy: { type: ["integer", "null"] },
            fee: { type: "integer" },
            feeState: { type: "object" },
            rulesVersion: { type: "integer" },
            allowedActions: { type: "array", items: { type: "string" } },
            humanSteps: { type: "array", items: { $ref: "#/components/schemas/HumanStep" } },
          },
        },
      },
    },
  };
}
