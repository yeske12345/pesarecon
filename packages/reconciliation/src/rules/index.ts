import type { ReconciliationInvoice, ReconciliationPeriod, ReconciliationTransaction } from "../types/index.js";

export function normalizeReference(value: string | null): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  return normalized.length > 0 ? normalized : null;
}

/**
 * Stronger reference form used only for candidate-similarity evidence. It is
 * intentionally never used for exact matching: stripping prefixes and
 * separators could otherwise turn unrelated identifiers into an exact hit.
 */
export function normalizeReferenceForEvidence(value: string | null): string | null {
  const normalized = value?.normalize("NFKC").toUpperCase().trim() ?? "";
  const compact = normalized.replace(/[^A-Z0-9]+/g, "");
  if (!compact) return null;
  const withoutPrefix = compact.replace(/^(?:INVOICE|INV|REF|PAYMENT|PAY|MPESA)+/, "");
  return withoutPrefix.length > 0 ? withoutPrefix : compact;
}

/** Stable alias normalisation used for business-scoped uniqueness and search. */
export function normalizeAlias(value: string | null): string | null {
  const normalized = value?.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase() ?? "";
  return normalized.length > 0 ? normalized : null;
}

export function normalizePhone(value: string | null): string | null {
  const digits = value?.replace(/\D/g, "") ?? "";
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith("0")) return `254${digits.slice(1)}`;
  if (digits.length === 9 && /^[17]/.test(digits)) return `254${digits}`;
  return digits;
}

export function normalizeName(value: string | null): string | null {
  const normalized = value?.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase() ?? "";
  return normalized.length > 0 ? normalized : null;
}

export function transactionDateOf(transaction: ReconciliationTransaction): string | null {
  return transaction.transactionDate ?? transaction.transactionAt?.slice(0, 10) ?? null;
}

export function isDateInPeriod(date: string | null, period: ReconciliationPeriod | undefined): boolean {
  if (!period) return true;
  return date !== null && date >= period.startDate && date <= period.endDate;
}

export function isEligibleInvoice(invoice: ReconciliationInvoice, remainingMinor = invoice.outstandingMinor): boolean {
  return (invoice.status === "OPEN" || invoice.status === "PARTIALLY_PAID") && remainingMinor > 0n;
}

export function isEligiblePayment(transaction: ReconciliationTransaction): boolean {
  return transaction.transactionType === "PAYMENT" && transaction.direction === "CREDIT" && transaction.availableMinor > 0n;
}

export function compareTransactions(left: ReconciliationTransaction, right: ReconciliationTransaction): number {
  const leftDate = transactionDateOf(left) ?? "9999-99-99";
  const rightDate = transactionDateOf(right) ?? "9999-99-99";
  if (leftDate !== rightDate) return leftDate < rightDate ? -1 : 1;
  const leftAt = left.transactionAt ?? "9999-99-99T99:99:99";
  const rightAt = right.transactionAt ?? "9999-99-99T99:99:99";
  if (leftAt !== rightAt) return leftAt < rightAt ? -1 : 1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function compareInvoices(left: ReconciliationInvoice, right: ReconciliationInvoice): number {
  if (left.issueDate !== right.issueDate) return left.issueDate < right.issueDate ? -1 : 1;
  if (left.invoiceNumber !== right.invoiceNumber) return left.invoiceNumber < right.invoiceNumber ? -1 : left.invoiceNumber > right.invoiceNumber ? 1 : 0;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function assertValidInput(businessId: string, transactions: readonly ReconciliationTransaction[], invoices: readonly ReconciliationInvoice[], period?: ReconciliationPeriod): void {
  if (period && (period.startDate > period.endDate || !/^\d{4}-\d{2}-\d{2}$/.test(period.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(period.endDate))) {
    throw new RangeError("Reconciliation period must contain valid dates with startDate on or before endDate.");
  }
  for (const transaction of transactions) {
    if (transaction.businessId !== businessId) throw new Error("All transactions must belong to the same business.");
    if (transaction.amountMinor <= 0n || transaction.availableMinor < 0n || transaction.availableMinor > transaction.amountMinor) {
      throw new RangeError(`Transaction ${transaction.id} has invalid original or available minor units.`);
    }
  }
  for (const invoice of invoices) {
    if (invoice.businessId !== businessId) throw new Error("All invoices must belong to the same business.");
    if (invoice.amountDueMinor <= 0n || invoice.outstandingMinor < 0n || invoice.outstandingMinor > invoice.amountDueMinor) {
      throw new RangeError(`Invoice ${invoice.id} has invalid due or outstanding minor units.`);
    }
  }
}
