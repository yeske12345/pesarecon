import { useQuery } from "@tanstack/react-query";
import type { TransactionPreviewItem, TransactionReconciliationStatus } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface TransactionRecord extends TransactionPreviewItem {
  businessId: string;
  paymentAccountId: string;
  currency: string;
  allocatedMinor: string;
  reversedMinor: string;
  sourceImportBatchId: string | null;
  sourceRowNumber: number | null;
  sourceFilename: string | null;
}
export interface TransactionPage { items: TransactionRecord[]; page: number; pageSize: number; total: number; }
export interface TransactionFilters { from?: string; to?: string; minAmountMinor?: string; maxAmountMinor?: string; enabled?: boolean; }

export function useTransactions(businessId: string, search: string, statusFilter: TransactionReconciliationStatus | "ALL", page: number, pageSize = 25, filters: TransactionFilters = {}) {
  return useQuery({
    queryKey: ["transactions", businessId, search, statusFilter, page, pageSize, filters],
    queryFn: () => {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) query.set("search", search.trim());
      if (statusFilter !== "ALL") query.set("status", statusFilter);
      if (filters.from) query.set("from", filters.from);
      if (filters.to) query.set("to", filters.to);
      if (filters.minAmountMinor) query.set("minAmountMinor", filters.minAmountMinor);
      if (filters.maxAmountMinor) query.set("maxAmountMinor", filters.maxAmountMinor);
      return apiRequest<TransactionPage>(`/businesses/${businessId}/transactions?${query.toString()}`);
    },
    enabled: Boolean(businessId) && filters.enabled !== false,
    retry: false,
  });
}
