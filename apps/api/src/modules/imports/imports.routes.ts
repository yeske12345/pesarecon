import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError, type ImportColumnMapping } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { extname } from "node:path";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { ImportFileError } from "./import-file-parser.js";
import { createPostgresImportsRepository } from "./imports.repository.js";
import { createImportsService, type ImportBatchRecord, type ImportsService } from "./imports.service.js";

export interface ImportsRoutesOptions { authService?: AuthService; importsService?: ImportsService; }
const businessParams = z.object({ businessId: z.string().uuid() });
const importParams = z.object({ businessId: z.string().uuid(), batchId: z.string().uuid() });
const importRowParams = z.object({ businessId: z.string().uuid(), batchId: z.string().uuid(), rowId: z.string().uuid() });
const duplicateResolutionBody = z.object({ decision: z.enum(["IMPORT", "SKIP"]) }).strict();
const paymentAccountIdSchema = z.string().uuid();
const mappingBodySchema = z.object({
  mapping: z.object({
    receiptCode: z.number().int().nonnegative().nullable().optional(),
    transactionAt: z.number().int().nonnegative().nullable().optional(),
    amount: z.number().int().nonnegative().nullable().optional(),
    paidIn: z.number().int().nonnegative().nullable().optional(),
    withdrawn: z.number().int().nonnegative().nullable().optional(),
    direction: z.number().int().nonnegative().nullable().optional(),
    payerName: z.number().int().nonnegative().nullable().optional(),
    payerPhone: z.number().int().nonnegative().nullable().optional(),
    accountReference: z.number().int().nonnegative().nullable().optional(),
    details: z.number().int().nonnegative().nullable().optional(),
  }).strict(),
}).strict();

function publicBatch(batch: ImportBatchRecord) {
  return {
    id: batch.id,
    businessId: batch.businessId,
    paymentAccountId: batch.paymentAccountId,
    importType: batch.importType,
    originalFilename: batch.originalFilename,
    fileSizeBytes: batch.fileSizeBytes,
    status: batch.status,
    totalRows: batch.totalRows,
    acceptedRows: batch.acceptedRows,
    rejectedRows: batch.rejectedRows,
    duplicateRows: batch.duplicateRows,
    possibleDuplicateRows: batch.possibleDuplicateRows,
    sourceHeaders: batch.sourceHeaders,
    worksheetName: batch.worksheetName,
    columnMapping: batch.columnMapping,
    createdAt: batch.createdAt.toISOString(),
    completedAt: batch.completedAt?.toISOString() ?? null,
  };
}

function validateMimeType(filename: string, mimetype: string): void {
  const extension = extname(filename).toLowerCase();
  const csvTypes = new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"]);
  const xlsxTypes = new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"]);
  if ((extension === ".csv" && csvTypes.has(mimetype)) || (extension === ".xlsx" && xlsxTypes.has(mimetype))) return;
  throw new ValidationError("The file extension and content type do not match a supported CSV or XLSX statement.");
}

const routes: FastifyPluginAsync<ImportsRoutesOptions> = async (app, options = {}) => {
  await app.register(multipart, {
    limits: {
      fileSize: app.config.IMPORT_MAX_FILE_SIZE_BYTES,
      files: 1,
      fields: 1,
      parts: 2,
      fieldSize: 128,
    },
  });

  let service = options.importsService;
  const getService = (): ImportsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createImportsService(createPostgresImportsRepository(app.db as DatabaseClient), {
      uploadDirectory: app.config.IMPORT_UPLOAD_DIRECTORY,
      maxFileSizeBytes: app.config.IMPORT_MAX_FILE_SIZE_BYTES,
      maxRows: app.config.IMPORT_MAX_ROWS,
      maxColumns: app.config.IMPORT_MAX_COLUMNS,
    });
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.post("/businesses/:businessId/imports", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    let paymentAccountId: string | undefined;
    let uploadedFile: { filename: string; mimetype: string; buffer: Buffer } | undefined;

    try {
      for await (const part of request.parts()) {
        if (part.type === "field") {
          if (part.fieldname !== "paymentAccountId" || typeof part.value !== "string") {
            throw new ValidationError("Only the paymentAccountId field is accepted with an import file.");
          }
          paymentAccountId = paymentAccountIdSchema.parse(part.value);
        } else {
          if (part.fieldname !== "file" || uploadedFile) {
            part.file.resume();
            throw new ValidationError("Upload exactly one statement file using the file field.");
          }
          const buffer = await part.toBuffer();
          if (part.file.truncated) throw new PayloadTooLargeError();
          validateMimeType(part.filename, part.mimetype);
          uploadedFile = { filename: part.filename, mimetype: part.mimetype, buffer };
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === "RequestFileTooLargeError") throw new PayloadTooLargeError();
      if (error instanceof Error && ["FilesLimitError", "FieldsLimitError", "PartsLimitError"].includes(error.name)) {
        throw new ValidationError("The upload must contain one file and one payment-account selection.");
      }
      if (error instanceof z.ZodError) throw new ValidationError("A valid payment account must be selected.");
      throw error;
    }

    if (!paymentAccountId || !uploadedFile) {
      throw new ValidationError("Select a payment account and attach a CSV or XLSX statement file.");
    }

    try {
      const result = await getService().uploadStatement({
        businessId,
        userId: request.auth.userId,
        paymentAccountId,
        filename: uploadedFile.filename,
        buffer: uploadedFile.buffer,
      });
      return reply.status(201).send({ data: { batch: publicBatch(result.batch), previewRows: result.previewRows } });
    } catch (error) {
      if (error instanceof ImportFileError) throw new ValidationError(error.message, { code: error.code });
      throw error;
    }
  });

  app.get("/businesses/:businessId/imports", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const imports = await getService().listImports(businessId, request.auth.userId);
    if (!imports) throw new NotFoundError("Business not found or access denied.");
    return { data: { imports: imports.map(publicBatch) } };
  });

  app.get("/businesses/:businessId/imports/:batchId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(importParams, request.params);
    const result = await getService().getImport(businessId, batchId, request.auth.userId);
    if (!result) throw new NotFoundError("Import not found or access denied.");
    return { data: { batch: publicBatch(result.batch), previewRows: result.previewRows } };
  });

  app.put("/businesses/:businessId/imports/:batchId/mapping", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(importParams, request.params);
    const body = parseBody(mappingBodySchema, request.body);
    const result = await getService().validateImport(businessId, batchId, request.auth.userId, body.mapping as ImportColumnMapping);
    return { data: { batch: publicBatch(result.batch), previewRows: result.previewRows } };
  });

  app.put("/businesses/:businessId/imports/:batchId/rows/:rowId/duplicate-resolution", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId, rowId } = parseParams(importRowParams, request.params);
    const body = parseBody(duplicateResolutionBody, request.body);
    const batch = await getService().resolvePotentialDuplicate(businessId, batchId, rowId, request.auth.userId, body.decision);
    if (!batch) throw new NotFoundError("Possible duplicate row not found, already resolved, or access denied.");
    return { data: { batch } };
  });

  app.post("/businesses/:businessId/imports/:batchId/confirm", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(importParams, request.params);
    const batch = await getService().confirmImport(businessId, batchId, request.auth.userId);
    if (!batch) throw new NotFoundError("Import not found, already confirmed, or access denied.");
    return { data: { batch: publicBatch(batch) } };
  });

  app.post("/businesses/:businessId/imports/:batchId/cancel", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(importParams, request.params);
    const batch = await getService().cancelImport(businessId, batchId, request.auth.userId);
    if (!batch) throw new NotFoundError("Import not found, already processed, or access denied.");
    return { data: { batch: publicBatch(batch) } };
  });
};

export default routes;
