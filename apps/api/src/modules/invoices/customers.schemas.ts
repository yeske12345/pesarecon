import { z } from "zod";
import { CUSTOMER_IMPORT_MAX_ROWS } from "./customer-import-validator.js";
const uuid = z.string().uuid();
export const customerParams = z.object({ businessId: uuid });
export const customerRecordParams = z.object({ businessId: uuid, customerId: uuid });
export const customerAliasRecordParams = z.object({ businessId: uuid, customerId: uuid, aliasId: uuid });
export const addCustomerAliasBody = z.object({
  alias: z.string().trim().min(1).max(100).refine((value) => !/[\u0000-\u001F\u007F]/.test(value), "Alias must not contain control characters."),
}).strict();
export const createCustomerBody = z.object({
  name: z.string().trim().min(1).max(255),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z.string().trim().email().max(255).nullable().optional(),
  externalReference: z.string().trim().max(100).nullable().optional(),
}).strict();
export const updateCustomerBody = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z.string().trim().email().max(255).nullable().optional(),
  externalReference: z.string().trim().max(100).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");

export const customerListQuery = z.object({
  search: z.string().trim().max(100).optional(),
  includeArchived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
}).strict();

export const customerImportMappingSchema = z.object({
  name: z.number().int().nonnegative().nullable().default(null),
  phone: z.number().int().nonnegative().nullable().default(null),
  email: z.number().int().nonnegative().nullable().default(null),
  externalReference: z.number().int().nonnegative().nullable().default(null),
}).strict();

export const customerImportConfirmBody = z.object({
  rows: z.array(z.object({
    rowNumber: z.number().int().positive().optional(),
    name: z.unknown().optional(),
    phone: z.unknown().optional(),
    email: z.unknown().optional(),
    externalReference: z.unknown().optional(),
  }).strict()).min(1).max(CUSTOMER_IMPORT_MAX_ROWS),
}).strict();
