import { z } from "zod";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date must be a real calendar date in YYYY-MM-DD format.");

export const reconciliationBusinessParams = z.object({ businessId: uuid });
export const reconciliationRunParams = z.object({ businessId: uuid, runId: uuid });
export const reconciliationPeriodBody = z.object({
  period: z.object({ startDate: dateOnly, endDate: dateOnly }).strict().refine((period) => period.startDate <= period.endDate, {
    message: "Period start date must be on or before its end date.", path: ["endDate"],
  }).optional(),
}).strict();
export const idempotencyKeyHeader = z.string().trim().min(8).max(100).regex(/^[\x21-\x7E]+$/, "Idempotency key must contain printable ASCII characters.");

export const reconciliationRunListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional(),
}).strict().refine((query) => !query.startDate || !query.endDate || query.startDate <= query.endDate, {
  message: "Start date must be on or before end date.", path: ["endDate"],
});
