import { useQuery } from "@tanstack/react-query";
import type { ClientBusinessSummary } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

interface WorkspaceSummary {
  id: string;
  name: string;
  role: "OWNER" | "MEMBER";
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

export function useBusinessDirectory() {
  const workspacesQuery = useQuery({
    queryKey: ["workspaces"],
    queryFn: () => apiRequest<{ workspaces: WorkspaceSummary[] }>("/workspaces"),
    retry: false,
  });
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const workspaceIds = workspaces.map((workspace) => workspace.id);
  const workspaceId = workspaceIds[0] ?? "";
  const businessesQuery = useQuery({
    queryKey: ["businesses", workspaceIds],
    queryFn: async () => {
      const results = await Promise.all(workspaces.map(async (workspace) => {
        const result = await apiRequest<{ businesses: BusinessRecord[] }>(
          `/workspaces/${workspace.id}/businesses`
        );
        return result.businesses.map<DirectoryBusinessSummary>((business) => ({
          id: business.id,
          workspaceId: workspace.id,
          workspaceRole: workspace.role,
          name: business.name,
          registrationNumber: business.registrationNumber ?? undefined,
          currency: business.currency,
          paymentAccountsCount: 0,
          unreconciledCount: 0,
          openExceptionsCount: 0,
          isActive: business.isActive,
          accessRole: business.role,
        }));
      }));
      return results.flat();
    },
    enabled: workspacesQuery.isSuccess,
    retry: false,
  });

  return { workspaceId, workspacesQuery, businessesQuery };
}
