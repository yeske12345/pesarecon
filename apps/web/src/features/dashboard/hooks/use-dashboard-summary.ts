import { useQuery } from "@tanstack/react-query";
import { fetchDemoDashboardSnapshot } from "../api/dashboard.api";

export function useDashboardSummary(businessId: string) {
  return useQuery({
    queryKey: ["dashboard-summary", businessId],
    queryFn: () => fetchDemoDashboardSnapshot(businessId),
    enabled: Boolean(businessId),
  });
}
