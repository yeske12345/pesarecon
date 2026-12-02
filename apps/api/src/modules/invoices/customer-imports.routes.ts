import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { PayloadTooLargeError, ServiceUnavailableError, ValidationError, type CustomerColumnMapping } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { extname } from "node:path";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { ImportFileError } from "../imports/import-file-parser.js";
import { CUSTOMER_IMPORT_MAX_COLUMNS, CUSTOMER_IMPORT_MAX_ROWS } from "./customer-import-validator.js";
import { createPostgresCustomerImportsRepository } from "./customer-imports.repository.js";
import { createCustomerImportsService, type CustomerImportsService } from "./customer-imports.service.js";

export interface CustomerImportsRoutesOptions {
  authService?: AuthService;
  customerImportsService?: CustomerImportsService;
}

const businessParams = z.object({ businessId: z.string().uuid() });
const customerImportBody = z.object({
  token: z.string().min(20).max(200),
  mapping: z.object({
    name: z.number().int().nonnegative().nullable().optional(),
    phone: z.number().int().nonnegative().nullable().optional(),
    email: z.number().int().nonnegative().nullable().optional(),
    externalReference: z.number().int().nonnegative().nullable().optional(),
  }).strict(),
}).strict();

function validateMimeType(filename: string, mimetype: string): void {
  const extension = extname(filename).toLowerCase();
  const csv = new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"]);
  const xlsx = new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"]);
  if ((extension === ".csv" && csv.has(mimetype)) || (extension === ".xlsx" && xlsx.has(mimetype))) return;
  throw new ValidationError("The file extension and content type do not match a supported CSV or XLSX customer file.");
}

const CUSTOMER_IMPORT_MAX_FILE_SIZE_BYTES = 10 * 1_024 * 1_024;

const routes: FastifyPluginAsync<CustomerImportsRoutesOptions> = async (app, options = {}) => {
  await app.register(multipart, {
    limits: {
      fileSize: Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, CUSTOMER_IMPORT_MAX_FILE_SIZE_BYTES),
      files: 1,
      fields: 0,
      parts: 1,
    },
  });

  let service = options.customerImportsService;
  const getService = (): CustomerImportsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createCustomerImportsService(createPostgresCustomerImportsRepository(app.db as DatabaseClient), {
      maxFileSizeBytes: Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, CUSTOMER_IMPORT_MAX_FILE_SIZE_BYTES),
      maxRows: Math.min(app.config.IMPORT_MAX_ROWS, CUSTOMER_IMPORT_MAX_ROWS),
      maxColumns: Math.min(app.config.IMPORT_MAX_COLUMNS, CUSTOMER_IMPORT_MAX_COLUMNS),
    });
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.post("/businesses/:businessId/customer-imports/preview", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    let uploaded: { filename: string; buffer: Buffer } | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type !== "file" || part.fieldname !== "file" || uploaded) {
          if (part.type === "file") part.file.resume();
          throw new ValidationError("Upload exactly one customer file using the file field.");
        }
        const buffer = await part.toBuffer();
        if (part.file.truncated) throw new PayloadTooLargeError();
        validateMimeType(part.filename, part.mimetype);
        uploaded = { filename: part.filename, buffer };
      }
    } catch (error) {
      if (error instanceof Error && error.name === "RequestFileTooLargeError") throw new PayloadTooLargeError();
      if (error instanceof Error && ["FilesLimitError", "FieldsLimitError", "PartsLimitError"].includes(error.name)) {
        throw new ValidationError("Upload exactly one customer file.");
      }
      throw error;
    }
    if (!uploaded) throw new ValidationError("Attach a CSV or XLSX customer file.");
    try {
      const summary = await getService().previewFile({
        businessId,
        userId: request.auth.userId,
        filename: uploaded.filename,
        buffer: uploaded.buffer,
      });
      return reply.status(201).send({ data: { import: summary } });
    } catch (error) {
      if (error instanceof ImportFileError) throw new ValidationError(error.message, { code: error.code });
      throw error;
    }
  });

  app.post("/businesses/:businessId/customer-imports/validate", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(customerImportBody, request.body);
    const result = await getService().validateImport({
      businessId,
      userId: request.auth.userId,
      token: body.token,
      mapping: body.mapping as CustomerColumnMapping,
    });
    const { session, ...preview } = result;
    return { data: { import: session, ...preview } };
  });

  app.post("/businesses/:businessId/customer-imports/confirm", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(customerImportBody, request.body);
    const result = await getService().confirmImport({
      businessId,
      userId: request.auth.userId,
      token: body.token,
      mapping: body.mapping as CustomerColumnMapping,
    });
    return { data: { result } };
  });
};

export default routes;
