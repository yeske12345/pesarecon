import * as React from "react";
import { EXCEPTION_STATUSES, EXCEPTION_TYPES, type ExceptionStatus, type ExceptionType } from "@ujumu/shared";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { ExceptionTypeBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useAuth } from "@/features/auth/auth-context";
import { useAssignException, useExceptions, useResolveException } from "../hooks/use-exceptions";

const severityVariant:Record<string,"danger"|"warning"|"neutral">={HIGH:"danger",MEDIUM:"warning",LOW:"neutral"};
function dateLabel(value:string){return new Date(value).toLocaleString();}

export function ExceptionsPage(){
  const {selectedBusiness,selectedBusinessId,isLoading:isBusinessLoading,isUnavailable,retryBusinessDirectory}=useBusinessContext();
  const {user}=useAuth();
  const [status,setStatus]=React.useState<ExceptionStatus|"ALL">("ALL");
  const [type,setType]=React.useState<ExceptionType|"ALL">("ALL");
  const [notes,setNotes]=React.useState<Record<string,string>>({});
  const query=useExceptions(selectedBusinessId,status,type);
  const assign=useAssignException(selectedBusinessId);
  const resolve=useResolveException(selectedBusinessId,"RESOLVED");
  const dismiss=useResolveException(selectedBusinessId,"DISMISSED");

  return <div className="space-y-6">
    <PageHeader title="Exceptions Inbox" description={`Review unmatched payments, partial payments, overpayments and reversals for ${selectedBusiness.name}`} badge={<Badge variant="neutral">Live Review Queue</Badge>}/>
    <Card><CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <label className="grid flex-1 gap-1.5 text-xs font-medium">Status<Select value={status} onValueChange={value=>setStatus(value as ExceptionStatus|"ALL")}><SelectTrigger aria-label="Filter exceptions by status"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="ALL">All statuses</SelectItem>{EXCEPTION_STATUSES.map(value=><SelectItem key={value} value={value}>{value.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select></label>
      <label className="grid flex-1 gap-1.5 text-xs font-medium">Exception type<Select value={type} onValueChange={value=>setType(value as ExceptionType|"ALL")}><SelectTrigger aria-label="Filter exceptions by type"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="ALL">All types</SelectItem>{EXCEPTION_TYPES.map(value=><SelectItem key={value} value={value}>{value.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select></label>
    </CardContent></Card>

    {isBusinessLoading?<LoadingState label="Loading client businesses..."/>:isUnavailable?<ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory}/>:!selectedBusinessId?<BusinessRequiredState title="Add a client business to view exceptions" description="Exceptions are generated from a business's imported payments, invoices and reconciliation activity. Add a client business to get started."/>:query.isPending?<LoadingState label="Loading exception inbox..."/>:query.isError?<ErrorState onRetry={()=>void query.refetch()}/>:!query.data?.length?<EmptyState title="No exceptions in this view" description="This business has no cases matching the selected filters. Reconciliation and allocation decisions will appear here when review is needed."/>:<Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead className="w-14 text-right">No.</TableHead><TableHead>Type / Reference</TableHead><TableHead>Description</TableHead><TableHead>Priority</TableHead><TableHead>Status</TableHead><TableHead>Assigned to</TableHead><TableHead>Detected</TableHead><TableHead className="min-w-64">Actions</TableHead></TableRow></TableHeader><TableBody>{query.data.map((exception,index)=><TableRow key={exception.id}>
      <TableCell className="w-14 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{index+1}</TableCell>
      <TableCell><div><ExceptionTypeBadge type={exception.exceptionType}/></div><div className="mt-1 max-w-36 truncate font-mono text-[10px] text-muted-foreground" title={exception.transactionId??exception.invoiceId??exception.id}>{exception.transactionId?`TX ${exception.transactionId.slice(0,8)}`:exception.invoiceId?`INV ${exception.invoiceId.slice(0,8)}`:exception.id.slice(0,8)}</div></TableCell>
      <TableCell className="max-w-sm text-xs leading-relaxed"><div>{exception.description}</div>{exception.resolutionNote?<p className="mt-2 border-l-2 border-border pl-2 text-[11px] text-muted-foreground">Resolution: {exception.resolutionNote}</p>:null}</TableCell>
      <TableCell><Badge variant={severityVariant[exception.priority]??"neutral"}>{exception.priority}</Badge></TableCell>
      <TableCell><Badge variant={exception.status==="RESOLVED"?"success":exception.status==="DISMISSED"?"neutral":exception.status==="IN_REVIEW"?"warning":"danger"}>{exception.status.replaceAll("_"," ")}</Badge></TableCell>
      <TableCell className="text-xs text-muted-foreground">{exception.assignedToName??(exception.assignedTo?"Assigned member":"Unassigned")}</TableCell>
      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{dateLabel(exception.createdAt)}</TableCell>
      <TableCell><div className="flex min-w-56 flex-col gap-2">{exception.status==="OPEN"||exception.status==="IN_REVIEW"?<>
        {!exception.assignedTo&&user?.id?<Button size="sm" variant="outline" onClick={()=>assign.mutate({exceptionId:exception.id,assignedTo:user.id})} disabled={assign.isPending}>Assign to me</Button>:null}
        <Input aria-label={`Resolution note for ${exception.id}`} placeholder="Resolution / dismissal note" value={notes[exception.id]??""} onChange={event=>setNotes(current=>({...current,[exception.id]:event.target.value}))}/>
        <div className="flex gap-2"><Button size="sm" onClick={()=>resolve.mutate({exceptionId:exception.id,note:notes[exception.id]??""},{onSuccess:()=>setNotes(current=>({...current,[exception.id]:""}))})} disabled={resolve.isPending||(notes[exception.id]?.trim().length??0)<3}>Resolve</Button><Button size="sm" variant="outline" onClick={()=>dismiss.mutate({exceptionId:exception.id,note:notes[exception.id]??""},{onSuccess:()=>setNotes(current=>({...current,[exception.id]:""}))})} disabled={dismiss.isPending||(notes[exception.id]?.trim().length??0)<3}>Dismiss</Button></div>
      </>:<span className="text-xs text-muted-foreground">No further actions</span>}</div></TableCell>
    </TableRow>)}</TableBody></Table></CardContent></Card>}
    {assign.isError?<p role="alert" className="text-sm text-destructive">{assign.error.message}</p>:null}{resolve.isError?<p role="alert" className="text-sm text-destructive">{resolve.error.message}</p>:null}{dismiss.isError?<p role="alert" className="text-sm text-destructive">{dismiss.error.message}</p>:null}
  </div>;
}
