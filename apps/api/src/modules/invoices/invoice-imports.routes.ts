import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError, type InvoiceColumnMapping } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { extname } from "node:path";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { ImportFileError } from "../imports/import-file-parser.js";
import { createInvoiceImportsService, type InvoiceImportBatchRecord, type InvoiceImportsService } from "./invoice-imports.service.js";
import { createPostgresInvoiceImportsRepository } from "./invoice-imports.repository.js";

export interface InvoiceImportsRoutesOptions { authService?: AuthService; invoiceImportsService?: InvoiceImportsService; }
const businessParams = z.object({ businessId: z.string().uuid() });
const batchParams = z.object({ businessId: z.string().uuid(), batchId: z.string().uuid() });
const mappingSchema = z.object({ mapping: z.object({
  invoiceNumber: z.number().int().nonnegative().nullable().optional(),
  customerName: z.number().int().nonnegative().nullable().optional(),
  customerPhone: z.number().int().nonnegative().nullable().optional(),
  customerEmail: z.number().int().nonnegative().nullable().optional(),
  amountDue: z.number().int().nonnegative().nullable().optional(),
  issueDate: z.number().int().nonnegative().nullable().optional(),
  dueDate: z.number().int().nonnegative().nullable().optional(),
  paymentReference: z.number().int().nonnegative().nullable().optional(),
  description: z.number().int().nonnegative().nullable().optional(),
}).strict() }).strict();
function publicBatch(batch: InvoiceImportBatchRecord) {
  return { id: batch.id, businessId: batch.businessId, importType: batch.importType, originalFilename: batch.originalFilename, fileSizeBytes: batch.fileSizeBytes, status: batch.status, totalRows: batch.totalRows, acceptedRows: batch.acceptedRows, rejectedRows: batch.rejectedRows, duplicateRows: batch.duplicateRows, sourceHeaders: batch.sourceHeaders, worksheetName: batch.worksheetName, columnMapping: batch.columnMapping, createdAt: batch.createdAt.toISOString(), completedAt: batch.completedAt?.toISOString() ?? null };
}
function validateMimeType(filename: string, mimetype: string) {
  const extension = extname(filename).toLowerCase();
  const csv = new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"]);
  const xlsx = new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"]);
  if ((extension === ".csv" && csv.has(mimetype)) || (extension === ".xlsx" && xlsx.has(mimetype))) return;
  throw new ValidationError("The file extension and content type do not match a supported CSV or XLSX invoice file.");
}
const routes: FastifyPluginAsync<InvoiceImportsRoutesOptions> = async (app, options = {}) => {
  await app.register(multipart, { limits: { fileSize: app.config.IMPORT_MAX_FILE_SIZE_BYTES, files: 1, fields: 0, parts: 1 } });
  let service = options.invoiceImportsService;
  const getService = (): InvoiceImportsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createInvoiceImportsService(createPostgresInvoiceImportsRepository(app.db as DatabaseClient), { uploadDirectory: app.config.IMPORT_UPLOAD_DIRECTORY, maxFileSizeBytes: app.config.IMPORT_MAX_FILE_SIZE_BYTES, maxRows: app.config.IMPORT_MAX_ROWS, maxColumns: app.config.IMPORT_MAX_COLUMNS });
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.post("/businesses/:businessId/invoice-imports", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    let uploaded: { filename: string; buffer: Buffer } | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type !== "file" || part.fieldname !== "file" || uploaded) { if (part.type === "file") part.file.resume(); throw new ValidationError("Upload exactly one invoice file using the file field."); }
        const buffer = await part.toBuffer();
        if (part.file.truncated) throw new PayloadTooLargeError();
        validateMimeType(part.filename, part.mimetype);
        uploaded = { filename: part.filename, buffer };
      }
    } catch (error) {
      if (error instanceof Error && error.name === "RequestFileTooLargeError") throw new PayloadTooLargeError();
      if (error instanceof Error && ["FilesLimitError", "FieldsLimitError", "PartsLimitError"].includes(error.name)) throw new ValidationError("Upload exactly one invoice file.");
      throw error;
    }
    if (!uploaded) throw new ValidationError("Attach a CSV or XLSX invoice file.");
    try {
      const result = await getService().uploadFile({ businessId, userId: request.auth.userId, filename: uploaded.filename, buffer: uploaded.buffer });
      return reply.status(201).send({ data: { batch: publicBatch(result.batch), previewRows: result.previewRows } });
    } catch (error) {
      if (error instanceof ImportFileError) throw new ValidationError(error.message, { code: error.code });
      throw error;
    }
  });

  app.get("/businesses/:businessId/invoice-imports", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const imports = await getService().listImports(businessId, request.auth.userId);
    if (!imports) throw new NotFoundError("Business not found or access denied.");
    return { data: { imports: imports.map(publicBatch) } };
  });

  app.get("/businesses/:businessId/invoice-imports/:batchId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(batchParams, request.params);
    const result = await getService().getImport(businessId, batchId, request.auth.userId);
    if (!result) throw new NotFoundError("Invoice import not found or access denied.");
    return { data: { batch: publicBatch(result.batch), previewRows: result.previewRows } };
  });

  app.put("/businesses/:businessId/invoice-imports/:batchId/mapping", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(batchParams, request.params);
    const body = parseBody(mappingSchema, request.body);
    const result = await getService().validateImport(businessId, batchId, request.auth.userId, body.mapping as InvoiceColumnMapping);
    return { data: { batch: publicBatch(result.batch), previewRows: result.previewRows } };
  });

  app.post("/businesses/:businessId/invoice-imports/:batchId/confirm", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(batchParams, request.params);
    const batch = await getService().confirmImport(businessId, batchId, request.auth.userId);
    if (!batch) throw new NotFoundError("Invoice import not found, already confirmed, or access denied.");
    return { data: { batch: publicBatch(batch) } };
  });

  app.post("/businesses/:businessId/invoice-imports/:batchId/cancel", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, batchId } = parseParams(batchParams, request.params);
    const batch = await getService().cancelImport(businessId, batchId, request.auth.userId);
    if (!batch) throw new NotFoundError("Invoice import not found, already processed, or access denied.");
    return { data: { batch: publicBatch(batch) } };
  });
};
export default routes;
