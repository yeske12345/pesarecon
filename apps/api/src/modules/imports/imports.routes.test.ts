import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ImportBatchRecord, ImportsService } from "./imports.service.js";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const businessId = "22222222-2222-4222-8222-222222222222";
const accountId = "33333333-3333-4333-8333-333333333333";
const batchId = "44444444-4444-4444-8444-444444444444";
const batch: ImportBatchRecord = {
  id: batchId, businessId, paymentAccountId: accountId, uploadedBy: "user-a", importType: "MPESA_TRANSACTIONS",
  originalFilename: "statement.csv", storageKey: "private.csv", fileHash: "a".repeat(64), fileSizeBytes: 30,
  status: "UPLOADED", totalRows: 1, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0,
  sourceHeaders: ["Receipt", "Amount"], worksheetName: null, columnMapping: null, createdAt: new Date("2026-11-28T00:00:00Z"), completedAt: null,
};

function multipartUpload(filename = "statement.csv", mimetype = "text/csv", content = "Receipt,Amount\nQX123,1500\n") {
  const boundary = `----Ujumu${randomUUID().replace(/-/g, "")}`;
  const body = Buffer.from([
    `--${boundary}\r\nContent-Disposition: form-data; name="paymentAccountId"\r\n\r\n${accountId}\r\n`,
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n${content}\r\n`,
    `--${boundary}--\r\n`,
  ].join(""));
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

function setup(env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" })) {
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (token === "a") return { userId: "user-a", sessionId: "session-a" }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  const importsService: ImportsService = {
    uploadStatement: vi.fn().mockResolvedValue({ batch, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }] }),
    listImports: vi.fn().mockResolvedValue([batch]),
    getImport: vi.fn().mockResolvedValue({ batch, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }] }),
    cancelImport: vi.fn().mockResolvedValue({ ...batch, status: "CANCELLED" }),
    validateImport: vi.fn().mockResolvedValue({ batch: { ...batch, status: "READY_FOR_CONFIRMATION", columnMapping: { receiptCode: 0, paidIn: 1 }, acceptedRows: 1 }, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "VALID", normalizedData: { receiptCode: "QX123", amountMinor: "150000" }, errors: [] }] }),
    confirmImport: vi.fn().mockResolvedValue({ ...batch, status: "COMPLETED", acceptedRows: 1 }),
    resolvePotentialDuplicate: vi.fn().mockResolvedValue({ ...batch, possibleDuplicateRows: 0, acceptedRows: 1 }),
  };
  const appPromise = buildApp({ env, logger: false, authService, importsService });
  return { appPromise, importsService };
}

describe("import routes", () => {
  it("accepts an authenticated M-Pesa CSV upload and returns a safe preview", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const form = multipartUpload();
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports`, headers: { cookie: `${SESSION_COOKIE_NAME}=a`, "content-type": form.contentType }, payload: form.body });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.batch).toMatchObject({ id: batchId, originalFilename: "statement.csv", status: "UPLOADED", totalRows: 1 });
      expect(response.json().data.batch).not.toHaveProperty("storageKey");
      expect(response.json().data.previewRows).toEqual([{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }]);
      expect(importsService.uploadStatement).toHaveBeenCalledWith(expect.objectContaining({ businessId, userId: "user-a", paymentAccountId: accountId, filename: "statement.csv" }));
    } finally { await app.close(); }
  });

  it("rejects unauthenticated and unsupported uploads", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const form = multipartUpload();
      const unauthenticated = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports`, headers: { "content-type": form.contentType }, payload: form.body });
      expect(unauthenticated.statusCode).toBe(401);
      const invalid = multipartUpload("statement.pdf", "application/pdf", "not a statement");
      const unsupported = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports`, headers: { cookie: `${SESSION_COOKIE_NAME}=a`, "content-type": invalid.contentType }, payload: invalid.body });
      expect(unsupported.statusCode).toBe(400);
      expect(importsService.uploadStatement).not.toHaveBeenCalled();
    } finally { await app.close(); }
  });

  it("lists, previews and cancels imports within the business", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const headers = { cookie: `${SESSION_COOKIE_NAME}=a` };
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/imports`, headers });
      expect(list.statusCode).toBe(200);
      expect(list.json().data.imports[0]).toMatchObject({ id: batchId, status: "UPLOADED" });
      const detail = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/imports/${batchId}`, headers });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().data.previewRows).toHaveLength(1);
      const cancelled = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports/${batchId}/cancel`, headers });
      expect(cancelled.statusCode).toBe(200);
      expect(cancelled.json().data.batch.status).toBe("CANCELLED");
      expect(importsService.cancelImport).toHaveBeenCalledWith(businessId, batchId, "user-a");
    } finally { await app.close(); }
  });

  it("validates mapped statement columns and returns row-level results", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/imports/${batchId}/mapping`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { mapping: { receiptCode: 0, paidIn: 1 } } });
      expect(response.statusCode).toBe(200);
      expect(response.json().data.batch.status).toBe("READY_FOR_CONFIRMATION");
      expect(response.json().data.previewRows[0]).toMatchObject({ rowNumber: 2, status: "VALID" });
      expect(importsService.validateImport).toHaveBeenCalledWith(businessId, batchId, "user-a", { receiptCode: 0, paidIn: 1 });
    } finally { await app.close(); }
  });

  it("resolves a possible duplicate only with an explicit import-or-skip decision", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const rowId = randomUUID();
      const response = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/imports/${batchId}/rows/${rowId}/duplicate-resolution`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { decision: "IMPORT" } });
      expect(response.statusCode).toBe(200);
      expect(importsService.resolvePotentialDuplicate).toHaveBeenCalledWith(businessId, batchId, rowId, "user-a", "IMPORT");
      const invalid = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/imports/${batchId}/rows/${rowId}/duplicate-resolution`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { decision: "MAYBE" } });
      expect(invalid.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("confirms a validated import and returns its final status", async () => {
    const { appPromise, importsService } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports/${batchId}/confirm`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(response.statusCode).toBe(200);
      expect(response.json().data.batch.status).toBe("COMPLETED");
      expect(importsService.confirmImport).toHaveBeenCalledWith(businessId, batchId, "user-a");
    } finally { await app.close(); }
  });

  it("maps multipart file-size limit errors to HTTP 413", async () => {
    const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent", IMPORT_MAX_FILE_SIZE_BYTES: "1024", REQUEST_BODY_LIMIT_BYTES: "4096" });
    const { appPromise } = setup(env);
    const app = await appPromise;
    try {
      const form = multipartUpload("statement.csv", "text/csv", `Receipt,Amount\n${"X".repeat(1100)},1500\n`);
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/imports`, headers: { cookie: `${SESSION_COOKIE_NAME}=a`, "content-type": form.contentType }, payload: form.body });
      expect(response.statusCode).toBe(413);
      expect(response.json().error.code).toBe("PAYLOAD_TOO_LARGE");
    } finally { await app.close(); }
  });
});
