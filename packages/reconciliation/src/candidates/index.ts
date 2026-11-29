import { normalizeName, normalizePhone, transactionDateOf } from "../rules/index.js";
import type { ReconciliationInvoice, ReconciliationTransaction } from "../types/index.js";

export interface CombinedEvidenceCandidate {
  readonly invoice: ReconciliationInvoice;
  readonly proposedAmountMinor: bigint;
  readonly phoneMatch: boolean;
  readonly nameMatch: boolean;
  readonly amountMatch: boolean;
  readonly dateAfterIssue: boolean;
  readonly afterDueDate: boolean;
}

export function findCombinedEvidenceCandidates(
  transaction: ReconciliationTransaction,
  invoices: readonly ReconciliationInvoice[],
  remainingByInvoice: ReadonlyMap<string, bigint>,
): CombinedEvidenceCandidate[] {
  const transactionDate = transactionDateOf(transaction);
  const payerPhone = normalizePhone(transaction.payerPhone);
  if (!transactionDate || !payerPhone) return [];

  const candidates: CombinedEvidenceCandidate[] = [];
  for (const invoice of invoices) {
    const remaining = remainingByInvoice.get(invoice.id) ?? 0n;
    if (remaining <= 0n || transaction.currency !== invoice.currency) continue;
    const phoneMatch = normalizePhone(invoice.customerPhone) === payerPhone;
    const nameMatch = normalizeName(invoice.customerName) !== null && normalizeName(invoice.customerName) === normalizeName(transaction.payerName);
    const amountMatch = transaction.availableMinor === remaining || transaction.availableMinor === invoice.amountDueMinor;
    const dateAfterIssue = transactionDate >= invoice.issueDate;
    if (!amountMatch || !phoneMatch || !dateAfterIssue) continue;
    candidates.push({
      invoice,
      proposedAmountMinor: transaction.availableMinor < remaining ? transaction.availableMinor : remaining,
      phoneMatch,
      nameMatch,
      amountMatch,
      dateAfterIssue,
      afterDueDate: invoice.dueDate !== null && transactionDate > invoice.dueDate,
    });
  }
  return candidates;
}

export function findPreIssuePhoneAndAmountCandidates(
  transaction: ReconciliationTransaction,
  invoices: readonly ReconciliationInvoice[],
  remainingByInvoice: ReadonlyMap<string, bigint>,
): boolean {
  const transactionDate = transactionDateOf(transaction);
  const payerPhone = normalizePhone(transaction.payerPhone);
  if (!transactionDate || !payerPhone) return false;
  return invoices.some((invoice) => {
    const remaining = remainingByInvoice.get(invoice.id) ?? 0n;
    if (remaining <= 0n || transaction.currency !== invoice.currency || transactionDate >= invoice.issueDate) return false;
    const phoneMatch = normalizePhone(invoice.customerPhone) === payerPhone;
    const amountMatch = transaction.availableMinor === remaining || transaction.availableMinor === invoice.amountDueMinor;
    return phoneMatch && amountMatch;
  });
}
