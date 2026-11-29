import type { ExceptionPreviewItem, ReconciliationSummaryMetrics, TransactionPreviewItem } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface DashboardSnapshot {
  summary: ReconciliationSummaryMetrics;
  recentTransactions: TransactionPreviewItem[];
  openExceptions: ExceptionPreviewItem[];
}

export function fetchDashboardSnapshot(businessId: string): Promise<DashboardSnapshot> {
  return apiRequest<DashboardSnapshot>(`/businesses/${businessId}/dashboard`);
}
