import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";

export interface ReportBranding {
  workspaceId: string;
  practiceName: string;
  accentColor: string;
  footerNote: string | null;
  isDefault: boolean;
  updatedAt: string | null;
}
export interface ReportBrandingInput { practiceName: string; accentColor: string; footerNote: string | null; }

export function useReportBranding(workspaceId: string) {
  return useQuery({
    queryKey: ["report-branding", workspaceId],
    queryFn: () => apiRequest<{ branding: ReportBranding }>(`/workspaces/${workspaceId}/report-branding`),
    enabled: Boolean(workspaceId),
    retry: false,
  });
}

export function useUpdateReportBranding(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReportBrandingInput) => apiRequest<{ branding: ReportBranding }>(`/workspaces/${workspaceId}/report-branding`, { method: "PUT", body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["report-branding", workspaceId] }),
  });
}
