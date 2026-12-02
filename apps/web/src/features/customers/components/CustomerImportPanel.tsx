import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import type { CustomerColumnMapping } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api-client";

type NormalizedRow = { rowNumber: number; name: string; phone: string | null; email: string | null; externalReference: string | null };
type PreviewRow = { rowNumber: number; values: Array<string | number | boolean | null>; status: "VALID" | "DUPLICATE" | "REJECTED"; normalized: NormalizedRow | null; errors: Array<{ code: string; message: string }> };
type Preview = {
  format: "CSV" | "XLSX";
  headers: string[];
  worksheetName: string | null;
  mapping: CustomerColumnMapping;
  suggestedMapping: CustomerColumnMapping;
  mappingErrors: Array<{ code: string; message: string }>;
  rows: PreviewRow[];
  summary: { totalRows: number; validRows: number; duplicateRows: number; rejectedRows: number };
};
type PreviewResponse = { preview: Preview };
type ConfirmResponse = { result: { inserted: number; duplicateRows: number; rejectedRows: number; issues: Array<{ rowNumber: number; status: "DUPLICATE" | "REJECTED"; errors: Array<{ code: string; message: string }> }> } };

const FIELDS: Array<{ key: keyof CustomerColumnMapping; label: string; required?: boolean }> = [
  { key: "name", label: "Customer name", required: true },
  { key: "phone", label: "Phone number" },
  { key: "email", label: "Email address" },
  { key: "externalReference", label: "Customer reference" },
];
function variant(status: PreviewRow["status"]): "success" | "warning" | "danger" {
  return status === "VALID" ? "success" : status === "DUPLICATE" ? "warning" : "danger";
}
interface Props { businessId: string; onImported: () => void; onClose: () => void; }

export function CustomerImportPanel({ businessId, onImported, onClose }: Props) {
  const queryClient = useQueryClient();
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [mapping, setMapping] = React.useState<CustomerColumnMapping>({});
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ConfirmResponse["result"] | null>(null);
  const [mappingDirty, setMappingDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const summary = preview?.summary ?? null;
  const validCount = summary?.validRows ?? 0;
  const mappingErrors = preview?.mappingErrors ?? [];
  const visibleRows = preview?.rows.slice(0, 100) ?? [];

  const previewFile = async (candidate: File, requestedMapping?: CustomerColumnMapping) => {
    if (candidate.size > 10 * 1024 * 1024) { setError("The file exceeds the 10 MB upload limit."); return; }
    setBusy(true); setError(null); setNotice(null); setResult(null);
    try {
      const form = new FormData();
      form.append("file", candidate);
      if (requestedMapping) form.append("mapping", JSON.stringify(requestedMapping));
      const response = await apiRequest<PreviewResponse>(`/businesses/${businessId}/customers/imports/preview`, { method: "POST", body: form });
      const next = response.preview;
      setPreview(next);
      setMapping(next.mapping);
      setMappingDirty(false);
      setNotice(next.mappingErrors.length
        ? "Choose the column that contains the customer name, then preview again."
        : `${next.summary.validRows} valid, ${next.summary.duplicateRows} duplicates and ${next.summary.rejectedRows} rejected. Review the rows before confirming.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The customer file could not be previewed.");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) { setError("Choose a CSV or XLSX customer list."); return; }
    await previewFile(file);
  };

  const refreshPreview = async () => {
    if (!file) return;
    await previewFile(file, mapping);
  };

  const confirmImport = async () => {
    if (!preview || validCount === 0) return;
    if (mappingDirty) { setError("Preview the rows again after changing the column mapping."); return; }
    if (!window.confirm(`Import ${validCount} customers into this client business? Existing customer records will not be changed.`)) return;
    const rows = preview.rows.flatMap((row) => row.status === "VALID" && row.normalized ? [row.normalized] : []);
    if (!rows.length) { setError("Preview again before confirming this import."); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await apiRequest<ConfirmResponse>(`/businesses/${businessId}/customers/imports/confirm`, { method: "POST", body: JSON.stringify({ rows }) });
      setResult(response.result);
      setNotice(`${response.result.inserted} customers imported. ${response.result.duplicateRows} duplicates skipped and ${response.result.rejectedRows} invalid rows rejected.`);
      await queryClient.invalidateQueries({ queryKey: ["customers", businessId] });
      setPreview(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Customers could not be imported.");
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setFile(null); setPreview(null); setMapping({}); setError(null); setNotice(null); setResult(null);
    if (inputRef.current) inputRef.current.value = "";
    onClose();
  };

  return <Card><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>Import Customer List</CardTitle><CardDescription>Upload a CSV or Excel file, match its columns and review every row before adding customers. Existing records are never overwritten. <a className="font-medium text-primary underline underline-offset-4" href="/sample-customers.csv" download>Download sample CSV</a>.</CardDescription></div><Button size="sm" variant="ghost" onClick={close}>Close</Button></div></CardHeader><CardContent className="space-y-4">
    <form onSubmit={upload} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1 space-y-1.5"><Label htmlFor="customer-import-file">Customer spreadsheet</Label><Input ref={inputRef} id="customer-import-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); setMapping({}); setMappingDirty(false); setResult(null); setError(null); setNotice(null); }} /></div>
      <Button type="submit" disabled={!file || busy}><FileUp className="h-4 w-4" />{busy ? "Working..." : "Upload & Preview"}</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">{notice}</p>}
    {result && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3 text-sm"><span>{result.inserted} customers imported. The directory has been refreshed.</span><Button size="sm" variant="outline" onClick={onImported}>Done</Button></div>}
    {preview && !result && <div className="space-y-4 border-t border-border pt-4">
      <div><h4 className="text-sm font-semibold">{file?.name ?? "Uploaded customer list"}</h4><p className="text-xs text-muted-foreground">{preview.summary.totalRows} source rows · {preview.format}{preview.worksheetName ? ` · ${preview.worksheetName}` : ""}</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{FIELDS.map((field) => <div className="space-y-1" key={field.key}><Label>{field.label}{field.required ? " *" : ""}</Label><Select value={mapping[field.key] == null ? "NONE" : String(mapping[field.key])} onValueChange={(value) => { setMapping((current) => ({ ...current, [field.key]: value === "NONE" ? null : Number(value) })); setMappingDirty(true); setNotice("Column mapping changed. Preview the rows again before confirming."); }}><SelectTrigger><SelectValue placeholder="Not mapped" /></SelectTrigger><SelectContent><SelectItem value="NONE">Not mapped</SelectItem>{preview.headers.map((header, index) => <SelectItem key={`${header}-${index}`} value={String(index)}>{header} (Column {index + 1})</SelectItem>)}</SelectContent></Select></div>)}</div>
      {mappingErrors.length > 0 && <p role="alert" className="text-sm text-destructive">{mappingErrors.map((item) => item.message).join(" ")}</p>}
      <Button size="sm" variant="outline" onClick={() => void refreshPreview()} disabled={busy || mapping.name == null}>Preview Rows</Button>
      {summary && <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2"><div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Valid</p><p className="text-lg font-semibold">{summary.validRows}</p></div><div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Duplicates</p><p className="text-lg font-semibold">{summary.duplicateRows}</p></div><div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Rejected</p><p className="text-lg font-semibold">{summary.rejectedRows}</p></div></div>
        <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Status</TableHead><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>Email</TableHead><TableHead>Reference</TableHead><TableHead>Issue</TableHead></TableRow></TableHeader><TableBody>{visibleRows.map((row) => <TableRow key={row.rowNumber}><TableCell>{row.rowNumber}</TableCell><TableCell><Badge variant={variant(row.status)}>{row.status}</Badge></TableCell><TableCell>{row.normalized?.name ?? "-"}</TableCell><TableCell>{row.normalized?.phone ?? "-"}</TableCell><TableCell>{row.normalized?.email ?? "-"}</TableCell><TableCell>{row.normalized?.externalReference ?? "-"}</TableCell><TableCell className="max-w-[240px] text-xs text-destructive">{row.errors.map((item) => item.message).join("; ")}</TableCell></TableRow>)}</TableBody></Table></div>
        {preview.rows.length > visibleRows.length && <p className="text-xs text-muted-foreground">Showing first {visibleRows.length} of {preview.rows.length} rows. All previewed rows are included in validation and import.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Only valid rows will be added. Duplicates and invalid rows are skipped.</p><Button onClick={() => void confirmImport()} disabled={busy || mappingDirty || validCount === 0}>Import {validCount} Customers</Button></div>
      </div>}
    </div>}
  </CardContent></Card>;
}
