import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBusinessDirectory, type DirectoryBusinessSummary, type WorkspaceSummary } from "@/features/businesses/hooks/use-business-directory";

interface BusinessContextValue {
  businesses: DirectoryBusinessSummary[];
  selectedBusinessId: string;
  selectedBusiness: DirectoryBusinessSummary;
  setSelectedBusinessId: (businessId: string) => void;
  workspaces: WorkspaceSummary[];
  selectedWorkspace: WorkspaceSummary | null;
  selectedWorkspaceId: string;
  setSelectedWorkspaceId: (workspaceId: string) => void;
  isLoading: boolean;
  isUnavailable: boolean;
  retryBusinessDirectory: () => void;
}

const BusinessContext = React.createContext<BusinessContextValue | null>(null);
const ACTIVE_WORKSPACE_KEY = "ujumu_active_workspace";

export function BusinessContextProvider({ children, enabled = true }: { children: React.ReactNode; enabled?: boolean }) {
  const queryClient = useQueryClient();
  const [selectedWorkspaceId, setSelectedWorkspaceIdState] = React.useState(() => localStorage.getItem(ACTIVE_WORKSPACE_KEY) ?? "");
  const { workspaceId, activeWorkspace, workspacesQuery, businessesQuery } = useBusinessDirectory(
    selectedWorkspaceId,
    enabled
  );
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const isDirectoryUnavailable = workspacesQuery.isError || businessesQuery.isError;
  const businesses = (businessesQuery.data ?? []).filter((business) => business.isActive);
  const [selectedBusinessId, setSelectedBusinessIdState] = React.useState("");

  React.useEffect(() => {
    if (!workspacesQuery.isSuccess) return;
    if (!workspaces.length) {
      setSelectedWorkspaceIdState("");
      localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
      return;
    }
    if (!workspaces.some((workspace) => workspace.id === selectedWorkspaceId)) {
      setSelectedWorkspaceIdState(workspaces[0]!.id);
    }
  }, [workspaces, selectedWorkspaceId, workspacesQuery.isSuccess]);

  const setSelectedWorkspaceId = React.useCallback((id: string) => {
    if (!id) return;
    localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
    setSelectedWorkspaceIdState(id);
    setSelectedBusinessIdState("");
    void queryClient.invalidateQueries({ queryKey: ["businesses"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient]);

  React.useEffect(() => {
    if (selectedWorkspaceId && workspaces.some((workspace) => workspace.id === selectedWorkspaceId)) localStorage.setItem(ACTIVE_WORKSPACE_KEY, selectedWorkspaceId);
  }, [selectedWorkspaceId, workspaces]);

  React.useEffect(() => {
    if (!businesses.some((business) => business.id === selectedBusinessId)) setSelectedBusinessIdState(businesses[0]?.id ?? "");
  }, [businesses, selectedBusinessId]);

  const selectedBusiness = React.useMemo(() => businesses.find((business) => business.id === selectedBusinessId) ?? {
    id: "none",
    name: isDirectoryUnavailable ? "Businesses Unavailable" : "No Business Selected",
    currency: "KES" as const,
    paymentAccountsCount: 0,
    unreconciledCount: 0,
    openExceptionsCount: 0,
    isActive: true,
    workspaceId: workspaceId,
    workspaceRole: activeWorkspace?.role ?? "MEMBER",
  }, [businesses, isDirectoryUnavailable, selectedBusinessId, workspaceId, activeWorkspace?.role]);

  const retryBusinessDirectory = React.useCallback(() => {
    void workspacesQuery.refetch();
    void businessesQuery.refetch();
  }, [workspacesQuery.refetch, businessesQuery.refetch]);
  const value = React.useMemo(() => ({
    businesses, selectedBusinessId, selectedBusiness, setSelectedBusinessId: setSelectedBusinessIdState,
    workspaces, selectedWorkspace: activeWorkspace, selectedWorkspaceId, setSelectedWorkspaceId,
    isLoading: workspacesQuery.isPending || (Boolean(activeWorkspace) && businessesQuery.isPending),
    isUnavailable: isDirectoryUnavailable, retryBusinessDirectory,
  }), [businesses, selectedBusinessId, selectedBusiness, workspaces, activeWorkspace, selectedWorkspaceId, setSelectedWorkspaceId, workspacesQuery.isPending, businessesQuery.isPending, isDirectoryUnavailable, retryBusinessDirectory]);

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusinessContext(): BusinessContextValue {
  const context = React.useContext(BusinessContext);
  if (!context) throw new Error("useBusinessContext must be used inside BusinessContextProvider");
  return context;
}
