import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, ApiClientError } from "@/lib/api-client";

export interface ClientActivitySummary {
  businessId: string; businessName: string; lastActivityAt: string | null;
  openExceptions: number; lastReconciliationAt: string | null; lastImportAt: string | null;
}
export interface ClientActivityEvent {
  id: string; businessId: string; businessName: string; action: string; entityType: string;
  entityId: string | null; actorUserId: string | null; actorName: string; createdAt: string; requestId: string | null;
}
export interface ClientActivityActorOption { userId: string; name: string; }
export interface ClientActivityResult { clients: ClientActivitySummary[]; events: ClientActivityEvent[]; actors: ClientActivityActorOption[]; nextCursor: string | null; hasMore: boolean; }
export interface PracticeAnalyticsRow {
  businessId: string; businessName: string; currency: string;
  paymentVolumeMinor: string; allocatedMinor: string; unallocatedMinor: string;
  outstandingInvoicesMinor: string; openExceptions: number; reconciliationRuns: number;
  lastReconciliationAt: string | null;
}
export interface PracticeAnalyticsResult {
  workspaceId: string; workspaceName: string; from: string | null; to: string | null;
  businesses: PracticeAnalyticsRow[];
  totals: { paymentVolumeMinor: string; allocatedMinor: string; unallocatedMinor: string; outstandingInvoicesMinor: string; openExceptions: number; reconciliationRuns: number };
  exceptionBreakdown: Array<{ type: string; count: number }>;
}
export interface PracticeActivityFilters { from?: string; to?: string; businessId?: string; actorUserId?: string; action?: string; limit?: number; }

export function usePracticeActivity(workspaceId: string, filters: PracticeActivityFilters) {
  const pageSize = filters.limit ?? 10;
  return useInfiniteQuery({
    queryKey: ["practice-activity", workspaceId, filters, pageSize],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ limit: String(pageSize) });
      if (filters.from) query.set("from", filters.from);
      if (filters.to) query.set("to", filters.to);
      if (filters.businessId) query.set("businessId", filters.businessId);
      if (filters.actorUserId) query.set("actorUserId", filters.actorUserId);
      if (filters.action) query.set("action", filters.action);
      if (pageParam) query.set("cursor", pageParam);
      return apiRequest<ClientActivityResult>(`/workspaces/${workspaceId}/activity?${query.toString()}`);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(workspaceId),
    retry: false,
  });
}

export function usePracticeAnalytics(workspaceId: string, filters: { from?: string; to?: string }) {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  const suffix = query.size ? `?${query.toString()}` : "";
  return useQuery({
    queryKey: ["practice-analytics", workspaceId, filters],
    queryFn: () => apiRequest<PracticeAnalyticsResult>(`/workspaces/${workspaceId}/analytics${suffix}`),
    enabled: Boolean(workspaceId),
    retry: false,
  });
}

export async function downloadPracticeAnalyticsCsv(workspaceId: string, filters: { from?: string; to?: string }): Promise<string> {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  const suffix = query.size ? `?${query.toString()}` : "";
  const response = await fetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/analytics/export${suffix}`, { method: "GET", credentials: "include" });
  if (!response.ok) {
    let message = "The practice analytics export could not be generated.";
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      message = payload.error?.message ?? message;
    } catch { /* keep fallback */ }
    throw new ApiClientError(message, response.status);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? "ujumu-practice-analytics.csv";
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl; link.download = filename; link.style.display = "none";
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1_000);
  return filename;
}

export function useDownloadPracticeAnalytics(workspaceId: string) {
  return useMutation({ mutationFn: (filters: { from?: string; to?: string }) => downloadPracticeAnalyticsCsv(workspaceId, filters) });
}
