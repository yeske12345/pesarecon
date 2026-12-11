import { z } from "zod";
import { isAccessibleAccentColor } from "./reports.branding.js";
import { REPORT_TYPES } from "./reports.service.js";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");

export const reportParams = z.object({ businessId: uuid, reportType: z.enum(REPORT_TYPES) });
export const brandingWorkspaceParams = z.object({ workspaceId: uuid });
export const practiceWorkspaceParams = z.object({ workspaceId: uuid });
const practiceDateRange = { from: dateOnly.optional(), to: dateOnly.optional() };
function checkDateRange(value: { from?: string; to?: string }, context: { addIssue: (issue: { code: "custom"; path: string[]; message: string }) => void }): void {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    return;
  }
  if (value.from && value.to) {
    const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
    if (days > 366) context.addIssue({ code: "custom", path: ["to"], message: "Choose a date range of 367 days or less." });
  }
}
export const practiceActivityQuery = z.object({
  ...practiceDateRange,
  businessId: uuid.optional(),
  actorUserId: uuid.optional(),
  action: z.string().trim().min(1).max(100).regex(/^[A-Z0-9_]+$/, "Use an uppercase audit action name.").optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(100).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z\|[0-9a-f-]{36}$/i, "Invalid activity cursor.").optional(),
}).strict().superRefine(checkDateRange);
export const practiceAnalyticsQuery = z.object(practiceDateRange).strict().superRefine(checkDateRange);
const printableText = (maximum: number) => z.string().trim().min(1).max(maximum).refine(
  (value) => !/[\u0000-\u001F\u007F]/.test(value),
  "Text must not contain control characters."
);
export const updateReportBrandingBody = z.object({
  practiceName: printableText(120),
  accentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-digit hex colour such as #123D4A.").refine(
    isAccessibleAccentColor,
    "Choose a darker accent colour so white report text remains readable."
  ),
  footerNote: printableText(200).nullable().optional(),
}).strict();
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
