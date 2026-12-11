import type { RecurringInvoiceCadence } from "@ujumu/shared";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isRealInvoiceDate(value: string): boolean {
  const match = DATE_ONLY.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12 &&
    day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addInvoiceDays(value: string, days: number): string {
  if (!isRealInvoiceDate(value) || !Number.isInteger(days) || days < 0 || days > 365) {
    throw new Error("A valid date and a due-date offset between 0 and 365 days are required.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day! + days));
  return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
}

/** Preserve the original day anchor through short months and leap years. */
export function advanceInvoiceOccurrence(
  value: string,
  cadence: RecurringInvoiceCadence,
  anchorDay: number
): string {
  if (!isRealInvoiceDate(value) || !Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) {
    throw new Error("A valid occurrence date and anchor day are required.");
  }
  const months = cadence === "MONTHLY" ? 1 : cadence === "QUARTERLY" ? 3 : cadence === "ANNUAL" ? 12 : 0;
  if (!months) throw new Error("Unsupported recurring invoice cadence.");
  const [year, month] = value.split("-").map(Number);
  const absoluteMonth = year! * 12 + month! - 1 + months;
  const nextYear = Math.floor(absoluteMonth / 12);
  const nextMonth = absoluteMonth % 12 + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const nextDay = Math.min(anchorDay, lastDay);
  return [nextYear, String(nextMonth).padStart(2, "0"), String(nextDay).padStart(2, "0")].join("-");
}
