import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";

export interface ExceptionEvidenceRecord {
  id:string;
  businessId:string;
  exceptionId:string;
  fileName:string;
  contentType:string;
  fileHash:string;
  sizeBytes:number;
  uploadedBy:string;
  createdAt:string;
  voidedAt:string|null;
  voidedBy:string|null;
  voidReason:string|null;
}
function evidenceKey(businessId:string,exceptionId:string){
  return ["exception-evidence",businessId,exceptionId] as const;
}
export function useExceptionEvidence(businessId:string,exceptionId:string|null){
  return useQuery({
    queryKey:evidenceKey(businessId,exceptionId??""),
    queryFn:()=>apiRequest<{evidence:ExceptionEvidenceRecord[]}>(`/businesses/${businessId}/exceptions/${exceptionId}/evidence`).then(result=>result.evidence),
    enabled:Boolean(businessId)&&Boolean(exceptionId),
    retry:false,
  });
}
export function useUploadExceptionEvidence(businessId:string,exceptionId:string){
  const client=useQueryClient();
  return useMutation({
    mutationFn:(file:File)=>{
      const form=new FormData();
      form.append("file",file,file.name);
      return apiRequest<{evidence:ExceptionEvidenceRecord}>(`/businesses/${businessId}/exceptions/${exceptionId}/evidence`,{method:"POST",body:form});
    },
    onSuccess:()=>Promise.all([
      client.invalidateQueries({queryKey:evidenceKey(businessId,exceptionId)}),
      client.invalidateQueries({queryKey:["exceptions",businessId]}),
    ]),
  });
}
export function useVoidExceptionEvidence(businessId:string,exceptionId:string){
  const client=useQueryClient();
  return useMutation({
    mutationFn:({fileId,reason}:{fileId:string;reason:string})=>apiRequest<{evidence:ExceptionEvidenceRecord}>(
      `/businesses/${businessId}/exceptions/${exceptionId}/evidence/${fileId}/void`,
      {method:"POST",body:JSON.stringify({reason})}
    ),
    onSuccess:()=>Promise.all([
      client.invalidateQueries({queryKey:evidenceKey(businessId,exceptionId)}),
      client.invalidateQueries({queryKey:["exceptions",businessId]}),
    ]),
  });
}
export function exceptionEvidenceDownloadUrl(businessId:string,exceptionId:string,fileId:string){
  return `/api/v1/businesses/${businessId}/exceptions/${exceptionId}/evidence/${fileId}`;
}
