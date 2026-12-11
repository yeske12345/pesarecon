interface PasswordResetEmailOptions {
  apiKey: string;
  from: string;
  appPublicUrl: string;
  fetcher?: typeof fetch;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

/** Sends password recovery mail through Resend without introducing an SDK dependency. */
export function createResendPasswordResetEmailSender(options: PasswordResetEmailOptions) {
  const fetcher = options.fetcher ?? fetch;

  return async (recipient: string, token: string): Promise<void> => {
    const resetUrl = new URL("/reset-password", options.appPublicUrl);
    resetUrl.hash = new URLSearchParams({ token }).toString();
    const safeUrl = escapeHtml(resetUrl.toString());

    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: options.from,
        to: [recipient],
        subject: "Reset your Ujumu password",
        text: [
          "We received a request to reset your Ujumu password.",
          "",
          `Use this one-time link within 30 minutes: ${resetUrl.toString()}`,
          "",
          "If you did not request this, you can ignore this email.",
        ].join("\n"),
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#17211b;max-width:560px;margin:auto"><h2>Reset your Ujumu password</h2><p>We received a request to reset the password for your Ujumu account.</p><p><a href="${safeUrl}" style="display:inline-block;background:#07864b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600">Reset password</a></p><p>This one-time link expires in 30 minutes. If you did not request a reset, you can safely ignore this email.</p></div>`,
      }),
    });

    if (!response.ok) {
      // Do not include provider response bodies or credentials in thrown errors.
      throw new Error(`Password reset email delivery failed (HTTP ${response.status}).`);
    }
  };
}
