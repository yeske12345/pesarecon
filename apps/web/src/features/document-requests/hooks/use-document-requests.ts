import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DocumentAllowedContentType, DocumentCategory } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface DocumentRequestSummary {
  id: string;
  businessId: string;
  customerId: string | null;
  customerName: string | null;
  title: string;
  description: string | null;
  documentCategory: DocumentCategory;
  period: string | null;
  dueDate: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  revokedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  uploadCount: number;
  lastUploadAt: string | null;
}

export interface DocumentRequestFile {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadSource: "PORTAL" | "STAFF";
  createdAt: string;
}

export interface DocumentRequestDetail extends DocumentRequestSummary {
  files: DocumentRequestFile[];
  events: Array<{ id: string; eventType: string; actorUserId: string | null; metadata: Record<string, unknown> | null; createdAt: string }>;
}

export interface CreateDocumentRequestInput {
  title: string;
  description?: string | null;
  documentCategory: DocumentCategory;
  period?: string | null;
  dueDate?: string | null;
  customerId?: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  expiresAt?: string;
}

export function useDocumentRequests(businessId: string, filters: { status?: string; search?: string } = {}) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.search) params.set("search", filters.search);
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return useQuery({
    queryKey: ["document-requests", businessId, filters],
    queryFn: () => apiRequest<{ requests: DocumentRequestSummary[]; pagination: { total: number } }>(`/businesses/${businessId}/document-requests${suffix}`),
    enabled: Boolean(businessId) && businessId !== "none",
  });
}

export function useDocumentRequestDetail(businessId: string, requestId: string | null) {
  return useQuery({
    queryKey: ["document-request", businessId, requestId],
    queryFn: () => apiRequest<{ request: DocumentRequestDetail }>(`/businesses/${businessId}/document-requests/${requestId}`),
    enabled: Boolean(businessId) && Boolean(requestId),
  });
}

export function useCreateDocumentRequest(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDocumentRequestInput) =>
      apiRequest<{ request: DocumentRequestSummary; token: string; portalPath: string; portalUrl: string }>(
        `/businesses/${businessId}/document-requests`,
        { method: "POST", body: JSON.stringify(input) }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["document-requests", businessId] });
    },
  });
}

export function useRotateDocumentRequestToken(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) =>
      apiRequest<{ request: DocumentRequestSummary; token: string; portalUrl: string }>(
        `/businesses/${businessId}/document-requests/${requestId}/rotate-token`,
        { method: "POST" }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["document-requests", businessId] });
    },
  });
}

export function useRevokeDocumentRequest(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) =>
      apiRequest<{ request: DocumentRequestSummary }>(
        `/businesses/${businessId}/document-requests/${requestId}/revoke`,
        { method: "POST" }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["document-requests", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["document-request", businessId] });
    },
  });
}
