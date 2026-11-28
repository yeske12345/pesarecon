import { useQuery } from "@tanstack/react-query";
import type { InvoiceStatus } from "@pesarecon/shared";
import { DEMO_INVOICES_BY_BUSINESS } from "@/lib/demo-data";

export function useInvoices(
  businessId: string,
  search: string,
  statusFilter: InvoiceStatus | "ALL"
) {
  return useQuery({
    queryKey: ["invoices", businessId, search, statusFilter],
    queryFn: async () => {
      const items = DEMO_INVOICES_BY_BUSINESS[businessId] ?? [];
      const normalized = search.trim().toLowerCase();

      return items.filter((inv) => {
        const matchesStatus = statusFilter === "ALL" || inv.status === statusFilter;
        const matchesQuery =
          normalized.length === 0 ||
          inv.invoiceNumber.toLowerCase().includes(normalized) ||
          inv.customerName.toLowerCase().includes(normalized);
        return matchesStatus && matchesQuery;
      });
    },
    enabled: Boolean(businessId),
  });
}
