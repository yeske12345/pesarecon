import * as React from "react";
import { Copy, FileKey2, FilePlus2, FolderOpen, RefreshCw, ShieldOff, Upload } from "lucide-react";
import { DOCUMENT_ALLOWED_CONTENT_TYPES, DOCUMENT_CATEGORIES, type DocumentAllowedContentType, type DocumentCategory } from "@ujumu/shared";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBusinessContext } from "@/hooks/use-business-context";
import { downloadApiFile } from "@/lib/download";
import {
  useCreateDocumentRequest,
  useDocumentRequestDetail,
  useDocumentRequests,
  useRevokeDocumentRequest,
  useRotateDocumentRequestToken,
} from "../hooks/use-document-requests";

const TYPE_LABELS: Record<DocumentAllowedContentType, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG image",
  "image/png": "PNG image",
  "image/webp": "WebP image",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel (XLSX)",
  "application/vnd.ms-excel": "Excel (XLS)",
};

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  MPESA_STATEMENT: "M-Pesa statement",
  BANK_STATEMENT: "Bank statement",
  SALES_INVOICE: "Sales invoice",
  PURCHASE_INVOICE: "Purchase invoice",
  RECEIPT: "Receipt",
  TAX_RECORD: "Tax record",
  OTHER: "Other evidence",
};

const DEFAULT_TYPES: DocumentAllowedContentType[] = ["application/pdf"];

function formatBytes(value: number): string {
  if (value >= 1_048_576) return `${(value / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(value / 1_024))} KB`;
}

function statusBadge(status: string) {
  if (status === "ACTIVE") return <Badge variant="success">Active</Badge>;
  if (status === "EXPIRED") return <Badge variant="warning">Expired</Badge>;
  return <Badge variant="neutral">Revoked</Badge>;
}

export function DocumentsPage() {
  const { selectedBusiness, selectedBusinessId, isLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [search, setSearch] = React.useState("");
  const [showForm, setShowForm] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<DocumentCategory>("MPESA_STATEMENT");
  const [period, setPeriod] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [maxUploads, setMaxUploads] = React.useState("3");
  const [maxSizeMb, setMaxSizeMb] = React.useState("10");
  const [allowedTypes, setAllowedTypes] = React.useState<DocumentAllowedContentType[]>(DEFAULT_TYPES);
  const [copyMessage, setCopyMessage] = React.useState<string | null>(null);
  const [issuedLink, setIssuedLink] = React.useState<string | null>(null);

  const requests = useDocumentRequests(selectedBusinessId, {
    ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });
  const createRequest = useCreateDocumentRequest(selectedBusinessId);
  const revokeRequest = useRevokeDocumentRequest(selectedBusinessId);
  const rotateToken = useRotateDocumentRequestToken(selectedBusinessId);
  const canWrite = selectedBusiness.accessRole !== "VIEWER";

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage("Secure upload link copied.");
    } catch {
      setCopyMessage("Copy this link manually: " + value);
    }
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setCategory("MPESA_STATEMENT");
    setPeriod("");
    setDueDate("");
    setExpiryDate("");
    setMaxUploads("3");
    setMaxSizeMb("10");
    setAllowedTypes(DEFAULT_TYPES);
    createRequest.reset();
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setIssuedLink(null);
    createRequest.mutate(
      {
        title,
        description: description || null,
        documentCategory: category,
        period: period || null,
        dueDate: dueDate || null,
        allowedContentTypes: allowedTypes,
        maxFileSizeBytes: Math.round(Number(maxSizeMb) * 1_048_576),
        maxUploads: Number(maxUploads),
        ...(expiryDate ? { expiresAt: new Date(`${expiryDate}T23:59:59Z`).toISOString() } : {}),
      },
      {
        onSuccess: (data) => {
          setIssuedLink(data.portalUrl);
          setShowForm(false);
          resetForm();
        },
      }
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Documents"
        description={`Request and collect supporting evidence for ${selectedBusiness.name} without giving clients access to the workspace.`}
        badge={<Badge variant="demo">Upload-only portal</Badge>}
        actions={canWrite ? <Button onClick={() => setShowForm((value) => !value)}><FilePlus2 className="h-4 w-4" />New document request</Button> : undefined}
      />

      <Card className="border-dashed">
        <CardContent className="flex items-start gap-3 py-4 text-xs leading-relaxed text-muted-foreground">
          <ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-[#008F4C]" />
          <p>Each link opens only one request-scoped upload page. It never reveals invoices, balances, reconciliation results or other client records. Uploaded files are evidence only and do not trigger imports, matching, payments or posting.</p>
        </CardContent>
      </Card>

      {issuedLink ? (
        <Card className="border-[#9dceb0] bg-accent/40">
          <CardHeader><CardTitle>Share the secure upload link</CardTitle><CardDescription>This link is shown only now. Regenerate it later if you need another copy.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <code className="block break-all rounded-md border bg-card p-3 text-xs">{issuedLink}</code>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => void copy(issuedLink)}><Copy className="h-4 w-4" />Copy link</Button>
              <Button type="button" variant="ghost" onClick={() => setIssuedLink(null)}>Dismiss</Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <LoadingState label="Loading client businesses..." />
      ) : isUnavailable ? (
        <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory} />
      ) : !selectedBusinessId ? (
        <BusinessRequiredState title="Add a client business to request documents" description="Document requests belong to a client business and accounting period." />
      ) : showForm ? (
        <Card>
          <CardHeader><CardTitle>New document request</CardTitle><CardDescription>Define exactly what evidence is needed, who it is for and when the link expires.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-4" onSubmit={submit}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="doc-title">Request title</Label><Input id="doc-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required placeholder="November M-Pesa statement" /></div>
                <div className="space-y-1.5"><Label htmlFor="doc-category">Document category</Label>
                  <Select value={category} onValueChange={(value) => setCategory(value as DocumentCategory)}>
                    <SelectTrigger id="doc-category"><SelectValue /></SelectTrigger>
                    <SelectContent>{DOCUMENT_CATEGORIES.map((value) => <SelectItem key={value} value={value}>{CATEGORY_LABELS[value]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5"><Label htmlFor="doc-period">Period (optional)</Label><Input id="doc-period" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="doc-due">Due date (optional)</Label><Input id="doc-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="doc-expiry">Link expiry (optional)</Label><Input id="doc-expiry" type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="doc-max-uploads">Maximum uploads</Label><Input id="doc-max-uploads" type="number" min={1} max={50} value={maxUploads} onChange={(event) => setMaxUploads(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="doc-max-size">Maximum size per file (MB)</Label><Input id="doc-max-size" type="number" min={1} max={25} value={maxSizeMb} onChange={(event) => setMaxSizeMb(event.target.value)} /></div>
              </div>
              <div className="space-y-1.5"><Label htmlFor="doc-description">Instructions (optional)</Label><textarea id="doc-description" className="min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Explain exactly which document to upload." /></div>
              <fieldset className="space-y-2"><legend className="text-sm font-medium">Permitted file types</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {DOCUMENT_ALLOWED_CONTENT_TYPES.map((value) => (
                    <label key={value} className="flex items-center gap-2 rounded-md border p-2 text-xs">
                      <input type="checkbox" checked={allowedTypes.includes(value)} onChange={(event) => setAllowedTypes((current) => event.target.checked ? [...current, value] : current.filter((item) => item !== value))} />
                      {TYPE_LABELS[value]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {createRequest.isError ? <p role="alert" className="text-sm text-destructive">{createRequest.error.message}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={createRequest.isPending || !title.trim() || allowedTypes.length === 0}>{createRequest.isPending ? "Creating link..." : "Create secure link"}</Button>
                <Button type="button" variant="ghost" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {selectedBusinessId ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><CardTitle>Document requests</CardTitle><CardDescription>Scoped, expiring upload links for this client business.</CardDescription></div>
              <div className="flex flex-wrap gap-2">
                <Input aria-label="Search requests" placeholder="Search title or customer" value={search} onChange={(event) => setSearch(event.target.value)} className="w-52" />
                <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-36" aria-label="Filter request status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">All statuses</SelectItem><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="REVOKED">Revoked</SelectItem><SelectItem value="EXPIRED">Expired</SelectItem></SelectContent></Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {requests.isPending ? <LoadingState label="Loading document requests..." /> : requests.isError ? (
              <ErrorState onRetry={() => void requests.refetch()} />
            ) : !requests.data?.requests.length ? (
              <EmptyState title="No document requests yet" description="Create a request to send a client a narrow, expiring upload link." icon={<FolderOpen className="h-5 w-5" />} action={canWrite ? <Button size="sm" onClick={() => setShowForm(true)}><FilePlus2 className="h-4 w-4" />New request</Button> : undefined} />
            ) : (
              <div className="space-y-3">
                {requests.data.requests.map((request) => (
                  <div key={request.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-semibold">{request.title}</span>{statusBadge(request.status)}</div>
                      <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[request.documentCategory]}{request.period ? ` · ${request.period}` : ""}{request.dueDate ? ` · due ${request.dueDate}` : ""} · {request.uploadCount}/{request.maxUploads} uploaded · max {formatBytes(request.maxFileSizeBytes)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <DocumentRequestDetailDialog businessId={selectedBusinessId} requestId={request.id} canWrite={canWrite} />
                      {request.status === "ACTIVE" && canWrite ? (
                        <>
                          <Button size="sm" variant="outline" disabled={rotateToken.isPending} onClick={() => rotateToken.mutate(request.id, { onSuccess: (data) => { setIssuedLink(data.portalUrl); setCopyMessage("A new link was issued; the previous link is now invalid."); } })}><RefreshCw className="h-4 w-4" />New link</Button>
                          <Button size="sm" variant="outline" disabled={revokeRequest.isPending} onClick={() => { if (window.confirm(`Revoke "${request.title}"? The current link will stop accepting uploads.`)) revokeRequest.mutate(request.id); }}>Revoke</Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
                {revokeRequest.isError ? <p role="alert" className="text-sm text-destructive">{revokeRequest.error.message}</p> : null}
                {rotateToken.isError ? <p role="alert" className="text-sm text-destructive">{rotateToken.error.message}</p> : null}
                {copyMessage ? <p role="status" className="text-xs text-muted-foreground">{copyMessage}</p> : null}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function DocumentRequestDetailDialog({ businessId, requestId, canWrite }: { businessId: string; requestId: string; canWrite: boolean }) {
  const detail = useDocumentRequestDetail(businessId, requestId);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);
  return (
    <Dialog>
      <DialogTrigger asChild><Button size="sm" variant="ghost"><FileKey2 className="h-4 w-4" />Inspect</Button></DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{detail.data?.request.title ?? "Document request"}</DialogTitle><DialogDescription>Request-scoped submissions and audit events.</DialogDescription></DialogHeader>
        {detail.isPending ? <p className="text-sm text-muted-foreground">Loading request...</p> : detail.isError ? (
          <p role="alert" className="text-sm text-destructive">{detail.error.message}</p>
        ) : detail.data ? (
          <div className="space-y-4">
            <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
              <p>Category: {CATEGORY_LABELS[detail.data.request.documentCategory]}</p>
              <p>Status: {detail.data.request.status}</p>
              <p>Period: {detail.data.request.period ?? "Not specified"}</p>
              <p>Expires: {new Date(detail.data.request.expiresAt).toLocaleString("en-KE")}</p>
              <p>Uploads: {detail.data.request.uploadCount}/{detail.data.request.maxUploads}</p>
              <p>Allowed: {detail.data.request.allowedContentTypes.map((type) => TYPE_LABELS[type]).join(", ")}</p>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Submitted files</h3>
              {!detail.data.request.files.length ? <p className="text-xs text-muted-foreground">No files uploaded yet.</p> : (
                <ul className="space-y-2">
                  {detail.data.request.files.map((file) => (
                    <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-xs">
                      <span className="min-w-0 break-all">{file.fileName} · {formatBytes(file.sizeBytes)}</span>
                      <Button size="sm" variant="outline" onClick={async () => { setDownloadError(null); try { await downloadApiFile(`/businesses/${businessId}/document-requests/${requestId}/files/${file.id}`, file.fileName); } catch (error) { setDownloadError(error instanceof Error ? error.message : "Download failed."); } }}>Download</Button>
                    </li>
                  ))}
                </ul>
              )}
              {downloadError ? <p role="alert" className="mt-2 text-xs text-destructive">{downloadError}</p> : null}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Audit timeline</h3>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {detail.data.request.events.map((event) => <li key={event.id}>{new Date(event.createdAt).toLocaleString("en-KE")} · {event.eventType}</li>)}
              </ul>
            </div>
            {!canWrite ? <p className="text-xs text-muted-foreground">Viewers can inspect submissions but cannot issue, rotate or revoke links.</p> : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
