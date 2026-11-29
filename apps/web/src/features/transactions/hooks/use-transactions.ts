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

export function useTransactions(businessId: string, search: string, statusFilter: TransactionReconciliationStatus | "ALL", page: number, pageSize = 25) {
  return useQuery({
    queryKey: ["transactions", businessId, search, statusFilter, page, pageSize],
    queryFn: () => {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) query.set("search", search.trim());
      if (statusFilter !== "ALL") query.set("status", statusFilter);
      return apiRequest<TransactionPage>(`/businesses/${businessId}/transactions?${query.toString()}`);
    },
    enabled: Boolean(businessId),
    retry: false,
  });
}
