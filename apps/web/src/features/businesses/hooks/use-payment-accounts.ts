import { useQuery } from "@tanstack/react-query";
import type { PaymentAccountSummary } from "@pesarecon/shared";
import { DEMO_PAYMENT_ACCOUNTS } from "@/lib/demo-data";

export function usePaymentAccounts(
  businessId: string,
  extraAccounts: PaymentAccountSummary[]
) {
  return useQuery({
    queryKey: ["payment-accounts", businessId, extraAccounts.length],
    queryFn: async () => {
      return [...DEMO_PAYMENT_ACCOUNTS, ...extraAccounts].filter(
        (account) => account.businessId === businessId
      );
    },
    enabled: Boolean(businessId),
  });
}
