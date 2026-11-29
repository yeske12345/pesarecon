import { z } from "zod";
const uuid = z.string().uuid();
export const customerParams = z.object({ businessId: uuid });
export const customerRecordParams = z.object({ businessId: uuid, customerId: uuid });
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
