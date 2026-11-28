import { useQuery } from "@tanstack/react-query";
import { DEMO_EXCEPTIONS_BY_BUSINESS } from "@/lib/demo-data";

export function useExceptions(businessId: string) {
  return useQuery({
    queryKey: ["exceptions", businessId],
    queryFn: async () => DEMO_EXCEPTIONS_BY_BUSINESS[businessId] ?? [],
    enabled: Boolean(businessId),
  });
}
