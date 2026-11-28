import { useQuery } from "@tanstack/react-query";
import type { TransactionReconciliationStatus } from "@pesarecon/shared";
import { DEMO_TRANSACTIONS_BY_BUSINESS } from "@/lib/demo-data";

export function useTransactions(
  businessId: string,
  search: string,
  statusFilter: TransactionReconciliationStatus | "ALL"
) {
  return useQuery({
    queryKey: ["transactions", businessId, search, statusFilter],
    queryFn: async () => {
      const items = DEMO_TRANSACTIONS_BY_BUSINESS[businessId] ?? [];
      const normalizedSearch = search.trim().toLowerCase();

      return items.filter((tx) => {
        const matchesStatus = statusFilter === "ALL" || tx.status === statusFilter;
        const matchesQuery =
          normalizedSearch.length === 0 ||
          tx.receiptCode.toLowerCase().includes(normalizedSearch) ||
          tx.payerName.toLowerCase().includes(normalizedSearch) ||
          (tx.reference ?? "").toLowerCase().includes(normalizedSearch);

        return matchesStatus && matchesQuery;
      });
    },
    enabled: Boolean(businessId),
  });
}
