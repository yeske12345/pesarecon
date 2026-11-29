import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MatchConfidence, MatchProposalStatus, ReconciliationResultOutcome, ReconciliationRunStatus } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface ReconciliationRunSummary {
  id:string;businessId:string;initiatedBy:string;status:ReconciliationRunStatus;idempotencyKey:string;rulesVersion:string;
  periodStart:string|null;periodEnd:string|null;transactionCount:number;invoiceCount:number;matchedCount:number;suggestedCount:number;unmatchedCount:number;startedAt:string;completedAt:string|null;
}
export interface ReconciliationProposal {
  id:string;transactionId:string;invoiceId:string;proposedAmountMinor:string;matchRule:string;confidence:MatchConfidence;status:MatchProposalStatus;explanation:Record<string,unknown>;
  transaction: { receiptCode?:string|null;accountReference?:string|null;amountMinor?:string;currency?:string;transactionAt?:string|null;transactionDate?:string|null;payerName?:string|null;payerPhone?:string|null } | null;
  invoice: { invoiceNumber?:string;paymentReference?:string|null;amountDueMinor?:string;initialOutstandingMinor?:string;projectedOutstandingMinor?:string;currency?:string;customerName?:string|null;customerPhone?:string|null;issueDate?:string;dueDate?:string|null;status?:string } | null;
  createdAt:string;
}
export interface ReconciliationResult {
  id:string;transactionId:string|null;invoiceId:string|null;outcome:ReconciliationResultOutcome;reasonCode:string;reason:string;proposedMatchCount:number;outstandingMinor:string|null;sourceSnapshot:Record<string,unknown>;explanation:Record<string,unknown>;createdAt:string;
}
export interface ReconciliationRunDetail { run:ReconciliationRunSummary;proposals:ReconciliationProposal[];results:ReconciliationResult[]; }
export interface ReconciliationPeriod { startDate:string;endDate:string; }
export interface ReconciliationRunFilters { page:number;pageSize:number;startDate?:string;endDate?:string; }
export interface ReconciliationRunPage { runs:ReconciliationRunSummary[];total:number; }

function invalidateBusiness(client:ReturnType<typeof useQueryClient>,businessId:string,runId?:string){
  return Promise.all([
    client.invalidateQueries({queryKey:["reconciliation-runs",businessId]}),
    client.invalidateQueries({queryKey:["reconciliation-run",businessId,runId]}),
    client.invalidateQueries({queryKey:["dashboard-summary",businessId]}),
    client.invalidateQueries({queryKey:["transactions",businessId]}),
    client.invalidateQueries({queryKey:["exceptions",businessId]}),
    client.invalidateQueries({queryKey:["invoices",businessId]}),
  ]);
}
export function useReconciliationRuns(businessId:string,filters:ReconciliationRunFilters){
  const params=new URLSearchParams({page:String(filters.page),pageSize:String(filters.pageSize)});
  if(filters.startDate)params.set("startDate",filters.startDate);
  if(filters.endDate)params.set("endDate",filters.endDate);
  return useQuery({queryKey:["reconciliation-runs",businessId,filters],queryFn:()=>apiRequest<ReconciliationRunPage>(`/businesses/${businessId}/reconciliation-runs?${params.toString()}`),enabled:Boolean(businessId),retry:false});
}
export function useReconciliationRun(businessId:string,runId:string){
  return useQuery({queryKey:["reconciliation-run",businessId,runId],queryFn:()=>apiRequest<ReconciliationRunDetail>(`/businesses/${businessId}/reconciliation-runs/${runId}`),enabled:Boolean(businessId&&runId),retry:false});
}
export function useCreateReconciliationRun(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({period,idempotencyKey}:{period?:ReconciliationPeriod;idempotencyKey:string})=>apiRequest<ReconciliationRunDetail>(`/businesses/${businessId}/reconciliation-runs`,{method:"POST",headers:{"idempotency-key":idempotencyKey},body:JSON.stringify(period?{period}:{})}),onSuccess:async(result)=>{await invalidateBusiness(client,businessId,result.run.id);}});
}
export function useAcceptReconciliationProposal(businessId:string,runId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({proposalId,idempotencyKey,amountMinor}:{proposalId:string;idempotencyKey:string;amountMinor?:string})=>apiRequest<{allocation:unknown}>(`/businesses/${businessId}/reconciliation-runs/${runId}/proposals/${proposalId}/accept`,{method:"POST",headers:{"idempotency-key":idempotencyKey},body:JSON.stringify(amountMinor?{amountMinor}:{})}),onSuccess:async()=>invalidateBusiness(client,businessId,runId)});
}
export function useRejectReconciliationProposal(businessId:string,runId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({proposalId,reason}:{proposalId:string;reason:string})=>apiRequest<{proposalId:string;status:"REJECTED"}>(`/businesses/${businessId}/reconciliation-runs/${runId}/proposals/${proposalId}/reject`,{method:"POST",body:JSON.stringify({reason})}),onSuccess:async()=>invalidateBusiness(client,businessId,runId)});
}
