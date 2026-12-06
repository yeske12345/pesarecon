import { describe, expect, it } from "vitest";
import {
  detectDocumentContentType,
  documentTokenHashEquals,
  extensionMatches,
  generateDocumentToken,
  hashDocumentToken,
} from "./document-requests.domain.js";

const PDF = Buffer.from("%PDF-1.7\nsmall test document");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0]);
const XLSX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
const CSV = Buffer.from("invoice_number,amount\nINV-1,100.00\n");

describe("document request domain", () => {
  it("generates high-entropy opaque tokens and stores only hashes", () => {
    const first = generateDocumentToken();
    const second = generateDocumentToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
    expect(hashDocumentToken(first)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDocumentToken(first)).not.toBe(first);
    expect(documentTokenHashEquals(hashDocumentToken(first), hashDocumentToken(first))).toBe(true);
    expect(documentTokenHashEquals(hashDocumentToken(first), hashDocumentToken(second))).toBe(false);
    expect(documentTokenHashEquals("abc", "abcd")).toBe(false);
  });

  it("detects allowed file signatures and extensions", () => {
    expect(detectDocumentContentType(PDF)).toEqual({ contentType: "application/pdf", extension: "pdf" });
    expect(detectDocumentContentType(PNG)).toEqual({ contentType: "image/png", extension: "png" });
    expect(detectDocumentContentType(XLSX)).toEqual({
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    });
    expect(detectDocumentContentType(CSV)).toEqual({ contentType: "text/csv", extension: "csv" });
    expect(detectDocumentContentType(Buffer.from([0x00, 0x01, 0x02, 0x03]))).toBeNull();
    expect(extensionMatches("jpg", "receipt.JPEG")).toBe(true);
    expect(extensionMatches("pdf", "receipt.csv")).toBe(false);
  });
});
