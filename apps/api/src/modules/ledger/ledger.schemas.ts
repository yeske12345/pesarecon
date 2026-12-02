import { TRANSACTION_RECONCILIATION_STATUSES } from "@ujumu/shared";
import { z } from "zod";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const minorAmount = z.string().regex(/^\d{1,18}$/).refine((value) => BigInt(value) <= 9223372036854775807n, "Amount is too large.");

export const ledgerBusinessParams = z.object({ businessId: uuid });
export const ledgerTransactionQuery = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(TRANSACTION_RECONCILIATION_STATUSES).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  minAmountMinor: minorAmount.optional(),
  maxAmountMinor: minorAmount.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "End date must be on or after start date." });
  }
  if (value.from && value.to) {
    const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
    if (days > 366) context.addIssue({ code: "custom", path: ["to"], message: "Choose a date range of 367 days or less." });
  }
  if (value.minAmountMinor && value.maxAmountMinor && BigInt(value.minAmountMinor) > BigInt(value.maxAmountMinor)) {
    context.addIssue({ code: "custom", path: ["maxAmountMinor"], message: "Maximum amount must be greater than or equal to the minimum." });
  }
});
