import type {
  CurrencyCode,
  MinorUnitsJson,
} from "../money.js";
import type {
  ExceptionType,
  InvoiceStatus,
  PaymentAccountType,
  TransactionDirection,
  TransactionReconciliationStatus,
  TransactionType,
  BusinessMembershipRole,
} from "../enums/index.js";

export * from "./api.js";

export interface PaymentAccountSummary {
  id: string;
  businessId: string;
  label: string;
  type: PaymentAccountType;
  identifier: string;
  isActive: boolean;
}

export interface ClientBusinessSummary {
  id: string;
  name: string;
  registrationNumber?: string;
  currency: CurrencyCode;
  paymentAccountsCount: number;
  unreconciledCount: number;
  openExceptionsCount: number;
  isActive: boolean;
  accessRole?: BusinessMembershipRole | "WORKSPACE_OWNER";
}

export interface ReconciliationSummaryMetrics {
  businessId: string;
  periodLabel: string;
  totalImportedMinor: MinorUnitsJson;
  reversedMinor: MinorUnitsJson;
  matchedMinor: MinorUnitsJson;
  unmatchedMinor: MinorUnitsJson;
  outstandingInvoicesMinor: MinorUnitsJson;
  partialInvoicesCount: number;
  overpaymentsMinor: MinorUnitsJson;
  openExceptionsCount: number;
  completionBasisPoints: number;
}

export interface TransactionPreviewItem {
  id: string;
  receiptCode: string;
  transactionType: TransactionType;
  direction: TransactionDirection;
  occurredAt: string;
  payerName: string;
  payerPhoneMasked: string;
  reference: string | null;
  accountLabel: string;
  amountMinor: MinorUnitsJson;
  unallocatedMinor: MinorUnitsJson;
  status: TransactionReconciliationStatus;
  reversalOfTransactionId?: string | null;
}

export interface ExceptionPreviewItem {
  id: string;
  type: ExceptionType;
  title: string;
  referenceCode: string;
  amountMinor: MinorUnitsJson;
  detectedAt: string;
  severity: "HIGH" | "MEDIUM" | "LOW";
}

export interface InvoicePreviewItem {
  id: string;
  invoiceNumber: string;
  customerName: string;
  dueDate: string;
  totalMinor: MinorUnitsJson;
  outstandingMinor: MinorUnitsJson;
  status: InvoiceStatus;
}

export * from "./imports.js";
