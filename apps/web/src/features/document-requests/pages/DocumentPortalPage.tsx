import * as React from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, FileUp, Lock, ShieldCheck } from "lucide-react";
import type { DocumentAllowedContentType, DocumentCategory } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UjumuEmpty, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuTrustStrip } from "@/components/design/ujumu";

interface PortalRequest {
  title: string;
  description: string | null;
  documentCategory: DocumentCategory;
  period: string | null;
  dueDate: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  uploadCount: number;
  expiresAt: string;
  businessName: string;
  customerName: string | null;
  files: Array<{ fileName: string; contentType: string; sizeBytes: number; createdAt: string }>;
}

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  MPESA_STATEMENT: "M-Pesa statement",
  BANK_STATEMENT: "Bank statement",
  SALES_INVOICE: "Sales invoice",
  PURCHASE_INVOICE: "Purchase invoice",
  RECEIPT: "Receipt",
  TAX_RECORD: "Tax record",
  OTHER: "Other evidence",
};

const TYPE_LABELS: Record<DocumentAllowedContentType, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG image",
  "image/png": "PNG image",
  "image/webp": "WebP image",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel (XLSX)",
  "application/vnd.ms-excel": "Excel (XLS)",
};

function formatBytes(value: number): string {
  if (value >= 1_048_576) return `${(value / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(value / 1_024))} KB`;
}

async function portalRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1/public/document-requests${path}`, {
    ...init,
    credentials: "omit",
  });
  let payload: { data?: T; error?: { message?: string } } | undefined;
  try {
    payload = (await response.json()) as { data?: T; error?: { message?: string } };
  } catch {
    payload = undefined;
  }
  if (!response.ok || !payload?.data) {
    throw new Error(payload?.error?.message ?? "This document request link is invalid or has expired.");
  }
  return payload.data;
}

export function DocumentPortalPage() {
  const { token = "" } = useParams<{ token: string }>();
  const [request, setRequest] = React.useState<PortalRequest | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [uploadedName, setUploadedName] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await portalRequest<{ request: PortalRequest }>(`/${encodeURIComponent(token)}`);
      setRequest(data.request);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This document request link is invalid or has expired.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setUploadError(null);
    setUploadedName(null);
    try {
      const body = new FormData();
      body.append("file", file);
      await portalRequest(`/${encodeURIComponent(token)}/files`, { method: "POST", body });
      setUploadedName(file.name);
      setFile(null);
      await load();
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : "The file could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="ujumu-redesign min-h-screen bg-background px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--uj-mint)] text-[var(--uj-success-fg)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight text-foreground">Ujumu</p>
              <p className="text-[11px] text-muted-foreground">Secure document collection</p>
            </div>
          </div>
          <UjumuPill tone="info"><Lock className="mr-1 inline h-3 w-3" aria-hidden="true" />Private upload link</UjumuPill>
        </header>

        {loading ? (
          <UjumuPanel className="flex min-h-52 items-center justify-center">
            <div className="flex items-center gap-3 text-sm text-muted-foreground"><span className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-[var(--uj-success)]" /><span role="status">Loading your document request...</span></div>
          </UjumuPanel>
        ) : error ? (
          <UjumuPanel tint="rose" className="p-5 sm:p-7">
            <UjumuEmpty icon={<AlertCircle className="h-5 w-5" />} title="This upload link is unavailable" description={error} />
            <p className="mt-5 border-t border-border/60 pt-4 text-xs leading-relaxed text-muted-foreground">Ask your accountant for a new upload link. For your security, this page never shows invoices, balances or any other client records.</p>
          </UjumuPanel>
        ) : request ? (
          <>
            <UjumuPanel tint="mint" className="overflow-hidden">
              <div className="space-y-4 p-5 sm:p-7">
                <div className="flex flex-wrap items-center gap-2">
                  <UjumuPill tone="neutral">{request.businessName}</UjumuPill>
                  {request.customerName ? <UjumuPill tone="neutral">{request.customerName}</UjumuPill> : null}
                  <UjumuPill tone="success">Upload only</UjumuPill>
                </div>
                <div className="space-y-1.5">
                  <p className="uj-eyebrow">Document request</p>
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{request.title}</h1>
                  <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{request.description ?? "Upload the requested document below."}</p>
                </div>
                <div className="grid gap-3 border-t border-[var(--uj-success-border)]/70 pt-4 sm:grid-cols-2">
                  <div><p className="uj-eyebrow">Document type</p><p className="mt-1 text-sm font-medium text-foreground">{CATEGORY_LABELS[request.documentCategory]}</p></div>
                  <div><p className="uj-eyebrow">Period</p><p className="mt-1 text-sm font-medium text-foreground">{request.period ?? "Not specified"}</p></div>
                  <div><p className="uj-eyebrow">Due date</p><p className="mt-1 text-sm font-medium text-foreground">{request.dueDate ?? "No due date"}</p></div>
                  <div><p className="uj-eyebrow">Link expires</p><p className="mt-1 text-sm font-medium text-foreground">{new Date(request.expiresAt).toLocaleString("en-KE")}</p></div>
                </div>
              </div>
            </UjumuPanel>

            <UjumuTrustStrip icon={<ShieldCheck />} title="A private, request-scoped upload" tone="success">
              Your file is stored privately for your accountant. This link only accepts the document requested here and does not expose other client records.
            </UjumuTrustStrip>

            <UjumuPanel>
              <UjumuPanelHeader icon={<FileUp />} eyebrow="Secure submission" title="Upload your document" description={`Maximum ${formatBytes(request.maxFileSizeBytes)} per file. Accepted formats: ${request.allowedContentTypes.map((type) => TYPE_LABELS[type]).join(", ")}.`} action={<UjumuPill tone="info">{`${request.uploadCount}/${request.maxUploads} files`}</UjumuPill>} />
              <div className="p-5 pt-4 sm:p-6 sm:pt-4">
                {request.uploadCount >= request.maxUploads ? (
                  <UjumuEmpty icon={<CheckCircle2 className="h-5 w-5" />} title="Upload limit reached" description="This request has received the maximum number of files. Contact your accountant if more evidence is needed." />
                ) : (
                  <form className="space-y-4" onSubmit={submit}>
                    <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--uj-success-border)] bg-[var(--uj-mint)]/35 px-5 py-7 text-center transition-colors hover:bg-[var(--uj-mint)]/60 focus-within:ring-2 focus-within:ring-ring">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-card text-[var(--uj-success-fg)] shadow-sm"><FileUp className="h-5 w-5" aria-hidden="true" /></span>
                      <span className="text-sm font-semibold text-foreground">{file ? file.name : "Choose a file to upload"}</span>
                      <span className="text-xs text-muted-foreground">{file ? `${formatBytes(file.size)} · Ready to submit` : "Select a file from your device"}</span>
                      <input aria-label="Choose a document" type="file" className="sr-only" accept={request.allowedContentTypes.join(",")} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                    </label>
                    {uploadError ? <p role="alert" className="text-sm text-destructive">{uploadError}</p> : null}
                    {uploadedName ? <p role="status" className="text-sm text-[var(--uj-success-fg)]">{uploadedName} uploaded and stored privately.</p> : null}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[11px] text-muted-foreground">{request.maxUploads - request.uploadCount} upload{request.maxUploads - request.uploadCount === 1 ? "" : "s"} remaining</p>
                      <Button type="submit" disabled={!file || uploading}>{uploading ? "Uploading..." : "Upload document"}</Button>
                    </div>
                  </form>
                )}
              </div>
            </UjumuPanel>

            {request.files.length ? (
              <UjumuPanel>
                <UjumuPanelHeader icon={<CheckCircle2 />} title="Files received" description="Evidence already submitted for this request." action={<UjumuPill tone="success">{request.files.length} received</UjumuPill>} />
                <ul className="space-y-2 p-5 pt-4">{request.files.map((item, index) => <li key={`${item.fileName}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-3"><span className="min-w-0 break-all text-sm font-medium text-foreground">{item.fileName}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatBytes(item.sizeBytes)}</span></li>)}</ul>
              </UjumuPanel>
            ) : null}
          </>
        ) : null}

        <footer className="flex items-center justify-center gap-2 px-3 text-center text-xs leading-relaxed text-muted-foreground"><Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />This page is scoped to one document request only. Do not share this link.</footer>
      </div>
    </main>
  );
}
