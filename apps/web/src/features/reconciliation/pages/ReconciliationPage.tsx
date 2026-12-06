import * as React from "react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { ChevronLeft, ChevronRight, GitCompareArrows, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useCreateReconciliationRun, useAcceptReconciliationProposal, useBulkAcceptProposals, useReconciliationRun, useReconciliationRuns, useRejectReconciliationProposal } from "../hooks/use-reconciliation-runs";
import { ReconciliationSettingsPanel } from "../components/ReconciliationSettingsPanel";
import { ReconciliationSchedulesPanel } from "../components/ReconciliationSchedulesPanel";

const MATCHING_RULES = [
  { step:"Rule 1",name:"Exact M-Pesa Receipt Code",policy:"A unique receipt code can identify one eligible invoice.",confidence:"High evidence" },
  { step:"Rule 2",name:"Exact Payment / Account Reference",policy:"A unique invoice or account reference is scoped to the active business.",confidence:"High evidence" },
  { step:"Rule 3",name:"Combined Evidence",policy:"Amount, payer phone and timing create suggestions, never silent allocations.",confidence:"Review required" },
  { step:"Rule 4",name:"Accountant Review",policy:"Ambiguous, unmatched and overpayment cases remain visible for a human decision.",confidence:"Human decision" },
] as const;
function reasons(explanation:Record<string,unknown>):string[]{const value=explanation.reasons;return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}
function resultReason(reason:string):string{return reason==="The invoice retains an outstanding balance after automatically accepted match proposals."?"The invoice retains an outstanding balance because no suggested payment has been approved and allocated.":reason;}
function pendingProposal(status:string){return status==="SUGGESTED"||status==="AUTOMATICALLY_ACCEPTED";}
function bulkEligible(proposal:{status:string;matchRule:string;confidence:string;explanation:Record<string,unknown>}):boolean{
  if(!pendingProposal(proposal.status))return false;
  if(proposal.matchRule!=="EXACT_RECEIPT_CODE"&&proposal.matchRule!=="EXACT_REFERENCE")return false;
  if(proposal.confidence!=="HIGH")return false;
  const evidence=(proposal.explanation?.evidence??{}) as Record<string,unknown>;
  return evidence.overpayment!==true;
}

export function ReconciliationPage(){
  const {selectedBusiness,selectedBusinessId,isLoading:isBusinessLoading,isUnavailable,retryBusinessDirectory}=useBusinessContext();
  const [historyPage,setHistoryPage]=React.useState(1);
  const [historyStartDate,setHistoryStartDate]=React.useState("");
  const [historyEndDate,setHistoryEndDate]=React.useState("");
  const [historyStartDraft,setHistoryStartDraft]=React.useState("");
  const [historyEndDraft,setHistoryEndDraft]=React.useState("");
  const [historyDateError,setHistoryDateError]=React.useState("");
  const runsQuery=useReconciliationRuns(selectedBusinessId,{page:historyPage,pageSize:10,...(historyStartDate?{startDate:historyStartDate}:{}),...(historyEndDate?{endDate:historyEndDate}:{})});
  const runRows=runsQuery.data?.runs??[];
  const totalRuns=runsQuery.data?.total??0;
  const totalRunPages=Math.max(1,Math.ceil(totalRuns/10));
  const createRun=useCreateReconciliationRun(selectedBusinessId);
  const [selectedRunId,setSelectedRunId]=React.useState("");
  const [activeTab,setActiveTab]=React.useState("details");
  const [startDate,setStartDate]=React.useState("");
  const [endDate,setEndDate]=React.useState("");
  const [dateError,setDateError]=React.useState("");
  const [runKey,setRunKey]=React.useState(()=>crypto.randomUUID());
  const runInFlight=React.useRef(false);
  const runCooldownUntil=React.useRef(0);
  const [runCooldownActive,setRunCooldownActive]=React.useState(false);
  const [rejectionReasons,setRejectionReasons]=React.useState<Record<string,string>>({});
  const [acceptKeys,setAcceptKeys]=React.useState<Record<string,string>>({});
  const detailQuery=useReconciliationRun(selectedBusinessId,selectedRunId);
  const acceptProposal=useAcceptReconciliationProposal(selectedBusinessId,selectedRunId);
  const rejectProposal=useRejectReconciliationProposal(selectedBusinessId,selectedRunId);
  const bulkAccept=useBulkAcceptProposals(selectedBusinessId,selectedRunId);
  const [selectedProposalIds,setSelectedProposalIds]=React.useState<string[]>([]);
  const [bulkConfirming,setBulkConfirming]=React.useState(false);
  const [bulkKey,setBulkKey]=React.useState(()=>crypto.randomUUID());
  const [bulkSummary,setBulkSummary]=React.useState("");
  const canManageBusiness=selectedBusiness.accessRole!=="VIEWER";

  React.useEffect(()=>{
    if(!selectedRunId&&runRows.length)setSelectedRunId(runRows[0]!.id);
    if(selectedRunId&&runRows.length&&!runRows.some(run=>run.id===selectedRunId)&&historyPage===1)setSelectedRunId(runRows[0]?.id??"");
  },[runRows,selectedRunId,historyPage]);

  function startReconciliation(){
    if(runInFlight.current||createRun.isPending||Date.now()<runCooldownUntil.current)return;
    setDateError("");
    if(Boolean(startDate)!==Boolean(endDate)){setDateError("Choose both a start and end date, or leave both blank for all available records.");return;}
    if(startDate&&endDate&&startDate>endDate){setDateError("The start date must be on or before the end date.");return;}
    runInFlight.current=true;
    runCooldownUntil.current=Date.now()+5000;
    setRunCooldownActive(true);
    createRun.mutate({period:startDate&&endDate?{startDate,endDate}:undefined,idempotencyKey:runKey},{
      onSuccess:(result)=>{setSelectedRunId(result.run.id);setActiveTab("details");setHistoryPage(1);setHistoryStartDate("");setHistoryEndDate("");setHistoryStartDraft("");setHistoryEndDraft("");setRunKey(crypto.randomUUID());runInFlight.current=false;window.setTimeout(()=>setRunCooldownActive(false),Math.max(0,runCooldownUntil.current-Date.now()));},
      onError:()=>{runInFlight.current=false;runCooldownUntil.current=0;setRunCooldownActive(false);},
    });
  }
  function accept(proposalId:string){
    const key=acceptKeys[proposalId]??crypto.randomUUID();
    setAcceptKeys(current=>({...current,[proposalId]:key}));
    acceptProposal.mutate({proposalId,idempotencyKey:key},{onSuccess:()=>setAcceptKeys(current=>{const next={...current};delete next[proposalId];return next;})});
  }
  function reject(proposalId:string){
    const reason=rejectionReasons[proposalId]?.trim()??"";
    if(reason.length<3)return;
    rejectProposal.mutate({proposalId,reason},{onSuccess:()=>setRejectionReasons(current=>({...current,[proposalId]:""}))});
  }
  function toggleProposalSelection(proposalId:string,checked:boolean){
    setBulkSummary("");setBulkConfirming(false);
    setSelectedProposalIds(current=>checked?[...new Set([...current,proposalId])]:current.filter(id=>id!==proposalId));
  }
  function confirmBulkAccept(){
    if(!selectedProposalIds.length)return;
    bulkAccept.mutate({proposalIds:selectedProposalIds,idempotencyKey:bulkKey},{
      onSuccess:(result)=>{
        const summary=result.result;
        setBulkSummary(`${summary.succeeded} accepted, ${summary.failed} not accepted${summary.replayed?" (replayed — no duplicate allocations)":""}.`);
        setSelectedProposalIds([]);
        setBulkConfirming(false);
        setBulkKey(crypto.randomUUID());
      },
    });
  }

  return <div className="space-y-6">
    <PageHeader title="Reconciliation Workspace" description={`Run explainable payment-to-invoice matching for ${selectedBusiness.name}`} badge={<Badge variant="neutral">Live Matching</Badge>} actions={<Button size="sm" onClick={startReconciliation} disabled={!selectedBusinessId||createRun.isPending||runCooldownActive}><GitCompareArrows className="h-4 w-4"/>{createRun.isPending?"Running...":runCooldownActive?"Please wait...":"Run Reconciliation"}</Button>}/>
    <Card className="overflow-hidden border-[#cfe5d7] dark:border-[#34473c] shadow-[0_4px_16px_rgba(23,40,32,0.045)]">
      <div className="h-1 bg-[#00A859]" aria-hidden="true" />
      <CardHeader className="bg-[#f8fcf9] dark:bg-[#202d27] pb-3"><div className="mb-1 flex h-9 w-9 items-center justify-center rounded-xl bg-[#e2f5e9] text-accent-foreground dark:bg-[#244a35]"><GitCompareArrows className="h-[18px] w-[18px]"/></div><CardTitle>Run a reconciliation</CardTitle><CardDescription>Leave the dates blank to include all eligible unallocated payments and outstanding invoices, or choose an inclusive date window.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="grid flex-1 gap-1.5 text-xs font-medium">Start date<Input type="date" value={startDate} onChange={event=>setStartDate(event.target.value)}/></label>
        <label className="grid flex-1 gap-1.5 text-xs font-medium">End date<Input type="date" value={endDate} onChange={event=>setEndDate(event.target.value)}/></label>
        <Button onClick={startReconciliation} disabled={!selectedBusinessId||createRun.isPending||runCooldownActive}><GitCompareArrows className="h-4 w-4"/>{createRun.isPending?"Running...":runCooldownActive?"Please wait...":"Run"}</Button>
      </CardContent>
      {dateError?<p className="px-6 pb-4 text-sm text-destructive" role="alert">{dateError}</p>:null}
      {createRun.isError?<p className="px-6 pb-4 text-sm text-destructive" role="alert">{createRun.error.message}. Your request key is retained, so retrying will not create a duplicate run.</p>:null}
    </Card>

    <Card className="border-[#d7e8dd] dark:border-[#34473c]">
      <CardHeader className="border-b border-[#e1eee5] bg-[#f8fcf9] dark:border-[#34473c] dark:bg-[#202d27] pb-4"><CardTitle>Matching policy</CardTitle><CardDescription>Evidence is deterministic. The server decides candidates; the accountant decides whether a suggestion becomes an allocation.</CardDescription></CardHeader>
      <CardContent className="grid gap-3 pt-4 md:grid-cols-2">
        {MATCHING_RULES.map(rule=><div key={rule.step} className="rounded-xl border border-border/80 bg-card p-4 shadow-[0_1px_4px_rgba(23,40,32,0.025)] space-y-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-accent-foreground">{rule.step}: {rule.name}</span><Badge variant="neutral">{rule.confidence}</Badge></div><p className="text-xs leading-relaxed text-muted-foreground">{rule.policy}</p></div>)}
      </CardContent>
    </Card>

    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-1">
      <div className="flex flex-col gap-2 border-b border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-sm font-semibold">Reconciliation records</h2><p className="text-xs text-muted-foreground">View one part of a run at a time. The page scrolls normally.</p></div>
        <TabsList className="w-full justify-start sm:w-auto">
          <TabsTrigger value="details" className="flex-1 sm:flex-none">Run details</TabsTrigger>
          <TabsTrigger value="results" className="flex-1 sm:flex-none">Results</TabsTrigger>
          <TabsTrigger value="history" className="flex-1 sm:flex-none">Run history</TabsTrigger>
          <TabsTrigger value="settings" className="flex-1 sm:flex-none">Settings &amp; schedules</TabsTrigger>
        </TabsList>
      </div>
    <TabsContent value="details">
    {selectedRunId?<Card>
      <CardHeader className="border-b border-border/70 pb-4"><CardTitle>Run details</CardTitle><CardDescription>Review match proposals and persisted result explanations. Accepting a proposal creates a real allocation.</CardDescription></CardHeader>
      <CardContent className="space-y-6 pt-4">
        {detailQuery.isPending?<LoadingState label="Loading run details..."/>:detailQuery.isError?<ErrorState onRetry={()=>void detailQuery.refetch()}/>:detailQuery.data?<>
          <div className="grid gap-3 sm:grid-cols-4"><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Transactions</p><p className="font-mono text-lg">{detailQuery.data.run.transactionCount}</p></div><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Invoices</p><p className="font-mono text-lg">{detailQuery.data.run.invoiceCount}</p></div><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Matched</p><p className="font-mono text-lg">{detailQuery.data.run.matchedCount}</p></div><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Suggested</p><p className="font-mono text-lg">{detailQuery.data.run.suggestedCount}</p></div></div>
          <section className="space-y-3"><div><h3 className="text-sm font-semibold">Match proposals</h3><p className="text-xs text-muted-foreground">Suggested allocations require an explicit decision. Only high-confidence exact-reference proposals without an overpayment can be selected for bulk acceptance; every other proposal must be reviewed individually.</p></div>
            {selectedProposalIds.length>0?<div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 p-3" role="region" aria-label="Bulk acceptance">
              <span className="text-sm font-medium">{selectedProposalIds.length} selected</span>
              {!bulkConfirming?<Button size="sm" onClick={()=>setBulkConfirming(true)} disabled={bulkAccept.isPending}>Accept selected...</Button>:<span className="flex flex-wrap items-center gap-2 text-sm"><span>Accept {selectedProposalIds.length} exact-reference allocation{selectedProposalIds.length===1?"":"s"} at their proposed amounts?</span><Button size="sm" onClick={confirmBulkAccept} disabled={bulkAccept.isPending}>{bulkAccept.isPending?"Accepting...":"Confirm and allocate"}</Button><Button size="sm" variant="ghost" onClick={()=>setBulkConfirming(false)}>Cancel</Button></span>}
              <Button size="sm" variant="ghost" onClick={()=>{setSelectedProposalIds([]);setBulkConfirming(false);}}>Clear selection</Button>
            </div>:null}
            {bulkSummary?<p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{bulkSummary}</p>:null}
            {bulkAccept.isError?<p role="alert" className="text-sm text-destructive">{bulkAccept.error.message}</p>:null}
            {detailQuery.data.proposals.length===0?<EmptyState title="No match proposals" description="This run did not identify any eligible payment-to-invoice candidates."/>:<div className="space-y-3">{detailQuery.data.proposals.map(proposal=><div key={proposal.id} className="rounded-lg border border-border p-4 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2">{bulkEligible(proposal)?<label className="flex items-center gap-1.5 text-xs font-medium"><input type="checkbox" aria-label={`Select proposal ${proposal.id} for bulk acceptance`} checked={selectedProposalIds.includes(proposal.id)} onChange={(event)=>toggleProposalSelection(proposal.id,event.target.checked)} className="h-4 w-4 accent-primary"/>Bulk accept</label>:null}<Badge variant="neutral">{proposal.status.replaceAll("_"," ")}</Badge><Badge variant="neutral">{proposal.confidence}</Badge><span className="text-xs text-muted-foreground">{proposal.matchRule.replaceAll("_"," ")}</span></div><span className="font-mono text-sm font-semibold">{formatMoneyMinorUnits(proposal.proposedAmountMinor)}</span></div><div className="grid gap-3 rounded-md bg-muted/30 p-3 text-xs sm:grid-cols-2">
                <div className="space-y-1.5"><p className="font-semibold text-foreground">Payment received</p><p><span className="text-muted-foreground">M-Pesa receipt:</span> <span className="font-mono font-semibold">{proposal.transaction?.receiptCode??"Receipt unavailable"}</span></p><p><span className="text-muted-foreground">Payer:</span> {proposal.transaction?.payerName??"Name not provided"}</p><p><span className="text-muted-foreground">Payment reference:</span> <span className="font-mono">{proposal.transaction?.accountReference??"Not provided"}</span></p><p><span className="text-muted-foreground">Paid on:</span> {proposal.transaction?.transactionAt?new Date(proposal.transaction.transactionAt).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"}):proposal.transaction?.transactionDate??"Date unavailable"}</p></div>
                <div className="space-y-1.5"><p className="font-semibold text-foreground">Invoice to allocate against</p><p className="text-sm font-semibold">{proposal.invoice?.invoiceNumber??"Invoice details unavailable"}</p><p><span className="text-muted-foreground">Customer:</span> {proposal.invoice?.customerName??"Customer not linked"}</p><p><span className="text-muted-foreground">Invoice reference:</span> <span className="font-mono">{proposal.invoice?.paymentReference??"Not provided"}</span></p><p><span className="text-muted-foreground">Invoice total:</span> {proposal.invoice?.amountDueMinor?formatMoneyMinorUnits(proposal.invoice.amountDueMinor):"Unavailable"}</p><p><span className="text-muted-foreground">Outstanding before allocation:</span> <span className="font-semibold">{proposal.invoice?.projectedOutstandingMinor?formatMoneyMinorUnits(proposal.invoice.projectedOutstandingMinor):"Unavailable"}</span></p><p><span className="text-muted-foreground">Due date:</span> {proposal.invoice?.dueDate??"Not set"}</p></div>
              </div>{reasons(proposal.explanation).map((reason,index)=><p key={index} className="text-xs leading-relaxed text-muted-foreground">{reason}</p>)}
              {pendingProposal(proposal.status)?<div className="flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row sm:items-end"><Button size="sm" onClick={()=>accept(proposal.id)} disabled={acceptProposal.isPending}><ShieldAlert className="h-3.5 w-3.5"/>Accept and allocate</Button><div className="flex min-w-0 flex-1 gap-2"><Input aria-label={`Rejection reason for proposal ${proposal.id}`} placeholder="Reason for rejecting this proposal" value={rejectionReasons[proposal.id]??""} onChange={event=>setRejectionReasons(current=>({...current,[proposal.id]:event.target.value}))}/><Button size="sm" variant="outline" onClick={()=>reject(proposal.id)} disabled={rejectProposal.isPending||(rejectionReasons[proposal.id]?.trim().length??0)<3}>Reject</Button></div></div>:null}
            </div>)}</div>}
            {acceptProposal.isError?<p role="alert" className="text-sm text-destructive">{acceptProposal.error.message}</p>:null}{rejectProposal.isError?<p role="alert" className="text-sm text-destructive">{rejectProposal.error.message}</p>:null}
          </section>

        </>:null}
      </CardContent>
    </Card>:null}
    </TabsContent>

    <TabsContent value="results">
      {selectedRunId?<Card>
        <CardHeader className="border-b border-border/70 pb-4"><CardTitle>Reconciliation results</CardTitle><CardDescription>Unmatched and unpaid results remain visible with their reason codes for the selected run.</CardDescription></CardHeader>
        <CardContent className="pt-4">{detailQuery.isPending?<LoadingState label="Loading reconciliation results..."/>:detailQuery.isError?<ErrorState onRetry={()=>void detailQuery.refetch()}/>:detailQuery.data?<section className="space-y-3"><div><h3 className="text-sm font-semibold">Reconciliation results</h3><p className="text-xs text-muted-foreground">Unmatched and unpaid results remain visible with their reason codes.</p></div>{detailQuery.data.results.length===0?<p className="text-xs text-muted-foreground">No result rows were recorded for this run.</p>:<Table scrollable={false}><TableHeader><TableRow><TableHead className="w-14 text-right">No.</TableHead><TableHead>Outcome</TableHead><TableHead>Reason</TableHead><TableHead>Details</TableHead><TableHead className="text-right">Outstanding</TableHead></TableRow></TableHeader><TableBody>{detailQuery.data.results.map((result,index)=><TableRow key={result.id}><TableCell className="w-14 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{index+1}</TableCell><TableCell><Badge variant="neutral">{result.outcome.replaceAll("_"," ")}</Badge></TableCell><TableCell className="font-mono text-xs">{result.reasonCode}</TableCell><TableCell className="max-w-md text-xs text-muted-foreground">{resultReason(result.reason)}</TableCell><TableCell className="text-right font-mono text-xs">{result.outstandingMinor?formatMoneyMinorUnits(result.outstandingMinor):"-"}</TableCell></TableRow>)}</TableBody></Table>}</section>:null}</CardContent>
      </Card>:<Card><CardContent className="pt-6"><EmptyState title="No reconciliation run selected" description="Run reconciliation or choose a run from history to inspect its results."/></CardContent></Card>}
    </TabsContent>

    <TabsContent value="history">
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border/70 bg-[#fbfdfb] dark:bg-[#202d27] pb-4"><CardTitle>Reconciliation run history</CardTitle><CardDescription>Immutable run records, counts and date windows for this business.</CardDescription></CardHeader>
      <CardContent className="space-y-4 p-4 sm:p-5">
        {isBusinessLoading?<LoadingState label="Loading client businesses..."/>:isUnavailable?<ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory}/>:!selectedBusinessId?<BusinessRequiredState title="Add a client business before reconciling" description="Reconciliation run history is tied to a client business. Add one, import its M-Pesa statement and invoices, then run reconciliation."/>:runsQuery.isPending?<LoadingState label="Loading reconciliation runs..."/>:runsQuery.isError?<ErrorState onRetry={()=>void runsQuery.refetch()}/>:<>
          <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/20 p-3 sm:flex-row sm:items-end">
            <label className="grid flex-1 gap-1 text-xs font-medium">From date<Input type="date" value={historyStartDraft} onChange={event=>setHistoryStartDraft(event.target.value)}/></label>
            <label className="grid flex-1 gap-1 text-xs font-medium">To date<Input type="date" value={historyEndDraft} onChange={event=>setHistoryEndDraft(event.target.value)}/></label>
            <Button size="sm" variant="outline" onClick={()=>{if(historyStartDraft&&historyEndDraft&&historyStartDraft>historyEndDraft){setHistoryDateError("From date must be on or before to date.");return;}setHistoryDateError("");setHistoryStartDate(historyStartDraft);setHistoryEndDate(historyEndDraft);setHistoryPage(1);}}>Apply filters</Button>
            <Button size="sm" variant="ghost" onClick={()=>{setHistoryStartDate("");setHistoryEndDate("");setHistoryStartDraft("");setHistoryEndDraft("");setHistoryDateError("");setHistoryPage(1);}}>Clear</Button>
          </div>
          {historyDateError?<p role="alert" className="text-xs text-destructive">{historyDateError}</p>:null}
          {runRows.length===0?<EmptyState title={totalRuns===0&& (historyStartDate||historyEndDate)?"No runs in this date range":"No reconciliation runs yet"} description={totalRuns===0&& (historyStartDate||historyEndDate)?"Adjust the date filters to see other reconciliation runs.":"Import a payment statement and invoices, then run reconciliation to create the first run."}/>:<>
            <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead className="w-14 text-right">No.</TableHead><TableHead>Run</TableHead><TableHead>Period</TableHead><TableHead>Executed</TableHead><TableHead className="text-right">Matched</TableHead><TableHead className="text-right">Suggested</TableHead><TableHead className="text-right">Unmatched</TableHead><TableHead/></TableRow></TableHeader><TableBody>{runRows.map((run,index)=><TableRow key={run.id} data-state={selectedRunId===run.id?"selected":undefined}><TableCell className="w-14 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{((historyPage-1)*10)+index+1}</TableCell><TableCell><div className="font-medium">{run.status.replaceAll("_"," ")}</div><div className="font-mono text-[10px] text-muted-foreground">{run.id.slice(0,8)}</div></TableCell><TableCell className="text-xs">{run.periodStart&&run.periodEnd?`${run.periodStart} to ${run.periodEnd}`:"All available dates"}</TableCell><TableCell className="text-xs text-muted-foreground">{new Date(run.startedAt).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</TableCell><TableCell className="text-right font-mono">{run.matchedCount}</TableCell><TableCell className="text-right font-mono">{run.suggestedCount}</TableCell><TableCell className="text-right font-mono">{run.unmatchedCount}</TableCell><TableCell><Button size="sm" variant={selectedRunId===run.id?"secondary":"outline"} onClick={()=>{setSelectedRunId(run.id);setActiveTab("details");}}>Open</Button></TableCell></TableRow>)}</TableBody></Table></div>
            <div className="flex flex-col gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>Showing {(historyPage-1)*10+1}–{Math.min(historyPage*10,totalRuns)} of {totalRuns} runs</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={()=>setHistoryPage(page=>Math.max(1,page-1))} disabled={historyPage<=1}><ChevronLeft className="h-3.5 w-3.5"/>Previous</Button><span className="min-w-[76px] text-center tabular-nums">Page {historyPage} of {totalRunPages}</span><Button size="sm" variant="outline" onClick={()=>setHistoryPage(page=>Math.min(totalRunPages,page+1))} disabled={historyPage>=totalRunPages}>Next<ChevronRight className="h-3.5 w-3.5"/></Button></div></div>
          </>}
        </>}
      </CardContent>
    </Card>

    </TabsContent>

    <TabsContent value="settings" className="space-y-4">
      {selectedBusinessId ? <>
        <ReconciliationSettingsPanel businessId={selectedBusinessId} canManage={canManageBusiness} />
        <ReconciliationSchedulesPanel businessId={selectedBusinessId} canManage={canManageBusiness} />
      </> : <Card><CardContent className="pt-6"><EmptyState title="No client selected" description="Choose a client business to manage its matching settings and schedules." /></CardContent></Card>}
    </TabsContent>

    </Tabs>
  </div>;
}
