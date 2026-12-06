import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PaymentPromiseStatus } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";
import { downloadApiFile } from "@/lib/download";

export type AgeingBucketKey = "CURRENT" | "DAYS_1_30" | "DAYS_31_60" | "DAYS_61_90" | "DAYS_90_PLUS" | "NO_DUE_DATE";

export interface AgeingInvoice {
  invoiceId: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string | null;
  issueDate: string;
  dueDate: string | null;
  outstandingMinor: string;
  bucket: AgeingBucketKey;
  daysOverdue: number | null;
}

export interface AgeingBucket {
  key: AgeingBucketKey;
  label: string;
  invoiceCount: number;
  outstandingMinor: string;
}

export interface AgeingPromise {
  id: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  promisedAmountMinor: string;
  promisedDate: string;
  status: PaymentPromiseStatus;
  note: string | null;
  isOverdue: boolean;
}

export interface AgeingCustomer {
  customerId: string | null;
  customerName: string;
  outstandingMinor: string;
  invoices: AgeingInvoice[];
}

export interface AgeingResponse {
  asOf: string;
  timezone: string;
  currency: string;
  totals: { outstandingMinor: string; invoiceCount: number; customerCount: number };
  buckets: AgeingBucket[];
  customers: AgeingCustomer[];
  promises: AgeingPromise[];
}

export interface StatementEntry {
  id: string;
  kind: "INVOICE" | "ALLOCATION" | "ALLOCATION_REVERSAL";
  occurredOn: string;
  reference: string;
  description: string;
  debitMinor: string;
  creditMinor: string;
  runningBalanceMinor: string;
}

export interface CustomerStatement {
  business: { id: string; name: string; registrationNumber: string | null; currency: string; timezone: string };
  customer: { id: string; name: string; phone: string | null; email: string | null };
  range: { from: string | null; to: string | null };
  openingBalanceMinor: string;
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  closingBalanceMinor: string;
  entries: StatementEntry[];
  generatedAt: string;
}

export interface InvoiceReminder {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string | null;
  businessName: string;
  outstandingMinor: string;
  currency: string;
  dueDate: string | null;
  asOf: string;
  isOverdue: boolean;
  eligible: boolean;
  ineligibleReason: string | null;
  message: string | null;
  whatsappPhone: string | null;
  whatsappUrl: string | null;
  whatsappDisabledReason: string | null;
}

export interface PaymentPromise {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  promisedAmountMinor: string;
  currency: string;
  promisedDate: string;
  note: string | null;
  status: PaymentPromiseStatus;
  createdBy: string;
  createdByName: string | null;
  updatedBy: string | null;
  completedAt: string | null;
  completedBy: string | null;
  completedByName: string | null;
  isOverdue: boolean;
  createdAt: string;
  updatedAt: string;
}

function rangeQuery(from: string, to: string): string {
  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return query.size ? `?${query}` : "";
}

export function useAgeing(businessId: string, asOf: string) {
  return useQuery({
    queryKey: ["receivables-ageing", businessId, asOf],
    queryFn: () => {
      const query = new URLSearchParams();
      if (asOf) query.set("asOf", asOf);
      return apiRequest<{ ageing: AgeingResponse }>(`/businesses/${businessId}/receivables/ageing${query.size ? `?${query}` : ""}`).then((result) => result.ageing);
    },
    enabled: Boolean(businessId),
    retry: false,
  });
}

export function useStatement(businessId: string, customerId: string, from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: ["customer-statement", businessId, customerId, from, to],
    queryFn: () => apiRequest<{ statement: CustomerStatement }>(`/businesses/${businessId}/customers/${customerId}/statement${rangeQuery(from, to)}`).then((result) => result.statement),
    enabled: Boolean(businessId && customerId && enabled),
    retry: false,
  });
}

export function useInvoiceReminder(businessId: string, invoiceId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["invoice-reminder", businessId, invoiceId],
    queryFn: () => apiRequest<{ reminder: InvoiceReminder }>(`/businesses/${businessId}/invoices/${invoiceId}/reminder`).then((result) => result.reminder),
    enabled: Boolean(businessId && invoiceId && enabled),
    retry: false,
  });
}

export function useCustomerPromises(businessId: string, customerId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["payment-promises", businessId, customerId],
    queryFn: () => apiRequest<{ promises: PaymentPromise[] }>(`/businesses/${businessId}/customers/${customerId}/payment-promises`).then((result) => result.promises),
    enabled: Boolean(businessId && customerId && enabled),
    retry: false,
  });
}

export function useCreatePaymentPromise(businessId: string, customerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { invoiceId?: string | null; promisedAmountMinor: string; promisedDate: string; note?: string | null }) =>
      apiRequest<{ promise: PaymentPromise }>(`/businesses/${businessId}/customers/${customerId}/payment-promises`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["payment-promises", businessId, customerId] }),
        client.invalidateQueries({ queryKey: ["receivables-ageing", businessId] }),
      ]);
    },
  });
}

export function useUpdatePaymentPromise(businessId: string, customerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ promiseId, expectedStatus, changes }: { promiseId: string; expectedStatus?: PaymentPromiseStatus; changes: { status?: PaymentPromiseStatus; promisedAmountMinor?: string; promisedDate?: string; note?: string | null; invoiceId?: string | null } }) =>
      apiRequest<{ promise: PaymentPromise }>(`/businesses/${businessId}/customers/${customerId}/payment-promises/${promiseId}`, { method: "PATCH", body: JSON.stringify({ expectedStatus, ...changes }) }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["payment-promises", businessId, customerId] }),
        client.invalidateQueries({ queryKey: ["receivables-ageing", businessId] }),
      ]);
    },
  });
}

export function downloadInvoicePdf(businessId: string, invoiceId: string, invoiceNumber: string): Promise<string> {
  return downloadApiFile(`/businesses/${businessId}/invoices/${invoiceId}/pdf`, `invoice-${invoiceNumber}.pdf`);
}

export function downloadStatement(businessId: string, customerId: string, format: "csv" | "pdf", from: string, to: string): Promise<string> {
  const query = new URLSearchParams({ format });
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return downloadApiFile(`/businesses/${businessId}/customers/${customerId}/statement/export?${query}`, `statement.${format}`);
}
