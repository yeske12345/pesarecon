import { useQuery } from "@tanstack/react-query";
import type { PaymentAccountSummary } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

interface PaymentAccountRecord {
  id: string;
  businessId: string;
  accountType: PaymentAccountSummary["type"];
  accountIdentifier: string;
  displayName: string | null;
  isActive: boolean;
}

export function usePaymentAccounts(businessId: string) {
  return useQuery({
    queryKey: ["payment-accounts", businessId],
    queryFn: async () => {
      const result = await apiRequest<{ paymentAccounts: PaymentAccountRecord[] }>(
        `/businesses/${businessId}/payment-accounts`
      );
      return result.paymentAccounts.map<PaymentAccountSummary>((account) => ({
        id: account.id,
        businessId: account.businessId,
        label: account.displayName ?? account.accountIdentifier,
        type: account.accountType,
        identifier: account.accountIdentifier,
        isActive: account.isActive,
      }));
    },
    enabled: Boolean(businessId),
    retry: false,
  });
}
