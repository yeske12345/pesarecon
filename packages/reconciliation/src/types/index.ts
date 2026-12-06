/** Pure reconciliation domain types. This package has no application or infrastructure dependencies. */

export type MinorUnits = bigint;
export type TransactionType = "PAYMENT" | "REVERSAL" | "REFUND" | "OTHER";
export type TransactionDirection = "CREDIT" | "DEBIT";
export type InvoiceStatus = "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOID";
export type MatchRule = "EXACT_RECEIPT_CODE" | "EXACT_REFERENCE" | "COMBINED_EVIDENCE" | "PROBABILISTIC_EVIDENCE" | "SPLIT_PAYMENT_GROUP" | "MULTI_INVOICE_GROUP";
export type MatchConfidence = "HIGH" | "MEDIUM" | "LOW";
export type MatchProposalStatus = "AUTOMATICALLY_ACCEPTED" | "SUGGESTED";
export type ReconciliationOutcome = "MATCHED" | "SUGGESTED" | "AMBIGUOUS" | "UNMATCHED" | "INSUFFICIENT_DATA" | "EXCLUDED";

export interface ReconciliationTransaction {
  readonly id: string;
  readonly businessId: string;
  readonly receiptCode: string | null;
  readonly accountReference: string | null;
  readonly amountMinor: MinorUnits;
  /** Original amount remaining after prior effective allocations. */
  readonly availableMinor: MinorUnits;
  readonly currency: string;
  readonly transactionType: TransactionType;
  readonly direction: TransactionDirection;
  readonly transactionAt: string | null;
  /** Business-local YYYY-MM-DD date, used for period and invoice-date comparisons. */
  readonly transactionDate: string | null;
  readonly payerPhone: string | null;
  readonly payerName: string | null;
  /** Set by the data layer when an unlinked statement reversal may belong to this payment. */
  readonly reviewRequiredReason?: string | null;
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
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  /**
   * Business-scoped customer aliases. They are weak evidence for candidate
   * suggestions only and never participate in exact-reference matching.
   */
  readonly customerAliases?: readonly string[];
  readonly issueDate: string;
  readonly dueDate: string | null;
}

export interface ReconciliationPeriod {
  readonly startDate: string;
  readonly endDate: string;
}

export interface HistoricalPayerEvidence {
  readonly payerPhone: string;
  readonly customerPhone: string;
  readonly businessId: string;
  readonly successfulPayments: number;
}

export interface ReconciliationInput {
  readonly businessId: string;
  readonly transactions: readonly ReconciliationTransaction[];
  readonly invoices: readonly ReconciliationInvoice[];
  readonly period?: ReconciliationPeriod;
  /** Optional, business-scoped history from previously approved allocations. */
  readonly historicalPayerEvidence?: readonly HistoricalPayerEvidence[];
  /** Optional conservative matching configuration. Defaults preserve prior behaviour. */
  readonly settings?: Partial<ReconciliationSettings>;
}

export interface ReconciliationSettings {
  /** Use customer aliases as weak candidate evidence. */
  readonly aliasEvidenceEnabled: boolean;
  /** Use a stricter alphanumeric reference form for similarity evidence only. */
  readonly referenceNormalisationEnabled: boolean;
  readonly historicalPayerEvidenceEnabled: boolean;
  readonly groupedSettlementsEnabled: boolean;
  readonly probabilisticAssignmentEnabled: boolean;
  /** Never below 0.65: lower thresholds would admit weaker identity evidence. */
  readonly minimumProbabilisticScore: number;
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
  readonly status: MatchProposalStatus;
  readonly explanation: MatchExplanation;
}

export interface TransactionOutcome {
  readonly transactionId: string;
  readonly outcome: ReconciliationOutcome;
  readonly reasonCode: string;
  readonly reason: string;
  readonly proposedMatchCount: number;
}

export interface UnmatchedTransaction {
  readonly transactionId: string;
  readonly outcome: "UNMATCHED" | "INSUFFICIENT_DATA";
  readonly reasonCode: string;
  readonly reason: string;
}

export interface UnpaidInvoice {
  readonly invoiceId: string;
  readonly outstandingMinor: MinorUnits;
}

export interface ReconciliationSummary {
  readonly transactionCount: number;
  readonly invoiceCount: number;
  readonly matchedCount: number;
  readonly suggestedCount: number;
  readonly unmatchedCount: number;
}

export interface ReconciliationResult {
  readonly anomalies: readonly { transactionId: string; code: "POSSIBLE_DUPLICATE" | "UNUSUAL_AMOUNT" | "PAYER_CHANGED"; severity: "LOW" | "MEDIUM" | "HIGH"; explanation: string }[];
  readonly businessId: string;
  readonly settings: ReconciliationSettings;
  readonly proposals: readonly MatchProposal[];
  readonly transactionOutcomes: readonly TransactionOutcome[];
  readonly unmatchedTransactions: readonly UnmatchedTransaction[];
  readonly unpaidInvoices: readonly UnpaidInvoice[];
  readonly summary: ReconciliationSummary;
}
