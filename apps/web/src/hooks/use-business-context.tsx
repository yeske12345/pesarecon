import * as React from "react";
import type { ClientBusinessSummary } from "@pesarecon/shared";
import { DEMO_BUSINESSES } from "@/lib/demo-data";

interface BusinessContextValue {
  businesses: ClientBusinessSummary[];
  selectedBusinessId: string;
  selectedBusiness: ClientBusinessSummary;
  setSelectedBusinessId: (businessId: string) => void;
  addDemoBusiness: (business: ClientBusinessSummary) => void;
}

const BusinessContext = React.createContext<BusinessContextValue | null>(null);

export function BusinessContextProvider({ children }: { children: React.ReactNode }) {
  const [businesses, setBusinesses] = React.useState<ClientBusinessSummary[]>(DEMO_BUSINESSES);
  const [selectedBusinessId, setSelectedBusinessId] = React.useState<string>(
    DEMO_BUSINESSES[0]?.id ?? ""
  );

  const selectedBusiness = React.useMemo(() => {
    return (
      businesses.find((b) => b.id === selectedBusinessId) ??
      businesses[0] ?? {
        id: "none",
        name: "No Business Selected",
        currency: "KES" as const,
        paymentAccountsCount: 0,
        unreconciledCount: 0,
        openExceptionsCount: 0,
        isActive: true,
      }
    );
  }, [businesses, selectedBusinessId]);

  const addDemoBusiness = React.useCallback((business: ClientBusinessSummary) => {
    setBusinesses((prev) => [business, ...prev]);
    setSelectedBusinessId(business.id);
  }, []);

  const value = React.useMemo(
    () => ({
      businesses,
      selectedBusinessId,
      selectedBusiness,
      setSelectedBusinessId,
      addDemoBusiness,
    }),
    [businesses, selectedBusinessId, selectedBusiness, addDemoBusiness]
  );

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusinessContext(): BusinessContextValue {
  const ctx = React.useContext(BusinessContext);
  if (!ctx) {
    throw new Error("useBusinessContext must be used inside BusinessContextProvider");
  }
  return ctx;
}
