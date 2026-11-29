import { findExactSubsetSum, scoreMatchCandidate, type HistoricalPayerRelationship } from "../algorithms/index.js";
import { transactionDateOf } from "../rules/index.js";
import type { ReconciliationInvoice, ReconciliationTransaction } from "../types/index.js";

export const ALLOCATION_MODULE_STATUS = "implemented" as const;

export interface SplitPaymentGroup {
  readonly invoiceId: string;
  readonly transactionIds: readonly string[];
  readonly totalMinor: bigint;
}
export interface MultiInvoicePaymentGroup {
  readonly transactionId: string;
  readonly invoiceIds: readonly string[];
  readonly totalMinor: bigint;
}

/** Find a bounded set of incoming payments that exactly settles one invoice. */
export function findSplitPaymentGroup(
  transactions: readonly ReconciliationTransaction[],
  invoice: ReconciliationInvoice,
  history: readonly HistoricalPayerRelationship[] = [],
  maxPayments = 8,
): SplitPaymentGroup | null {
  const eligible = transactions.filter(t =>
    t.businessId === invoice.businessId && t.currency === invoice.currency &&
    t.transactionType === "PAYMENT" && t.direction === "CREDIT" &&
    t.availableMinor > 0n && !t.reviewRequiredReason &&
    transactionDateOf(t) !== null && transactionDateOf(t)! >= invoice.issueDate && scoreMatchCandidate(t, invoice, history) !== null,
  );
  const selected = findExactSubsetSum(eligible.map(t => ({ value: t.availableMinor, item: t.id })), invoice.outstandingMinor, maxPayments);
  if (!selected) return null;
  const byId = new Map(eligible.map(t => [t.id, t]));
  const totalMinor = selected.reduce((sum, id) => sum + (byId.get(id)?.availableMinor ?? 0n), 0n);
  return { invoiceId: invoice.id, transactionIds: selected, totalMinor };
}

/** Find a bounded set of invoices exactly covered by one payment. */
export function findMultiInvoicePaymentGroup(
  transaction: ReconciliationTransaction,
  invoices: readonly ReconciliationInvoice[],
  history: readonly HistoricalPayerRelationship[] = [],
  maxInvoices = 8,
): MultiInvoicePaymentGroup | null {
  if (transaction.transactionType !== "PAYMENT" || transaction.direction !== "CREDIT" ||
      transaction.availableMinor <= 0n || transaction.reviewRequiredReason) return null;
  const eligible = invoices.filter(i =>
    i.businessId === transaction.businessId && i.currency === transaction.currency &&
    (i.status === "OPEN" || i.status === "PARTIALLY_PAID") && i.outstandingMinor > 0n &&
    transactionDateOf(transaction) !== null && transactionDateOf(transaction)! >= i.issueDate && scoreMatchCandidate(transaction, i, history) !== null,
  );
  const selected = findExactSubsetSum(eligible.map(i => ({ value: i.outstandingMinor, item: i.id })), transaction.availableMinor, maxInvoices);
  if (!selected) return null;
  return { transactionId: transaction.id, invoiceIds: selected, totalMinor: transaction.availableMinor };
}
