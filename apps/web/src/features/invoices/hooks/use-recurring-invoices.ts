import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RecurringInvoiceCadence } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface RecurringInvoiceTemplate {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  description: string;
  amountMinor: string;
  cadence: RecurringInvoiceCadence;
  nextOccurrenceDate: string;
  dueDays: number;
  invoiceNumberPrefix: string;
  paymentReference: string | null;
  endDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface RecurringInvoiceTemplateInput {
  customerId: string;
  description: string;
  amountMinor: string;
  cadence: RecurringInvoiceCadence;
  nextOccurrenceDate: string;
  dueDays: number;
  invoiceNumberPrefix: string;
  paymentReference?: string | null;
  endDate?: string | null;
}
export function useRecurringInvoiceTemplates(businessId: string) {
  return useQuery({
    queryKey: ["recurring-invoices", businessId],
    queryFn: () => apiRequest<{ templates: RecurringInvoiceTemplate[] }>(
      `/businesses/${businessId}/recurring-invoice-templates`
    ).then((result) => result.templates),
    enabled: Boolean(businessId),
    retry: false,
  });
}
export function useCreateRecurringInvoiceTemplate(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RecurringInvoiceTemplateInput) => apiRequest<{ template: RecurringInvoiceTemplate }>(
      `/businesses/${businessId}/recurring-invoice-templates`,
      { method: "POST", body: JSON.stringify(input) }
    ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["recurring-invoices", businessId] }),
  });
}
export function useUpdateRecurringInvoiceTemplate(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, changes }: { templateId: string; changes: Partial<RecurringInvoiceTemplateInput> & { isActive?: boolean } }) =>
      apiRequest<{ template: RecurringInvoiceTemplate }>(
        `/businesses/${businessId}/recurring-invoice-templates/${templateId}`,
        { method: "PATCH", body: JSON.stringify(changes) }
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["recurring-invoices", businessId] }),
  });
}
export function useGenerateRecurringInvoiceDraft(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, occurrenceDate }: { templateId: string; occurrenceDate: string }) =>
      apiRequest<{
        generated: boolean;
        occurrenceDate: string;
        nextOccurrenceDate: string;
        invoice: { id: string; invoiceNumber: string; status: "DRAFT" | "OPEN"; occurrenceDate: string } | null;
      }>(`/businesses/${businessId}/recurring-invoice-templates/${templateId}/generate`, {
        method: "POST",
        body: JSON.stringify({ occurrenceDate }),
      }),
    onSuccess: async () => Promise.all([
      client.invalidateQueries({ queryKey: ["recurring-invoices", businessId] }),
      client.invalidateQueries({ queryKey: ["invoices", businessId] }),
      client.invalidateQueries({ queryKey: ["cash-flow", businessId] }),
    ]),
  });
}
export function useIssueRecurringInvoiceDraft(businessId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (invoiceId: string) =>
      apiRequest<{ invoice: { id: string; invoiceNumber: string; status: "OPEN" } }>(
        `/businesses/${businessId}/invoices/${invoiceId}/issue`,
        { method: "POST" }
      ),
    onSuccess: async () => Promise.all([
      client.invalidateQueries({ queryKey: ["invoices", businessId] }),
      client.invalidateQueries({ queryKey: ["invoice", businessId] }),
      client.invalidateQueries({ queryKey: ["cash-flow", businessId] }),
      client.invalidateQueries({ queryKey: ["receivables-ageing", businessId] }),
    ]),
  });
}
