import { z } from "zod";
import { REPORT_TYPES } from "./reports.service.js";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");

export const reportParams = z.object({ businessId: uuid, reportType: z.enum(REPORT_TYPES) });
export const reportQuery = z.object({
  format: z.enum(["csv", "xlsx", "pdf"]),
  preparedBy: z.string().trim().min(1).max(90).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
}).superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    return;
  }
  if (value.from && value.to) {
    const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
    if (days > 366) context.addIssue({ code: "custom", path: ["to"], message: "Choose a date range of 367 days or less." });
  }
});
