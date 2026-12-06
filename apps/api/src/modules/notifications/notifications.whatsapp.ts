import type { WhatsappTransport } from "./notifications.service.js";

/**
 * Minimal WhatsApp Cloud API transport. It is only used when credentials exist
 * and `WHATSAPP_DRY_RUN` is explicitly false; otherwise the service records a
 * SKIPPED delivery and never contacts Meta.
 */
export function createWhatsappCloudTransport(options: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): WhatsappTransport {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  return {
    async send(input) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(
          `https://graph.facebook.com/${input.graphApiVersion}/${input.phoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${input.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify(input.payload),
            signal: controller.signal,
            redirect: "error",
          }
        );
        const body = (await response.json().catch(() => null)) as
          | { messages?: Array<{ id?: string }>; error?: { message?: string } }
          | null;
        if (!response.ok) {
          throw new Error(body?.error?.message ?? `WhatsApp provider returned HTTP ${response.status}.`);
        }
        return { providerMessageId: body?.messages?.[0]?.id ?? null };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
