/**
 * Pure reconciliation domain types.
 *
 * This package must not import Fastify, Drizzle, React, the API package or the
 * database package. It receives validated, normalised input and returns
 * explainable proposals. Persistence belongs to the backend.
 *
 * Matching algorithms are intentionally not implemented in M0.2.
 */

export type MinorUnits = bigint;

export type TransactionType = "PAYMENT" | "REVERSAL" | "REFUND" | "OTHER";
export type TransactionDirection = "CREDIT" | "DEBIT";
export type InvoiceStatus = "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOID";

export type MatchRule = "EXACT_RECEIPT_CODE" | "EXACT_REFERENCE" | "COMBINED_EVIDENCE";

export type MatchConfidence = "HIGH" | "MEDIUM" | "LOW";

export interface ReconciliationTransaction {
  readonly id: string;
  readonly businessId: string;
  readonly receiptCode: string | null;
  readonly accountReference: string | null;
  readonly amountMinor: MinorUnits;
  readonly currency: string;
  readonly transactionType: TransactionType;
  readonly direction: TransactionDirection;
  readonly transactionAt: string | null;
  readonly payerPhone: string | null;
}

export interface ReconciliationInvoice {
  readonly id: string;
  readonly businessId: string;
  readonly invoiceNumber: string;
  readonly paymentReference: string | null;
  readonly amountDueMinor: MinorUnits;
  readonly outstandingMinor: MinorUnits;
  readonly currency: string;
  readonly status: InvoiceStatus;
}

export interface ReconciliationPeriod {
  readonly startDate: string;
  readonly endDate: string;
}

export interface ReconciliationInput {
  readonly businessId: string;
  readonly transactions: readonly ReconciliationTransaction[];
  readonly invoices: readonly ReconciliationInvoice[];
  readonly period?: ReconciliationPeriod;
}

export interface MatchExplanation {
  readonly rule: MatchRule;
  readonly reasons: readonly string[];
  readonly evidence: Readonly<Record<string, string | number | boolean | null>>;
}

export interface ProposedAllocation {
  readonly transactionId: string;
  readonly invoiceId: string;
  readonly amountMinor: MinorUnits;
}

export interface MatchProposal {
  readonly transactionId: string;
  readonly invoiceId: string;
  readonly proposedAmountMinor: MinorUnits;
  readonly rule: MatchRule;
  readonly confidence: MatchConfidence;
  readonly explanation: MatchExplanation;
}

export interface UnmatchedTransaction {
  readonly transactionId: string;
  readonly reason: string;
}

export interface UnpaidInvoice {
  readonly invoiceId: string;
  readonly outstandingMinor: MinorUnits;
}

export interface ReconciliationResult {
  readonly businessId: string;
  readonly proposals: readonly MatchProposal[];
  readonly unmatchedTransactions: readonly UnmatchedTransaction[];
  readonly unpaidInvoices: readonly UnpaidInvoice[];
}
