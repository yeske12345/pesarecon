import { describe, expect, it } from "vitest";
import { decryptWebhookSecret, encryptWebhookSecret, isNonPublicAddress, validateWebhookUrl } from "./webhook-security.js";
import { createWebhookSignature } from "./webhook-delivery.js";

const key = "ab".repeat(32);

describe("webhook secret encryption", () => {
  it("encrypts and decrypts using an authenticated envelope", () => {
    const sealed = encryptWebhookSecret("test-signing-secret", key);
    expect(sealed).not.toContain("test-signing-secret");
    expect(decryptWebhookSecret(sealed, key)).toBe("test-signing-secret");
  });
  it("rejects tampered envelopes and invalid keys", () => {
    const sealed = encryptWebhookSecret("test-secret", key).split(".");
    sealed[3] = (sealed[3] ?? "") + "a";
    expect(() => decryptWebhookSecret(sealed.join("."), key)).toThrow();
    expect(() => encryptWebhookSecret("x", "short")).toThrow();
  });
});

describe("webhook destination SSRF guards", () => {
  it("blocks private, loopback, link-local and reserved addresses", () => {
    for (const address of ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.1.1", "100.64.0.1", "224.0.0.1", "::1", "fc00::1", "fe80::1", "2001:db8::1"]) {
      expect(isNonPublicAddress(address), address).toBe(true);
    }
    expect(isNonPublicAddress("8.8.8.8")).toBe(false);
    expect(isNonPublicAddress("2606:4700:4700::1111")).toBe(false);
  });
  it("rejects http, credentials, IP literals and private DNS resolutions", async () => {
    await expect(validateWebhookUrl("http://example.com")).rejects.toThrow();
    await expect(validateWebhookUrl("https://user:pass@example.com")).rejects.toThrow();
    await expect(validateWebhookUrl("https://127.0.0.1")).rejects.toThrow();
    await expect(validateWebhookUrl("https://private.example", { resolveHost: async () => [{ address: "10.1.2.3", family: 4 }] })).rejects.toThrow();
  });
  it("accepts public HTTPS DNS and explicitly enabled localhost development", async () => {
    await expect(validateWebhookUrl("https://hooks.example.com/events", { resolveHost: async () => [{ address: "8.8.8.8", family: 4 }] })).resolves.toContain("https://hooks.example.com/events");
    await expect(validateWebhookUrl("http://localhost:8080/test", { allowLocalhost: true })).resolves.toContain("localhost");
  });
});


describe("webhook request signatures", () => {
  it("signs the exact timestamp and raw body with HMAC-SHA256", () => {
    const signature = createWebhookSignature("signing-secret", "1733500000", "{\"ok\":true}");
    expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(signature).toBe(createWebhookSignature("signing-secret", "1733500000", "{\"ok\":true}"));
    expect(signature).not.toBe(createWebhookSignature("signing-secret", "1733500001", "{\"ok\":true}"));
    expect(signature).not.toBe(createWebhookSignature("signing-secret", "1733500000", "{\"ok\":false}"));
  });
});
