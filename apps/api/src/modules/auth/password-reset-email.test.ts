import { describe, expect, it, vi } from "vitest";
import { createResendPasswordResetEmailSender } from "./password-reset-email.js";

describe("password reset email sender", () => {
  it("sends a reset link in the URL fragment and does not put the token in the query string", async () => {
    let sentBody: Record<string, unknown> | undefined;
    const fetcher = vi.fn(async (_input: Request | string | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;

    const send = createResendPasswordResetEmailSender({
      apiKey: "test-resend-key",
      from: "Ujumu <security@example.test>",
      appPublicUrl: "https://app.example.test",
      fetcher,
    });
    await send("person@example.test", "one-time-token");

    expect(fetcher).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer test-resend-key" }),
    }));
    expect(sentBody?.to).toEqual(["person@example.test"]);
    const text = String(sentBody?.text);
    expect(text).toContain("https://app.example.test/reset-password#token=one-time-token");
    expect(text).not.toContain("?token=");
    expect(sentBody?.subject).toBe("Reset your Ujumu password");
  });

  it("does not expose provider response details when delivery fails", async () => {
    const fetcher = vi.fn(async () => new Response("sensitive provider details", { status: 500 })) as unknown as typeof fetch;
    const send = createResendPasswordResetEmailSender({
      apiKey: "test-resend-key",
      from: "Ujumu <security@example.test>",
      appPublicUrl: "https://app.example.test",
      fetcher,
    });

    let message = "";
    try {
      await send("person@example.test", "one-time-token");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toBe("Password reset email delivery failed (HTTP 500).");
    expect(message).not.toContain("sensitive provider details");
  });
});
