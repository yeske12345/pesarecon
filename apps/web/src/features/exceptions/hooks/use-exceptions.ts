import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ExceptionStatus, ExceptionType } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface ExceptionRecord {
  id:string;businessId:string;reconciliationRunId:string|null;transactionId:string|null;invoiceId:string|null;
  exceptionType:ExceptionType;status:ExceptionStatus;priority:string;description:string;resolutionNote:string|null;
  assignedTo:string|null;assignedToName:string|null;resolvedBy:string|null;createdAt:string;resolvedAt:string|null;
}
export function useExceptions(businessId:string,status:ExceptionStatus|"ALL"="OPEN",type:ExceptionType|"ALL"="ALL"){
  return useQuery({queryKey:["exceptions",businessId,status,type],queryFn:()=>{
    const query=new URLSearchParams();if(status!=="ALL")query.set("status",status);if(type!=="ALL")query.set("type",type);
    return apiRequest<{exceptions:ExceptionRecord[]}>(`/businesses/${businessId}/exceptions${query.size?`?${query}`:""}`).then(result=>result.exceptions);
  },enabled:Boolean(businessId),retry:false});
}
function invalidate(client:ReturnType<typeof useQueryClient>,businessId:string){
  return Promise.all([client.invalidateQueries({queryKey:["exceptions",businessId]}),client.invalidateQueries({queryKey:["dashboard-summary",businessId]})]);
}
export function useAssignException(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({exceptionId,assignedTo}:{exceptionId:string;assignedTo:string})=>apiRequest<{exception:ExceptionRecord}>(`/businesses/${businessId}/exceptions/${exceptionId}/assign`,{method:"POST",body:JSON.stringify({assignedTo})}),onSuccess:()=>invalidate(client,businessId)});
}
export function useResolveException(businessId:string,status:"RESOLVED"|"DISMISSED"){
  const client=useQueryClient();
  const action=status==="RESOLVED"?"resolve":"dismiss";
  return useMutation({mutationFn:({exceptionId,note}:{exceptionId:string;note:string})=>apiRequest<{exception:ExceptionRecord}>(`/businesses/${businessId}/exceptions/${exceptionId}/${action}`,{method:"POST",body:JSON.stringify({note})}),onSuccess:()=>invalidate(client,businessId)});
}

export interface BulkExceptionOutcome { exceptionId:string;status:"SUCCEEDED"|"SKIPPED"|"FAILED";message:string; }
export interface BulkExceptionResult { operationId:string;action:"ASSIGN"|"RESOLVE"|"DISMISS";outcomes:BulkExceptionOutcome[];succeeded:number;failed:number;replayed:boolean; }
export function useBulkExceptions(businessId:string){
  const client=useQueryClient();
  return useMutation({
    mutationFn:({action,exceptionIds,assignedTo,note,idempotencyKey}:{action:"ASSIGN"|"RESOLVE"|"DISMISS";exceptionIds:string[];assignedTo?:string;note?:string;idempotencyKey:string})=>apiRequest<{result:BulkExceptionResult}>(`/businesses/${businessId}/exceptions/bulk`,{method:"POST",headers:{"idempotency-key":idempotencyKey},body:JSON.stringify(assignedTo?{action,exceptionIds,assignedTo}:{action,exceptionIds,note})}),
    onSuccess:()=>invalidate(client,businessId),
  });
}
