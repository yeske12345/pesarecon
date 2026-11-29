import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImportColumnMapping } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface ImportBatchSummary {
  id: string;
  businessId: string;
  paymentAccountId: string | null;
  importType: "MPESA_TRANSACTIONS" | "INVOICES";
  originalFilename: string;
  fileSizeBytes: number;
  status: "UPLOADED" | "VALIDATING" | "READY_FOR_CONFIRMATION" | "PROCESSING" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "FAILED" | "CANCELLED";
  totalRows: number | null;
  acceptedRows: number;
  rejectedRows: number;
  duplicateRows: number;
  possibleDuplicateRows: number;
  sourceHeaders: string[];
  worksheetName: string | null;
  columnMapping: ImportColumnMapping | null;
  createdAt: string;
  completedAt: string | null;
}
export interface ImportPreviewRow { id?: string; rowNumber: number; values: (string | number | boolean | null)[]; status: string; normalizedData?: Record<string, unknown> | null; errors?: Array<{ code: string; message: string; candidateTransactions?: Array<{ transactionId: string; receiptCode: string | null; transactionAt: string | null; amountMinor: string; payerPhone: string | null; direction: string }>; candidateRowNumbers?: number[] }>; }
export interface ImportDetails { batch: ImportBatchSummary; previewRows: ImportPreviewRow[]; }
export interface UploadStatementInput { file: File; paymentAccountId: string; }
export interface ValidateImportInput { batchId: string; mapping: ImportColumnMapping; }
export interface ResolvePotentialDuplicateInput { batchId: string; rowId: string; decision: "IMPORT" | "SKIP"; }

export function useImportBatches(businessId: string) {
  return useQuery({
    queryKey: ["import-batches", businessId],
    queryFn: () => apiRequest<{ imports: ImportBatchSummary[] }>(`/businesses/${businessId}/imports`).then((result) => result.imports),
    enabled: Boolean(businessId),
    retry: false,
  });
}

export function useUploadStatement(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, paymentAccountId }: UploadStatementInput) => {
      const form = new FormData();
      form.set("paymentAccountId", paymentAccountId);
      form.set("file", file);
      return apiRequest<ImportDetails>(`/businesses/${businessId}/imports`, { method: "POST", body: form });
    },
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["import-batches", businessId] }),
  });
}

export function useImportDetails(businessId: string, batchId: string) {
  return useQuery({
    queryKey: ["import-details", businessId, batchId],
    queryFn: () => apiRequest<ImportDetails>(`/businesses/${businessId}/imports/${batchId}`),
    enabled: Boolean(businessId && batchId),
    retry: false,
  });
}

export function useValidateImport(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, mapping }: ValidateImportInput) => apiRequest<ImportDetails>(`/businesses/${businessId}/imports/${batchId}/mapping`, { method: "PUT", body: JSON.stringify({ mapping }) }),
    onSuccess: async (_result, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["import-batches", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["import-details", businessId, input.batchId] }),
      ]);
    },
  });
}

export function useResolvePotentialDuplicate(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, rowId, decision }: ResolvePotentialDuplicateInput) => apiRequest<{ batch: ImportBatchSummary }>(`/businesses/${businessId}/imports/${batchId}/rows/${rowId}/duplicate-resolution`, { method: "PUT", body: JSON.stringify({ decision }) }),
    onSuccess: async (_result, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["import-batches", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["import-details", businessId, input.batchId] }),
      ]);
    },
  });
}

export function useConfirmImport(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => apiRequest<{ batch: ImportBatchSummary }>(`/businesses/${businessId}/imports/${batchId}/confirm`, { method: "POST" }),
    onSuccess: async (_result, batchId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["import-batches", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["import-details", businessId, batchId] }),
      ]);
    },
  });
}

export function useCancelImport(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => apiRequest<{ batch: ImportBatchSummary }>(`/businesses/${businessId}/imports/${batchId}/cancel`, { method: "POST" }),
    onSuccess: async (_result, batchId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["import-batches", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["import-details", businessId, batchId] }),
      ]);
    },
  });
}
