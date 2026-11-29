import * as React from "react";
import { useBusinessDirectory, type DirectoryBusinessSummary } from "@/features/businesses/hooks/use-business-directory";

interface BusinessContextValue {
  businesses: DirectoryBusinessSummary[];
  selectedBusinessId: string;
  selectedBusiness: DirectoryBusinessSummary;
  setSelectedBusinessId: (businessId: string) => void;
  isLoading: boolean;
  isUnavailable: boolean;
  retryBusinessDirectory: () => void;
}

const BusinessContext = React.createContext<BusinessContextValue | null>(null);

export function BusinessContextProvider({ children }: { children: React.ReactNode }) {
  const { workspacesQuery, businessesQuery } = useBusinessDirectory();
  const isDirectoryUnavailable = workspacesQuery.isError || businessesQuery.isError;
  const businesses = (businessesQuery.data ?? []).filter((business) => business.isActive);
  const [selectedBusinessId, setSelectedBusinessId] = React.useState("");

  React.useEffect(() => {
    if (!businesses.some((business) => business.id === selectedBusinessId)) {
      setSelectedBusinessId(businesses[0]?.id ?? "");
    }
  }, [businesses, selectedBusinessId]);

  const selectedBusiness = React.useMemo(() => businesses.find((business) => business.id === selectedBusinessId) ?? {
    id: "none",
    name: isDirectoryUnavailable ? "Businesses Unavailable" : "No Business Selected",
    currency: "KES" as const,
    paymentAccountsCount: 0,
    unreconciledCount: 0,
    openExceptionsCount: 0,
    isActive: true,
    workspaceId: "",
    workspaceRole: "MEMBER" as const,
  }, [businesses, isDirectoryUnavailable, selectedBusinessId]);

  const retryBusinessDirectory = React.useCallback(() => {
    void workspacesQuery.refetch();
    void businessesQuery.refetch();
  }, [workspacesQuery.refetch, businessesQuery.refetch]);
  const value = React.useMemo(() => ({
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    isLoading: workspacesQuery.isPending || (Boolean(workspacesQuery.data?.workspaces.length) && businessesQuery.isPending),
    isUnavailable: isDirectoryUnavailable,
    retryBusinessDirectory,
  }), [businesses, selectedBusinessId, selectedBusiness, workspacesQuery.isPending, workspacesQuery.data?.workspaces.length, businessesQuery.isPending, isDirectoryUnavailable, retryBusinessDirectory]);

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusinessContext(): BusinessContextValue {
  const context = React.useContext(BusinessContext);
  if (!context) throw new Error("useBusinessContext must be used inside BusinessContextProvider");
  return context;
}
