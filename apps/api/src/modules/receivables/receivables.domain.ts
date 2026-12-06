import type { PaymentPromiseStatus } from "@ujumu/shared";

/* ------------------------------------------------------------------ money */

/** Format integer minor units as `KES 1,234.50`, preserving the sign. */
export function formatMinorUnits(value: string | bigint, currency = "KES"): string {
  const minor = typeof value === "bigint" ? value : BigInt(value || "0");
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const major = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${currency} ${major}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

/* ---------------------------------------------------------------- ageing */

export const AGEING_BUCKET_KEYS = [
  "CURRENT",
  "DAYS_1_30",
  "DAYS_31_60",
  "DAYS_61_90",
  "DAYS_90_PLUS",
  "NO_DUE_DATE",
] as const;

export type AgeingBucketKey = (typeof AGEING_BUCKET_KEYS)[number];

export const AGEING_BUCKET_LABELS: Record<AgeingBucketKey, string> = {
  CURRENT: "Current / not due",
  DAYS_1_30: "1-30 days overdue",
  DAYS_31_60: "31-60 days overdue",
  DAYS_61_90: "61-90 days overdue",
  DAYS_90_PLUS: "90+ days overdue",
  NO_DUE_DATE: "No due date",
};

export function daysBetweenDates(from: string, to: string): number {
  const isRealDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = Date.parse(value + "T00:00:00.000Z");
    return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
  };
  if (!isRealDate(from) || !isRealDate(to)) throw new RangeError("Dates must be real YYYY-MM-DD calendar dates.");
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new RangeError("Dates must be real YYYY-MM-DD calendar dates.");
  }
  return Math.round((end - start) / 86_400_000);
}

export interface AgeingClassification {
  bucket: AgeingBucketKey;
  /** Null when no due date is recorded; 0 when the invoice is not yet due. */
  daysOverdue: number | null;
}

/**
 * Classify one outstanding invoice against the client's local as-of date.
 * A missing due date is never treated as overdue.
 */
export function classifyAgeing(dueDate: string | null, asOf: string): AgeingClassification {
  if (!dueDate) return { bucket: "NO_DUE_DATE", daysOverdue: null };
  const days = daysBetweenDates(dueDate, asOf);
  if (days <= 0) return { bucket: "CURRENT", daysOverdue: 0 };
  if (days <= 30) return { bucket: "DAYS_1_30", daysOverdue: days };
  if (days <= 60) return { bucket: "DAYS_31_60", daysOverdue: days };
  if (days <= 90) return { bucket: "DAYS_61_90", daysOverdue: days };
  return { bucket: "DAYS_90_PLUS", daysOverdue: days };
}

export interface AgeingInvoiceSource {
  invoiceId: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string | null;
  issueDate: string;
  dueDate: string | null;
  outstandingMinor: string;
}

export interface AgeingInvoice extends AgeingInvoiceSource {
  bucket: AgeingBucketKey;
  daysOverdue: number | null;
}

export interface AgeingCustomer {
  customerId: string | null;
  customerName: string;
  outstandingMinor: string;
  invoices: AgeingInvoice[];
}

export interface AgeingBucketSummary {
  key: AgeingBucketKey;
  label: string;
  invoiceCount: number;
  outstandingMinor: string;
}

export interface AgeingSummary {
  asOf: string;
  totals: { outstandingMinor: string; invoiceCount: number; customerCount: number };
  buckets: AgeingBucketSummary[];
  customers: AgeingCustomer[];
}

/**
 * Aggregate already-derived outstanding invoice rows into buckets and customer
 * exposure. All money remains integer minor units; no float arithmetic.
 */
export function summariseAgeing(invoices: AgeingInvoiceSource[], asOf: string): AgeingSummary {
  const classified: AgeingInvoice[] = invoices.map((invoice) => ({
    ...invoice,
    ...classifyAgeing(invoice.dueDate, asOf),
  }));
  const bucketTotals = new Map<AgeingBucketKey, { count: number; minor: bigint }>();
  for (const key of AGEING_BUCKET_KEYS) bucketTotals.set(key, { count: 0, minor: 0n });
  const customers = new Map<string, { customerId: string | null; customerName: string; minor: bigint; invoices: AgeingInvoice[] }>();
  let totalMinor = 0n;
  for (const invoice of classified) {
    const bucket = bucketTotals.get(invoice.bucket)!;
    bucket.count += 1;
    bucket.minor += BigInt(invoice.outstandingMinor);
    totalMinor += BigInt(invoice.outstandingMinor);
    const key = invoice.customerId ?? "unlinked";
    const customer = customers.get(key) ?? {
      customerId: invoice.customerId,
      customerName: invoice.customerName ?? "Unlinked customer",
      minor: 0n,
      invoices: [],
    };
    customer.minor += BigInt(invoice.outstandingMinor);
    customer.invoices.push(invoice);
    customers.set(key, customer);
  }
  return {
    asOf,
    totals: {
      outstandingMinor: totalMinor.toString(),
      invoiceCount: classified.length,
      customerCount: customers.size,
    },
    buckets: AGEING_BUCKET_KEYS.map((key) => ({
      key,
      label: AGEING_BUCKET_LABELS[key],
      invoiceCount: bucketTotals.get(key)!.count,
      outstandingMinor: bucketTotals.get(key)!.minor.toString(),
    })),
    customers: [...customers.values()]
      .sort((left, right) => (left.minor === right.minor ? left.customerName.localeCompare(right.customerName) : left.minor > right.minor ? -1 : 1))
      .map((customer) => ({
        customerId: customer.customerId,
        customerName: customer.customerName,
        outstandingMinor: customer.minor.toString(),
        invoices: customer.invoices.sort((left, right) => left.invoiceNumber.localeCompare(right.invoiceNumber)),
      })),
  };
}

/* ------------------------------------------------------------- statement */

export type StatementEventKind = "INVOICE" | "ALLOCATION" | "ALLOCATION_REVERSAL";

export interface StatementEvent {
  id: string;
  kind: StatementEventKind;
  occurredOn: string;
  reference: string;
  description: string;
  debitMinor: string;
  creditMinor: string;
}

export interface StatementEntry extends StatementEvent {
  runningBalanceMinor: string;
}

export interface StatementRange {
  from: string | null;
  to: string | null;
}

export interface AssembledStatement {
  openingBalanceMinor: string;
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  closingBalanceMinor: string;
  entries: StatementEntry[];
}

const KIND_ORDER: Record<StatementEventKind, number> = {
  INVOICE: 0,
  ALLOCATION: 1,
  ALLOCATION_REVERSAL: 2,
};

/**
 * Build a running statement from event rows. Debits increase what the customer
 * owes (invoices and reversal debits); credits reduce it (allocations).
 * Events before `from` form the opening balance and are not listed.
 */
export function assembleStatement(events: StatementEvent[], range: StatementRange): AssembledStatement {
  const sorted = [...events].sort((left, right) => {
    if (left.occurredOn !== right.occurredOn) return left.occurredOn < right.occurredOn ? -1 : 1;
    const kind = KIND_ORDER[left.kind] - KIND_ORDER[right.kind];
    if (kind !== 0) return kind;
    if (left.reference !== right.reference) return left.reference.localeCompare(right.reference);
    return left.id.localeCompare(right.id);
  });
  let opening = 0n;
  for (const event of sorted) {
    if (range.from && event.occurredOn < range.from) {
      opening += BigInt(event.debitMinor || "0") - BigInt(event.creditMinor || "0");
    }
  }
  let debits = 0n;
  let credits = 0n;
  const entries: StatementEntry[] = [];
  let running = opening;
  for (const event of sorted) {
    if (range.from && event.occurredOn < range.from) continue;
    if (range.to && event.occurredOn > range.to) continue;
    const debit = BigInt(event.debitMinor || "0");
    const credit = BigInt(event.creditMinor || "0");
    running += debit - credit;
    debits += debit;
    credits += credit;
    entries.push({ ...event, runningBalanceMinor: running.toString() });
  }
  return {
    openingBalanceMinor: opening.toString(),
    totalDebitsMinor: debits.toString(),
    totalCreditsMinor: credits.toString(),
    closingBalanceMinor: (opening + debits - credits).toString(),
    entries,
  };
}

/* ------------------------------------------------------------------- CSV */

/**
 * Escape one CSV cell and neutralise spreadsheet formulas. Plain numbers
 * (including negative money) stay numeric; anything that a spreadsheet could
 * execute is prefixed with an apostrophe.
 */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  const plainNumber = /^-?\d+(\.\d+)?$/.test(text);
  const formulaCandidate = text.replace(/^[\u0000-\u0020]+/, "");
  if (!plainNumber && /^[=+\-@]/.test(formulaCandidate)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toCsv(rows: unknown[][]): string {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/* -------------------------------------------------------------- reminders */

/**
 * Normalise a customer phone for a wa.me link. Kenyan local formats are
 * converted to 254...; explicit international numbers keep their digits.
 * Returns null when the value is not a plausible phone number.
 */
export function normalizeWhatsAppPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  let international: string;
  if (trimmed.startsWith("+")) international = digits;
  else if (digits.startsWith("0") && digits.length === 10) international = `254${digits.slice(1)}`;
  else if (digits.startsWith("254")) international = digits;
  else if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) international = `254${digits}`;
  else if (digits.length >= 10 && digits.length <= 15) international = digits;
  else return null;
  if (international.length < 10 || international.length > 15) return null;
  return international;
}

export interface ReminderPaymentInstruction {
  label: string;
  detail: string;
}

export interface ReminderSource {
  invoiceNumber: string;
  customerName: string | null;
  businessName: string;
  outstandingMinor: string;
  currency: string;
  dueDate: string | null;
  asOf: string;
  paymentReference: string | null;
  paymentInstructions: ReminderPaymentInstruction[];
}

export interface GeneratedReminder {
  message: string;
  isOverdue: boolean;
}

/**
 * Generate a factual, non-threatening reminder. It never claims lateness
 * without a due date, never asserts tax/legal consequences and only mentions
 * payment details recorded against the business.
 */
export function buildReminderMessage(source: ReminderSource): GeneratedReminder {
  const isOverdue = Boolean(source.dueDate && source.dueDate < source.asOf);
  const lines: string[] = [];
  lines.push(`Hello ${source.customerName?.trim() || "customer"}, this is a payment reminder from ${source.businessName}.`);
  lines.push("");
  lines.push(`Invoice ${source.invoiceNumber} has an outstanding balance of ${formatMinorUnits(source.outstandingMinor, source.currency)}.`);
  if (isOverdue) lines.push(`It was due on ${source.dueDate} and is now overdue.`);
  else if (source.dueDate) lines.push(`It is due on ${source.dueDate}.`);
  else lines.push("No due date is recorded for this invoice.");
  if (source.paymentReference) lines.push(`Payment reference: ${source.paymentReference}.`);
  for (const instruction of source.paymentInstructions) {
    lines.push(`${instruction.label}: ${instruction.detail}`);
  }
  lines.push("");
  lines.push("Thank you.");
  return { message: lines.join("\n"), isOverdue };
}

export function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

/* -------------------------------------------------------------- filenames */

/** Produce a header-safe filename fragment (ASCII letters, digits, dot, dash). */
export function sanitizeFilenamePart(value: string, fallback = "document"): string {
  const clean = value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return clean || fallback;
}

/* --------------------------------------------------------------- promises */

export const PAYMENT_PROMISE_TRANSITIONS: Record<PaymentPromiseStatus, PaymentPromiseStatus[]> = {
  OPEN: ["KEPT", "BROKEN", "CANCELLED"],
  KEPT: [],
  BROKEN: [],
  CANCELLED: [],
};

export function canTransitionPromise(from: PaymentPromiseStatus, to: PaymentPromiseStatus): boolean {
  return PAYMENT_PROMISE_TRANSITIONS[from].includes(to);
}
