import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decideNotifications,
  mapWhatsappStatus,
  normalizeWhatsappPhone,
  verifyWhatsappSignature,
  type NotificationPreferenceState,
  type WhatsappCredentials,
} from "./notifications.domain.js";

const validPreference: NotificationPreferenceState = {
  eventType: "RECONCILIATION_COMPLETED",
  emailEnabled: false,
  whatsappEnabled: true,
  whatsappRecipientPhone: "0712345678",
  whatsappConsentAt: new Date("2026-01-01T00:00:00.000Z"),
  whatsappTemplateName: "reconciliation_completed",
  whatsappTemplateLanguage: "en",
};

const validCredentials: WhatsappCredentials = {
  enabled: true,
  dryRun: false,
  accessToken: "server-only-test-token",
  phoneNumberId: "123456789",
  graphApiVersion: "v27.0",
};

describe("WhatsApp notification domain", () => {
  it("normalizes Kenyan mobile numbers and rejects invalid destinations", () => {
    expect(normalizeWhatsappPhone("0712 345 678")).toBe("+254712345678");
    expect(normalizeWhatsappPhone("254712345678")).toBe("+254712345678");
    expect(normalizeWhatsappPhone("+254112345678")).toBe("+254112345678");
    expect(normalizeWhatsappPhone("07123456")).toBeNull();
    expect(normalizeWhatsappPhone("+12025550123")).toBeNull();
  });

  it("fails closed when recipient consent, template or credentials are missing", () => {
    const noConsent = { ...validPreference, whatsappConsentAt: null };
    expect(decideNotifications(noConsent, validCredentials)[0]).toMatchObject({
      status: "SKIPPED",
      reason: "CONSENT_MISSING",
    });
    const noTemplate = { ...validPreference, whatsappTemplateName: null };
    expect(decideNotifications(noTemplate, validCredentials)[0]).toMatchObject({
      status: "SKIPPED",
      reason: "TEMPLATE_NAME_MISSING",
    });
    expect(decideNotifications(validPreference, { ...validCredentials, accessToken: undefined })[0]).toMatchObject({
      status: "SKIPPED",
      reason: "PROVIDER_CREDENTIALS_MISSING",
    });
  });

  it("never sends while dry-run is enabled", () => {
    expect(decideNotifications(validPreference, { ...validCredentials, dryRun: true })[0]).toMatchObject({
      status: "SKIPPED",
      reason: "DRY_RUN",
    });
  });

  it("accepts a properly configured, consented template notification", () => {
    expect(decideNotifications(validPreference, validCredentials)[0]).toMatchObject({
      status: "ACCEPTED",
      channel: "WHATSAPP",
      recipientPhone: "+254712345678",
      templateName: "reconciliation_completed",
      templateLanguage: "en",
    });
  });

  it("maps provider lifecycle states without treating acceptance as delivery", () => {
    expect(mapWhatsappStatus("sent")).toBe("SENT");
    expect(mapWhatsappStatus("delivered")).toBe("DELIVERED");
    expect(mapWhatsappStatus("read")).toBe("READ");
    expect(mapWhatsappStatus("failed")).toBe("FAILED");
    expect(mapWhatsappStatus("accepted")).toBeNull();
  });

  it("verifies Meta signatures and rejects altered bodies", () => {
    const secret = "test-app-secret";
    const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyWhatsappSignature(secret, body, signature)).toBe(true);
    expect(verifyWhatsappSignature(secret, Buffer.from(body.toString() + " "), signature)).toBe(false);
    expect(verifyWhatsappSignature(secret, body, "sha256=00")).toBe(false);
  });
});
