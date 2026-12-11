import { apiRequest } from "@/lib/api-client";

export type AccountantImportSource = "BANK_STATEMENT" | "ETIMS_SALES" | "ETIMS_PURCHASES";
export type CloseStatus = "NOT_STARTED" | "IN_REVIEW" | "READY_FOR_FILING" | "CHANGES_REQUESTED" | "APPROVED" | "CLOSED";
export interface AccountantBatch {
  id:string; businessId:string; workspaceId:string; sourceType:AccountantImportSource; originalFilename:string;
  fileSizeBytes:number; status:string; totalRows:number; acceptedRows:number; rejectedRows:number; duplicateRows:number;
  periodStart:string|null; periodEnd:string|null; sourceHeaders:string[]; sourceMetadata:Record<string,unknown>;
  createdAt:string; completedAt:string|null;
}
export interface AccountantPreviewRow {
  id:string; rowNumber:number; rawData:Record<string,unknown>; normalizedData:Record<string,unknown>|null;
  status:string; issues:Array<{code:string;message:string}>;
}
export interface AccountantImportPreview { batch:AccountantBatch; rows:AccountantPreviewRow[]; }
export interface BankBalanceSummary {
  openingBalanceMinor:string|null; closingBalanceMinor:string|null; mismatchRows:number[]; warnings:string[];
}
export interface AccountantUploadResult {
  batch:AccountantBatch; previewRows:AccountantPreviewRow[]; balanceSummary:BankBalanceSummary|null;
}
export interface ReconciliationFinding {
  etimsRecordId:string;
  status:"MATCHED_BY_REFERENCE"|"REFERENCE_AMOUNT_MISMATCH"|"AMOUNT_DATE_CANDIDATE"|"NO_BANK_MATCH"|"CREDIT_NOTE_NO_PAYMENT_EXPECTED";
  bankEntryId:string|null; amountDifferenceMinor:string|null; explanation:string;
}
export interface MpesaSettlementFinding {
  bankEntryId:string; status:"AMOUNT_DATE_CANDIDATE"|"NO_MPESA_ACTIVITY"|"MULTIPLE_CANDIDATES";
  mpesaTransactionIds:string[]; receiptCodes:string[]; amountDifferenceMinor:string|null; explanation:string;
}
export interface BankEntryToReview {
  id:string; transactionDate:string; narration:string; reference:string|null; debitMinor:string; creditMinor:string;
  classification:"REVIEW_REQUIRED";
}
export interface EtimsRecordToReview {
  id:string; reportType:"SALES"|"PURCHASES"; transactionType:"SALE"|"PURCHASE"|"CREDIT_NOTE";
  invoiceDate:string; invoiceNumber:string|null; cuInvoiceNumber:string|null; totalMinor:string; hasReviewIssue:boolean;
}
export interface ReconciliationResult {
  period:string; bankEntryCount:number; etimsRecordCount:number; findings:ReconciliationFinding[];
  mpesaSettlementFindings:MpesaSettlementFinding[];
  bankEntriesNeedingReview:BankEntryToReview[];
  etimsRecordsNeedingReview:EtimsRecordToReview[];
}
export interface EvidenceReviewInput {
  businessId:string; period:string; batchId?:string|null; reviewType:"MPESA_SETTLEMENT"|"ETIMS_BANK"|"BANK_ENTRY"|"ETIMS_RECORD"|"BANK_STATEMENT";
  status:"CONFIRMED"|"EXPLAINED"; bankEntryId?:string|null; etimsRecordId?:string|null;
  matchedMpesaTransactionIds?:string[]; note:string;
}
export interface CloseBusiness {
  businessId:string; businessName:string; timezone:string; status:CloseStatus; notes:string|null; signedOffAt:string|null;
  canManage:boolean; canReview:boolean; canLock:boolean;
  readiness:{ready:boolean;blockers:Array<{code:string;label:string;count?:number}>};
  counts:{
    mpesaTransactions:number;bankStatements:number;etimsSalesReports:number;etimsPurchaseReports:number;
    bankEntries:number;unmatchedBankEntries:number;etimsRecords:number;etimsReviewFindings:number;
    openExceptions:number;bankBalanceMismatches:number;rejectedImportRows:number;
  };
}
export interface CloseOverview { period:string; businesses:CloseBusiness[]; readyCount:number; closedCount:number; }
export async function uploadAccountantFile(businessId:string,input:{file:File;sourceType:AccountantImportSource}) {
  const form=new FormData();
  form.set("sourceType",input.sourceType); form.set("file",input.file);
  return apiRequest<AccountantUploadResult>("/businesses/"+businessId+"/accountant-imports",{method:"POST",body:form});
}
export const listAccountantImports=(businessId:string)=>apiRequest<{batches:AccountantBatch[]}>("/businesses/"+businessId+"/accountant-imports").then(r=>r.batches);
export const getAccountantImport=(businessId:string,batchId:string)=>apiRequest<AccountantImportPreview>("/businesses/"+businessId+"/accountant-imports/"+batchId);
export const confirmAccountantImport=(businessId:string,batchId:string)=>apiRequest<{batch:AccountantBatch}>("/businesses/"+businessId+"/accountant-imports/"+batchId+"/confirm",{method:"POST"});
export const getAccountantReconciliation=(businessId:string,period:string)=>apiRequest<ReconciliationResult>("/businesses/"+businessId+"/accountant-operations/reconciliation?period="+encodeURIComponent(period));
export const getMonthEndCloses=(workspaceId:string,period:string)=>apiRequest<CloseOverview>("/workspaces/"+workspaceId+"/month-end-closes?period="+encodeURIComponent(period));
export const updateMonthEndClose=(businessId:string,period:string,input:{workspaceId:string;status:CloseStatus;notes?:string|null})=>apiRequest<{businessId:string;period:string;status:CloseStatus;readiness:CloseBusiness["readiness"]}>("/businesses/"+businessId+"/month-end-closes/"+period,{method:"PUT",body:JSON.stringify(input)});

export const recordAccountantEvidenceReview=(input:EvidenceReviewInput)=>apiRequest<{id:string;status:string;reviewedAt:string}>(
  "/businesses/"+input.businessId+"/accountant-operations/reviews",
  {method:"POST",body:JSON.stringify({
    period:input.period,reviewType:input.reviewType,status:input.status,
    bankEntryId:input.bankEntryId??null,etimsRecordId:input.etimsRecordId??null,batchId:input.batchId??null,
    matchedMpesaTransactionIds:input.matchedMpesaTransactionIds??[],note:input.note,
  })},
);


export interface BankMatchEntry {
  id:string; transactionDate:string; narration:string; reference:string|null;
  debitMinor:string; creditMinor:string; classification:string;
  matchId:string|null; matchTargetType:"INVOICE"|"EXPENSE"|null;
  matchTargetLabel:string|null; matchStatus:"CONFIRMED"|"UNLINKED"|null;
}
export interface BankMatchInvoice {
  id:string; invoiceNumber:string; paymentReference:string|null; customerName:string|null;
  issueDate:string; dueDate:string|null; amountDueMinor:string; paidMinor:string; outstandingMinor:string;
}
export interface BankMatchExpense {
  id:string; expenseDate:string; supplier:string|null; description:string; amountMinor:string;
  status:"RECORDED"|"PAID";
}
export interface BankMatchSuggestion {
  bankEntryId:string; targetType:"INVOICE"|"EXPENSE"; targetId:string; targetLabel:string;
  confidence:"REFERENCE_AND_AMOUNT"|"AMOUNT_AND_DATE"; explanation:string;
}
export interface BankReconciliationMatch {
  id:string; bankEntryId:string; targetType:"INVOICE"|"EXPENSE"; targetId:string; targetLabel:string;
  status:"CONFIRMED"|"UNLINKED"; note:string; matchedAt:string; unlinkedAt:string|null; unlinkReason:string|null;
}
export interface BankReconciliationResult {
  period:string; bankEntries:BankMatchEntry[]; invoices:BankMatchInvoice[];
  expenses:BankMatchExpense[]; matches:BankReconciliationMatch[]; suggestions:BankMatchSuggestion[];
}
export const getBankReconciliation=(businessId:string,period:string)=>
  apiRequest<BankReconciliationResult>("/businesses/"+businessId+"/accountant-operations/bank-reconciliation?period="+encodeURIComponent(period));
export const confirmBankMatch=(input:{businessId:string;period:string;bankEntryId:string;targetType:"INVOICE"|"EXPENSE";targetId:string;note:string})=>
  apiRequest<{id:string;status:string;matchedAt:string}>("/businesses/"+input.businessId+"/accountant-operations/bank-reconciliation/matches",{
    method:"POST",body:JSON.stringify({period:input.period,bankEntryId:input.bankEntryId,targetType:input.targetType,targetId:input.targetId,note:input.note}),
  });
export const unlinkBankMatch=(input:{businessId:string;period:string;matchId:string;reason:string})=>
  apiRequest<{id:string;status:string;unlinkedAt:string}>("/businesses/"+input.businessId+"/accountant-operations/bank-reconciliation/matches/"+input.matchId+"/unlink",{
    method:"POST",body:JSON.stringify({period:input.period,reason:input.reason}),
  });
