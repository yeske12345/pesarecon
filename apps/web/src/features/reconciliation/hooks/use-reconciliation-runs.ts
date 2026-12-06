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

export interface BulkProposalOutcome { proposalId:string;status:"SUCCEEDED"|"SKIPPED"|"FAILED";message:string;allocation?:{id:string;amountMinor:string}; }
export interface BulkAcceptResult { operationId:string;outcomes:BulkProposalOutcome[];succeeded:number;failed:number;replayed:boolean; }
export function useBulkAcceptProposals(businessId:string,runId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({proposalIds,idempotencyKey}:{proposalIds:string[];idempotencyKey:string})=>apiRequest<{result:BulkAcceptResult}>(`/businesses/${businessId}/reconciliation-runs/${runId}/proposals/bulk-accept`,{method:"POST",headers:{"idempotency-key":idempotencyKey},body:JSON.stringify({proposalIds})}),onSuccess:async()=>invalidateBusiness(client,businessId,runId)});
}

export interface ReconciliationSettingsView {
  businessId:string;aliasEvidenceEnabled:boolean;referenceNormalisationEnabled:boolean;historicalPayerEvidenceEnabled:boolean;
  groupedSettlementsEnabled:boolean;probabilisticAssignmentEnabled:boolean;minimumProbabilisticScore:number;isDefault:boolean;updatedAt:string|null;
}
export function useReconciliationSettings(businessId:string){
  return useQuery({queryKey:["reconciliation-settings",businessId],queryFn:()=>apiRequest<{settings:ReconciliationSettingsView}>(`/businesses/${businessId}/reconciliation-settings`),enabled:Boolean(businessId),retry:false});
}
export function useUpdateReconciliationSettings(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:(input:Omit<ReconciliationSettingsView,"businessId"|"isDefault"|"updatedAt">)=>apiRequest<{settings:ReconciliationSettingsView}>(`/businesses/${businessId}/reconciliation-settings`,{method:"PUT",body:JSON.stringify(input)}),onSuccess:async()=>{await client.invalidateQueries({queryKey:["reconciliation-settings",businessId]});}});
}

export type ScheduleCadence = "DAILY"|"WEEKLY"|"MONTHLY";
export interface ReconciliationSchedule {
  id:string;businessId:string;name:string;cadence:ScheduleCadence;timeOfDay:string;dayOfWeek:number|null;dayOfMonth:number|null;
  isActive:boolean;nextRunAt:string;lastRunAt:string|null;createdAt:string;updatedAt:string;timezone:string;lastRunStatus:string|null;
}
export interface ReconciliationScheduleRun {
  id:string;scheduleId:string;businessId:string;scheduledFor:string;trigger:"SCHEDULED"|"MANUAL";status:"RUNNING"|"COMPLETED"|"FAILED"|"SKIPPED";
  reconciliationRunId:string|null;startedAt:string;completedAt:string|null;errorMessage:string|null;createdAt:string;
}
export interface ScheduleTimingInput { cadence:ScheduleCadence;timeOfDay:string;dayOfWeek:number|null;dayOfMonth:number|null; }
export function useReconciliationSchedules(businessId:string){
  return useQuery({queryKey:["reconciliation-schedules",businessId],queryFn:()=>apiRequest<{schedules:ReconciliationSchedule[];automaticExecutionEnabled:boolean}>(`/businesses/${businessId}/reconciliation-schedules`),enabled:Boolean(businessId),retry:false});
}
export function useScheduleRuns(businessId:string,scheduleId:string,enabled:boolean){
  return useQuery({queryKey:["reconciliation-schedule-runs",businessId,scheduleId],queryFn:()=>apiRequest<{runs:ReconciliationScheduleRun[]}>(`/businesses/${businessId}/reconciliation-schedules/${scheduleId}/runs`),enabled:Boolean(businessId&&scheduleId&&enabled),retry:false});
}
function invalidateSchedules(client:ReturnType<typeof useQueryClient>,businessId:string){
  return Promise.all([
    client.invalidateQueries({queryKey:["reconciliation-schedules",businessId]}),
    client.invalidateQueries({queryKey:["reconciliation-schedule-runs",businessId]}),
    client.invalidateQueries({queryKey:["reconciliation-runs",businessId]}),
  ]);
}
export function useCreateReconciliationSchedule(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:(input:{name:string;isActive?:boolean}&ScheduleTimingInput)=>apiRequest<{schedule:ReconciliationSchedule}>(`/businesses/${businessId}/reconciliation-schedules`,{method:"POST",body:JSON.stringify(input)}),onSuccess:async()=>invalidateSchedules(client,businessId)});
}
export function useUpdateReconciliationSchedule(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:({scheduleId,changes}:{scheduleId:string;changes:Partial<{name:string;isActive:boolean}&ScheduleTimingInput>})=>apiRequest<{schedule:ReconciliationSchedule}>(`/businesses/${businessId}/reconciliation-schedules/${scheduleId}`,{method:"PATCH",body:JSON.stringify(changes)}),onSuccess:async()=>invalidateSchedules(client,businessId)});
}
export function useArchiveReconciliationSchedule(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:(scheduleId:string)=>apiRequest<{archived:boolean}>(`/businesses/${businessId}/reconciliation-schedules/${scheduleId}/archive`,{method:"POST"}),onSuccess:async()=>invalidateSchedules(client,businessId)});
}
export function useRunScheduleNow(businessId:string){
  const client=useQueryClient();
  return useMutation({mutationFn:(scheduleId:string)=>apiRequest<{run:ReconciliationScheduleRun}>(`/businesses/${businessId}/reconciliation-schedules/${scheduleId}/run-now`,{method:"POST"}),onSuccess:async()=>invalidateSchedules(client,businessId)});
}
