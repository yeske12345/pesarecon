import { createHash, randomUUID } from "node:crypto";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { chmod, lstat, mkdir, unlink, writeFile } from "node:fs/promises";
import { ConflictError, NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import { parseAccountantImport, reconcileBankSettlementsToMpesa, reconcileEtimsToBank, type AccountantImportSource } from "./accountant-operations.domain.js";
import type { AccountantOperationsRepository, BusinessCloseSummary, EvidenceReviewInput } from "./accountant-operations.repository.js";

export interface AccountantOperationsConfig { uploadDirectory:string; maxFileSizeBytes:number; maxRows:number; maxColumns:number; }
export interface AccountantOperationsService {
  upload(input:{businessId:string;userId:string;sourceType:AccountantImportSource;filename:string;buffer:Buffer}):Promise<unknown>;
  list(businessId:string,userId:string):Promise<unknown>;
  get(businessId:string,batchId:string,userId:string):Promise<unknown>;
  confirm(businessId:string,batchId:string,userId:string):Promise<unknown>;
  reconcile(businessId:string,period:string,userId:string):Promise<unknown>;
  reviewEvidence(input:EvidenceReviewInput):Promise<unknown>;
  closeOverview(workspaceId:string,period:string,userId:string):Promise<BusinessCloseSummary[]|null>;
  updateClose(input:{businessId:string;period:string;userId:string;status:"NOT_STARTED"|"IN_REVIEW"|"READY_FOR_FILING"|"CLOSED";notes:string|null;workspaceId:string}):Promise<unknown>;
}
function safeFilename(input:string):string {
  return basename(input.replace(/\\/g,"/")).replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,255)||"accountant-import.csv";
}
async function privateDirectory(path:string):Promise<void> {
  await mkdir(path,{recursive:true,mode:0o700});
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new ServiceUnavailableError("The private import directory is not a safe directory.");
  await chmod(path,0o700);
}
export function createAccountantOperationsService(repository:AccountantOperationsRepository,config:AccountantOperationsConfig):AccountantOperationsService {
  const directory=isAbsolute(config.uploadDirectory)?config.uploadDirectory:resolve(process.cwd(),config.uploadDirectory);
  return {
    async upload(input) {
      if(input.buffer.byteLength>config.maxFileSizeBytes)throw new PayloadTooLargeError("This file exceeds the configured import size limit.");
      const filename=safeFilename(input.filename);
      const extension=extname(filename).toLowerCase();
      if(extension!==".csv"&&extension!==".xlsx")throw new ValidationError("Only CSV and XLSX files are supported.");
      const parsed=await parseAccountantImport(input.buffer,filename,input.sourceType,{maxRows:config.maxRows,maxColumns:config.maxColumns});
      await privateDirectory(directory);
      const storageKey=randomUUID()+extension;
      const storagePath=join(directory,storageKey);
      await writeFile(storagePath,input.buffer,{flag:"wx",mode:0o600});
      try {
        const batch=await repository.createBatch({
          businessId:input.businessId,userId:input.userId,sourceType:input.sourceType,filename,storageKey,
          fileHash:createHash("sha256").update(input.buffer).digest("hex"),fileSizeBytes:input.buffer.byteLength,parsed,
        });
        if(!batch)throw new NotFoundError("Business not found or you do not have permission to import records.");
        return {batch:batch.batch,previewRows:batch.rows.slice(0,50),balanceSummary:parsed.balanceSummary??null};
      } catch(error) {
        await unlink(storagePath).catch(()=>undefined);
        throw error;
      }
    },
    list:(businessId,userId)=>repository.listBatches(businessId,userId),
    get:(businessId,batchId,userId)=>repository.getBatch(businessId,batchId,userId),
    confirm:(businessId,batchId,userId)=>repository.confirmBatch(businessId,batchId,userId),
    async reconcile(businessId,period,userId) {
      const evidence=await repository.getEvidence(businessId,period,userId);
      if(!evidence)throw new NotFoundError("Business not found or access denied.");
      const findings=reconcileEtimsToBank(evidence.bankEntries,evidence.etimsRecords);
      const mpesaSettlementFindings=reconcileBankSettlementsToMpesa(evidence.bankEntries,evidence.mpesaReceipts);
      const bankEntriesNeedingReview=evidence.bankEntries.filter(entry=>entry.isReviewed===false&&entry.classification!=="BANK_FEE"&&entry.classification!=="MPESA_SETTLEMENT");
      const etimsRecordsNeedingReview=evidence.etimsRecords.filter(record=>record.hasReviewIssue);
      return {period,bankEntryCount:evidence.bankEntries.length,etimsRecordCount:evidence.etimsRecords.length,findings,mpesaSettlementFindings,bankEntriesNeedingReview,etimsRecordsNeedingReview};
    },
    async reviewEvidence(input) {
      const evidence=await repository.getEvidence(input.businessId,input.period,input.userId);
      if(!evidence)throw new NotFoundError("Business not found or access denied.");
      if(input.reviewType==="MPESA_SETTLEMENT") {
        const finding=reconcileBankSettlementsToMpesa(evidence.bankEntries,evidence.mpesaReceipts).find(item=>item.bankEntryId===input.bankEntryId);
        if(!finding)throw new NotFoundError("Bank settlement not found in this period.");
        if(input.status==="CONFIRMED"&&(finding.status!=="AMOUNT_DATE_CANDIDATE"||finding.mpesaTransactionIds.length!==input.matchedMpesaTransactionIds.length||finding.mpesaTransactionIds.some(id=>!input.matchedMpesaTransactionIds.includes(id)))) {
          throw new ConflictError("The selected M-Pesa receipts are not the current exact settlement candidate. Refresh the evidence and review again.");
        }
      } else if(input.reviewType==="ETIMS_BANK") {
        const finding=reconcileEtimsToBank(evidence.bankEntries,evidence.etimsRecords).find(item=>item.etimsRecordId===input.etimsRecordId);
        if(!finding)throw new NotFoundError("eTIMS record not found in this period.");
        if(input.status==="CONFIRMED"&&(finding.bankEntryId!==input.bankEntryId||!["MATCHED_BY_REFERENCE","AMOUNT_DATE_CANDIDATE"].includes(finding.status))) {
          throw new ConflictError("This eTIMS record and bank entry are not a current matching candidate. Refresh the evidence and review again.");
        }
      } else if(input.reviewType==="BANK_ENTRY") {
        const bank=evidence.bankEntries.find(item=>item.id===input.bankEntryId);
        if(!bank||bank.classification==="BANK_FEE"||bank.classification==="MPESA_SETTLEMENT"||input.status!=="EXPLAINED")throw new ValidationError("Only an unresolved non-fee bank entry can be marked explained. Use the settlement review for M-Pesa sweeps.");
      } else if(input.reviewType==="ETIMS_RECORD") {
        const record=evidence.etimsRecords.find(item=>item.id===input.etimsRecordId);
        if(!record||input.status!=="EXPLAINED")throw new ValidationError("Only an existing eTIMS record can be marked reviewed.");
      }
      const result=await repository.recordEvidenceReview(input);
      if(!result)throw new NotFoundError("Business not found or access denied.");
      return result;
    },
    closeOverview:(workspaceId,period,userId)=>repository.listWorkspaceCloses(workspaceId,period,userId),
    async updateClose(input) {
      if (input.status !== "IN_REVIEW") {
        throw new ConflictError("Use the dedicated submit, review, approve, lock or reopen action for month-end workflow transitions.");
      }
      const overview=await repository.listWorkspaceCloses(input.workspaceId,input.period,input.userId);
      if(!overview)throw new NotFoundError("Workspace not found or access denied.");
      const business=overview.find(item=>item.businessId===input.businessId);
      if(!business)throw new NotFoundError("Business not found in this workspace or access denied.");
      if (!["NOT_STARTED","CHANGES_REQUESTED","IN_REVIEW"].includes(business.status)) {
        throw new ConflictError("This close cannot be restarted from its current status. Use the dedicated review workflow.");
      }
      const saved=await repository.saveClose({businessId:input.businessId,period:input.period,userId:input.userId,status:input.status,notes:input.notes});
      if(!saved)throw new NotFoundError("Business not found or access denied.");
      return {businessId:input.businessId,period:input.period,status:input.status,readiness:business.readiness};
    },
  };
}
