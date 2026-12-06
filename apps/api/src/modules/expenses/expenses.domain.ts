import type { ExpenseStatus, RecurringExpenseCadence } from "@ujumu/shared";

/**
 * Safe expense lifecycle transitions:
 * - PLANNED (expected bill) can become RECORDED (incurred) or VOID.
 * - RECORDED can become PAID or VOID.
 * - PAID can be voided if it was entered in error; it cannot return to an open
 *   state because that would silently undo a settled payment.
 * - VOID is terminal.
 */
export const EXPENSE_STATUS_TRANSITIONS: Record<ExpenseStatus, readonly ExpenseStatus[]> = {
  PLANNED: ["RECORDED", "VOID"],
  RECORDED: ["PAID", "VOID"],
  PAID: ["VOID"],
  VOID: [],
};

export function canTransitionExpense(from: ExpenseStatus, to: ExpenseStatus): boolean {
  return EXPENSE_STATUS_TRANSITIONS[from].includes(to);
}

export const DEFAULT_EXPENSE_CATEGORY_NAMES = [
  "Rent",
  "Utilities",
  "Salaries",
  "Transport",
  "Supplies",
  "Marketing",
  "Professional services",
  "Taxes & fees",
  "Repairs",
  "Other",
] as const;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const BUDGET_PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return 0;
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isRealDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return day >= 1 && day <= daysInMonth(year, month);
}

export function isValidBudgetPeriod(value: string): boolean {
  const match = BUDGET_PERIOD_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 2000 && year <= 2100;
}

function formatDateOnly(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDateOnly(value: string): { year: number; month: number; day: number } {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) throw new Error(`Invalid date: ${value}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (day < 1 || day > daysInMonth(year, month)) throw new Error(`Invalid date: ${value}`);
  return { year, month, day };
}

/**
 * Advances a date by whole calendar months, clamping only when the target month
 * is shorter than the anchor day. The anchor is kept separately so 31 January
 * progresses to 28/29 February and then back to 31 March instead of drifting.
 */
export function addCalendarMonths(
  dateOnly: string,
  months: number,
  anchorDay: number
): string {
  if (!Number.isInteger(months)) throw new Error("Months must be an integer.");
  if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) {
    throw new Error("Anchor day must be between 1 and 31.");
  }
  const { year, month } = parseDateOnly(dateOnly);
  const absoluteMonth = year * 12 + (month - 1) + months;
  if (absoluteMonth < 0) throw new Error("The calculated date is out of range.");
  const nextYear = Math.floor(absoluteMonth / 12);
  const nextMonth = (absoluteMonth % 12) + 1;
  const nextDay = Math.min(anchorDay, daysInMonth(nextYear, nextMonth));
  return formatDateOnly(nextYear, nextMonth, nextDay);
}

export function addDays(dateOnly: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error("Days must be an integer.");
  const { year, month, day } = parseDateOnly(dateOnly);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return formatDateOnly(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

export function advanceOccurrenceDate(
  currentDate: string,
  cadence: RecurringExpenseCadence,
  anchorDay: number
): string {
  switch (cadence) {
    case "WEEKLY":
      return addDays(currentDate, 7);
    case "MONTHLY":
      return addCalendarMonths(currentDate, 1, anchorDay);
    case "QUARTERLY":
      return addCalendarMonths(currentDate, 3, anchorDay);
    case "ANNUAL":
      return addCalendarMonths(currentDate, 12, anchorDay);
    default: {
      const exhaustive: never = cadence;
      throw new Error(`Unsupported cadence: ${String(exhaustive)}`);
    }
  }
}

/** Today's calendar date in a client business timezone. */
export function localDateInTimeZone(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    throw new Error("The client business timezone is not a valid IANA timezone.");
  }
}

export function currentMonthInTimeZone(timezone: string, now = new Date()): string {
  return localDateInTimeZone(timezone, now).slice(0, 7);
}

export interface BudgetVariance {
  remainingMinor: string;
  varianceMinor: string;
}

/** Integer-minor-unit budget maths. Negative remaining means overspent. */
export function calculateBudgetVariance(
  budgetMinor: string,
  actualMinor: string
): BudgetVariance {
  const budget = BigInt(budgetMinor);
  const actual = BigInt(actualMinor);
  return {
    remainingMinor: (budget - actual).toString(),
    varianceMinor: (actual - budget).toString(),
  };
}

export type ReceiptContentType =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export interface DetectedReceipt {
  contentType: ReceiptContentType;
  extension: "pdf" | "jpg" | "png" | "webp";
}

/**
 * Detect an allowed receipt type from actual file bytes. Browser-declared MIME
 * types and filenames are never trusted on their own.
 */
export function detectReceiptContentType(buffer: Buffer): DetectedReceipt | null {
  if (buffer.byteLength >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { contentType: "application/pdf", extension: "pdf" };
  }
  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { contentType: "image/png", extension: "png" };
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

export function isOverdue(dateOnly: string | null, asOf: string): boolean {
  return dateOnly !== null && dateOnly < asOf;
}

export const CASH_FLOW_DISCLAIMER =
  "Expected amounts are based on invoice due dates and recorded bills. This is not a bank balance or a guaranteed forecast.";
