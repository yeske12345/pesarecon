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

export const INVOICE_STATUSES = ["DRAFT", "OPEN", "PARTIALLY_PAID", "PAID", "VOID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const RECURRING_INVOICE_CADENCES = ["MONTHLY", "QUARTERLY", "ANNUAL"] as const;
export type RecurringInvoiceCadence = (typeof RECURRING_INVOICE_CADENCES)[number];

/** Manual customer payment promises. A promise is a note to the collector, never a payment. */
/** Band 4 client evidence collection. */
export const DOCUMENT_CATEGORIES = [
  "MPESA_STATEMENT",
  "BANK_STATEMENT",
  "SALES_INVOICE",
  "PURCHASE_INVOICE",
  "RECEIPT",
  "TAX_RECORD",
  "OTHER",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_REQUEST_STATUSES = ["ACTIVE", "REVOKED", "EXPIRED"] as const;
export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

export const DOCUMENT_ALLOWED_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
] as const;
export type DocumentAllowedContentType = (typeof DOCUMENT_ALLOWED_CONTENT_TYPES)[number];

/** Band 4 notifications. Only real Ujumu events are listed. */
export const NOTIFICATION_EVENT_TYPES = [
  "RECONCILIATION_COMPLETED",
  "EXCEPTION_CREATED",
  "EXCEPTION_ASSIGNED",
  "DOCUMENT_REQUEST_CREATED",
  "DOCUMENT_REQUEST_OVERDUE",
] as const;
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["EMAIL", "WHATSAPP"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_STATUSES = [
  "QUEUED",
  "ACCEPTED",
  "SENT",
  "DELIVERED",
  "READ",
  "FAILED",
  "SKIPPED",
] as const;
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

/** Band 4 public API and webhooks. */
export const PUBLIC_API_SCOPES = [
  "businesses:read",
  "customers:read",
  "invoices:read",
  "transactions:read",
  "expenses:read",
  "reports:read",
] as const;
export type PublicApiScope = (typeof PUBLIC_API_SCOPES)[number];

export const API_KEY_STATUSES = ["ACTIVE", "REVOKED"] as const;
export type ApiKeyStatus = (typeof API_KEY_STATUSES)[number];

export const WEBHOOK_EVENT_TYPES = [
  "reconciliation.completed",
  "exception.created",
  "exception.assigned",
  "document_request.created",
  "document_request.overdue",
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const WEBHOOK_DELIVERY_STATUSES = [
  "PENDING",
  "DELIVERING",
  "DELIVERED",
  "FAILED",
] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/** Band 4 accounting connections. */
export const ACCOUNTING_PROVIDERS = [
  "QUICKBOOKS_ONLINE",
  "XERO",
  "SAGE_ACCOUNTING",
  "ZOHO_BOOKS",
] as const;
export type AccountingProvider = (typeof ACCOUNTING_PROVIDERS)[number];

export const INTEGRATION_CONNECTION_STATUSES = [
  "CONNECTED",
  "DISCONNECTED",
  "ERROR",
] as const;
export type IntegrationConnectionStatus = (typeof INTEGRATION_CONNECTION_STATUSES)[number];

export const PAYMENT_PROMISE_STATUSES = ["OPEN", "KEPT", "BROKEN", "CANCELLED"] as const;
export type PaymentPromiseStatus = (typeof PAYMENT_PROMISE_STATUSES)[number];
export const PAYMENT_PROMISE_TERMINAL_STATUSES = ["KEPT", "BROKEN", "CANCELLED"] as const;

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

/** Recurring reconciliation cadence. Monthly schedules are limited to days 1-28. */
export const RECONCILIATION_SCHEDULE_CADENCES = ["DAILY", "WEEKLY", "MONTHLY"] as const;
export type ReconciliationScheduleCadence = (typeof RECONCILIATION_SCHEDULE_CADENCES)[number];

export const RECONCILIATION_SCHEDULE_RUN_TRIGGERS = ["SCHEDULED", "MANUAL"] as const;
export type ReconciliationScheduleRunTrigger = (typeof RECONCILIATION_SCHEDULE_RUN_TRIGGERS)[number];

export const RECONCILIATION_SCHEDULE_RUN_STATUSES = ["RUNNING", "COMPLETED", "FAILED", "SKIPPED"] as const;
export type ReconciliationScheduleRunStatus = (typeof RECONCILIATION_SCHEDULE_RUN_STATUSES)[number];

export const BULK_OPERATION_STATUSES = ["PENDING", "COMPLETED", "FAILED"] as const;
export type BulkOperationStatus = (typeof BULK_OPERATION_STATUSES)[number];

export const BULK_OPERATION_TYPES = ["BULK_EXCEPTIONS", "BULK_RECONCILIATION"] as const;
export type BulkOperationType = (typeof BULK_OPERATION_TYPES)[number];

/**
 * Expense lifecycle. PLANNED is an expected bill and never counts as actual
 * spending. RECORDED and PAID count as actual spend; PAID is settled and is not
 * an expected cash outflow. VOID is excluded from every calculation.
 */
export const EXPENSE_STATUSES = ["PLANNED", "RECORDED", "PAID", "VOID"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Recurring expense cadence. Occurrence dates are advanced by calendar rules. */
export const RECURRING_EXPENSE_CADENCES = [
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "ANNUAL",
] as const;
export type RecurringExpenseCadence = (typeof RECURRING_EXPENSE_CADENCES)[number];
