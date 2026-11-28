import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "../money.js";
import { PAYMENT_ACCOUNT_TYPES } from "../enums/index.js";

/** A canonical UUID (version 1-5). */
export const uuidSchema = z.string().uuid("Expected a valid UUID.");

/** ISO-8601 timestamp with an explicit offset or Z suffix. */
export const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: "Expected an ISO-8601 timestamp." });

/** Date-only value in YYYY-MM-DD form, used for invoice and period dates. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date in YYYY-MM-DD form.");

export const currencySchema = z.enum(SUPPORTED_CURRENCIES);

/**
 * Accepts either a bigint or an integer string and normalises to bigint.
 * JSON numbers are deliberately rejected because they can lose precision.
 */
export const minorUnitsSchema = z
  .union([z.bigint(), z.string().regex(/^-?\d+$/, "Expected an integer minor-unit string.")])
  .transform((value) => (typeof value === "bigint" ? value : BigInt(value)));

export const positiveMinorUnitsSchema = minorUnitsSchema.refine(
  (value) => value > 0n,
  "Monetary amount must be greater than zero."
);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const sortOrderSchema = z.enum(["asc", "desc"]).default("desc");

export const requestIdSchema = z.string().uuid("Expected a valid request ID.");

export const createClientBusinessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters.")
    .max(120, "Business name must be 120 characters or fewer."),
  registrationNumber: z
    .string()
    .trim()
    .max(40, "Registration code must be 40 characters or fewer.")
    .optional()
    .or(z.literal("")),
  primaryAccountType: z.enum(PAYMENT_ACCOUNT_TYPES),
  primaryAccountLabel: z
    .string()
    .trim()
    .min(2, "Payment account label is required.")
    .max(80, "Label must be 80 characters or fewer."),
  primaryAccountIdentifier: z
    .string()
    .trim()
    .min(3, "Paybill, Till, or Pochi identifier is required.")
    .max(40, "Identifier must be 40 characters or fewer."),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type CreateClientBusinessInput = z.infer<typeof createClientBusinessSchema>;
