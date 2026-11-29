import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InvoiceStatus } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface InvoicePaymentHistoryRecord { allocationId: string; transactionId: string; receiptCode: string | null; transactionAt: string | null; allocatedMinor: string; reversedMinor: string; effectiveMinor: string; allocationType: string; source: string; allocatedAt: string; allocatedBy: string; reversals: Array<{ id: string; amountMinor: string; reason: string; reversedAt: string; reversedBy: string }>; }
export interface InvoiceRecord {
  id: string; businessId: string; customerId: string | null; customerName: string | null; customerPhone: string | null; customerEmail: string | null; importRowId: string | null; sourceImportBatchId: string | null; sourceRowNumber: number | null; sourceFilename: string | null; invoiceNumber: string;
  amountDueMinor: string; currency: string; issueDate: string; dueDate: string | null; paymentReference: string | null;
  description: string | null; status: InvoiceStatus; paidMinor: string; outstandingMinor: string; hasAllocations: boolean; paymentHistory?: InvoicePaymentHistoryRecord[]; createdAt: string; updatedAt: string;
}
export interface InvoiceInput { invoiceNumber: string; customerId?: string | null; customerName?: string | null; customerPhone?: string | null; customerEmail?: string | null; amountDueMinor: string; currency?: "KES"; issueDate: string; dueDate?: string | null; paymentReference?: string | null; description?: string | null; }
export function useInvoices(businessId: string, search: string, statusFilter: InvoiceStatus | "ALL") {
  return useQuery({ queryKey: ["invoices", businessId, search, statusFilter], queryFn: () => {
    const query = new URLSearchParams(); if (search.trim()) query.set("search", search.trim()); if (statusFilter !== "ALL") query.set("status", statusFilter);
    return apiRequest<{ invoices: InvoiceRecord[] }>(`/businesses/${businessId}/invoices${query.size ? `?${query}` : ""}`).then((result) => result.invoices);
  }, enabled: Boolean(businessId), retry: false });
}
export function useInvoice(businessId: string, invoiceId: string) {
  return useQuery({ queryKey: ["invoice", businessId, invoiceId], queryFn: () => apiRequest<{ invoice: InvoiceRecord }>(`/businesses/${businessId}/invoices/${invoiceId}`).then((result) => result.invoice), enabled: Boolean(businessId && invoiceId), retry: false });
}
export function useCreateInvoice(businessId: string) {
  const client = useQueryClient();
  return useMutation({ mutationFn: (input: InvoiceInput) => apiRequest<{ invoice: InvoiceRecord }>(`/businesses/${businessId}/invoices`, { method: "POST", body: JSON.stringify(input) }), onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ["invoices", businessId] }), client.invalidateQueries({ queryKey: ["invoice", businessId] })]); } });
}
export function useUpdateInvoice(businessId: string) {
  const client = useQueryClient();
  return useMutation({ mutationFn: ({ invoiceId, changes }: { invoiceId: string; changes: Partial<InvoiceInput> }) => apiRequest<{ invoice: InvoiceRecord }>(`/businesses/${businessId}/invoices/${invoiceId}`, { method: "PATCH", body: JSON.stringify(changes) }), onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ["invoices", businessId] }), client.invalidateQueries({ queryKey: ["invoice", businessId] })]); } });
}
export function useVoidInvoice(businessId: string) {
  const client = useQueryClient();
  return useMutation({ mutationFn: (invoiceId: string) => apiRequest<{ invoice: InvoiceRecord }>(`/businesses/${businessId}/invoices/${invoiceId}/void`, { method: "POST" }), onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ["invoices", businessId] }), client.invalidateQueries({ queryKey: ["invoice", businessId] })]); } });
}
