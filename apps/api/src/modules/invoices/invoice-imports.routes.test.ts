import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { InvoiceImportBatchRecord, InvoiceImportsService } from "./invoice-imports.service.js";

const businessId = "22222222-2222-4222-8222-222222222222";
const batchId = "44444444-4444-4444-8444-444444444444";
const batch: InvoiceImportBatchRecord = { id: batchId, businessId, paymentAccountId: null, uploadedBy: "user-a", importType: "INVOICES", originalFilename: "invoices.csv", storageKey: "private.csv", fileHash: "a".repeat(64), fileSizeBytes: 50, status: "UPLOADED", totalRows: 1, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0, sourceHeaders: ["Invoice", "Amount", "Date"], worksheetName: null, columnMapping: { invoiceNumber: 0, amountDue: 1, issueDate: 2 }, createdAt: new Date("2026-11-28T00:00:00Z"), completedAt: null };
function multipartUpload(filename = "invoices.csv", mimetype = "text/csv", content = "Invoice,Amount,Date\nINV-001,1500,2026-11-28\n") {
  const boundary = `----Ujumu${randomUUID().replace(/-/g, "")}`;
  const body = Buffer.from([`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n${content}\r\n`,`--${boundary}--\r\n`].join(""));
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}
function setup() {
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (token === "a") return { userId: "user-a", sessionId: "session-a" }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  const previewRows = [{ id: randomUUID(), rowNumber: 2, values: ["INV-001", "1500", "2026-11-28"], status: "PENDING" }];
  const invoiceImportsService: InvoiceImportsService = {
    uploadFile: vi.fn().mockResolvedValue({ batch, previewRows }),
    listImports: vi.fn().mockResolvedValue([batch]),
    getImport: vi.fn().mockResolvedValue({ batch, previewRows }),
    validateImport: vi.fn().mockResolvedValue({ batch: { ...batch, status: "READY_FOR_CONFIRMATION", acceptedRows: 1 }, previewRows: [{ ...previewRows[0], status: "VALID", normalizedData: { invoiceNumber: "INV-001", amountDueMinor: "150000", issueDate: "2026-11-28" }, errors: [] }] }),
    confirmImport: vi.fn().mockResolvedValue({ ...batch, status: "COMPLETED", acceptedRows: 1 }),
    cancelImport: vi.fn().mockResolvedValue({ ...batch, status: "CANCELLED" }),
  };
  return { appPromise: buildApp({ env: loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" }), logger: false, authService, invoiceImportsService }), invoiceImportsService };
}

describe("invoice import routes", () => {
  it("accepts a CSV upload without requiring an M-Pesa payment account", async () => {
    const { appPromise, invoiceImportsService } = setup(); const app = await appPromise;
    try {
      const form = multipartUpload();
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoice-imports`, headers: { cookie: `${SESSION_COOKIE_NAME}=a`, "content-type": form.contentType }, payload: form.body });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.batch).toMatchObject({ id: batchId, importType: "INVOICES", status: "UPLOADED" });
      expect(response.json().data.batch).not.toHaveProperty("storageKey");
      expect(invoiceImportsService.uploadFile).toHaveBeenCalledWith(expect.objectContaining({ businessId, userId: "user-a", filename: "invoices.csv" }));
    } finally { await app.close(); }
  });

  it("lists and previews invoice imports and validates their column mapping", async () => {
    const { appPromise, invoiceImportsService } = setup(); const app = await appPromise;
    try {
      const headers = { cookie: `${SESSION_COOKIE_NAME}=a` };
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoice-imports`, headers });
      expect(list.statusCode).toBe(200); expect(list.json().data.imports[0].importType).toBe("INVOICES");
      const detail = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoice-imports/${batchId}`, headers });
      expect(detail.statusCode).toBe(200); expect(detail.json().data.previewRows).toHaveLength(1);
      const mapping = { invoiceNumber: 0, amountDue: 1, issueDate: 2 };
      const validated = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/invoice-imports/${batchId}/mapping`, headers, payload: { mapping } });
      expect(validated.statusCode).toBe(200); expect(validated.json().data.batch.status).toBe("READY_FOR_CONFIRMATION");
      expect(invoiceImportsService.validateImport).toHaveBeenCalledWith(businessId, batchId, "user-a", mapping);
    } finally { await app.close(); }
  });

  it("confirms and cancels only through authenticated routes", async () => {
    const { appPromise, invoiceImportsService } = setup(); const app = await appPromise;
    try {
      const headers = { cookie: `${SESSION_COOKIE_NAME}=a` };
      const confirmed = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoice-imports/${batchId}/confirm`, headers });
      expect(confirmed.statusCode).toBe(200); expect(confirmed.json().data.batch.status).toBe("COMPLETED");
      const cancelled = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoice-imports/${batchId}/cancel`, headers });
      expect(cancelled.statusCode).toBe(200); expect(cancelled.json().data.batch.status).toBe("CANCELLED");
      expect(invoiceImportsService.confirmImport).toHaveBeenCalledWith(businessId, batchId, "user-a");
      const unauthenticated = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoice-imports` });
      expect(unauthenticated.statusCode).toBe(401);
    } finally { await app.close(); }
  });
});
