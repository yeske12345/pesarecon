import { useQuery } from "@tanstack/react-query";
import { fetchDashboardSnapshot } from "../api/dashboard.api";

export function useDashboardSummary(businessId: string) {
  return useQuery({
    queryKey: ["dashboard-summary", businessId],
    queryFn: () => fetchDashboardSnapshot(businessId),
    enabled: Boolean(businessId),
    retry: false,
  });
}
