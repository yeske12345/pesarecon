/**
 * Shared domain enumerations.
 *
 * These values mirror the vocabulary agreed in docs/DATABASE_DESIGN.docx and
 * docs/PRODUCT_SPEC.md. Database columns store them as VARCHAR values; the
 * arrays below are the application-level source of truth for validation and
 * TypeScript types.
 */

export const WORKSPACE_ROLES = ["OWNER", "ADMIN", "MEMBER"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const BUSINESS_MEMBERSHIP_ROLES = [
  "BUSINESS_ADMIN",
  "ACCOUNTANT",
  "VIEWER",
] as const;
export type BusinessMembershipRole = (typeof BUSINESS_MEMBERSHIP_ROLES)[number];

export const PAYMENT_ACCOUNT_TYPES = ["PAYBILL", "TILL", "POCHI", "OTHER"] as const;
export type PaymentAccountType = (typeof PAYMENT_ACCOUNT_TYPES)[number];

export const IMPORT_TYPES = ["MPESA_TRANSACTIONS", "INVOICES"] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];

export const IMPORT_FILE_FORMATS = ["CSV", "XLSX"] as const;
export type ImportFileFormat = (typeof IMPORT_FILE_FORMATS)[number];

export const IMPORT_STATUSES = [
  "UPLOADED",
  "VALIDATING",
  "READY_FOR_CONFIRMATION",
  "PROCESSING",
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
  "CANCELLED",
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const IMPORT_ROW_STATUSES = [
  "PENDING",
  "VALID",
  "REJECTED",
  "DUPLICATE",
  "POSSIBLE_DUPLICATE",
  "IMPORTED",
] as const;
export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number];

export const TRANSACTION_TYPES = ["PAYMENT", "REVERSAL", "REFUND", "OTHER"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_DIRECTIONS = ["CREDIT", "DEBIT"] as const;
export type TransactionDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export const INVOICE_STATUSES = ["OPEN", "PARTIALLY_PAID", "PAID", "VOID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const ALLOCATION_TYPES = ["AUTOMATIC", "MANUAL"] as const;
export type AllocationType = (typeof ALLOCATION_TYPES)[number];

export const ALLOCATION_SOURCES = ["RECONCILIATION", "MANUAL_REVIEW"] as const;
export type AllocationSource = (typeof ALLOCATION_SOURCES)[number];

export const RECONCILIATION_RUN_STATUSES = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;
export type ReconciliationRunStatus = (typeof RECONCILIATION_RUN_STATUSES)[number];

export const MATCH_CONFIDENCES = ["HIGH", "MEDIUM", "LOW"] as const;
export type MatchConfidence = (typeof MATCH_CONFIDENCES)[number];

export const MATCH_PROPOSAL_STATUSES = [
  "AUTOMATICALLY_ACCEPTED",
  "SUGGESTED",
  "REJECTED",
  "MANUALLY_ACCEPTED",
  "EXPIRED",
] as const;
export type MatchProposalStatus = (typeof MATCH_PROPOSAL_STATUSES)[number];

export const RECONCILIATION_RESULT_OUTCOMES = [
  "MATCHED",
  "SUGGESTED",
  "AMBIGUOUS",
  "UNMATCHED",
  "INSUFFICIENT_DATA",
  "EXCLUDED",
  "UNPAID_INVOICE",
] as const;
export type ReconciliationResultOutcome = (typeof RECONCILIATION_RESULT_OUTCOMES)[number];

export const EXCEPTION_TYPES = [
  "UNMATCHED_PAYMENT",
  "UNPAID_INVOICE",
  "AMBIGUOUS_MATCH",
  "PARTIAL_PAYMENT",
  "OVERPAYMENT",
  "POSSIBLE_DUPLICATE",
  "REVERSAL_REVIEW",
  "DATA_ISSUE",
] as const;
export type ExceptionType = (typeof EXCEPTION_TYPES)[number];

export const EXCEPTION_STATUSES = ["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"] as const;
export type ExceptionStatus = (typeof EXCEPTION_STATUSES)[number];

/** Reconciliation display state derived from allocations and match proposals. */
export const TRANSACTION_RECONCILIATION_STATUSES = [
  "MATCHED",
  "PARTIALLY_ALLOCATED",
  "SUGGESTED",
  "UNMATCHED",
  "REVERSED",
  "PARTIALLY_REVERSED",
  "REVERSAL_REVIEW",
  "OUTGOING",
  "NOT_ALLOCATABLE",
  "LINKED_REVERSAL",
] as const;
export type TransactionReconciliationStatus =
  (typeof TRANSACTION_RECONCILIATION_STATUSES)[number];

/**
 * The database design requires an exception priority but does not yet define a
 * closed list of values. Keep the database column open and validate the value
 * as a short non-empty string until a closed vocabulary is approved.
 */
export type ExceptionPriority = string;
