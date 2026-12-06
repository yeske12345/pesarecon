import { createHmac, timingSafeEqual } from "node:crypto";
import type { NotificationChannel, NotificationEventType } from "@ujumu/shared";

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEventType, string> = {
  RECONCILIATION_COMPLETED: "Reconciliation completed",
  EXCEPTION_CREATED: "Exception created",
  EXCEPTION_ASSIGNED: "Exception assigned",
  DOCUMENT_REQUEST_CREATED: "Document request sent",
  DOCUMENT_REQUEST_OVERDUE: "Document request overdue",
};

export interface WhatsappCredentials {
  enabled: boolean;
  dryRun: boolean;
  accessToken?: string | undefined;
  phoneNumberId?: string | undefined;
  graphApiVersion: string;
}

export interface NotificationPreferenceState {
  eventType: NotificationEventType;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappRecipientPhone: string | null;
  whatsappConsentAt: Date | null;
  whatsappTemplateName: string | null;
  whatsappTemplateLanguage: string | null;
}

export type NotificationDecision =
  | { channel: NotificationChannel; status: "SKIPPED"; reason: string }
  | {
      channel: "WHATSAPP";
      status: "ACCEPTED";
      recipientPhone: string;
      templateName: string;
      templateLanguage: string;
    };

/**
 * Normalises Kenyan mobile numbers to E.164. Returns null for anything that is
 * not a plausible Kenyan mobile number so the caller fails closed rather than
 * messaging a guessed or malformed recipient.
 */
export function normalizeWhatsappPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim().replace(/[\s()-]/g, "");
  if (!trimmed) return null;
  let digits: string;
  if (trimmed.startsWith("+")) digits = trimmed.slice(1);
  else if (trimmed.startsWith("00")) digits = trimmed.slice(2);
  else digits = trimmed;
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("0") && digits.length === 10) {
    digits = `254${digits.slice(1)}`;
  } else if (digits.length === 9 && /^[17]/.test(digits)) {
    digits = `254${digits}`;
  }
  if (!/^254[17]\d{8}$/.test(digits)) return null;
  return `+${digits}`;
}

export function maskPhone(phone: string): string {
  if (phone.length < 6) return "***";
  return `${phone.slice(0, phone.length - 6)}***${phone.slice(-3)}`;
}

/** Builds the notification decisions for one event without ever guessing. */
export function decideNotifications(
  preference: NotificationPreferenceState | null,
  credentials: WhatsappCredentials
): NotificationDecision[] {
  if (!preference) return [];
  const decisions: NotificationDecision[] = [];
  if (preference.emailEnabled) {
    decisions.push({ channel: "EMAIL", status: "SKIPPED", reason: "EMAIL_NOT_CONFIGURED" });
  }
  if (preference.whatsappEnabled) {
    const recipient = normalizeWhatsappPhone(preference.whatsappRecipientPhone);
    const templateName = preference.whatsappTemplateName?.trim() || null;
    const templateLanguage = preference.whatsappTemplateLanguage?.trim() || null;
    let reason: string | null = null;
    if (!recipient) reason = "RECIPIENT_INVALID_OR_MISSING";
    else if (!preference.whatsappConsentAt) reason = "CONSENT_MISSING";
    else if (!templateName) reason = "TEMPLATE_NAME_MISSING";
    else if (!templateLanguage) reason = "TEMPLATE_LANGUAGE_MISSING";
    else if (!credentials.enabled) reason = "PROVIDER_DISABLED";
    else if (!credentials.accessToken || !credentials.phoneNumberId) reason = "PROVIDER_CREDENTIALS_MISSING";
    else if (credentials.dryRun) reason = "DRY_RUN";
    if (reason || !recipient || !templateName || !templateLanguage) {
      decisions.push({ channel: "WHATSAPP", status: "SKIPPED", reason: reason ?? "NOT_ELIGIBLE" });
    } else {
      decisions.push({
        channel: "WHATSAPP",
        status: "ACCEPTED",
        recipientPhone: recipient,
        templateName,
        templateLanguage,
      });
    }
  }
  return decisions;
}

export function whatsappTemplatePayload(input: {
  recipientPhone: string;
  templateName: string;
  templateLanguage: string;
  parameters: string[];
}) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: input.recipientPhone.replace(/^\+/, ""),
    type: "template",
    template: {
      name: input.templateName,
      language: { code: input.templateLanguage },
      components: [
        {
          type: "body",
          parameters: input.parameters.map((text) => ({ type: "text", text })),
        },
      ],
    },
  };
}

/** Verifies Meta's `x-hub-signature-256` header in constant time. */
export function verifyWhatsappSignature(appSecret: string, rawBody: Buffer, header: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const provided = Buffer.from(header.slice("sha256=".length), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/** Maps a Meta status update to a stored lifecycle status, ignoring unknowns. */
export function mapWhatsappStatus(status: string | undefined): "SENT" | "DELIVERED" | "READ" | "FAILED" | null {
  if (status === "sent") return "SENT";
  if (status === "delivered") return "DELIVERED";
  if (status === "read") return "READ";
  if (status === "failed") return "FAILED";
  return null;
}
