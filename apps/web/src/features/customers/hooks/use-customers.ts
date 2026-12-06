import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";

export interface CustomerSummary {
  id: string;
  businessId: string;
  name: string;
  phone: string | null;
  email: string | null;
  externalReference: string | null;
  aliases?: string[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CustomerAliasSummary {
  id: string; businessId: string; customerId: string; alias: string; normalizedAlias: string;
  createdBy: string | null; createdAt: string;
}
export interface CustomerInput {
  name: string;
  phone: string | null;
  email: string | null;
  externalReference: string | null;
}

export function useCustomers(businessId: string, search: string, includeArchived: boolean) {
  return useQuery({
    queryKey: ["customers", businessId, search, includeArchived],
    queryFn: () => apiRequest<{ customers: CustomerSummary[] }>(`/businesses/${businessId}/customers?${new URLSearchParams({ ...(search.trim() ? { search: search.trim() } : {}), includeArchived: String(includeArchived) })}`),
    enabled: Boolean(businessId),
  });
}

export function useCreateCustomer(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) => apiRequest<{ customer: CustomerSummary }>(`/businesses/${businessId}/customers`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers", businessId] }),
  });
}

export function useUpdateCustomer(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, changes }: { customerId: string; changes: Partial<CustomerInput> }) => apiRequest<{ customer: CustomerSummary }>(`/businesses/${businessId}/customers/${customerId}`, { method: "PATCH", body: JSON.stringify(changes) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers", businessId] }),
  });
}

function useCustomerArchiveAction(businessId: string, action: "archive" | "restore") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (customerId: string) => apiRequest<{ customer: CustomerSummary }>(`/businesses/${businessId}/customers/${customerId}/${action}`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers", businessId] }),
  });
}
export function useArchiveCustomer(businessId: string) { return useCustomerArchiveAction(businessId, "archive"); }
export function useRestoreCustomer(businessId: string) { return useCustomerArchiveAction(businessId, "restore"); }

export function useCustomerAliases(businessId: string, customerId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["customer-aliases", businessId, customerId],
    queryFn: () => apiRequest<{ aliases: CustomerAliasSummary[] }>(`/businesses/${businessId}/customers/${customerId}/aliases`),
    enabled: Boolean(businessId && customerId && enabled),
    retry: false,
  });
}

export function useAddCustomerAlias(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, alias }: { customerId: string; alias: string }) =>
      apiRequest<{ alias: CustomerAliasSummary }>(`/businesses/${businessId}/customers/${customerId}/aliases`, { method: "POST", body: JSON.stringify({ alias }) }),
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["customer-aliases", businessId, variables.customerId] });
      void queryClient.invalidateQueries({ queryKey: ["customers", businessId] });
    },
  });
}

export function useRemoveCustomerAlias(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, aliasId }: { customerId: string; aliasId: string }) =>
      apiRequest<{ removed: boolean }>(`/businesses/${businessId}/customers/${customerId}/aliases/${aliasId}`, { method: "DELETE" }),
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["customer-aliases", businessId, variables.customerId] });
      void queryClient.invalidateQueries({ queryKey: ["customers", businessId] });
    },
  });
}
