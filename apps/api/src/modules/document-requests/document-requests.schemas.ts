import {
  DOCUMENT_ALLOWED_CONTENT_TYPES,
  DOCUMENT_CATEGORIES,
  DOCUMENT_REQUEST_STATUSES,
} from "@ujumu/shared";
import { z } from "zod";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date in YYYY-MM-DD format.");

export const documentRequestBusinessParams = z.object({ businessId: uuid });

export const documentRequestParams = z.object({
  businessId: uuid,
  documentRequestId: uuid,
});

export const documentRequestFileParams = z.object({
  businessId: uuid,
  documentRequestId: uuid,
  fileId: uuid,
});

export const documentRequestTokenParams = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid document request link."),
});

export const createDocumentRequestBody = z.object({
  customerId: uuid.nullable().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2_000).nullable().optional(),
  documentCategory: z.enum(DOCUMENT_CATEGORIES),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().optional(),
  dueDate: isoDate.nullable().optional(),
  allowedContentTypes: z
    .array(z.enum(DOCUMENT_ALLOWED_CONTENT_TYPES))
    .min(1)
    .max(DOCUMENT_ALLOWED_CONTENT_TYPES.length),
  maxFileSizeBytes: z.number().int().min(1).max(25 * 1_024 * 1_024),
  maxUploads: z.number().int().min(1).max(50).default(5),
  expiresAt: z.string().datetime({ offset: true }).optional(),
});

export const listDocumentRequestsQuery = z.object({
  status: z.enum(DOCUMENT_REQUEST_STATUSES).optional(),
  customerId: uuid.optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
