import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { extname } from "node:path";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { ImportFileError } from "../imports/import-file-parser.js";
import { CUSTOMER_IMPORT_MAX_COLUMNS, CUSTOMER_IMPORT_MAX_ROWS, type CustomerColumnMapping } from "./customer-import-validator.js";
import { createPostgresCustomersRepository } from "./customers.repository.js";
import type { CustomersService } from "./customers.service.js";
import { createCustomersService } from "./customers.service.js";
import { createCustomerBody, customerImportConfirmBody, customerImportMappingSchema, customerListQuery, customerParams, customerRecordParams, customerAliasRecordParams, addCustomerAliasBody, updateCustomerBody } from "./customers.schemas.js";

export interface CustomersRoutesOptions { authService?: AuthService; customersService?: CustomersService; }
const CUSTOMER_IMPORT_MAX_FILE_SIZE_BYTES = 10 * 1_024 * 1_024;

function validateMimeType(filename: string, mimetype: string): void {
  const extension = extname(filename).toLowerCase();
  const csvTypes = new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"]);
  const xlsxTypes = new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"]);
  if ((extension === ".csv" && csvTypes.has(mimetype)) || (extension === ".xlsx" && xlsxTypes.has(mimetype))) return;
  throw new ValidationError("The file extension and content type do not match a supported CSV or XLSX customer file.");
}

const routes: FastifyPluginAsync<CustomersRoutesOptions> = async (app, options = {}) => {
  await app.register(multipart, {
    limits: {
      fileSize: Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, CUSTOMER_IMPORT_MAX_FILE_SIZE_BYTES),
      files: 1,
      fields: 1,
      parts: 2,
      fieldSize: 4_096,
    },
  });
  let service = options.customersService;
  const getService = (): CustomersService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createCustomersService(createPostgresCustomersRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/customers", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    const query = parseBody(customerListQuery, request.query);
    const customers = await getService().listForBusiness(businessId, request.auth.userId, query.search, query.includeArchived);
    if (!customers) throw new NotFoundError("Business not found.");
    return { data: { customers: customers.map((customer) => ({ ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null })) } };
  });

  app.post("/businesses/:businessId/customers/imports/preview", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    let uploaded: { filename: string; buffer: Buffer } | null = null;
    let mappingText: string | undefined;
    try {
      for await (const part of request.parts()) {
        if (part.type === "field") {
          if (part.fieldname !== "mapping" || typeof part.value !== "string" || mappingText !== undefined) {
            throw new ValidationError("Only one customer column mapping may be supplied.");
          }
          mappingText = part.value;
          continue;
        }
        if (part.fieldname !== "file" || uploaded) {
          part.file.resume();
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
        throw new ValidationError("Upload exactly one customer file with an optional column mapping.");
      }
      throw error;
    }
    if (!uploaded) throw new ValidationError("Attach a CSV or XLSX customer file.");
    let mapping: CustomerColumnMapping | undefined;
    if (mappingText !== undefined) {
      let parsedMapping: unknown;
      try {
        parsedMapping = JSON.parse(mappingText);
      } catch {
        throw new ValidationError("The customer column mapping is not valid JSON.");
      }
      mapping = parseBody(customerImportMappingSchema, parsedMapping) as CustomerColumnMapping;
    }
    try {
      const preview = await getService().previewImport({
        businessId,
        userId: request.auth.userId,
        filename: uploaded.filename,
        buffer: uploaded.buffer,
        mapping,
        maxRows: Math.min(app.config.IMPORT_MAX_ROWS, CUSTOMER_IMPORT_MAX_ROWS),
        maxColumns: Math.min(app.config.IMPORT_MAX_COLUMNS, CUSTOMER_IMPORT_MAX_COLUMNS),
      });
      return reply.status(201).send({ data: { preview } });
    } catch (error) {
      if (error instanceof ImportFileError) throw new ValidationError(error.message, { code: error.code });
      throw error;
    }
  });

  app.post("/businesses/:businessId/customers/imports/confirm", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    const body = parseBody(customerImportConfirmBody, request.body);
    const result = await getService().confirmImport({ businessId, userId: request.auth.userId, rows: body.rows });
    return { data: { result } };
  });

  app.post("/businesses/:businessId/customers", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    const body = parseBody(createCustomerBody, request.body);
    const customer = await getService().createForBusiness({ ...body, businessId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Business not found or you do not have permission to manage customers.");
    return reply.status(201).send({ data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } });
  });

  app.post("/businesses/:businessId/customers/:customerId/archive", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const customer = await getService().archiveForBusiness({ businessId, customerId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Customer not found or you do not have permission to archive it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });

  app.post("/businesses/:businessId/customers/:customerId/restore", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const customer = await getService().restoreForBusiness({ businessId, customerId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Archived customer not found or you do not have permission to restore it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });

  app.patch("/businesses/:businessId/customers/:customerId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const changes = parseBody(updateCustomerBody, request.body);
    const customer = await getService().updateForBusiness({ businessId, customerId, userId: request.auth.userId, changes });
    if (!customer) throw new NotFoundError("Customer not found or you do not have permission to update it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });

  app.get("/businesses/:businessId/customers/:customerId/aliases", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const aliases = await getService().listAliases(businessId, customerId, request.auth.userId);
    if (!aliases) throw new NotFoundError("Customer not found or access denied.");
    return { data: { aliases: aliases.map((alias) => ({ ...alias, createdAt: alias.createdAt.toISOString() })) } };
  });

  app.post("/businesses/:businessId/customers/:customerId/aliases", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const body = parseBody(addCustomerAliasBody, request.body);
    const alias = await getService().addAlias({ businessId, customerId, userId: request.auth.userId, alias: body.alias });
    if (!alias) throw new NotFoundError("Customer not found or you do not have permission to add aliases.");
    return reply.status(201).send({ data: { alias: { ...alias, createdAt: alias.createdAt.toISOString() } } });
  });

  app.delete("/businesses/:businessId/customers/:customerId/aliases/:aliasId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId, aliasId } = parseParams(customerAliasRecordParams, request.params);
    const removed = await getService().removeAlias({ businessId, customerId, aliasId, userId: request.auth.userId });
    if (removed === null) throw new NotFoundError("Customer not found or you do not have permission to remove aliases.");
    if (!removed) throw new NotFoundError("Alias not found.");
    return { data: { removed: true } };
  });
};
export default routes;
