// spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
// Live Resend email transport at the outside-world boundary (verification emails and respondent service notices).
// Cloudflare Workers compatible: uses standard Web fetch only, with no Node-only imports.
import type { DevNoticeEntry } from "./notices.ts";

/** Resend's built-in sandbox sender so live verification works before a custom sending domain is verified. */
export const DEFAULT_RESEND_FROM = "Judicalink Settle <onboarding@resend.dev>";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

/** Optional metadata tag attached to a Resend email. */
export interface EmailTag {
  readonly name: string;
  readonly value: string;
}

/** One outbound email message handed to an EmailTransport. */
export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
  readonly idempotencyKey?: string;
  readonly tags?: readonly EmailTag[];
}

/** Result of attempting to send one email through Resend. */
export type EmailSendResult =
  | {
      readonly ok: true;
      readonly provider: "resend";
      readonly id: string;
      readonly from: string;
      readonly to: string;
      readonly sentAtMs: number;
    }
  | {
      readonly ok: false;
      readonly provider: "resend";
      readonly error: string;
      readonly status?: number;
    };

/** Outside-world boundary for sending transactional emails. */
export interface EmailTransport {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** Configuration for a Resend-backed EmailTransport. */
export interface ResendEmailOptions {
  readonly apiKey: string;
  readonly from?: string;
  readonly replyTo?: string;
  readonly fetchImpl?: typeof fetch;
  readonly nowMs?: () => number;
}

/** Input for building an account email-verification message. */
export interface VerificationEmailInput {
  readonly to: string;
  readonly token: string;
  readonly origin: string;
}

interface ResendSuccessResponse {
  readonly id?: unknown;
}

interface ResendErrorResponse {
  readonly message?: unknown;
  readonly name?: unknown;
}

function redactSecret(text: string, secret: string): string {
  if (secret === "") return text;
  return text.split(secret).join("[REDACTED]");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeTagValue(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);
  return cleaned === "" ? "unknown" : cleaned;
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function renderPlainTextAsHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p style="margin:0 0 14px;line-height:1.55;">${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`)
    .join("");
}

/** Resend HTTP API transport (POST https://api.resend.com/emails) using Web fetch only. */
export class ResendEmailTransport implements EmailTransport {
  readonly from: string;
  private readonly apiKey: string;
  private readonly replyTo: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;

  constructor(options: ResendEmailOptions) {
    const apiKey = options.apiKey.trim();
    if (apiKey === "") {
      throw new Error("Resend API key is required");
    }
    this.apiKey = apiKey;
    const from = options.from?.trim() ?? "";
    this.from = from !== "" ? from : DEFAULT_RESEND_FROM;
    const replyTo = options.replyTo?.trim() ?? "";
    this.replyTo = replyTo !== "" ? replyTo : undefined;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const to = message.to.trim();
    if (to === "") {
      return { ok: false, provider: "resend", error: "Recipient email address is required" };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
    const idempotencyKey = message.idempotencyKey?.trim() ?? "";
    if (idempotencyKey !== "") {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    const payload: Record<string, unknown> = {
      from: this.from,
      to: [to],
      subject: message.subject,
      text: message.text,
    };
    if (message.html !== undefined && message.html !== "") {
      payload.html = message.html;
    }
    if (this.replyTo !== undefined) {
      payload.reply_to = this.replyTo;
    }
    if (message.tags !== undefined && message.tags.length > 0) {
      payload.tags = message.tags.map((tag) => ({
        name: sanitizeTagValue(tag.name),
        value: sanitizeTagValue(tag.value),
      }));
    }

    let response: Response;
    try {
      const fetchFn = this.fetchImpl;
      response = await fetchFn(RESEND_EMAILS_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        provider: "resend",
        error: redactSecret(`Resend request failed: ${detail}`, this.apiKey),
      };
    }

    const rawBody = await response.text().catch(() => "");
    if (!response.ok) {
      let detail = rawBody.trim();
      try {
        const parsed = JSON.parse(rawBody) as ResendErrorResponse;
        if (typeof parsed.message === "string" && parsed.message.trim() !== "") {
          detail = typeof parsed.name === "string" && parsed.name.trim() !== ""
            ? `${parsed.name.trim()}: ${parsed.message.trim()}`
            : parsed.message.trim();
        }
      } catch {
        // Keep rawBody fallback
      }
      const messageText = detail !== "" ? detail.slice(0, 300) : response.statusText || "Unknown error";
      return {
        ok: false,
        provider: "resend",
        status: response.status,
        error: redactSecret(`Resend HTTP ${response.status}: ${messageText}`, this.apiKey),
      };
    }

    let parsed: ResendSuccessResponse;
    try {
      parsed = JSON.parse(rawBody) as ResendSuccessResponse;
    } catch {
      return {
        ok: false,
        provider: "resend",
        status: response.status,
        error: "Resend returned invalid JSON response",
      };
    }

    if (typeof parsed.id !== "string" || parsed.id.trim() === "") {
      return {
        ok: false,
        provider: "resend",
        status: response.status,
        error: "Resend response did not include a message id",
      };
    }

    return {
      ok: true,
      provider: "resend",
      id: parsed.id.trim(),
      from: this.from,
      to,
      sentAtMs: this.nowMs(),
    };
  }
}

/** Factory helper for creating a ResendEmailTransport. */
export function resendEmailTransport(options: ResendEmailOptions): ResendEmailTransport {
  return new ResendEmailTransport(options);
}

/**
 * Builds the account verification email carrying the one-time verification link
 * (`/api/auth/verify?token=...`) matching the auth verification endpoint.
 */
export function buildVerificationEmail(input: VerificationEmailInput): EmailMessage {
  const base = normalizeOrigin(input.origin);
  const verifyUrl = `${base}/api/auth/verify?token=${encodeURIComponent(input.token)}`;
  const subject = "Verify your email for Judicalink Settle";
  const text = [
    "Verify your email address for Judicalink Settle.",
    "",
    "Open the link below to verify your email and activate your account:",
    verifyUrl,
    "",
    "This verification link expires in 24 hours. If you did not create a Judicalink Settle account, you can ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(verifyUrl);
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;max-width:600px;margin:0 auto;padding:24px;">',
    '<h1 style="font-size:20px;margin:0 0 16px;">Verify your email for Judicalink Settle</h1>',
    '<p style="margin:0 0 16px;line-height:1.55;">Click the button below to verify your email address and activate your Judicalink Settle account.</p>',
    `<p style="margin:0 0 20px;"><a href="${safeUrl}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Verify email address</a></p>`,
    `<p style="margin:0 0 14px;font-size:13px;color:#4b5563;word-break:break-all;">Or copy and paste this link into your browser:<br /><a href="${safeUrl}" style="color:#1d4ed8;">${safeUrl}</a></p>`,
    '<p style="margin:0;font-size:13px;color:#6b7280;">This verification link expires in 24 hours. If you did not create a Judicalink Settle account, you can ignore this email.</p>',
    "</div>",
  ].join("");

  return {
    to: input.to,
    subject,
    text,
    html,
    idempotencyKey: `verify_${input.token.slice(0, 32)}`,
    tags: [{ name: "category", value: "email_verification" }],
  };
}

/**
 * Converts a DevNoticeEntry into an outbound EmailMessage, preserving all legal
 * notice text verbatim and attaching `idempotencyKey: entry.id` so retries never double-serve.
 */
export function buildNoticeEmail(entry: DevNoticeEntry, options?: { readonly origin?: string }): EmailMessage {
  const origin = options?.origin ? normalizeOrigin(options.origin) : undefined;
  const rulesPath = `/api/rules?version=${entry.rulesVersion}`;
  const rulesUrl = origin ? `${origin}${rulesPath}` : undefined;
  const text = rulesUrl ? `${entry.body}\n\nPlatform Rules link: ${rulesUrl}` : entry.body;

  const htmlParts = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;max-width:640px;margin:0 auto;padding:24px;">',
    `<h1 style="font-size:20px;margin:0 0 16px;">${escapeHtml(entry.subject)}</h1>`,
    renderPlainTextAsHtml(entry.body),
  ];
  if (rulesUrl !== undefined) {
    const safeRulesUrl = escapeHtml(rulesUrl);
    htmlParts.push(
      `<p style="margin:16px 0 0;font-size:13px;color:#4b5563;">Platform Rules v${entry.rulesVersion}: <a href="${safeRulesUrl}" style="color:#1d4ed8;">${safeRulesUrl}</a></p>`,
    );
  }
  htmlParts.push("</div>");

  return {
    to: entry.recipient,
    subject: entry.subject,
    text,
    html: htmlParts.join(""),
    idempotencyKey: entry.id,
    tags: [
      { name: "category", value: "respondent_notice" },
      { name: "dispute_id", value: sanitizeTagValue(entry.disputeId) },
    ],
  };
}
