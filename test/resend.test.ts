// spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
import { describe, expect, it } from "vitest";
import { buildDevNotice } from "../src/notices.ts";
import {
  DEFAULT_RESEND_FROM,
  ResendEmailTransport,
  buildNoticeEmail,
  buildVerificationEmail,
  resendEmailTransport,
} from "../src/resend.ts";
import { NOTICE_TEXT } from "../src/uploads.ts";

interface RecordedCall {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function mockResendFetch(options?: {
  readonly status?: number;
  readonly body?: string;
  readonly throwError?: Error;
}): {
  readonly fetchImpl: typeof fetch;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    if (options?.throwError !== undefined) {
      throw options.throwError;
    }
    const status = options?.status ?? 200;
    const body = options?.body ?? JSON.stringify({ id: "re_msg_123456" });
    return new Response(body, {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

describe("Resend email transport", () => {
  // spec/dispute.md, "Story: Serve the respondent and let them join"
  it("sends an email via Resend API with Authorization header, default from address, and returns provider receipt", async () => {
    const { fetchImpl, calls } = mockResendFetch({
      status: 200,
      body: JSON.stringify({ id: "re_9f8e7d6c" }),
    });
    const fixedNow = Date.parse("2026-12-16T03:40:00.000Z");
    const transport = resendEmailTransport({
      apiKey: "re_test_secret_key",
      fetchImpl,
      nowMs: () => fixedNow,
    });

    expect(transport).toBeInstanceOf(ResendEmailTransport);
    expect(transport.from).toBe(DEFAULT_RESEND_FROM);
    expect(DEFAULT_RESEND_FROM).toBe("Judicalink Settle <onboarding@resend.dev>");

    const result = await transport.send({
      to: "respondent@example.test",
      subject: "Dispute notice",
      text: "Please review this dispute.",
      html: "<p>Please review this dispute.</p>",
      tags: [{ name: "category", value: "respondent_notice" }],
    });

    expect(result).toEqual({
      ok: true,
      provider: "resend",
      id: "re_9f8e7d6c",
      from: DEFAULT_RESEND_FROM,
      to: "respondent@example.test",
      sentAtMs: fixedNow,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init?.method).toBe("POST");
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_secret_key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toBeUndefined();

    const sentPayload = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(sentPayload).toEqual({
      from: DEFAULT_RESEND_FROM,
      to: ["respondent@example.test"],
      subject: "Dispute notice",
      text: "Please review this dispute.",
      html: "<p>Please review this dispute.</p>",
      tags: [{ name: "category", value: "respondent_notice" }],
    });
  });

  // spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"
  it("forwards Idempotency-Key header and supports custom from and replyTo overrides", async () => {
    const { fetchImpl, calls } = mockResendFetch({
      status: 200,
      body: JSON.stringify({ id: "re_idem_001" }),
    });
    const transport = resendEmailTransport({
      apiKey: "re_test_key",
      from: "Notices <notices@judicalink.com>",
      replyTo: "support@judicalink.com",
      fetchImpl,
      nowMs: () => 1700000000000,
    });

    const result = await transport.send({
      to: "party@example.test",
      subject: "Idempotent notice",
      text: "Hello",
      idempotencyKey: "dev-notice_abc123",
    });

    expect(result).toEqual({
      ok: true,
      provider: "resend",
      id: "re_idem_001",
      from: "Notices <notices@judicalink.com>",
      to: "party@example.test",
      sentAtMs: 1700000000000,
    });

    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("dev-notice_abc123");
    const sentPayload = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(sentPayload.from).toBe("Notices <notices@judicalink.com>");
    expect(sentPayload.reply_to).toBe("support@judicalink.com");
  });

  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
  it("builds a verification email with the /api/auth/verify link in both text and HTML", () => {
    const message = buildVerificationEmail({
      to: "claimant@example.test",
      token: "tok_abc+123/xyz",
      origin: "https://settle.judicalink.com/",
    });

    const expectedUrl = "https://settle.judicalink.com/api/auth/verify?token=tok_abc%2B123%2Fxyz";
    expect(message.to).toBe("claimant@example.test");
    expect(message.subject).toContain("Verify your email");
    expect(message.text).toContain(expectedUrl);
    expect(message.text).toContain("24 hours");
    expect(message.html).toContain(`href="${expectedUrl}"`);
    expect(message.idempotencyKey).toBe("verify_tok_abc+123/xyz");
    expect(message.tags).toEqual([{ name: "category", value: "email_verification" }]);
  });

  // spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "Proof of service is in the audit log before the joining deadline starts"
  it("builds a respondent notice email preserving all legal notice text and setting idempotencyKey to entry.id", () => {
    const entry = buildDevNotice({
      disputeId: "dispute-resend-01",
      respondentName: "Acme Holdings LLC",
      recipient: "legal@acme.test",
      method: "email",
      rulesVersion: 2,
      servedDay: 3,
      respondentShare: 500,
      clauseSettings: "Mode B, cost penalty on, fee allocation 50% claimant / 50% respondent",
      servedAtMs: Date.parse("2026-12-16T03:00:00.000Z"),
    });

    const message = buildNoticeEmail(entry, { origin: "https://settle.judicalink.com" });

    expect(message.to).toBe("legal@acme.test");
    expect(message.subject).toBe(entry.subject);
    expect(message.idempotencyKey).toBe(entry.id);
    expect(message.text).toContain(entry.body);
    expect(message.text).toContain(NOTICE_TEXT);
    expect(message.text).toContain("Acme Holdings LLC");
    expect(message.text).toContain("https://settle.judicalink.com/api/rules?version=2");
    expect(message.html).toContain("Acme Holdings LLC");
    expect(message.html).toContain("https://settle.judicalink.com/api/rules?version=2");
    expect(message.tags).toEqual([
      { name: "category", value: "respondent_notice" },
      { name: "dispute_id", value: "dispute-resend-01" },
    ]);
  });

  // spec/dispute.md, "Story: Serve the respondent and let them join"
  it("returns structured errors on HTTP 4xx/5xx and network failures without leaking the API key", async () => {
    const secretKey = "re_live_super_secret_token_999";

    const forbidden = mockResendFetch({
      status: 403,
      body: JSON.stringify({
        name: "validation_error",
        message: `Domain not verified for key ${secretKey}`,
      }),
    });
    const transport403 = resendEmailTransport({ apiKey: secretKey, fetchImpl: forbidden.fetchImpl });
    const res403 = await transport403.send({
      to: "user@example.test",
      subject: "Test",
      text: "Test",
    });
    expect(res403.ok).toBe(false);
    if (!res403.ok) {
      expect(res403.provider).toBe("resend");
      expect(res403.status).toBe(403);
      expect(res403.error).toContain("Resend HTTP 403");
      expect(res403.error).toContain("validation_error");
      expect(res403.error).not.toContain(secretKey);
      expect(res403.error).toContain("[REDACTED]");
    }

    const serverErr = mockResendFetch({
      status: 502,
      body: "Bad Gateway upstream",
    });
    const transport502 = resendEmailTransport({ apiKey: secretKey, fetchImpl: serverErr.fetchImpl });
    const res502 = await transport502.send({
      to: "user@example.test",
      subject: "Test",
      text: "Test",
    });
    expect(res502).toEqual({
      ok: false,
      provider: "resend",
      status: 502,
      error: "Resend HTTP 502: Bad Gateway upstream",
    });

    const netErr = mockResendFetch({
      throwError: new Error(`connect ECONNREFUSED using ${secretKey}`),
    });
    const transportNet = resendEmailTransport({ apiKey: secretKey, fetchImpl: netErr.fetchImpl });
    const resNet = await transportNet.send({
      to: "user@example.test",
      subject: "Test",
      text: "Test",
    });
    expect(resNet.ok).toBe(false);
    if (!resNet.ok) {
      expect(resNet.status).toBeUndefined();
      expect(resNet.error).toContain("Resend request failed");
      expect(resNet.error).not.toContain(secretKey);
      expect(resNet.error).toContain("[REDACTED]");
    }
  });

  // spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
  it("rejects missing or whitespace-only API keys", () => {
    expect(() => resendEmailTransport({ apiKey: "" })).toThrow(/API key is required/i);
    expect(() => resendEmailTransport({ apiKey: "   \t\n " })).toThrow(/API key is required/i);
    expect(() => new ResendEmailTransport({ apiKey: "" })).toThrow(/API key is required/i);
  });
});
