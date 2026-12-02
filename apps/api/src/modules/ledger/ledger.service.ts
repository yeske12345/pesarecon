import type { ExceptionPreviewItem, ReconciliationSummaryMetrics, TransactionPreviewItem, TransactionReconciliationStatus } from "@ujumu/shared";

export interface LedgerTransaction extends TransactionPreviewItem {
  businessId: string;
  paymentAccountId: string;
  currency: string;
  allocatedMinor: string;
  reversedMinor: string;
  sourceImportBatchId: string | null;
  sourceRowNumber: number | null;
  sourceFilename: string | null;
}
export interface LedgerTransactionPage { items: LedgerTransaction[]; page: number; pageSize: number; total: number; }
export interface LedgerDashboard { summary: ReconciliationSummaryMetrics; recentTransactions: TransactionPreviewItem[]; openExceptions: ExceptionPreviewItem[]; }
export interface LedgerFilters { search?: string; status?: TransactionReconciliationStatus; from?: string; to?: string; minAmountMinor?: string; maxAmountMinor?: string; page: number; pageSize: number; }
export interface LedgerRepository {
  listTransactions(businessId: string, userId: string, filters: LedgerFilters): Promise<LedgerTransactionPage | null>;
  dashboard(businessId: string, userId: string): Promise<LedgerDashboard | null>;
}
export interface LedgerService extends LedgerRepository {}
export function createLedgerService(repository: LedgerRepository): LedgerService { return { listTransactions: (businessId,userId,filters) => repository.listTransactions(businessId,userId,filters), dashboard: (businessId,userId) => repository.dashboard(businessId,userId) }; }
