import { useQuery } from "@tanstack/react-query";
import type { ClientBusinessSummary } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  createdAt: string;
}

interface BusinessRecord {
  id: string;
  workspaceId: string;
  name: string;
  registrationNumber: string | null;
  currency: "KES";
  isActive: boolean;
  role: "WORKSPACE_OWNER" | "BUSINESS_ADMIN" | "ACCOUNTANT" | "VIEWER";
}

export interface DirectoryBusinessSummary extends ClientBusinessSummary {
  workspaceId: string;
  workspaceRole: WorkspaceSummary["role"];
}

export function useBusinessDirectory(activeWorkspaceId?: string, enabled = true) {
  const workspacesQuery = useQuery({
    queryKey: ["workspaces"],
    queryFn: () => apiRequest<{ workspaces: WorkspaceSummary[] }>("/workspaces"),
    enabled,
    retry: false,
  });
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const effectiveWorkspaceId = activeWorkspaceId ?? workspaces[0]?.id ?? "";
  const activeWorkspace = workspaces.find((workspace) => workspace.id === effectiveWorkspaceId) ?? null;
  const businessesQuery = useQuery({
    queryKey: ["businesses", effectiveWorkspaceId],
    queryFn: async () => {
      if (!effectiveWorkspaceId) return [];
      const result = await apiRequest<{ businesses: BusinessRecord[] }>(`/workspaces/${effectiveWorkspaceId}/businesses`);
      return result.businesses.map<DirectoryBusinessSummary>((business) => ({
        id: business.id,
        workspaceId: effectiveWorkspaceId,
        workspaceRole: activeWorkspace?.role ?? "MEMBER",
        name: business.name,
        registrationNumber: business.registrationNumber ?? undefined,
        currency: business.currency,
        paymentAccountsCount: 0,
        unreconciledCount: 0,
        openExceptionsCount: 0,
        isActive: business.isActive,
        accessRole: business.role,
      }));
    },
    enabled: enabled && workspacesQuery.isSuccess && Boolean(effectiveWorkspaceId && activeWorkspace),
    retry: false,
  });
  return { workspaceId: effectiveWorkspaceId, activeWorkspace, workspacesQuery, businessesQuery };
}
