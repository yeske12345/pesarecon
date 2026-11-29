import { INVOICE_STATUSES } from "@ujumu/shared";
import { z } from "zod";
const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date must be a real calendar date in YYYY-MM-DD format.");
const amountMinor = z.string().refine((value) => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n, "Amount must be a positive integer minor-unit value within the supported limit.");
const commonFields = {
  invoiceNumber: z.string().trim().min(1).max(100),
  customerId: uuid.nullable().optional(),
  customerName: z.string().trim().max(255).nullable().optional(),
  customerPhone: z.string().trim().max(50).nullable().optional(),
  customerEmail: z.string().trim().email().max(255).nullable().optional(),
  amountDueMinor: amountMinor,
  currency: z.literal("KES").default("KES"),
  issueDate: dateOnly,
  dueDate: dateOnly.nullable().optional(),
  paymentReference: z.string().trim().max(255).nullable().optional(),
  description: z.string().max(10_000).nullable().optional(),
};
export const invoiceParams = z.object({ businessId: uuid });
export const invoiceRecordParams = z.object({ businessId: uuid, invoiceId: uuid });
export const invoiceListQuery = z.object({ search: z.string().trim().max(200).optional(), status: z.enum(INVOICE_STATUSES).optional() });
export const createInvoiceBody = z.object(commonFields).strict().refine((value) => !value.dueDate || value.dueDate >= value.issueDate, { message: "Due date cannot be earlier than issue date.", path: ["dueDate"] });
export const updateInvoiceBody = z.object({
  invoiceNumber: commonFields.invoiceNumber.optional(),
  customerId: commonFields.customerId,
  customerName: commonFields.customerName,
  customerPhone: commonFields.customerPhone,
  customerEmail: commonFields.customerEmail,
  amountDueMinor: commonFields.amountDueMinor.optional(),
  issueDate: commonFields.issueDate.optional(),
  dueDate: commonFields.dueDate,
  paymentReference: commonFields.paymentReference,
  description: commonFields.description,
}).strict().refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");
