import * as React from "react";
import { CheckCircle2, FileSpreadsheet, FileUp, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { usePaymentAccounts } from "@/features/businesses/hooks/use-payment-accounts";
import { useCancelImport, useConfirmImport, useImportBatches, useImportDetails, useUploadStatement, useValidateImport, useResolvePotentialDuplicate } from "../hooks/use-import-batches";
import { ImportColumnMappingEditor } from "../components/ImportColumnMappingEditor";
import type { ImportColumnMapping } from "@ujumu/shared";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function formatMinorAmount(value: string): string {
  const minor = BigInt(value);
  return `${(minor / 100n).toLocaleString("en-KE")}.${(minor % 100n).toString().padStart(2, "0")}`;
}
function statusLabel(status: string): string {
  switch (status) {
    case "UPLOADED": return "Uploaded · mapping next";
    case "VALIDATING": return "Validating";
    case "READY_FOR_CONFIRMATION": return "Ready for confirmation";
    case "PROCESSING": return "Processing";
    case "COMPLETED": return "Completed";
    case "COMPLETED_WITH_ERRORS": return "Completed with errors";
    case "CANCELLED": return "Cancelled";
    default: return "Failed";
  }
}

export function ImportsPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const accountsQuery = usePaymentAccounts(selectedBusinessId);
  const batchesQuery = useImportBatches(selectedBusinessId);
  const uploadMutation = useUploadStatement(selectedBusinessId);
  const cancelMutation = useCancelImport(selectedBusinessId);
  const validateMutation = useValidateImport(selectedBusinessId);
  const confirmMutation = useConfirmImport(selectedBusinessId);
  const resolveMutation = useResolvePotentialDuplicate(selectedBusinessId);
  const [paymentAccountId, setPaymentAccountId] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [selectedBatchId, setSelectedBatchId] = React.useState("");
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const detailsQuery = useImportDetails(selectedBusinessId, selectedBatchId);
  const activeAccounts = (accountsQuery.data ?? []).filter((account) => account.isActive);
  const canManageImports = selectedBusiness.accessRole !== "VIEWER";

  React.useEffect(() => {
    if (!paymentAccountId && activeAccounts.length === 1) setPaymentAccountId(activeAccounts[0]!.id);
    if (paymentAccountId && !activeAccounts.some((account) => account.id === paymentAccountId)) setPaymentAccountId("");
  }, [activeAccounts, paymentAccountId]);

  const upload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUploadError(null); setNotice(null);
    if (!paymentAccountId) { setUploadError("Select the M-Pesa account this statement belongs to."); return; }
    if (!file) { setUploadError("Choose a CSV or XLSX statement file."); return; }
    if (file.size > 10 * 1024 * 1024) { setUploadError("The file exceeds the 10 MB upload limit."); return; }
    try {
      const result = await uploadMutation.mutateAsync({ file, paymentAccountId });
      setSelectedBatchId(result.batch.id);
      setNotice(`${result.batch.originalFilename} uploaded. ${result.batch.totalRows ?? 0} source rows were preserved for review.`);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "The statement could not be uploaded.");
    }
  };

  const confirmBatch = async (batchId: string, acceptedRows: number, possibleDuplicateRows: number) => {
    if (possibleDuplicateRows > 0) { setUploadError("Resolve every possible duplicate before confirming this import."); return; }
    if (!window.confirm(`Import ${acceptedRows.toLocaleString()} validated M-Pesa transactions into ${selectedBusiness.name}? This creates financial records and cannot be undone from this screen.`)) return;
    setUploadError(null); setNotice(null);
    try {
      const result = await confirmMutation.mutateAsync(batchId);
      setNotice(`${result.batch.acceptedRows} transactions imported. ${result.batch.duplicateRows} duplicates and ${result.batch.rejectedRows} rejected rows were left out.`);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "The import could not be confirmed.");
    }
  };

  const resolvePossibleDuplicate = async (rowId: string, decision: "IMPORT" | "SKIP") => {
    setUploadError(null); setNotice(null);
    try {
      await resolveMutation.mutateAsync({ batchId: selectedBatchId, rowId, decision });
      setNotice(decision === "IMPORT" ? "Possible duplicate approved for import." : "Possible duplicate excluded from import.");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "The possible duplicate could not be resolved.");
    }
  };

  const validateBatch = async (mapping: ImportColumnMapping) => {
    await validateMutation.mutateAsync({ batchId: selectedBatchId, mapping });
  };

  const cancel = async (batchId: string) => {
    setUploadError(null); setNotice(null);
    try {
      await cancelMutation.mutateAsync(batchId);
      if (selectedBatchId === batchId) setSelectedBatchId("");
      setNotice("Import cancelled. The original uploaded file and source rows have been retained.");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "The import could not be cancelled.");
    }
  };

  if (isBusinessLoading) return <LoadingState label="Loading client businesses..." />;
  if (isUnavailable) return <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved." onRetry={retryBusinessDirectory} />;
  if (!selectedBusinessId) return <BusinessRequiredState title="Add a client business before importing statements" description="Statement uploads and import history belong to a specific client business and its Till, Paybill or Pochi account. Add a client business first, then configure its payment account." />;

  return <div className="space-y-6">
    <PageHeader title="M-Pesa Statement Imports" description={`Upload and inspect statement files for ${selectedBusiness.name}`} badge={<Badge variant="success">Live import API</Badge>} />
    <section aria-label="Import workflow" className="relative overflow-hidden rounded-2xl border border-[#cfe5d7] bg-[linear-gradient(105deg,#ffffff_0%,#f2faf5_100%)] dark:border-[#34473c] dark:bg-[linear-gradient(105deg,#1a2420_0%,#202d27_100%)] px-5 py-4 shadow-[0_3px_12px_rgba(23,40,32,0.035)]">
      <div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.15em] text-[#08743f] dark:text-[#75d99d]"><span className="h-1.5 w-1.5 rounded-full bg-[#00A859]" />A controlled three-step process</div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[{n:"01",title:"Upload statement",detail:"Choose the source file and M-Pesa account."},{n:"02",title:"Review & validate",detail:"Check columns, rejected rows and possible duplicates."},{n:"03",title:"Confirm import",detail:"Only approved rows become ledger transactions."}].map((step,index)=><div key={step.n} className="flex items-start gap-3">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${index===0?"bg-[#00A859] text-white":"border border-[#cfe5d7] bg-card text-accent-foreground dark:border-[#456b53]"}`}>{step.n}</span>
          <div className="min-w-0"><p className="text-[13px] font-semibold text-[#203b2d] dark:text-[#e0ece4]">{step.title}</p><p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{step.detail}</p></div>
        </div>)}
      </div>
      <div className="mt-4 flex items-start gap-2 border-t border-[#dcece1] pt-3 text-[11px] leading-relaxed text-[#52695b] dark:border-[#34473c] dark:text-[#b0c0b5]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#008F4C]"/><span><strong className="font-semibold text-[#24553a] dark:text-[#a6e8bd]">Your source stays protected.</strong> Uploading and previewing never creates financial records. Transactions are created only after you explicitly confirm the validated import.</span></div>
    </section>
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="overflow-hidden border-[#cfe5d7] dark:border-[#34473c] shadow-[0_4px_16px_rgba(23,40,32,0.045)] lg:col-span-1">
        <div className="h-1 bg-[#00A859]" aria-hidden="true" />
        <CardHeader className="border-b border-[#e1eee5] bg-[#f8fcf9] dark:border-[#34473c] dark:bg-[#202d27]"><div className="mb-1 flex h-9 w-9 items-center justify-center rounded-xl bg-[#e2f5e9] text-[#08743f] dark:bg-[#244a35] dark:text-[#a6e8bd]"><FileUp className="h-[18px] w-[18px]"/></div><CardTitle>Upload a Statement</CardTitle><CardDescription>CSV or XLSX, one worksheet per workbook, up to 10 MB. <a className="font-semibold text-[#008F4C] dark:text-[#75d99d] underline underline-offset-4" href="/sample-mpesa-statement.csv" download>Download a synthetic sample M-Pesa CSV</a>.</CardDescription></CardHeader>
        <CardContent>
          {!canManageImports ? <p className="text-sm text-muted-foreground">You have read-only access to this client. An owner, business administrator or accountant can upload and process statements.</p> : <form onSubmit={upload} className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="import-payment-account">M-Pesa Payment Account</Label>
              <Select
                value={paymentAccountId}
                onValueChange={setPaymentAccountId}
                disabled={accountsQuery.isPending || accountsQuery.isError || activeAccounts.length === 0}
              >
                <SelectTrigger id="import-payment-account">
                  <SelectValue
                    placeholder={
                      accountsQuery.isPending
                        ? "Loading payment accounts..."
                        : accountsQuery.isError
                          ? "Payment accounts unavailable"
                          : activeAccounts.length === 0
                            ? "No active M-Pesa accounts"
                            : "Choose Paybill / Till / Pochi"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.label} · {account.type}
                    </SelectItem>
                  ))}
                  {activeAccounts.length === 0 && (
                    <SelectItem value="__no-accounts" disabled>
                      {accountsQuery.isPending
                        ? "Loading payment accounts..."
                        : accountsQuery.isError
                          ? "Could not load accounts. Retry below."
                          : "Add a Till, Paybill or Pochi account first."}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
              {accountsQuery.isError && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive" role="alert">
                  <span>{accountsQuery.error instanceof Error ? accountsQuery.error.message : "Unable to load payment accounts."}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => void accountsQuery.refetch()} disabled={accountsQuery.isFetching}>
                    {accountsQuery.isFetching ? "Retrying..." : "Retry"}
                  </Button>
                </div>
              )}
              {!accountsQuery.isPending && !accountsQuery.isError && activeAccounts.length === 0 && (
                <p className="text-xs text-muted-foreground">Add an active payment account to this business before importing a statement.</p>
              )}
            </div>
            <div className="space-y-1.5"><Label htmlFor="statement-file">Statement File</Label>
              <Input ref={fileInput} id="statement-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="h-auto cursor-pointer border-dashed border-[#b8d9c4] bg-[#f6fbf7] dark:border-[#456b53] dark:bg-[#202d27] p-3 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#dff3e7] dark:file:bg-[#244a35] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#08743f] dark:file:text-[#a6e8bd] hover:file:bg-[#d1eddd] dark:hover:file:bg-[#315b42]" />
              <p className="text-xs text-muted-foreground">The original file is stored privately. PDFs, macros and multi-sheet workbooks are not accepted.</p>
            </div>
            {file && <div className="flex items-start gap-2 rounded-xl border border-[#b9e5ca] bg-[#f0faf4] dark:border-[#315b42] dark:bg-[#203d2d] p-3 text-sm"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#008F4C]"/><div className="min-w-0"><div className="truncate font-semibold text-[#24553a] dark:text-[#a6e8bd]">{file.name}</div><div className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB · {file.name.toLowerCase().endsWith(".xlsx") ? "Excel workbook" : "CSV statement"}</div></div></div>}
            <Button type="submit" className="w-full" disabled={uploadMutation.isPending || accountsQuery.isPending || accountsQuery.isError || activeAccounts.length === 0}><FileUp className="h-4 w-4" />{uploadMutation.isPending ? "Uploading and parsing..." : "Upload & Preview"}</Button>
            {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}
            {notice && <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground">{notice}</p>}
          </form>}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader className="border-b border-border/70 pb-4"><div className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" /><div><CardTitle>Import History</CardTitle><CardDescription>Uploads are isolated to the selected client business and payment account.</CardDescription></div><div className="ml-auto"><Button size="sm" variant="ghost" onClick={() => void batchesQuery.refetch()} disabled={batchesQuery.isFetching}><RefreshCw className="h-3.5 w-3.5" />Refresh</Button></div></div></CardHeader>
        <CardContent className="p-0">
          {batchesQuery.isPending ? <div className="p-6"><LoadingState label="Loading import history..." /></div>
            : batchesQuery.isError ? <div className="p-6 space-y-3"><p role="alert" className="text-sm text-destructive">{batchesQuery.error.message}</p><Button variant="outline" size="sm" onClick={() => void batchesQuery.refetch()}>Retry</Button></div>
            : !batchesQuery.data?.length ? <div className="p-6"><EmptyState title="No statement imports yet" description="Upload the first M-Pesa statement for this business. The original rows will be preserved before any mapping or financial records are created." /></div>
            : <Table><TableHeader><TableRow><TableHead>File & Date</TableHead><TableHead>Rows</TableHead><TableHead>Possible</TableHead><TableHead>Duplicates</TableHead><TableHead>State</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>
              {batchesQuery.data.map((batch) => <TableRow key={batch.id} data-state={selectedBatchId === batch.id ? "selected" : undefined}>
                <TableCell><button type="button" className="text-left" onClick={() => setSelectedBatchId(batch.id)}><span className="block max-w-[220px] truncate text-xs font-medium text-foreground">{batch.originalFilename}</span><span className="text-[11px] text-muted-foreground">{formatDate(batch.createdAt)}</span></button></TableCell>
                <TableCell className="font-financial text-xs">{batch.totalRows ?? 0}</TableCell>
                <TableCell className="font-financial text-xs">{batch.possibleDuplicateRows}</TableCell>
                <TableCell className="font-financial text-xs">{batch.duplicateRows}</TableCell>
                <TableCell><Badge variant={batch.status === "COMPLETED" ? "success" : batch.status === "FAILED" ? "danger" : "warning"}>{statusLabel(batch.status)}</Badge></TableCell>
                <TableCell className="text-right"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setSelectedBatchId(batch.id)}>Preview</Button>{canManageImports && (batch.status === "UPLOADED" || batch.status === "READY_FOR_CONFIRMATION") && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void cancel(batch.id)} disabled={cancelMutation.isPending}><XCircle className="h-3.5 w-3.5" />Cancel</Button>}</div></TableCell>
              </TableRow>)}
            </TableBody></Table>}
        </CardContent>
      </Card>
    </div>

    {selectedBatchId && <div className="space-y-4">
      {detailsQuery.isPending ? <LoadingState label="Loading source preview..." />
        : detailsQuery.isError ? <p role="alert" className="text-sm text-destructive">{detailsQuery.error.message}</p>
        : detailsQuery.data ? <>
          <Card><CardHeader><CardTitle>Source Preview</CardTitle><CardDescription>Original values from the selected upload. These are preserved separately from normalized transaction data.</CardDescription></CardHeader><CardContent className="space-y-3"><div className="flex flex-wrap items-center gap-2"><Badge variant="neutral">{detailsQuery.data.batch.originalFilename}</Badge><Badge variant="neutral">{detailsQuery.data.batch.totalRows ?? 0} source rows</Badge>{detailsQuery.data.batch.worksheetName && <Badge variant="neutral">Sheet: {detailsQuery.data.batch.worksheetName}</Badge>}</div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Valid</p><p className="font-financial text-lg font-semibold">{detailsQuery.data.batch.acceptedRows}</p></div><div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Possible</p><p className="font-financial text-lg font-semibold">{detailsQuery.data.batch.possibleDuplicateRows}</p></div><div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Duplicates</p><p className="font-financial text-lg font-semibold">{detailsQuery.data.batch.duplicateRows}</p></div><div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Rejected</p><p className="font-financial text-lg font-semibold">{detailsQuery.data.batch.rejectedRows}</p></div></div><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>#</TableHead><TableHead>Row State</TableHead>{detailsQuery.data.batch.sourceHeaders.map((header, index) => <TableHead key={`${header}-${index}`}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{detailsQuery.data.previewRows.map((row) => <TableRow key={row.rowNumber}><TableCell className="font-financial text-xs text-muted-foreground">{row.rowNumber}</TableCell><TableCell><Badge variant={row.status === "VALID" ? "success" : (row.status === "DUPLICATE" || row.status === "POSSIBLE_DUPLICATE") ? "warning" : row.status === "REJECTED" ? "danger" : "neutral"}>{row.status}</Badge>{row.errors?.map((issue) => <div key={issue.code} className="mt-1 max-w-[220px] space-y-1"><p className="text-[10px] text-destructive">{issue.message}</p>{issue.candidateTransactions?.map((candidate) => <p key={candidate.transactionId} className="rounded bg-muted/60 p-1 text-[10px] text-muted-foreground">Existing: {candidate.receiptCode ?? `#${candidate.transactionId.slice(0, 8)}`} · {candidate.transactionAt ? formatDate(candidate.transactionAt) : "Time unavailable"} · KES {formatMinorAmount(candidate.amountMinor)}</p>)}{issue.candidateRowNumbers?.map((candidateRow) => <p key={candidateRow} className="text-[10px] text-muted-foreground">Similar row in this file: #{candidateRow}</p>)}</div>)}{canManageImports && row.status === "POSSIBLE_DUPLICATE" && row.id && <div className="mt-2 flex flex-col gap-1"><Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => void resolvePossibleDuplicate(row.id!, "IMPORT")} disabled={resolveMutation.isPending}>Import anyway</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-[10px] text-destructive" onClick={() => void resolvePossibleDuplicate(row.id!, "SKIP")} disabled={resolveMutation.isPending}>Skip row</Button></div>}</TableCell>{detailsQuery.data!.batch.sourceHeaders.map((_header, index) => <TableCell key={index} className="max-w-[220px] truncate text-xs">{row.values[index] === null || row.values[index] === undefined ? "" : String(row.values[index])}</TableCell>)}</TableRow>)}</TableBody></Table></div><p className="text-xs text-muted-foreground">Showing up to 20 source rows. Validation does not create financial transactions.</p></CardContent></Card>
          {canManageImports && (detailsQuery.data.batch.status === "UPLOADED" || detailsQuery.data.batch.status === "READY_FOR_CONFIRMATION") && <ImportColumnMappingEditor batchId={selectedBatchId} headers={detailsQuery.data.batch.sourceHeaders} initialMapping={detailsQuery.data.batch.columnMapping} pending={validateMutation.isPending} onValidate={validateBatch} />}
          {canManageImports && detailsQuery.data.batch.status === "READY_FOR_CONFIRMATION" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3"><p className="text-sm text-muted-foreground">Review the counts above. Only valid, non-duplicate rows will become financial transactions.</p><Button onClick={() => void confirmBatch(selectedBatchId, detailsQuery.data!.batch.acceptedRows, detailsQuery.data!.batch.possibleDuplicateRows)} disabled={confirmMutation.isPending || detailsQuery.data.batch.acceptedRows === 0 || detailsQuery.data.batch.possibleDuplicateRows > 0}>{confirmMutation.isPending ? "Importing..." : `${detailsQuery.data.batch.possibleDuplicateRows > 0 ? `Resolve ${detailsQuery.data.batch.possibleDuplicateRows} possible duplicate${detailsQuery.data.batch.possibleDuplicateRows === 1 ? "" : "s"} first` : `Confirm & Import ${detailsQuery.data.batch.acceptedRows.toLocaleString()} transaction${detailsQuery.data.batch.acceptedRows === 1 ? "" : "s"}`}`}</Button></div>}
        </> : null}
    </div>}
  </div>;
}
