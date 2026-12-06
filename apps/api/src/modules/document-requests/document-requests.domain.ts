import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DocumentAllowedContentType } from "@ujumu/shared";

export const DOCUMENT_TOKEN_BYTES = 32;
export const DOCUMENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface DetectedDocumentType {
  contentType: DocumentAllowedContentType;
  extension: "pdf" | "jpg" | "png" | "webp" | "csv" | "xlsx" | "xls";
}

export function generateDocumentToken(): string {
  return randomBytes(DOCUMENT_TOKEN_BYTES).toString("base64url");
}

export function hashDocumentToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Constant-time comparison for equal-length hex hashes. */
export function documentTokenHashEquals(expected: string, actual: string): boolean {
  if (expected.length !== actual.length) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function startsWith(buffer: Buffer, bytes: number[]): boolean {
  return buffer.length >= bytes.length && bytes.every((value, index) => buffer[index] === value);
}

function looksLikeCsv(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  let nonPrintable = 0;
  for (const byte of buffer) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32)) nonPrintable += 1;
  }
  if (nonPrintable / buffer.length >= 0.02) return false;

  const text = buffer.toString("utf8");
  if (text.includes("\uFFFD")) return false;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const delimiters = [",", ";", "\t"] as const;
  return delimiters.some((delimiter) => {
    const counts = lines.slice(0, 20).map((line) => line.split(delimiter).length - 1);
    return counts.length >= 2 && counts[0]! > 0 && counts.every((count) => count === counts[0]);
  });
}

/**
 * Detects an allowed document type from file bytes. CSV has no definitive
 * magic number, so it additionally requires a CSV-shaped text payload; callers
 * must still match the declared MIME type and filename extension.
 */
export function detectDocumentContentType(buffer: Buffer): DetectedDocumentType | null {
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { contentType: "application/pdf", extension: "pdf" };
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", extension: "png" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  if (startsWith(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    return {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    };
  }
  if (startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return { contentType: "application/vnd.ms-excel", extension: "xls" };
  }
  if (looksLikeCsv(buffer)) {
    return { contentType: "text/csv", extension: "csv" };
  }
  return null;
}

export function extensionMatches(
  extension: DetectedDocumentType["extension"],
  filename: string
): boolean {
  const lower = filename.toLowerCase();
  if (extension === "jpg") {
    return lower.endsWith(".jpg") || lower.endsWith(".jpeg");
  }
  return lower.endsWith(`.${extension}`);
}

export function isValidPeriod(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isRealDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
