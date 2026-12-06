import { PAYMENT_PROMISE_STATUSES } from "@ujumu/shared";
import { z } from "zod";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date must be a real calendar date in YYYY-MM-DD format.");
const amountMinor = z
  .string()
  .refine(
    (value) => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n,
    "Amount must be a positive integer minor-unit value within the supported limit."
  );

export const receivablesBusinessParams = z.object({ businessId: uuid });
export const receivablesInvoiceParams = z.object({ businessId: uuid, invoiceId: uuid });
export const receivablesCustomerParams = z.object({ businessId: uuid, customerId: uuid });
export const receivablesPromiseParams = z.object({ businessId: uuid, customerId: uuid, promiseId: uuid });

const dateRange = { from: dateOnly.optional(), to: dateOnly.optional() };
function checkDateRange(
  value: { from?: string; to?: string },
  context: { addIssue: (issue: { code: "custom"; path: string[]; message: string }) => void }
): void {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    return;
  }
  if (value.from && value.to) {
    const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
    if (days > 366) context.addIssue({ code: "custom", path: ["to"], message: "Choose a date range of 367 days or less." });
  }
}

export const statementQuery = z.object(dateRange).strict().superRefine(checkDateRange);
export const statementExportQuery = z
  .object({ format: z.enum(["csv", "pdf"]), ...dateRange })
  .strict()
  .superRefine(checkDateRange);
export const ageingQuery = z.object({ asOf: dateOnly.optional() }).strict();
export const promiseListQuery = z
  .object({
    customerId: uuid.optional(),
    status: z.enum(PAYMENT_PROMISE_STATUSES).optional(),
    overdueOnly: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  })
  .strict();
export const customerPromiseListQuery = z.object({ status: z.enum(PAYMENT_PROMISE_STATUSES).optional() }).strict();
export const createPromiseBody = z
  .object({
    invoiceId: uuid.nullable().optional(),
    promisedAmountMinor: amountMinor,
    promisedDate: dateOnly,
    note: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict();
export const updatePromiseBody = z
  .object({
    expectedStatus: z.enum(PAYMENT_PROMISE_STATUSES).optional(),
    invoiceId: uuid.nullable().optional(),
    promisedAmountMinor: amountMinor.optional(),
    promisedDate: dateOnly.optional(),
    note: z.string().trim().max(2_000).nullable().optional(),
    status: z.enum(PAYMENT_PROMISE_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");
