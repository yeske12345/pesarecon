import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ValidationError } from "@ujumu/shared";

function encryptionKey(hex: string): Buffer {
  if (!/^[a-f0-9]{64}$/i.test(hex)) {
    throw new Error("DATA_ENCRYPTION_KEY must be exactly 64 hexadecimal characters.");
  }
  return Buffer.from(hex, "hex");
}

export function encryptWebhookSecret(secret: string, keyHex: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptWebhookSecret(envelope: string, keyHex: string): string {
  const [version, ivText, tagText, ciphertextText] = envelope.split(".");
  if (version !== "v1" || !ivText || !tagText || ciphertextText === undefined) {
    throw new Error("Unsupported webhook secret envelope.");
  }
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid webhook secret envelope.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(keyHex), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
}

function ipv4Private(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return true;
  const [a, b, c] = parts as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0 && c === 113);
}

function ipv6Private(address: string): boolean {
  const lower = address.toLowerCase().split("%")[0] ?? "";
  if (lower === "::" || lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") ||
      lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") ||
      lower.startsWith("feb") || lower.startsWith("ff") || lower.startsWith("2001:db8") ||
      lower.startsWith("2001:0") || lower.startsWith("2002:")) return true;
  const mapped = lower.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped?.[1]) return ipv4Private(mapped[1]);
  // IPv4-mapped hexadecimal form, e.g. ::ffff:7f00:1.
  const mappedHex = lower.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1]!, 16);
    const low = Number.parseInt(mappedHex[2]!, 16);
    return ipv4Private([high >> 8, high & 255, low >> 8, low & 255].join("."));
  }
  return false;
}

export function isNonPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return ipv4Private(address);
  if (family === 6) return ipv6Private(address);
  return true;
}

export interface WebhookUrlValidationOptions {
  allowLocalhost?: boolean;
  resolveHost?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export async function validateWebhookUrl(value: string, options: WebhookUrlValidationOptions = {}): Promise<string> {
  let url: URL;
  try { url = new URL(value); } catch { throw new ValidationError("Webhook URL must be a valid HTTPS URL."); }
  if (url.username || url.password || url.hash || url.search) throw new ValidationError("Webhook URL cannot contain credentials, query strings or fragments.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  const localEnabled = Boolean(options.allowLocalhost && isLocal);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localEnabled)) {
    throw new ValidationError("Webhook destinations must use HTTPS.");
  }
  if (url.port && !localEnabled && !(url.protocol === "https:" && url.port === "443")) {
    throw new ValidationError("Webhook destinations must use the standard HTTPS port.");
  }
  if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
      host.endsWith(".test") || host.endsWith(".invalid")) {
    throw new ValidationError("Webhook destinations cannot use local or reserved hostnames.");
  }
  if (isIP(host)) throw new ValidationError("Webhook destinations must use a public DNS hostname, not an IP literal.");
  if (isLocal) {
    if (!localEnabled) throw new ValidationError("Local webhook destinations are disabled.");
    return url.toString();
  }
  const resolver = options.resolveHost ?? (async (hostname: string) => lookup(hostname, { all: true, verbatim: true }));
  let addresses: Array<{ address: string; family: number }>;
  try { addresses = await resolver(host); } catch { throw new ValidationError("Webhook hostname could not be resolved."); }
  if (!addresses.length || addresses.some((entry) => isNonPublicAddress(entry.address))) {
    throw new ValidationError("Webhook hostname resolves to a private, reserved or otherwise non-public address.");
  }
  return url.toString();
}
