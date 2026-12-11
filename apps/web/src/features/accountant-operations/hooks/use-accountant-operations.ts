import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  confirmAccountantImport, getAccountantImport, getAccountantReconciliation, getMonthEndCloses, getBankReconciliation, confirmBankMatch, unlinkBankMatch,
  listAccountantImports, recordAccountantEvidenceReview, updateMonthEndClose, uploadAccountantFile,
  type AccountantImportSource, type CloseStatus, type EvidenceReviewInput,
} from "../api/accountant-operations.api";

export function useAccountantImports(businessId:string) {
  return useQuery({queryKey:["accountant-imports",businessId],queryFn:()=>listAccountantImports(businessId),enabled:Boolean(businessId),retry:false});
}
export function useAccountantImport(businessId:string,batchId:string) {
  return useQuery({queryKey:["accountant-import",businessId,batchId],queryFn:()=>getAccountantImport(businessId,batchId),enabled:Boolean(businessId&&batchId),retry:false});
}
export function useUploadAccountantFile(businessId:string) {
  const client=useQueryClient();
  return useMutation({
    mutationFn:(input:{file:File;sourceType:AccountantImportSource})=>uploadAccountantFile(businessId,input),
    onSuccess:async()=>client.invalidateQueries({queryKey:["accountant-imports",businessId]}),
  });
}
export function useConfirmAccountantImport(businessId:string) {
  const client=useQueryClient();
  return useMutation({
    mutationFn:(batchId:string)=>confirmAccountantImport(businessId,batchId),
    onSuccess:async(_result,batchId)=>Promise.all([
      client.invalidateQueries({queryKey:["accountant-imports",businessId]}),
      client.invalidateQueries({queryKey:["accountant-import",businessId,batchId]}),
      client.invalidateQueries({queryKey:["accountant-reconciliation",businessId]}),
      client.invalidateQueries({queryKey:["month-end-closes"]}),
    ]),
  });
}
export function useAccountantReconciliation(businessId:string,period:string) {
  return useQuery({queryKey:["accountant-reconciliation",businessId,period],queryFn:()=>getAccountantReconciliation(businessId,period),enabled:Boolean(businessId&&period),retry:false});
}
export function useMonthEndCloses(workspaceId:string,period:string) {
  return useQuery({queryKey:["month-end-closes",workspaceId,period],queryFn:()=>getMonthEndCloses(workspaceId,period),enabled:Boolean(workspaceId&&period),retry:false});
}
export function useUpdateMonthEndClose() {
  const client=useQueryClient();
  return useMutation({
    mutationFn:(input:{businessId:string;period:string;workspaceId:string;status:CloseStatus;notes?:string|null})=>
      updateMonthEndClose(input.businessId,input.period,{workspaceId:input.workspaceId,status:input.status,notes:input.notes}),
    onSuccess:async(_result,input)=>client.invalidateQueries({queryKey:["month-end-closes",input.workspaceId,input.period]}),
  });
}

export function useReviewAccountantEvidence() {
  const client=useQueryClient();
  return useMutation({
    mutationFn:(input:EvidenceReviewInput)=>recordAccountantEvidenceReview(input),
    onSuccess:async(_result,input)=>Promise.all([
      client.invalidateQueries({queryKey:["accountant-reconciliation",input.businessId,input.period]}),
      client.invalidateQueries({queryKey:["month-end-closes"]}),
    ]),
  });
}


export function useBankReconciliation(businessId:string,period:string) {
  return useQuery({
    queryKey:["bank-reconciliation",businessId,period],
    queryFn:()=>getBankReconciliation(businessId,period),
    enabled:Boolean(businessId&&period),
    retry:false,
  });
}

export function useConfirmBankMatch() {
  const client=useQueryClient();
  return useMutation({
    mutationFn:confirmBankMatch,
    onSuccess:async(_result,input)=>Promise.all([
      client.invalidateQueries({queryKey:["bank-reconciliation",input.businessId,input.period]}),
      client.invalidateQueries({queryKey:["month-end-closes"]}),
    ]),
  });
}

export function useUnlinkBankMatch() {
  const client=useQueryClient();
  return useMutation({
    mutationFn:unlinkBankMatch,
    onSuccess:async(_result,input)=>Promise.all([
      client.invalidateQueries({queryKey:["bank-reconciliation",input.businessId,input.period]}),
      client.invalidateQueries({queryKey:["month-end-closes"]}),
    ]),
  });
}
