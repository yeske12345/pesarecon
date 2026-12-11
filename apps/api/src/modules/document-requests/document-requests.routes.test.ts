import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import {
  createDocumentRequestsService,
  type DocumentRequestDetail,
  type DocumentRequestRecord,
  type DocumentRequestsRepository,
  type PublicDocumentRequestRecord,
} from "./document-requests.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const otherBusinessId = "99999999-9999-4999-8999-999999999999";
const now = new Date("2026-12-05T08:00:00Z");

function fakeRepository(): DocumentRequestsRepository {
  let request: DocumentRequestRecord | null = null;
  let tokenHash: string | null = null;
  const files: DocumentRequestDetail["files"] = [];

  function detail(): DocumentRequestDetail {
    return { ...request!, files: [...files], events: [{ id: randomUUID(), eventType: "CREATED", actorUserId: "owner", metadata: null, createdAt: now }] };
  }

  return {
    async create(input) {
      if (input.userId !== "owner" || input.businessId !== businessId) return null;
      request = {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        businessId: input.businessId,
        customerId: input.customerId ?? null,
        customerName: null,
        title: input.title,
        description: input.description ?? null,
        documentCategory: input.documentCategory,
        period: input.period ?? null,
        dueDate: input.dueDate ?? null,
        allowedContentTypes: input.allowedContentTypes,
        maxFileSizeBytes: input.maxFileSizeBytes,
        maxUploads: input.maxUploads,
        status: "ACTIVE",
        expiresAt: input.expiresAt,
        revokedAt: null,
        createdBy: input.userId,
        createdAt: now,
        updatedAt: now,
        uploadCount: 0,
        lastUploadAt: null,
      };
      tokenHash = input.tokenHash;
      return request;
    },
    async list(bizId, userId) {
      if (bizId !== businessId || userId === "outsider") return null;
      return { items: request ? [request] : [], total: request ? 1 : 0, page: 1, pageSize: 25 };
    },
    async find(bizId, requestId, userId) {
      if (bizId !== businessId || userId === "outsider" || !request || requestId !== request.id) return null;
      return detail();
    },
    async revoke(bizId, requestId, userId) {
      if (bizId !== businessId || userId !== "owner" || !request || requestId !== request.id || request.status !== "ACTIVE") return null;
      request = { ...request, status: "REVOKED", revokedAt: now };
      return request;
    },
    async rotateToken(bizId, requestId, userId, hash) {
      if (bizId !== businessId || userId !== "owner" || !request || requestId !== request.id || request.status !== "ACTIVE") return null;
      tokenHash = hash;
      return request;
    },
    async findPublicByHash(hash): Promise<PublicDocumentRequestRecord | null> {
      if (!request || hash !== tokenHash || request.status !== "ACTIVE") return null;
      return {
        title: request.title,
        description: request.description,
        documentCategory: request.documentCategory,
        period: request.period,
        dueDate: request.dueDate,
        allowedContentTypes: request.allowedContentTypes,
        maxFileSizeBytes: request.maxFileSizeBytes,
        maxUploads: request.maxUploads,
        uploadCount: files.length,
        expiresAt: request.expiresAt,
        businessName: "Acme Traders",
        customerName: null,
        files: files.map((file) => ({ fileName: file.fileName, contentType: file.contentType, sizeBytes: file.sizeBytes, createdAt: file.createdAt })),
      };
    },
    async addFile(input) {
      if (!request || input.tokenHash !== tokenHash || request.status !== "ACTIVE") return null;
      if (files.length >= request.maxUploads) return { status: "LIMIT" };
      const file = {
        id: randomUUID(),
        businessId: request.businessId,
        documentRequestId: request.id,
        fileName: input.fileName,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        fileHash: input.fileHash,
        uploadedByUserId: null,
        uploadSource: input.uploadSource,
        createdAt: now,
      };
      files.push(file);
      return { status: "OK", file };
    },
    async findFile() {
      return null;
    },
    async listFiles() {
      return files;
    },
  };
}

async function setup() {
  const uploadDirectory = await mkdtemp(join(tmpdir(), "ujumu-document-requests-"));
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (["owner", "viewer", "outsider"].includes(token)) return { userId: token, sessionId: `session-${token}` };
      throw new Error("Invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const app = await buildApp({
    env: { ...env, APP_PUBLIC_URL: "https://app.ujumu.test" },
    logger: false,
    authService,
    documentRequestsRateLimiters: {
      read: { async check() { return { allowed: true, remaining: 119, retryAfterSeconds: 60 }; } },
      upload: { async check() { return { allowed: true, remaining: 19, retryAfterSeconds: 60 }; } },
    },
    documentRequestsService: createDocumentRequestsService(fakeRepository(), {
      uploadDirectory,
      maxFileSizeBytes: 10 * 1_024 * 1_024,
      portalBaseUrl: "https://app.ujumu.test",
    }),
  });
  return app;
}

const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE_NAME}=${token}` });

function multipart(fileName: string, contentType: string, body: Buffer) {
  const boundary = `----ujumu-${randomUUID()}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return { payload: Buffer.concat([head, body, tail]), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

const createBody = {
  title: "November M-Pesa statement",
  description: "Upload the full statement PDF.",
  documentCategory: "MPESA_STATEMENT",
  period: "2026-11",
  dueDate: "2026-12-15",
  allowedContentTypes: ["application/pdf"],
  maxFileSizeBytes: 5 * 1_024 * 1_024,
  maxUploads: 1,
};

describe("document request routes", () => {
  it("requires authentication for management routes and isolates businesses", async () => {
    const app = await setup();
    try {
      expect((await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/document-requests` })).statusCode).toBe(401);
      const viewer = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/document-requests`, headers: cookie("viewer"), payload: createBody });
      expect(viewer.statusCode).toBe(404);
      const outsider = await app.inject({ method: "GET", url: `/api/v1/businesses/${otherBusinessId}/document-requests`, headers: cookie("outsider") });
      expect(outsider.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("creates a one-time token, exposes only the scoped request and accepts an upload", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/document-requests`, headers: cookie("owner"), payload: createBody });
      expect(created.statusCode).toBe(201);
      const body = created.json().data as { token: string; portalUrl: string; request: { id: string } };
      expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(body.portalUrl).toBe(`https://app.ujumu.test/portal/${body.token}`);

      const portal = await app.inject({ method: "GET", url: `/api/v1/public/document-requests/${body.token}` });
      expect(portal.statusCode).toBe(200);
      expect(portal.json().data.request.title).toBe(createBody.title);
      expect(portal.json().data.request.businessName).toBe("Acme Traders");
      expect(portal.json().data.request).not.toHaveProperty("businessId");
      expect(portal.json().data.request).not.toHaveProperty("createdBy");

      const invalid = await app.inject({ method: "GET", url: `/api/v1/public/document-requests/${"x".repeat(43)}` });
      expect(invalid.statusCode).toBe(404);

      const upload = multipart("statement.pdf", "application/pdf", Buffer.from("%PDF-1.7\nstatement"));
      const uploaded = await app.inject({
        method: "POST",
        url: `/api/v1/public/document-requests/${body.token}/files`,
        headers: upload.headers,
        payload: upload.payload,
      });
      expect(uploaded.statusCode).toBe(201);
      expect(uploaded.json().data.file).not.toHaveProperty("businessId");

      const again = await app.inject({
        method: "POST",
        url: `/api/v1/public/document-requests/${body.token}/files`,
        headers: upload.headers,
        payload: upload.payload,
      });
      expect(again.statusCode).toBe(409);

      const revoked = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/document-requests/${body.request.id}/revoke`, headers: cookie("owner") });
      expect(revoked.statusCode).toBe(200);
      expect((await app.inject({ method: "GET", url: `/api/v1/public/document-requests/${body.token}` })).statusCode).toBe(404);
      expect((await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/document-requests/${body.request.id}/revoke`, headers: cookie("owner") })).statusCode).toBe(409);
    } finally {
      await app.close();
    }
  });

  it("rejects unsafe filenames, mismatched content and disallowed types", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/document-requests`, headers: cookie("owner"), payload: createBody });
      const token = created.json().data.token as string;
      const badBytes = multipart("statement.pdf", "application/pdf", Buffer.from("not a pdf"));
      expect((await app.inject({ method: "POST", url: `/api/v1/public/document-requests/${token}/files`, headers: badBytes.headers, payload: badBytes.payload })).statusCode).toBe(400);
      const traversal = multipart("../statement.pdf", "application/pdf", Buffer.from("%PDF-1.7\nstatement"));
      expect((await app.inject({ method: "POST", url: `/api/v1/public/document-requests/${token}/files`, headers: traversal.headers, payload: traversal.payload })).statusCode).toBe(400);
      const csv = multipart("statement.csv", "text/csv", Buffer.from("a,b\n1,2\n"));
      expect((await app.inject({ method: "POST", url: `/api/v1/public/document-requests/${token}/files`, headers: csv.headers, payload: csv.payload })).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
