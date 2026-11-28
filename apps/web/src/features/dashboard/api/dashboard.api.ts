import type {
  ExceptionPreviewItem,
  ReconciliationSummaryMetrics,
  TransactionPreviewItem,
} from "@pesarecon/shared";
import {
  DEMO_EXCEPTIONS_BY_BUSINESS,
  DEMO_SUMMARIES_BY_BUSINESS,
  DEMO_TRANSACTIONS_BY_BUSINESS,
} from "@/lib/demo-data";

export interface DashboardSnapshot {
  isDemonstrationData: true;
  summary: ReconciliationSummaryMetrics;
  recentTransactions: TransactionPreviewItem[];
  openExceptions: ExceptionPreviewItem[];
}

export async function fetchDemoDashboardSnapshot(
  businessId: string
): Promise<DashboardSnapshot> {
  const summary: ReconciliationSummaryMetrics = DEMO_SUMMARIES_BY_BUSINESS[businessId] ?? {
    businessId,
    periodLabel: "Nov 1 – Nov 28, 2026",
    totalImportedMinor: "0",
    matchedMinor: "0",
    unmatchedMinor: "0",
    outstandingInvoicesMinor: "0",
    partialInvoicesCount: 0,
    overpaymentsMinor: "0",
    openExceptionsCount: 0,
    completionBasisPoints: 0,
  };

  return {
    isDemonstrationData: true,
    summary,
    recentTransactions: DEMO_TRANSACTIONS_BY_BUSINESS[businessId] ?? [],
    openExceptions: DEMO_EXCEPTIONS_BY_BUSINESS[businessId] ?? [],
  };
}
