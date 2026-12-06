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

export const reconciliationSettingsBody = z.object({
  aliasEvidenceEnabled: z.boolean(),
  referenceNormalisationEnabled: z.boolean(),
  historicalPayerEvidenceEnabled: z.boolean(),
  groupedSettlementsEnabled: z.boolean(),
  probabilisticAssignmentEnabled: z.boolean(),
  minimumProbabilisticScore: z.number().min(0.65).max(0.95),
}).strict();

const scheduleTimingFields = {
  cadence: z.enum(["DAILY", "WEEKLY", "MONTHLY"]),
  timeOfDay: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Use 24-hour HH:MM format."),
  dayOfWeek: z.number().int().min(1).max(7).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(28).nullable().optional(),
};
function refineScheduleTiming(value: Record<string, unknown>, context: z.RefinementCtx): void {
  const cadence = value.cadence;
  const dayOfWeek = value.dayOfWeek ?? null;
  const dayOfMonth = value.dayOfMonth ?? null;
  if (cadence === "DAILY" && (dayOfWeek !== null || dayOfMonth !== null)) context.addIssue({ code: "custom", path: ["dayOfWeek"], message: "Daily schedules do not use a weekday or month day." });
  if (cadence === "WEEKLY" && (dayOfWeek === null || dayOfMonth !== null)) context.addIssue({ code: "custom", path: ["dayOfWeek"], message: "Weekly schedules require a weekday and no month day." });
  if (cadence === "MONTHLY" && (dayOfMonth === null || dayOfWeek !== null)) context.addIssue({ code: "custom", path: ["dayOfMonth"], message: "Monthly schedules require a day from 1 to 28 and no weekday." });
}
export const createScheduleBody = z.object({
  name: z.string().trim().min(1).max(120),
  ...scheduleTimingFields,
  isActive: z.boolean().optional(),
}).strict().superRefine(refineScheduleTiming);
export const scheduleParams = z.object({ businessId: uuid, scheduleId: uuid });
export const updateScheduleBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  cadence: scheduleTimingFields.cadence.optional(),
  timeOfDay: scheduleTimingFields.timeOfDay.optional(),
  dayOfWeek: scheduleTimingFields.dayOfWeek.optional(),
  dayOfMonth: scheduleTimingFields.dayOfMonth.optional(),
  isActive: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  if (Object.keys(value).length === 0) { context.addIssue({ code: "custom", message: "Supply at least one field to update." }); return; }
  if (value.cadence !== undefined || value.dayOfWeek !== undefined || value.dayOfMonth !== undefined) {
    // Partial timing changes are merged server-side; cadence-field invariants
    // are re-checked against the stored schedule in the repository.
    return;
  }
});
