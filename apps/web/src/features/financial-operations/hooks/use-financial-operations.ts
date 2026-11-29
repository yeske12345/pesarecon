import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";

interface ManualAllocationInput {
  transactionId: string;
  invoiceId: string;
  amountMinor: string;
}

interface ReverseAllocationInput {
  allocationId: string;
  amountMinor: string;
  reason: string;
}

function invalidateBusiness(client: ReturnType<typeof useQueryClient>, businessId: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ["transactions", businessId] }),
    client.invalidateQueries({ queryKey: ["invoices", businessId] }),
    client.invalidateQueries({ queryKey: ["invoice", businessId] }),
    client.invalidateQueries({ queryKey: ["dashboard-summary", businessId] }),
    client.invalidateQueries({ queryKey: ["exceptions", businessId] }),
    client.invalidateQueries({ queryKey: ["reconciliation-runs", businessId] }),
  ]);
}

function idempotencyKey() {
  return crypto.randomUUID();
}

export function useCreateManualAllocation(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ManualAllocationInput) =>
      apiRequest<{ allocation: unknown }>(
        `/businesses/${businessId}/transactions/${input.transactionId}/allocations`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey() },
          body: JSON.stringify({ invoiceId: input.invoiceId, amountMinor: input.amountMinor }),
        },
      ),
    onSuccess: () => invalidateBusiness(client, businessId),
  });
}

export function useLinkTransactionReversal(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, originalTransactionId }: { transactionId: string; originalTransactionId: string }) =>
      apiRequest<{ reversalLink: unknown }>(
        `/businesses/${businessId}/transactions/${transactionId}/link-reversal`,
        { method: "POST", body: JSON.stringify({ originalTransactionId }) },
      ),
    onSuccess: () => invalidateBusiness(client, businessId),
  });
}

export function useReverseAllocation(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ReverseAllocationInput) =>
      apiRequest<{ reversal: unknown }>(
        `/businesses/${businessId}/allocations/${input.allocationId}/reversals`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey() },
          body: JSON.stringify({ amountMinor: input.amountMinor, reason: input.reason }),
        },
      ),
    onSuccess: () => invalidateBusiness(client, businessId),
  });
}
