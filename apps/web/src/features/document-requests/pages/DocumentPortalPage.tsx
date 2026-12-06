import * as React from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, FileUp, Lock, ShieldCheck } from "lucide-react";
import type { DocumentAllowedContentType, DocumentCategory } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
    <main className="min-h-screen bg-muted/40 px-4 py-10">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#008F4C]">
          <ShieldCheck className="h-4 w-4" /> Ujumu secure document upload
        </div>

        {loading ? (
          <Card><CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><span role="status">Loading request...</span></CardContent></Card>
        ) : error ? (
          <Card className="border-destructive/40">
            <CardHeader><CardTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-destructive" />Link unavailable</CardTitle><CardDescription>{error}</CardDescription></CardHeader>
            <CardContent><p className="text-xs text-muted-foreground">Ask your accountant for a new upload link. For your security, this page never shows invoices, balances or any other client records.</p></CardContent>
          </Card>
        ) : request ? (
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">{request.businessName}</Badge>
                  {request.customerName ? <Badge variant="neutral">{request.customerName}</Badge> : null}
                  <Badge variant="demo">Upload only</Badge>
                </div>
                <CardTitle className="mt-2">{request.title}</CardTitle>
                <CardDescription>{request.description ?? "Upload the requested document below."}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                <p>Document: {CATEGORY_LABELS[request.documentCategory]}</p>
                <p>Period: {request.period ?? "Not specified"}</p>
                <p>Due: {request.dueDate ?? "No due date"}</p>
                <p>Link expires: {new Date(request.expiresAt).toLocaleString("en-KE")}</p>
                <p>Accepted: {request.allowedContentTypes.map((type) => TYPE_LABELS[type]).join(", ")}</p>
                <p>Files uploaded: {request.uploadCount}/{request.maxUploads}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><FileUp className="h-5 w-5" />Upload a document</CardTitle><CardDescription>Maximum {formatBytes(request.maxFileSizeBytes)} per file. The file is stored privately for your accountant.</CardDescription></CardHeader>
              <CardContent>
                {request.uploadCount >= request.maxUploads ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-[#008F4C]" />This request has reached its upload limit. Contact your accountant if more evidence is needed.</p>
                ) : (
                  <form className="space-y-3" onSubmit={submit}>
                    <input
                      aria-label="Choose a document"
                      type="file"
                      className="block w-full rounded-md border border-input bg-card p-2 text-sm"
                      accept={request.allowedContentTypes.join(",")}
                      onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    />
                    {uploadError ? <p role="alert" className="text-sm text-destructive">{uploadError}</p> : null}
                    {uploadedName ? <p role="status" className="text-sm text-[#008F4C]">{uploadedName} uploaded and stored privately.</p> : null}
                    <Button type="submit" disabled={!file || uploading}>{uploading ? "Uploading..." : "Upload document"}</Button>
                  </form>
                )}
              </CardContent>
            </Card>

            {request.files.length ? (
              <Card>
                <CardHeader><CardTitle>Uploaded files</CardTitle><CardDescription>Evidence received for this request.</CardDescription></CardHeader>
                <CardContent><ul className="space-y-2 text-xs text-muted-foreground">{request.files.map((item, index) => <li key={`${item.fileName}-${index}`} className="flex flex-wrap justify-between gap-2 rounded-md border p-2"><span className="break-all">{item.fileName}</span><span>{formatBytes(item.sizeBytes)}</span></li>)}</ul></CardContent>
              </Card>
            ) : null}
          </>
        ) : null}

        <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />This page is scoped to one document request only. Do not share this link.</p>
      </div>
    </main>
  );
}
