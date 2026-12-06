import * as React from "react";
import { AlertCircle, ArrowDownToLine, Building2, CheckCircle2, CircleDot, FileSpreadsheet, FileUp, Landmark, RefreshCw, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBusinessContext } from "@/hooks/use-business-context";
import {
  useAccountantImport, useAccountantImports, useAccountantReconciliation, useConfirmAccountantImport,
  useMonthEndCloses, useUpdateMonthEndClose, useUploadAccountantFile, useReviewAccountantEvidence,
} from "../hooks/use-accountant-operations";
import type { AccountantImportSource, CloseBusiness, CloseStatus } from "../api/accountant-operations.api";
import { CloseWorkflowPanel } from "../components/CloseWorkflowPanel";
import { useCloseWorkload, useWorkspaceCloseAssignees } from "../hooks/use-close-workflow";
import type { CloseTaskStatus } from "../api/close-workflow.api";

const SOURCE_OPTIONS:Array<{value:AccountantImportSource;label:string}>=[
  {value:"BANK_STATEMENT",label:"Bank statement"},
  {value:"ETIMS_SALES",label:"eTIMS sales report"},
  {value:"ETIMS_PURCHASES",label:"eTIMS purchase report"},
];
const CLOSE_LABELS:Record<CloseStatus,string>={
  NOT_STARTED:"Not started",IN_REVIEW:"In review",READY_FOR_FILING:"Submitted for review",CHANGES_REQUESTED:"Changes requested",APPROVED:"Approved",CLOSED:"Locked",
};
const FINDING_LABELS:Record<string,string>={
  MATCHED_BY_REFERENCE:"Reference and amount agree",
  REFERENCE_AMOUNT_MISMATCH:"Reference found, amount differs",
  AMOUNT_DATE_CANDIDATE:"Possible match, needs review",
  NO_BANK_MATCH:"No bank movement found",
  CREDIT_NOTE_NO_PAYMENT_EXPECTED:"Credit note, no payment expected",
};
function formatMoney(value:string|null|undefined):string {
  if(value===null||value===undefined)return "Not available";
  const minor=BigInt(value);
  const negative=minor<0n?"-":"";
  const absolute=negative? -minor:minor;
  return negative+"KES "+(absolute/100n).toLocaleString("en-KE")+"."+(absolute%100n).toString().padStart(2,"0");
}
function formatDate(value:string|null|undefined):string {
  if(!value)return "Not set";
  return new Intl.DateTimeFormat("en-KE",{dateStyle:"medium"}).format(new Date(value+"T00:00:00"));
}
function sourceName(value:AccountantImportSource):string {
  return SOURCE_OPTIONS.find(option=>option.value===value)?.label??value;
}
function StatusBadge({status}:{status:string}) {
  const variant=status==="COMPLETED"||status==="CLOSED"||status==="APPROVED"?"success":status==="UPLOADED"||status==="IN_REVIEW"||status==="READY_FOR_FILING"||status==="CHANGES_REQUESTED"?"warning":"neutral";
  return <Badge variant={variant}>{status==="UPLOADED"?"Awaiting confirmation":status==="COMPLETED"?"Imported":CLOSE_LABELS[status as CloseStatus]??status.replaceAll("_"," ")}</Badge>;
}
function UploadPanel({businessId,onUploaded,canManage}:{businessId:string;onUploaded:(id:string)=>void;canManage:boolean}) {
  const upload=useUploadAccountantFile(businessId);
  const [sourceType,setSourceType]=React.useState<AccountantImportSource>("BANK_STATEMENT");
  const [file,setFile]=React.useState<File|null>(null);
  const [message,setMessage]=React.useState<string|null>(null);
  const [error,setError]=React.useState<string|null>(null);
  const busy=upload.isPending;
  const submit=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setMessage(null);setError(null);
    if(!file){setError("Choose a CSV or XLSX file first.");return;}
    if(file.size>10*1024*1024){setError("The file exceeds the 10 MB upload limit.");return;}
    try{
      const result=await upload.mutateAsync({file,sourceType});
      onUploaded(result.batch.id);
      setMessage(sourceName(sourceType)+" uploaded. Review the source rows before confirming.");
      setFile(null);
    }catch(cause){setError(cause instanceof Error?cause.message:"The file could not be uploaded.");}
  };
  return <Card className="overflow-hidden border-[#cfe5d7] dark:border-[#34473c]">
    <div className="h-1 bg-[#00A859]" />
    <CardHeader className="border-b border-border/70 bg-muted/20">
      <div className="flex items-center gap-2"><div className="rounded-lg bg-[#e2f5e9] p-2 text-[#08743f] dark:bg-[#244a35] dark:text-[#a6e8bd]"><FileUp className="h-4 w-4"/></div><div><CardTitle>Import source file</CardTitle><CardDescription>Upload first. Ujumu previews and validates rows before any records are added.</CardDescription></div></div>
    </CardHeader>
    <CardContent className="space-y-4 pt-5">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-1.5"><Label htmlFor="accountant-source">What are you importing?</Label>
          <select id="accountant-source" value={sourceType} onChange={event=>setSourceType(event.target.value as AccountantImportSource)} className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {SOURCE_OPTIONS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="accountant-file">CSV or Excel workbook</Label><Input id="accountant-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event=>setFile(event.target.files?.[0]??null)} className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-semibold"/></div>
        {file&&<p className="text-xs text-muted-foreground">{file.name} · {(file.size/1024).toFixed(1)} KB</p>}
        <Button type="submit" className="w-full" disabled={!canManage||busy||!file}><FileUp className="h-4 w-4"/>{busy?"Uploading and validating...":"Upload & preview"}</Button>
      </form>
      <div className="rounded-xl border border-border bg-muted/25 p-3 text-xs leading-relaxed text-muted-foreground">
        <div className="mb-1 flex items-center gap-2 font-semibold text-foreground"><ShieldCheck className="h-3.5 w-3.5 text-[#008F4C]"/>Financial records are not created yet</div>
        The uploaded file and source rows are retained. You must explicitly confirm the validated batch before it enters the business records.
      </div>
      {!canManage&&<p className="text-xs text-muted-foreground">Uploads are disabled for read-only client access.</p>}{message&&<p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{message}</p>}
      {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    </CardContent>
  </Card>;
}
function BatchList({businessId,selectedBatchId,onSelect}:{businessId:string;selectedBatchId:string;onSelect:(id:string)=>void}) {
  const query=useAccountantImports(businessId);
  if(query.isPending)return <LoadingState label="Loading import batches..."/>;
  if(query.isError)return <ErrorState title="Could not load import history" description={query.error.message} onRetry={()=>void query.refetch()}/>;
  if(!query.data?.length)return <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No bank or eTIMS files have been uploaded for this client yet.</div>;
  return <div className="space-y-2">
    {query.data.map(batch=><button key={batch.id} type="button" onClick={()=>onSelect(batch.id)} className={"w-full rounded-xl border p-3 text-left transition-colors "+(selectedBatchId===batch.id?"border-[#00A859]/60 bg-[#f0faf4] dark:bg-[#203d2d]":"border-border bg-card hover:bg-muted/40")}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 truncate text-sm font-semibold">{batch.originalFilename}</span><StatusBadge status={batch.status}/></div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground"><span>{sourceName(batch.sourceType)}</span><span>{batch.totalRows} rows</span><span>{batch.acceptedRows} accepted</span><span>{batch.rejectedRows} rejected</span><span>{formatDate(batch.periodStart)} – {formatDate(batch.periodEnd)}</span></div>
    </button>)}
  </div>;
}
function BatchPreview({businessId,batchId,onConfirmed,canManage}:{businessId:string;batchId:string;onConfirmed:()=>void;canManage:boolean}) {
  const detail=useAccountantImport(businessId,batchId);
  const confirm=useConfirmAccountantImport(businessId);
  const review=useReviewAccountantEvidence();
  const [error,setError]=React.useState<string|null>(null);
  const [reviewError,setReviewError]=React.useState<string|null>(null);
  const explainBalanceVariance=async(note:string)=>{
    if(!batch.periodStart)return;
    setReviewError(null);
    try {
      await review.mutateAsync({businessId,period:batch.periodStart.slice(0,7),reviewType:"BANK_STATEMENT",status:"EXPLAINED",batchId:batch.id,note});
    } catch(cause) {
      setReviewError(cause instanceof Error?cause.message:"The statement review could not be saved.");
    }
  };
  if(detail.isPending)return <LoadingState label="Loading source-row preview..."/>;
  if(detail.isError)return <ErrorState title="Could not load this preview" description={detail.error.message} onRetry={()=>void detail.refetch()}/>;
  if(!detail.data)return null;
  const {batch,rows}=detail.data;
  const warnings=rows.flatMap(row=>row.issues.map(issue=>({row:row.rowNumber,...issue})));
  const canConfirm=batch.status==="UPLOADED"&&batch.acceptedRows>0;
  const confirmNow=async()=>{
    setError(null);
    if(!window.confirm("Confirm this import for "+batch.originalFilename+"? Valid rows will be saved to this business. Imported financial evidence is retained and not destructively overwritten."))return;
    try{await confirm.mutateAsync(batchId);onConfirmed();}catch(cause){setError(cause instanceof Error?cause.message:"The import could not be confirmed.");}
  };
  return <Card>
    <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle>Review import</CardTitle><CardDescription>{batch.originalFilename} · {sourceName(batch.sourceType)}</CardDescription></div><StatusBadge status={batch.status}/></div></CardHeader>
    <CardContent className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[["Rows",batch.totalRows],["Valid",batch.acceptedRows],["Rejected",batch.rejectedRows]].map(([label,value])=><div key={label} className="rounded-lg bg-muted/35 p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}
      </div>
      {batch.sourceType==="BANK_STATEMENT"&&<div className="rounded-lg border border-border p-3 text-xs"><p className="font-semibold">Statement balance metadata</p><div className="mt-2 grid grid-cols-2 gap-2"><div><span className="text-muted-foreground">Opening balance</span><p className="font-semibold">{formatMoney(String(batch.sourceMetadata.opening_balance_minor??""))}</p></div><div><span className="text-muted-foreground">Closing balance</span><p className="font-semibold">{formatMoney(String(batch.sourceMetadata.closing_balance_minor??""))}</p></div></div>
        {Array.isArray(batch.sourceMetadata.balance_warnings)&&batch.sourceMetadata.balance_warnings.length>0&&<p className="mt-2 text-amber-700 dark:text-amber-300">{String(batch.sourceMetadata.balance_warnings[0])}</p>}
      </div>}
      {batch.sourceType==="BANK_STATEMENT"&&Array.isArray(batch.sourceMetadata.balance_mismatch_rows)&&batch.sourceMetadata.balance_mismatch_rows.length>0&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 p-3 text-xs dark:border-amber-800"><span className="text-amber-800 dark:text-amber-300">{batch.sourceMetadata.balance_mismatch_rows.length} running-balance variance(s) need explanation.</span>{canManage&&<Button size="sm" variant="outline" disabled={review.isPending||batch.status!=="COMPLETED"||!batch.periodStart} onClick={()=>{const note=window.prompt("Explain why this statement's running balance does not reconcile:");if(note&&note.trim().length>=4)void explainBalanceVariance(note);}}>Record explanation</Button>}{reviewError&&<p role="alert" className="w-full text-xs text-destructive">{reviewError}</p>}</div>}
      {warnings.length>0&&<div className="rounded-lg border border-amber-300/70 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20"><p className="font-semibold text-amber-800 dark:text-amber-300">{warnings.length} review note(s)</p><ul className="mt-1 max-h-28 space-y-1 overflow-y-auto text-amber-800/90 dark:text-amber-200">{warnings.slice(0,12).map((warning,index)=><li key={index}>Row {warning.row}: {warning.message}</li>)}</ul></div>}
      <div className="max-h-64 overflow-auto rounded-lg border border-border">
        {rows.length?rows.slice(0,50).map(row=><div key={row.id} className="flex items-start gap-3 border-b border-border/60 p-2.5 last:border-0"><span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">#{row.rowNumber}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{String(row.normalizedData?.narration??row.normalizedData?.invoiceNumber??Object.values(row.rawData).slice(0,3).join(" · "))}</p><p className="mt-0.5 text-[10px] text-muted-foreground">{row.issues.length?row.issues.map(issue=>issue.code).join(", "):"Validated"}</p></div><Badge variant={row.status==="VALID"?"success":"warning"}>{row.status}</Badge></div>):<p className="p-4 text-xs text-muted-foreground">No preview rows returned.</p>}
      </div>
      {batch.status==="UPLOADED"&&<Button onClick={()=>void confirmNow()} disabled={!canManage||!canConfirm||confirm.isPending} className="w-full"><CheckCircle2 className="h-4 w-4"/>{confirm.isPending?"Confirming...":"Confirm "+batch.acceptedRows+" valid rows"}</Button>}
      {batch.status==="UPLOADED"&&batch.acceptedRows===0&&<p className="text-xs text-muted-foreground">There are no valid rows to confirm. Correct the source file and upload it again.</p>}
      {batch.status==="COMPLETED"&&<p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">This batch has been imported. Original source rows remain available for audit.</p>}
      {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    </CardContent>
  </Card>;
}
function BankAndEtimsTab({businessId,canManage}:{businessId:string;canManage:boolean}) {
  const [selectedBatchId,setSelectedBatchId]=React.useState("");
  const [reviewError,setReviewError]=React.useState<string|null>(null);
  const review=useReviewAccountantEvidence();
  const saveEvidenceReview=async(input:Parameters<typeof review.mutateAsync>[0])=>{
    setReviewError(null);
    try{await review.mutateAsync(input);}
    catch(cause){setReviewError(cause instanceof Error?cause.message:"The evidence review could not be saved.");}
  };
  const [period,setPeriod]=React.useState(new Date().toISOString().slice(0,7));
  const reconciliation=useAccountantReconciliation(businessId,period);
  return <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.15fr)]">
    <div className="space-y-5">
      <UploadPanel businessId={businessId} canManage={canManage} onUploaded={setSelectedBatchId}/>
      <Card><CardHeader className="pb-3"><div className="flex items-center justify-between gap-2"><div><CardTitle>Import history</CardTitle><CardDescription>Bank statements and eTIMS reports for this client.</CardDescription></div><Button size="sm" variant="ghost" onClick={()=>void reconciliation.refetch()}><RefreshCw className="h-3.5 w-3.5"/>Refresh</Button></div></CardHeader><CardContent><BatchList businessId={businessId} selectedBatchId={selectedBatchId} onSelect={setSelectedBatchId}/></CardContent></Card>
    </div>
    <div className="space-y-5">
      {reviewError&&<p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{reviewError}</p>}
      {selectedBatchId?<BatchPreview businessId={businessId} batchId={selectedBatchId} canManage={canManage} onConfirmed={()=>{void reconciliation.refetch();}}/>:
        <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center"><FileSpreadsheet className="mb-2 h-6 w-6 text-muted-foreground"/><p className="text-sm font-medium">Select an import batch to review</p><p className="mt-1 text-xs text-muted-foreground">Inspect source rows, validation notes and confirmation status before moving records into the ledger.</p></div>}
      <Card><CardHeader className="pb-3"><div className="flex flex-wrap items-end justify-between gap-3"><div><CardTitle>Bank settlement to M-Pesa review</CardTitle><CardDescription>Check whether a bank sweep agrees with the underlying M-Pesa receipts.</CardDescription></div><div className="grid gap-1"><Label htmlFor="accountant-recon-period" className="text-[10px]">Period</Label><Input id="accountant-recon-period" type="month" value={period} onChange={event=>setPeriod(event.target.value)} className="h-8 w-40"/></div></div></CardHeader><CardContent>
        {reconciliation.isPending?<LoadingState label="Comparing bank settlements with M-Pesa receipts..."/>:reconciliation.isError?<p role="alert" className="text-xs text-destructive">{reconciliation.error.message}</p>:reconciliation.data?.mpesaSettlementFindings?.length?
          <div className="space-y-2">{reconciliation.data.mpesaSettlementFindings.map(finding=><div key={finding.bankEntryId} className="rounded-lg border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">{finding.status==="AMOUNT_DATE_CANDIDATE"?"Collection total candidate":finding.status==="MULTIPLE_CANDIDATES"?"Ambiguous collection candidates":"No matching collection total"}</span><Badge variant={finding.status==="AMOUNT_DATE_CANDIDATE"?"warning":"neutral"}>{finding.status.replaceAll("_"," ")}</Badge></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{finding.explanation}</p>{finding.receiptCodes.length>0&&<p className="mt-2 text-[11px] font-medium">Receipt codes: {finding.receiptCodes.join(", ")}</p>}
            {canManage&&<div className="mt-3 flex flex-wrap gap-2">
              {finding.status==="AMOUNT_DATE_CANDIDATE"&&<Button size="sm" disabled={review.isPending} onClick={()=>void saveEvidenceReview({businessId,period,reviewType:"MPESA_SETTLEMENT",status:"CONFIRMED",bankEntryId:finding.bankEntryId,matchedMpesaTransactionIds:finding.mpesaTransactionIds,note:"Accountant confirmed the bank settlement against receipt codes: "+finding.receiptCodes.join(", ")})}>Confirm settlement match</Button>}
              {finding.status!=="AMOUNT_DATE_CANDIDATE"&&<Button size="sm" variant="outline" disabled={review.isPending} onClick={()=>{const note=window.prompt("Explain how you reviewed this bank settlement:");if(note&&note.trim().length>=4)void saveEvidenceReview({businessId,period,reviewType:"MPESA_SETTLEMENT",status:"EXPLAINED",bankEntryId:finding.bankEntryId,note});}}>Mark reviewed</Button>}
            </div>}
          </div>)}</div>:
          <p className="text-xs text-muted-foreground">No M-Pesa bank settlements were found in this period. Settlement movements are kept separate from customer sales.</p>}
      </CardContent></Card>
      <Card><CardHeader className="pb-3"><CardTitle>Unidentified bank entries</CardTitle><CardDescription>Deposits and withdrawals that need a human explanation.</CardDescription></CardHeader><CardContent>
        {reconciliation.isPending?<LoadingState label="Checking unresolved bank entries..."/>:reconciliation.isError?<p role="alert" className="text-xs text-destructive">{reconciliation.error.message}</p>:reconciliation.data?.bankEntriesNeedingReview?.length?
          <div className="space-y-2">{reconciliation.data.bankEntriesNeedingReview.map(entry=><div key={entry.id} className="rounded-lg border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{entry.narration}</p><Badge variant="warning">Needs explanation</Badge></div><p className="mt-1 text-[11px] text-muted-foreground">{entry.transactionDate} · {entry.reference??"No reference"} · {formatMoney(entry.creditMinor!=="0"?entry.creditMinor:entry.debitMinor)}</p>
            {canManage&&<Button size="sm" variant="outline" className="mt-2" disabled={review.isPending} onClick={()=>{const note=window.prompt("Explain this bank entry (e.g. owner deposit, bank fee, transfer):");if(note&&note.trim().length>=4)void saveEvidenceReview({businessId,period,reviewType:"BANK_ENTRY",status:"EXPLAINED",bankEntryId:entry.id,note});}}>Mark explained</Button>}
          </div>)}</div>:<p className="text-xs text-muted-foreground">No unidentified bank entries remain for this period.</p>}
      </CardContent></Card>
      <Card><CardHeader className="pb-3"><CardTitle>eTIMS source validation</CardTitle><CardDescription>Rows with internal amount or data inconsistencies need an accountant note.</CardDescription></CardHeader><CardContent>
        {reconciliation.isPending?<LoadingState label="Checking eTIMS source rows..."/>:reconciliation.isError?<p role="alert" className="text-xs text-destructive">{reconciliation.error.message}</p>:reconciliation.data?.etimsRecordsNeedingReview?.length?
          <div className="space-y-2">{reconciliation.data.etimsRecordsNeedingReview.map(record=><div key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"><div><p className="text-xs font-semibold">{record.invoiceNumber??record.cuInvoiceNumber??record.id}</p><p className="mt-1 text-[11px] text-muted-foreground">{record.reportType} · {record.invoiceDate} · {formatMoney(record.totalMinor)}</p></div>{canManage&&<Button size="sm" variant="outline" disabled={review.isPending} onClick={()=>{const note=window.prompt("Explain the eTIMS row validation issue and how it was reviewed:");if(note&&note.trim().length>=4)void saveEvidenceReview({businessId,period,reviewType:"ETIMS_RECORD",status:"EXPLAINED",etimsRecordId:record.id,note});}}>Mark reviewed</Button>}</div>)}</div>:
          <p className="text-xs text-muted-foreground">No imported eTIMS source-validation issues remain for this period.</p>}
      </CardContent></Card>
      <Card><CardHeader className="pb-3"><CardTitle>eTIMS to bank review</CardTitle><CardDescription>Reference and amount checks. Suggestions are never auto-confirmed.</CardDescription></CardHeader><CardContent>
        {reconciliation.isPending?<LoadingState label="Comparing eTIMS records with bank entries..."/>:reconciliation.isError?<p role="alert" className="text-xs text-destructive">{reconciliation.error.message}</p>:reconciliation.data?.findings.length?
          <div className="space-y-2">{reconciliation.data.findings.map(finding=><div key={finding.etimsRecordId} className="rounded-lg border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">{FINDING_LABELS[finding.status]??finding.status}</span><Badge variant={finding.status==="MATCHED_BY_REFERENCE"?"success":finding.status==="NO_BANK_MATCH"?"warning":"neutral"}>{finding.status.replaceAll("_"," ")}</Badge></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{finding.explanation}</p>
            {canManage&&<div className="mt-3 flex flex-wrap gap-2">
              {(finding.status==="MATCHED_BY_REFERENCE"||finding.status==="AMOUNT_DATE_CANDIDATE")&&finding.bankEntryId&&<Button size="sm" disabled={review.isPending} onClick={()=>void saveEvidenceReview({businessId,period,reviewType:"ETIMS_BANK",status:"CONFIRMED",etimsRecordId:finding.etimsRecordId,bankEntryId:finding.bankEntryId,note:"Accountant reviewed and confirmed the eTIMS document against this bank entry."})}>Confirm bank match</Button>}
              {finding.status==="REFERENCE_AMOUNT_MISMATCH"&&<Button size="sm" variant="outline" disabled={review.isPending} onClick={()=>{const note=window.prompt("Explain the reference/amount difference:");if(note&&note.trim().length>=4)void saveEvidenceReview({businessId,period,reviewType:"ETIMS_BANK",status:"EXPLAINED",etimsRecordId:finding.etimsRecordId,bankEntryId:finding.bankEntryId,note});}}>Explain difference</Button>}
              {finding.status==="NO_BANK_MATCH"&&<Button size="sm" variant="outline" disabled={review.isPending} onClick={()=>{const note=window.prompt("Explain why this eTIMS document has no bank movement in this period:");if(note&&note.trim().length>=4)void saveEvidenceReview({businessId,period,reviewType:"ETIMS_RECORD",status:"EXPLAINED",etimsRecordId:finding.etimsRecordId,note});}}>Mark reviewed</Button>}
            </div>}
          </div>)}</div>:
          <p className="text-xs text-muted-foreground">No eTIMS records found for this period yet. Import sales and purchase reports to begin the evidence review.</p>}
      </CardContent></Card>
    </div>
  </div>;
}
function MonthEndTab({workspaceId}:{workspaceId:string}) {
  const [period,setPeriod]=React.useState(new Date().toISOString().slice(0,7));
  const [assigneeFilter,setAssigneeFilter]=React.useState("");
  const [taskStatusFilter,setTaskStatusFilter]=React.useState<"ALL"|CloseTaskStatus>("ALL");
  const query=useMonthEndCloses(workspaceId,period);
  const assigneesQuery=useWorkspaceCloseAssignees(workspaceId);
  const workload=useCloseWorkload(workspaceId,period,{
    ...(assigneeFilter?{assigneeId:assigneeFilter}:{}),
    ...(taskStatusFilter!=="ALL"?{status:taskStatusFilter}:{}),
  });
  if(!workspaceId)return <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose an active accounting practice workspace to view month-end status.</div>;
  return <div className="space-y-4">
    <Card><CardContent className="flex flex-wrap items-end justify-between gap-4 pt-5"><div><p className="text-sm font-semibold">Practice month-end</p><p className="mt-1 text-xs text-muted-foreground">One view of every client close, its assigned work and reviewer progress.</p></div><div className="grid gap-1"><Label htmlFor="close-period" className="text-[10px]">Accounting period</Label><Input id="close-period" type="month" value={period} onChange={event=>setPeriod(event.target.value)} className="h-9 w-44"/></div></CardContent></Card>
    {query.isPending?<LoadingState label="Calculating readiness across client businesses..."/>:query.isError?<ErrorState title="Could not load month-end closes" description={query.error.message} onRetry={()=>void query.refetch()}/>:!query.data?.businesses.length?
      <div className="rounded-xl border border-dashed border-border p-8 text-center"><Building2 className="mx-auto mb-2 h-6 w-6 text-muted-foreground"/><p className="text-sm font-semibold">No client businesses in this workspace</p><p className="mt-1 text-xs text-muted-foreground">Add a client business before preparing a practice-wide close.</p></div>:
      <>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Client businesses",query.data.businesses.length],["Ready for filing",query.data.readyCount],["Locked",query.data.closedCount]].map(([label,value])=><div key={label} className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}
        </div>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Practice workload matrix</CardTitle><CardDescription>Filter clients by assigned staff or task status. Counts are aggregated by the API for clients you can access.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-1"><Label className="text-[10px]">Assigned staff</Label><select aria-label="Filter by assigned staff" className="h-9 rounded-md border border-input bg-card px-3 text-xs" value={assigneeFilter} onChange={event=>setAssigneeFilter(event.target.value)}><option value="">All staff</option>{(assigneesQuery.data??[]).map(person=><option key={person.id} value={person.id}>{person.fullName}</option>)}</select></div>
              <div className="grid gap-1"><Label className="text-[10px]">Task status</Label><select aria-label="Filter by task status" className="h-9 rounded-md border border-input bg-card px-3 text-xs" value={taskStatusFilter} onChange={event=>setTaskStatusFilter(event.target.value as "ALL"|CloseTaskStatus)}><option value="ALL">All statuses</option><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="BLOCKED">Blocked</option><option value="COMPLETED">Completed</option></select></div>
            </div>
            {workload.isPending?<LoadingState label="Loading client workload..."/>:workload.isError?<p role="alert" className="text-xs text-destructive">{workload.error.message}</p>:!workload.data?.length?<p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No clients match these workload filters.</p>:
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5">Client</th><th className="px-3 py-2.5">Close status</th><th className="px-3 py-2.5 text-right">Tasks</th><th className="px-3 py-2.5 text-right">Complete</th><th className="px-3 py-2.5 text-right">Overdue</th><th className="px-3 py-2.5 text-right">Blocked</th><th className="px-3 py-2.5 text-right">Unassigned</th><th className="px-3 py-2.5">Next due</th></tr></thead>
                  <tbody>{workload.data.map(row=><tr key={row.businessId} className="border-t border-border/70"><td className="px-3 py-2.5 font-medium">{row.businessName}</td><td className="px-3 py-2.5"><StatusBadge status={row.status}/></td><td className="px-3 py-2.5 text-right tabular-nums">{row.taskCount}</td><td className="px-3 py-2.5 text-right tabular-nums">{row.completedCount}</td><td className={"px-3 py-2.5 text-right tabular-nums "+(row.overdueCount?"font-semibold text-amber-700 dark:text-amber-300":"")}>{row.overdueCount}</td><td className="px-3 py-2.5 text-right tabular-nums">{row.blockedCount}</td><td className="px-3 py-2.5 text-right tabular-nums">{row.unassignedCount}</td><td className="px-3 py-2.5">{row.nextDueDate??"Not set"}</td></tr>)}</tbody>
                </table>
              </div>}
          </CardContent>
        </Card>
        <div className="grid gap-3 lg:grid-cols-2">
          {query.data.businesses.map(business=><Card key={business.businessId} className="overflow-hidden"><CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Building2 className="h-4 w-4 text-muted-foreground"/><CardTitle>{business.businessName}</CardTitle></div><StatusBadge status={business.status}/></div><CardDescription>{business.readiness.ready?"Financial readiness checks currently pass.":"Resolve the financial blockers before submission."}</CardDescription></CardHeader><CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[["M-Pesa txns",business.counts.mpesaTransactions],["Bank files",business.counts.bankStatements],["eTIMS sales",business.counts.etimsSalesReports],["eTIMS purchases",business.counts.etimsPurchaseReports],["Open exceptions",business.counts.openExceptions],["Bank entries to review",business.counts.unmatchedBankEntries],["eTIMS review items",business.counts.etimsReviewFindings],["Balance mismatches",business.counts.bankBalanceMismatches],["Rejected source rows",business.counts.rejectedImportRows]].map(([label,value])=><div key={label} className="rounded-lg bg-muted/35 p-2"><p className="text-[10px] leading-tight text-muted-foreground">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums">{value}</p></div>)}
            </div>
            <div className="mt-3 rounded-lg border border-border p-3">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold">{business.readiness.ready?<CheckCircle2 className="h-4 w-4 text-emerald-600"/>:<AlertCircle className="h-4 w-4 text-amber-600"/>}{business.readiness.ready?"Financial readiness checks passed":business.readiness.blockers.length+" financial blocker(s) remain"}</p>
              {business.readiness.blockers.length?<ul className="space-y-1 text-[11px] text-muted-foreground">{business.readiness.blockers.map(item=><li key={item.code} className="flex gap-2"><span>•</span><span>{item.label}{item.count? " ("+item.count+")":""}</span></li>)}</ul>:<p className="text-[11px] text-emerald-700 dark:text-emerald-300">Required financial evidence and review checks currently pass.</p>}
            </div>
            <CloseWorkflowPanel businessId={business.businessId} period={period} workspaceId={workspaceId} businessTimezone={business.timezone} status={business.status} canManage={business.canManage} canReview={business.canReview} canLock={business.canLock} readiness={business.readiness}/>
          </CardContent></Card>)}
        </div>
      </>}
  </div>;
}
export function AccountantOperationsPage() {
  const {selectedBusiness,selectedBusinessId,selectedWorkspaceId,isLoading,isUnavailable,retryBusinessDirectory}=useBusinessContext();
  const canManage=selectedBusiness.accessRole!=="VIEWER";
  const [activeTab,setActiveTab]=React.useState("imports");
  if(isLoading)return <LoadingState label="Loading client businesses..."/>;
  if(isUnavailable)return <ErrorState title="Unable to load client businesses" description="The workspace and client business directory could not be retrieved." onRetry={retryBusinessDirectory}/>;
  if(!selectedBusinessId)return <BusinessRequiredState title="Add a client business first" description="Bank statements and eTIMS evidence are always attached to a specific client business. Add one before uploading records."/>;
  return <div className="space-y-6">
    <PageHeader title="Bank & eTIMS" description={"Bank reconciliation, KRA eTIMS evidence and month-end controls for "+selectedBusiness.name} badge={<Badge variant="neutral">Accountant workspace</Badge>}/>
    <section className="rounded-2xl border border-[#cfe5d7] bg-[linear-gradient(105deg,#ffffff_0%,#f2faf5_100%)] px-5 py-4 dark:border-[#34473c] dark:bg-[linear-gradient(105deg,#1a2420_0%,#202d27_100%)]">
      <div className="flex items-start gap-3"><div className="rounded-xl bg-[#e2f5e9] p-2 text-[#08743f] dark:bg-[#244a35] dark:text-[#a6e8bd]"><Landmark className="h-5 w-5"/></div><div><p className="text-sm font-semibold text-[#203b2d] dark:text-[#e0ece4]">Three checks, one client close</p><p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">Import bank movements, compare eTIMS sales and purchase evidence, then track what remains before month-end sign-off. Suggestions require accountant review and are never treated as tax filing or automatic payment confirmation.</p></div></div>
      <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#08743f] dark:text-[#a6e8bd]"><span>01 · Bank records</span><span className="text-muted-foreground">/</span><span>02 · eTIMS evidence</span><span className="text-muted-foreground">/</span><span>03 · Month-end close</span></div>
    </section>
    {!canManage&&<p className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">You have read-only access to this client. An owner, business administrator or accountant can upload files and update close status.</p>}
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-3">
        <TabsTrigger value="imports" className="gap-1.5 py-2"><Landmark className="h-3.5 w-3.5"/>Bank & eTIMS</TabsTrigger>
        <TabsTrigger value="close" className="gap-1.5 py-2"><CheckCircle2 className="h-3.5 w-3.5"/>Month-end close</TabsTrigger>
        <TabsTrigger value="guide" className="col-span-2 gap-1.5 py-2 sm:col-span-1"><CircleDot className="h-3.5 w-3.5"/>How it works</TabsTrigger>
      </TabsList>
      <TabsContent value="imports"><BankAndEtimsTab businessId={selectedBusinessId} canManage={canManage}/></TabsContent>
      <TabsContent value="close"><MonthEndTab workspaceId={selectedWorkspaceId}/></TabsContent>
      <TabsContent value="guide"><Card><CardHeader><CardTitle>Accounting workflow guide</CardTitle><CardDescription>Ujumu is a reconciliation and review workspace. It does not replace a bank's official statement or KRA's eTIMS records.</CardDescription></CardHeader><CardContent className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2"><h3 className="text-sm font-semibold">Bank statements</h3><p className="text-xs leading-relaxed text-muted-foreground">Upload a bank CSV/XLSX, check debit and credit direction, narration, references and running balance. M-Pesa settlement sweeps are treated separately so the original collection is not counted twice.</p><a href="/sample-bank-statement.csv" download className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline"><ArrowDownToLine className="h-3.5 w-3.5"/>Synthetic bank sample</a></div>
        <div className="space-y-2"><h3 className="text-sm font-semibold">eTIMS sales and purchases</h3><p className="text-xs leading-relaxed text-muted-foreground">Upload the sales and purchase reports exported from eTIMS. Ujumu compares reference, amount and date evidence. A credit note changes the tax-document picture, not the cash ledger by itself.</p><div className="flex flex-col items-start gap-1"><a href="/sample-etims-sales.csv" download className="text-xs font-semibold text-primary underline">Synthetic sales sample</a><a href="/sample-etims-purchases.csv" download className="text-xs font-semibold text-primary underline">Synthetic purchases sample</a></div></div>
        <div className="space-y-2"><h3 className="text-sm font-semibold">Month-end close</h3><p className="text-xs leading-relaxed text-muted-foreground">Readiness summarizes missing imports, outstanding exceptions and evidence requiring review across the practice. Only a period with no blockers can be marked ready or closed.</p></div>
      </CardContent></Card></TabsContent>
    </Tabs>
    <p className="text-[10px] leading-relaxed text-muted-foreground">CSV/XLSX imports only. Bank-specific layouts and KRA eTIMS export versions still require validation against real, anonymized source files. Ujumu does not issue/sign eTIMS invoices or submit tax returns.</p>
  </div>;
}
