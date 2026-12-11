import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import {
  NotFoundError,
  PayloadTooLargeError,
  RateLimitedError,
  ServiceUnavailableError,
  ValidationError,
} from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { createPostgresRateLimiter, type PostgresRateLimiter } from "../../lib/rate-limit.js";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { createPostgresDocumentRequestsRepository } from "./document-requests.repository.js";
import {
  createDocumentRequestBody,
  documentRequestBusinessParams,
  documentRequestFileParams,
  documentRequestParams,
  documentRequestTokenParams,
  listDocumentRequestsQuery,
} from "./document-requests.schemas.js";
import {
  createDocumentRequestsService,
  DOCUMENT_REQUEST_FILE_MAX_BYTES,
  type DocumentRequestDetail,
  type DocumentRequestEventRecord,
  type DocumentRequestFileSummary,
  type DocumentRequestRecord,
  type DocumentRequestsService,
  type PublicDocumentRequestRecord,
} from "./document-requests.service.js";

export interface DocumentRequestsRateLimiters {
  read: Pick<PostgresRateLimiter, "check">;
  upload: Pick<PostgresRateLimiter, "check">;
}

export interface DocumentRequestsRoutesOptions {
  authService?: AuthService;
  documentRequestsService?: DocumentRequestsService;
  notificationsService?: NotificationsService;
  webhookPublisher?: WebhookPublisher;
  /** Explicit limiter injection for isolated route tests. Production defaults to PostgreSQL-backed limits. */
  rateLimiters?: DocumentRequestsRateLimiters;
}

function iso(value: Date): string {
  return value.toISOString();
}

function fileJson(file: DocumentRequestFileSummary) {
  return { ...file, createdAt: iso(file.createdAt) };
}

function eventJson(event: DocumentRequestEventRecord) {
  return { ...event, createdAt: iso(event.createdAt) };
}

function requestJson(record: DocumentRequestRecord | DocumentRequestDetail) {
  return {
    ...record,
    expiresAt: iso(record.expiresAt),
    revokedAt: record.revokedAt ? iso(record.revokedAt) : null,
    createdAt: iso(record.createdAt),
    updatedAt: iso(record.updatedAt),
    lastUploadAt: record.lastUploadAt ? iso(record.lastUploadAt) : null,
    ...("files" in record ? { files: record.files.map(fileJson), events: record.events.map(eventJson) } : {}),
  };
}

function publicJson(record: PublicDocumentRequestRecord) {
  return {
    ...record,
    expiresAt: iso(record.expiresAt),
    files: record.files.map((file) => ({ ...file, createdAt: iso(file.createdAt) })),
  };
}

function safeAsciiFilename(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return fallback || "document";
}

function documentHeaders(
  reply: { header: (name: string, value: string) => unknown },
  contentType: string,
  filename: string
) {
  reply.header("content-type", contentType);
  reply.header(
    "content-disposition",
    `attachment; filename="${safeAsciiFilename(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`
  );
  reply.header("cache-control", "private, no-store");
  reply.header("x-content-type-options", "nosniff");
}

const routes: FastifyPluginAsync<DocumentRequestsRoutesOptions> = async (app, options = {}) => {
  const maxUpload = Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, DOCUMENT_REQUEST_FILE_MAX_BYTES);
  await app.register(multipart, {
    preservePath: true,
    limits: { fileSize: maxUpload, files: 1, fields: 0, parts: 1 },
  });

  let service = options.documentRequestsService;
  const getService = (): DocumentRequestsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createDocumentRequestsService(
      createPostgresDocumentRequestsRepository(app.db as DatabaseClient, options.webhookPublisher),
      {
        uploadDirectory: app.config.IMPORT_UPLOAD_DIRECTORY,
        maxFileSizeBytes: maxUpload,
        portalBaseUrl: app.config.APP_PUBLIC_URL,
      }
    );
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  const portalReadLimiter = options.rateLimiters?.read ?? createPostgresRateLimiter({
    getDb: () => {
      if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
      return app.db;
    },
    namespace: "portal_read",
    limit: 120,
    windowMs: 60_000,
  });
  const portalUploadLimiter = options.rateLimiters?.upload ?? createPostgresRateLimiter({
    getDb: () => {
      if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
      return app.db;
    },
    namespace: "portal_upload",
    limit: 20,
    windowMs: 60_000,
  });
  async function enforce(limiter: Pick<PostgresRateLimiter, "check">, key: string) {
    const decision = await limiter.check(key);
    if (!decision.allowed) {
      throw new RateLimitedError("Too many requests for this link. Try again shortly.");
    }
  }

  // Authenticated request management.
  app.get("/businesses/:businessId/document-requests", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(documentRequestBusinessParams, request.params);
    const query = parseQuery(listDocumentRequestsQuery, request.query);
    const result = await getService().listRequests(businessId, request.auth.userId, {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.search ? { search: query.search } : {}),
      page: query.page,
      pageSize: query.pageSize,
    });
    return {
      data: {
        requests: result.items.map(requestJson),
        pagination: { total: result.total, page: result.page, pageSize: result.pageSize },
      },
    };
  });

  app.post("/businesses/:businessId/document-requests", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(documentRequestBusinessParams, request.params);
    const body = parseBody(createDocumentRequestBody, request.body);
    const created = await getService().createRequest({
      businessId,
      userId: request.auth.userId,
      customerId: body.customerId ?? null,
      title: body.title,
      description: body.description ?? null,
      documentCategory: body.documentCategory,
      period: body.period ?? null,
      dueDate: body.dueDate ?? null,
      allowedContentTypes: body.allowedContentTypes,
      maxFileSizeBytes: body.maxFileSizeBytes,
      maxUploads: body.maxUploads,
      ...(body.expiresAt ? { expiresAt: body.expiresAt } : {}),
    });
    const portalPath = `/portal/${created.token}`;
    const portalUrl = new URL(portalPath, app.config.APP_PUBLIC_URL).toString();
    void options.notificationsService?.dispatch({
      businessId, eventType: "DOCUMENT_REQUEST_CREATED", actorUserId: request.auth.userId,
      payloadSummary: { documentRequestId: created.request.id, category: created.request.documentCategory },
      parameters: [created.request.title, created.request.period ?? ""],
    }).catch((error) => app.log.warn({ businessId, eventType: "DOCUMENT_REQUEST_CREATED", error: error instanceof Error ? error.name : "unknown" }, "Notification dispatch failed."));
    return reply.status(201).send({
      data: {
        request: requestJson(created.request),
        token: created.token,
        portalPath,
        portalUrl,
      },
    });
  });

  app.get("/businesses/:businessId/document-requests/:documentRequestId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, documentRequestId } = parseParams(documentRequestParams, request.params);
    const record = await getService().getRequest(businessId, documentRequestId, request.auth.userId);
    return { data: { request: requestJson(record) } };
  });

  app.post("/businesses/:businessId/document-requests/:documentRequestId/revoke", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, documentRequestId } = parseParams(documentRequestParams, request.params);
    const record = await getService().revokeRequest(businessId, documentRequestId, request.auth.userId);
    return { data: { request: requestJson(record) } };
  });

  app.post("/businesses/:businessId/document-requests/:documentRequestId/rotate-token", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, documentRequestId } = parseParams(documentRequestParams, request.params);
    const rotated = await getService().rotateRequestToken(businessId, documentRequestId, request.auth.userId);
    return {
      data: {
        request: requestJson(rotated.request),
        token: rotated.token,
        portalPath: `/portal/${rotated.token}`,
        portalUrl: new URL(`/portal/${rotated.token}`, app.config.APP_PUBLIC_URL).toString(),
      },
    };
  });

  app.get("/businesses/:businessId/document-requests/:documentRequestId/files/:fileId", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, documentRequestId, fileId } = parseParams(documentRequestFileParams, request.params);
    const file = await getService().getFile(businessId, documentRequestId, fileId, request.auth.userId);
    documentHeaders(reply, file.contentType, file.fileName);
    return reply.send(file.buffer);
  });

  // Public, token-scoped, upload-only surface. No app shell and no business
  // records other than this exact request are exposed.
  app.get("/public/document-requests/:token", async (request, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-content-type-options", "nosniff");
    const { token } = parseParams(documentRequestTokenParams, request.params);
    await enforce(portalReadLimiter, `doc-read:${request.ip}`);
    const record = await getService().getPublicRequest(token);
    if (!record) throw new NotFoundError("This document request link is invalid or has expired.");
    return { data: { request: publicJson(record) } };
  });

  app.post("/public/document-requests/:token/files", async (request, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-content-type-options", "nosniff");
    const { token } = parseParams(documentRequestTokenParams, request.params);
    await enforce(portalUploadLimiter, `doc-upload:${request.ip}`);
    let uploaded: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type !== "file" || part.fieldname !== "file" || uploaded) {
          if (part.type === "file") part.file.resume();
          throw new ValidationError("Upload exactly one document using the file field.");
        }
        const buffer = await part.toBuffer();
        if (part.file.truncated) throw new PayloadTooLargeError();
        uploaded = { filename: part.filename, mimetype: part.mimetype, buffer };
      }
    } catch (error) {
      if (
        error instanceof Error &&
        ["RequestFileTooLargeError", "FilesLimitError", "FieldsLimitError", "PartsLimitError"].includes(error.name)
      ) {
        throw error.name === "RequestFileTooLargeError"
          ? new PayloadTooLargeError()
          : new ValidationError("Upload exactly one document.");
      }
      throw error;
    }
    if (!uploaded) throw new ValidationError("Attach a document to upload.");
    const result = await getService().uploadPublicFile(token, uploaded);
    return reply.status(201).send({
      data: {
        file: {
          fileName: result.file.fileName,
          contentType: result.file.contentType,
          sizeBytes: result.file.sizeBytes,
          createdAt: iso(result.file.createdAt),
        },
      },
    });
  });
};

export default routes;
