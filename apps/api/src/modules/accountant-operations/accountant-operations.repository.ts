import type { DatabaseClient } from "@ujumu/database";
import { ConflictError, NotFoundError, ValidationError } from "@ujumu/shared";
import type { AccountantImportSource, CloseReadiness, NormalizedBankEntry, ParsedAccountantImport } from "./accountant-operations.domain.js";

export interface CreateAccountantBatchInput {
  businessId:string; userId:string; sourceType:AccountantImportSource; filename:string;
  storageKey:string; fileHash:string; fileSizeBytes:number; parsed:ParsedAccountantImport;
}
export interface AccountantBatchRecord {
  id:string; businessId:string; workspaceId:string; sourceType:AccountantImportSource; originalFilename:string;
  fileSizeBytes:number; status:string; totalRows:number; acceptedRows:number; rejectedRows:number; duplicateRows:number;
  periodStart:string|null; periodEnd:string|null; sourceHeaders:string[]; sourceMetadata:Record<string,unknown>;
  createdAt:string; completedAt:string|null;
}
export interface AccountantImportPreview {
  batch:AccountantBatchRecord;
  rows:Array<{id:string;rowNumber:number;rawData:Record<string,unknown>;normalizedData:Record<string,unknown>|null;status:string;issues:Array<{code:string;message:string}>}>;
}
export interface BusinessCloseSummary {
  businessId:string; businessName:string; timezone:string; status:"NOT_STARTED"|"IN_REVIEW"|"READY_FOR_FILING"|"CHANGES_REQUESTED"|"APPROVED"|"CLOSED";
  notes:string|null; readiness:CloseReadiness; signedOffAt:string|null; canManage:boolean; canReview:boolean; canLock:boolean;
  counts:{mpesaTransactions:number;bankStatements:number;etimsSalesReports:number;etimsPurchaseReports:number;bankEntries:number;unmatchedBankEntries:number;etimsRecords:number;etimsReviewFindings:number;openExceptions:number;bankBalanceMismatches:number;rejectedImportRows:number};
}
export interface EvidenceReviewInput {
  businessId:string;
  userId:string;
  period:string;
  reviewType:"MPESA_SETTLEMENT"|"ETIMS_BANK"|"BANK_ENTRY"|"ETIMS_RECORD"|"BANK_STATEMENT";
  status:"CONFIRMED"|"EXPLAINED";
  bankEntryId:string|null;
  etimsRecordId:string|null;
  batchId:string|null;
  matchedMpesaTransactionIds:string[];
  note:string;
}
export interface AccountantOperationsRepository {
  createBatch(input:CreateAccountantBatchInput):Promise<AccountantImportPreview|null>;
  listBatches(businessId:string,userId:string):Promise<AccountantBatchRecord[]|null>;
  getBatch(businessId:string,batchId:string,userId:string):Promise<AccountantImportPreview|null>;
  confirmBatch(businessId:string,batchId:string,userId:string):Promise<AccountantBatchRecord|null>;
  recordEvidenceReview(input:EvidenceReviewInput):Promise<{id:string;status:string;reviewedAt:string}|null>;
  getEvidence(businessId:string,period:string,userId:string):Promise<{
    bankEntries:Array<{id:string;transactionDate:string;narration:string;reference:string|null;debitMinor:string;creditMinor:string;classification:NormalizedBankEntry["classification"];isReviewed:boolean}>;
    etimsRecords:Array<{id:string;reportType:"SALES"|"PURCHASES";transactionType:"SALE"|"PURCHASE"|"CREDIT_NOTE";invoiceDate:string;invoiceNumber:string|null;cuInvoiceNumber:string|null;totalMinor:string;hasReviewIssue:boolean}>;
    mpesaReceipts:Array<{id:string;transactionDate:string;receiptCode:string|null;amountMinor:string}>;
  }|null>;
  listWorkspaceCloses(workspaceId:string,period:string,userId:string):Promise<BusinessCloseSummary[]|null>;
  saveClose(input:{businessId:string;period:string;userId:string;status:"NOT_STARTED"|"IN_REVIEW"|"READY_FOR_FILING"|"CHANGES_REQUESTED"|"APPROVED"|"CLOSED";notes:string|null}):Promise<boolean>;
}
const returningFields = 'id,business_id AS "businessId",workspace_id AS "workspaceId",source_type AS "sourceType",original_filename AS "originalFilename",file_size_bytes AS "fileSizeBytes",status,total_rows AS "totalRows",accepted_rows AS "acceptedRows",rejected_rows AS "rejectedRows",duplicate_rows AS "duplicateRows",period_start AS "periodStart",period_end AS "periodEnd",source_headers AS "sourceHeaders",source_metadata AS "sourceMetadata",created_at AS "createdAt",completed_at AS "completedAt"';
const fields = 'ib.id,ib.business_id AS "businessId",ib.workspace_id AS "workspaceId",ib.source_type AS "sourceType",ib.original_filename AS "originalFilename",ib.file_size_bytes AS "fileSizeBytes",ib.status,ib.total_rows AS "totalRows",ib.accepted_rows AS "acceptedRows",ib.rejected_rows AS "rejectedRows",ib.duplicate_rows AS "duplicateRows",ib.period_start AS "periodStart",ib.period_end AS "periodEnd",ib.source_headers AS "sourceHeaders",ib.source_metadata AS "sourceMetadata",ib.created_at AS "createdAt",ib.completed_at AS "completedAt"';
function nullableString(value:unknown):string|null { return value===null||value===undefined?null:String(value); }
function requiredString(value:unknown):string { return value===null||value===undefined?"":String(value); }
function normalize(row:Record<string,unknown>):AccountantBatchRecord {
  return {id:String(row.id),businessId:String(row.businessId),workspaceId:String(row.workspaceId),sourceType:String(row.sourceType) as AccountantImportSource,
    originalFilename:String(row.originalFilename),fileSizeBytes:Number(row.fileSizeBytes),status:String(row.status),totalRows:Number(row.totalRows),
    acceptedRows:Number(row.acceptedRows),rejectedRows:Number(row.rejectedRows),duplicateRows:Number(row.duplicateRows),
    periodStart:row.periodStart?String(row.periodStart).slice(0,10):null,periodEnd:row.periodEnd?String(row.periodEnd).slice(0,10):null,
    sourceHeaders:Array.isArray(row.sourceHeaders)?row.sourceHeaders.map(String):[],sourceMetadata:row.sourceMetadata&&typeof row.sourceMetadata==="object"?row.sourceMetadata as Record<string,unknown>:{},
    createdAt:new Date(row.createdAt as Date|string).toISOString(),completedAt:row.completedAt?new Date(row.completedAt as Date|string).toISOString():null};
}
const view = "EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2)";
const manage = "EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2 AND wm.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2 AND bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))";
const batchView = view.replaceAll("$2", "$3");
const batchManage = manage.replaceAll("$2", "$3");
function blockers(c:{mpesaTransactions:number;bankStatements:number;etimsSalesReports:number;etimsPurchaseReports:number;unmatchedBankEntries:number;etimsReviewFindings:number;openExceptions:number;bankBalanceMismatches:number;rejectedImportRows:number}):CloseReadiness {
  const items:CloseReadiness["blockers"]=[];
  // Missing source files are governed by required tasks from the client's
  // selected close template, not universal requirements. This keeps non-VAT,
  // payroll-only and no-bank clients closable without fabricating evidence.
  if(c.openExceptions)items.push({code:"OPEN_EXCEPTIONS",label:"Open reconciliation exceptions remain.",count:c.openExceptions});
  if(c.unmatchedBankEntries)items.push({code:"UNMATCHED_BANK_ENTRIES",label:"Bank entries still need review.",count:c.unmatchedBankEntries});
  if(c.etimsReviewFindings)items.push({code:"ETIMS_REVIEW_REQUIRED",label:"eTIMS records need review.",count:c.etimsReviewFindings});
  if(c.bankBalanceMismatches)items.push({code:"BANK_BALANCE_MISMATCH",label:"Bank running-balance checks do not reconcile.",count:c.bankBalanceMismatches});
  if(c.rejectedImportRows)items.push({code:"REJECTED_IMPORT_ROWS",label:"Imported source rows were rejected and need correction.",count:c.rejectedImportRows});
  return {ready:items.length===0,blockers:items};
}
export function createPostgresAccountantOperationsRepository(database:DatabaseClient):AccountantOperationsRepository {
  const {sql}=database;
  return {
    async createBatch(input) {
      return sql.begin(async tx=>{
        const access=await tx.unsafe<Array<{workspaceId:string}>>("SELECT b.workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND b.is_active=true AND ("+manage+") LIMIT 1",[input.businessId,input.userId]);
        if(!access[0])return null;
        const summary=input.parsed.balanceSummary;
        const metadata={...input.parsed.metadata,...(summary?{opening_balance_minor:summary.openingBalanceMinor,closing_balance_minor:summary.closingBalanceMinor,balance_mismatch_rows:summary.mismatchRows,balance_warnings:summary.warnings}:{})};
        let batchRows:Record<string,unknown>[];
        try {
          batchRows=await tx.unsafe("INSERT INTO accountant_import_batches (workspace_id,business_id,uploaded_by,source_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,source_metadata,period_start,period_end,status,total_rows,accepted_rows,rejected_rows) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,'UPLOADED',$13,$14,$15) RETURNING "+returningFields,
            [access[0].workspaceId,input.businessId,input.userId,input.sourceType,input.filename,input.storageKey,input.fileHash,input.fileSizeBytes,JSON.stringify(Object.keys(input.parsed.rows[0]?.rawData ?? Object.fromEntries(input.parsed.parsed.headers.map(h=>[h,null])))),JSON.stringify(metadata),input.parsed.periodStart,input.parsed.periodEnd,input.parsed.rows.length,input.parsed.rows.filter(r=>r.status==="VALID").length,input.parsed.rows.filter(r=>r.status==="REJECTED").length]) as Record<string,unknown>[];
        } catch(e) {
          if(typeof e==="object"&&e!==null&&"code" in e&&(e as {code?:string}).code==="23505")throw new ConflictError("This exact statement or eTIMS report has already been uploaded for this business.");
          throw e;
        }
        const b=batchRows[0]; if(!b)throw new Error("Import batch insert returned no record.");
        const savedRows:AccountantImportPreview["rows"]=[];
        for(const row of input.parsed.rows) {
          const inserted=await tx.unsafe<{id:string}[]>("INSERT INTO accountant_import_rows (workspace_id,business_id,batch_id,row_number,raw_data,normalized_data,status,error_details) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8::jsonb) RETURNING id",
            [access[0].workspaceId,input.businessId,String(b.id),row.rowNumber,JSON.stringify(row.rawData),row.normalizedData?JSON.stringify(row.normalizedData):null,row.status,JSON.stringify(row.issues)]);
          if(inserted[0])savedRows.push({id:inserted[0].id,rowNumber:row.rowNumber,rawData:row.rawData,normalizedData:row.normalizedData as Record<string,unknown>|null,status:row.status,issues:row.issues});
        }
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'ACCOUNTANT_IMPORT_UPLOADED','ACCOUNTANT_IMPORT_BATCH',$3,$4::jsonb)",
          [input.businessId,input.userId,String(b.id),JSON.stringify({sourceType:input.sourceType,filename:input.filename,totalRows:savedRows.length})]);
        return {batch:normalize(b),rows:savedRows};
      });
    },
    async listBatches(businessId,userId) {
      const access=await sql.unsafe<{id:string}[]>("SELECT b.id FROM businesses b WHERE b.id=$1 AND ("+view+")",[businessId,userId]);
      if(!access.length)return null;
      const rows=await sql.unsafe("SELECT "+fields+" FROM accountant_import_batches ib INNER JOIN businesses b ON b.id=ib.business_id WHERE ib.business_id=$1 ORDER BY ib.created_at DESC LIMIT 100",[businessId]) as Record<string,unknown>[];
      return rows.map(normalize);
    },
    async getBatch(businessId,batchId,userId) {
      const batches=await sql.unsafe("SELECT "+fields+" FROM accountant_import_batches ib INNER JOIN businesses b ON b.id=ib.business_id WHERE ib.business_id=$1 AND ib.id=$2 AND ("+batchView+") LIMIT 1",[businessId,batchId,userId]) as Record<string,unknown>[];
      if(!batches[0])return null;
      const rows=await sql.unsafe("SELECT id,row_number AS \"rowNumber\",raw_data AS \"rawData\",normalized_data AS \"normalizedData\",status,error_details AS issues FROM accountant_import_rows WHERE business_id=$1 AND batch_id=$2 ORDER BY row_number LIMIT 200",[businessId,batchId]) as AccountantImportPreview["rows"];
      return {batch:normalize(batches[0]),rows:rows.map(r=>({...r,rowNumber:Number(r.rowNumber),issues:Array.isArray(r.issues)?r.issues:[]}))};
    },
    async confirmBatch(businessId,batchId,userId) {
      return sql.begin(async tx=>{
        const selected=await tx.unsafe("SELECT "+fields+" FROM accountant_import_batches ib INNER JOIN businesses b ON b.id=ib.business_id WHERE ib.business_id=$1 AND ib.id=$2 AND ("+batchManage+") FOR UPDATE",[businessId,batchId,userId]) as Record<string,unknown>[];
        const batch=selected[0];if(!batch)return null;
        if(String(batch.status)==="COMPLETED")return normalize(batch);
        if(String(batch.status)!=="UPLOADED")throw new ConflictError("This import is no longer awaiting confirmation.");
        const rows=await tx.unsafe("SELECT id,row_number AS \"rowNumber\",normalized_data AS \"normalizedData\",status FROM accountant_import_rows WHERE business_id=$1 AND batch_id=$2 ORDER BY row_number FOR UPDATE",[businessId,batchId]) as Array<{id:string;normalizedData:Record<string,unknown>|null;status:string}>;
        let inserted=0,duplicates=0;
        for(const row of rows) {
          const d=row.normalizedData;if(row.status!=="VALID"||!d)continue;
          let result:Array<{id:string}>;
          if(String(batch.sourceType)==="BANK_STATEMENT") {
            result=await tx.unsafe<{id:string}[]>("INSERT INTO bank_statement_entries (workspace_id,business_id,batch_id,import_row_id,account_name,account_number,currency,transaction_date,value_date,narration,reference,debit_minor,credit_minor,running_balance_minor,classification,fingerprint) VALUES ($1,$2,$3,$4,$5,$6,'KES',$7,$8,$9,$10,$11::bigint,$12::bigint,$13::bigint,$14,$15) ON CONFLICT (business_id,fingerprint) DO NOTHING RETURNING id",
              [String(batch.workspaceId),businessId,batchId,row.id,nullableString((batch.sourceMetadata as Record<string,unknown>)["account name"]),nullableString((batch.sourceMetadata as Record<string,unknown>)["account number"]),requiredString(d.transactionDate),nullableString(d.valueDate),requiredString(d.narration),nullableString(d.reference),requiredString(d.debitMinor),requiredString(d.creditMinor),nullableString(d.runningBalanceMinor),requiredString(d.classification),requiredString(d.fingerprint)]);
          } else {
            result=await tx.unsafe<{id:string}[]>("INSERT INTO etims_records (workspace_id,business_id,batch_id,import_row_id,report_type,transaction_type,invoice_date,invoice_number,cu_invoice_number,counterparty_pin,counterparty_name,description,taxable_minor,vat_minor,total_minor,fingerprint) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::bigint,$14::bigint,$15::bigint,$16) ON CONFLICT (business_id,fingerprint) DO NOTHING RETURNING id",
              [String(batch.workspaceId),businessId,batchId,row.id,requiredString(d.reportType),requiredString(d.transactionType),requiredString(d.invoiceDate),nullableString(d.invoiceNumber),nullableString(d.cuInvoiceNumber),nullableString(d.counterpartyPin),nullableString(d.counterpartyName),nullableString(d.description),requiredString(d.taxableMinor),requiredString(d.vatMinor),requiredString(d.totalMinor),requiredString(d.fingerprint)]);
          }
          if(result.length)inserted++;else duplicates++;
        }
        const rejected=rows.filter(r=>r.status==="REJECTED").length;
        const completed=await tx.unsafe("UPDATE accountant_import_batches SET status='COMPLETED',accepted_rows=$3,rejected_rows=$4,duplicate_rows=$5,completed_at=now() WHERE business_id=$1 AND id=$2 RETURNING "+returningFields,[businessId,batchId,inserted,rejected,duplicates]) as Record<string,unknown>[];
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'ACCOUNTANT_IMPORT_CONFIRMED','ACCOUNTANT_IMPORT_BATCH',$3,$4::jsonb)",
          [businessId,userId,batchId,JSON.stringify({sourceType:batch.sourceType,inserted,duplicates,rejected})]);
        return completed[0]?normalize(completed[0]):null;
      });
    },
    async recordEvidenceReview(input) {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period))throw new ValidationError("Period must use YYYY-MM format.");
      if(input.note.trim().length<4)throw new ValidationError("Add a short note explaining the review.");
      if((input.reviewType==="MPESA_SETTLEMENT"||input.reviewType==="BANK_ENTRY")&&!input.bankEntryId)throw new ValidationError("A bank entry is required for this review.");
      if(input.reviewType==="BANK_STATEMENT"&&(!input.batchId||input.status!=="EXPLAINED"))throw new ValidationError("A bank statement import batch is required and its balance variance can only be marked explained.");
      if(input.reviewType==="BANK_STATEMENT"&&(input.bankEntryId||input.etimsRecordId))throw new ValidationError("A statement-level balance review cannot be attached to a transaction or invoice.");
      if(input.reviewType!=="BANK_STATEMENT"&&input.batchId)throw new ValidationError("A statement batch can only be used for a statement-level review.");
      if((input.reviewType==="ETIMS_BANK"||input.reviewType==="ETIMS_RECORD")&&!input.etimsRecordId)throw new ValidationError("An eTIMS record is required for this review.");
      if(input.reviewType==="ETIMS_BANK"&&!input.bankEntryId)throw new ValidationError("A bank entry is required for an eTIMS bank match.");
      if(input.status==="CONFIRMED"&&!["MPESA_SETTLEMENT","ETIMS_BANK"].includes(input.reviewType))throw new ValidationError("Only evidence matches can be confirmed.");
      return sql.begin(async tx=>{
        const access=await tx.unsafe("SELECT b.workspace_id AS workspaceid,b.timezone FROM businesses b WHERE b.id=$1 AND b.is_active=true AND ("+manage+") LIMIT 1",[input.businessId,input.userId]) as Array<{workspaceid:string;timezone:string}>;
        if(!access[0])return null;
        let bank:{transactiondate:string;creditminor:string;debitminor:string;classification:string}|null=null;
        let etims:{invoicedate:string;reporttype:string;transactiontype:string;totalminor:string}|null=null;
        if(input.bankEntryId){
          const rows=await tx.unsafe("SELECT transaction_date::text AS transactiondate,credit_minor::text AS creditminor,debit_minor::text AS debitminor,classification FROM bank_statement_entries WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.bankEntryId]) as Array<{transactiondate:string;creditminor:string;debitminor:string;classification:string}>;
          bank=rows[0]??null;if(!bank)throw new NotFoundError("Bank entry not found in this business.");
          if(bank.transactiondate.slice(0,7)!==input.period)throw new ValidationError("Bank entry does not belong to the selected period.");
        }
        if(input.etimsRecordId){
          const rows=await tx.unsafe("SELECT invoice_date::text AS invoicedate,report_type AS reporttype,transaction_type AS transactiontype,total_minor::text AS totalminor FROM etims_records WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.etimsRecordId]) as Array<{invoicedate:string;reporttype:string;transactiontype:string;totalminor:string}>;
          etims=rows[0]??null;if(!etims)throw new NotFoundError("eTIMS record not found in this business.");
          if(etims.invoicedate.slice(0,7)!==input.period)throw new ValidationError("eTIMS record does not belong to the selected period.");
        }
        let batch:{periodstart:string|null;sourcemetadata:Record<string,unknown>;status:string}|null=null;
        if(input.batchId){
          const batches=await tx.unsafe("SELECT period_start::text AS periodstart,source_metadata AS sourcemetadata,status FROM accountant_import_batches WHERE business_id=$1 AND id=$2 AND source_type='BANK_STATEMENT' FOR UPDATE",[input.businessId,input.batchId]) as Array<{periodstart:string|null;sourcemetadata:Record<string,unknown>;status:string}>;
          batch=batches[0]??null;
          if(!batch)throw new NotFoundError("Bank statement import not found in this business.");
          if(batch.status!=="COMPLETED")throw new ValidationError("Only a confirmed bank statement can have its balance variance reviewed.");
          if(batch.periodstart&&batch.periodstart.slice(0,7)!==input.period)throw new ValidationError("Bank statement does not belong to the selected period.");
          const mismatches=batch.sourcemetadata?.balance_mismatch_rows;
          if(!Array.isArray(mismatches)||mismatches.length===0)throw new ValidationError("This bank statement has no running-balance variance to explain.");
          if(input.reviewType!=="BANK_STATEMENT"||input.status!=="EXPLAINED")throw new ValidationError("A bank statement balance variance can only be marked explained.");
        }
        const ids=[...new Set(input.matchedMpesaTransactionIds)];
        if(input.status==="CONFIRMED"&&input.reviewType==="MPESA_SETTLEMENT"){
          if(!bank||bank.classification!=="MPESA_SETTLEMENT"||ids.length===0)throw new ValidationError("Select the M-Pesa receipts that make up this bank settlement.");
          const rows=await tx.unsafe("SELECT count(*)::int AS receiptcount,COALESCE(sum(t.amount_minor),0)::text AS totals FROM transactions t WHERE t.business_id=$1 AND t.id=ANY($2::uuid[]) AND t.transaction_type='PAYMENT' AND t.direction='CREDIT' AND t.reversal_of_transaction_id IS NULL AND NOT EXISTS(SELECT 1 FROM transactions reversed WHERE reversed.business_id=t.business_id AND reversed.reversal_of_transaction_id=t.id) AND (t.transaction_at AT TIME ZONE $4::text)::date BETWEEN ($3::date - interval '1 day') AND ($3::date + interval '1 day')",[input.businessId,ids,bank.transactiondate,access[0].timezone]) as Array<{receiptcount:number;totals:string}>;
          if(Number(rows[0]?.receiptcount??0)!==ids.length||BigInt(rows[0]?.totals??"0")!==BigInt(bank.creditminor))throw new ConflictError("The selected M-Pesa receipts do not belong to this client/date window or do not add up to the bank settlement.");
        }
        if(input.status==="CONFIRMED"&&input.reviewType==="ETIMS_BANK"){
          if(!bank||!etims||etims.transactiontype==="CREDIT_NOTE")throw new ValidationError("A sales or purchase document and its bank entry are required.");
          const expected=etims.reporttype==="SALES"?bank.creditminor:bank.debitminor;
          if(BigInt(expected)!==BigInt(etims.totalminor))throw new ConflictError("The bank amount and eTIMS document total do not agree. Record an explanation instead of confirming this match.");
        }
        const subjectKey=input.reviewType==="BANK_STATEMENT"?"BATCH:"+input.batchId:
          input.reviewType==="ETIMS_RECORD"?"ETIMS:"+input.etimsRecordId:
          input.reviewType==="ETIMS_BANK"?"ETIMS:"+input.etimsRecordId+":BANK:"+input.bankEntryId:
          "BANK:"+input.bankEntryId;
        const previous=await tx.unsafe("SELECT id,status,note FROM accountant_evidence_reviews WHERE business_id=$1 AND review_type=$2 AND subject_key=$3 FOR UPDATE",[input.businessId,input.reviewType,subjectKey]) as Array<{id:string;status:string;note:string}>;
        const saved=await tx.unsafe("INSERT INTO accountant_evidence_reviews (workspace_id,business_id,period,subject_key,review_type,bank_entry_id,etims_record_id,batch_id,matched_mpesa_transaction_ids,status,note,reviewed_by,reviewed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,now()) ON CONFLICT (business_id,review_type,subject_key) DO UPDATE SET period=EXCLUDED.period,bank_entry_id=EXCLUDED.bank_entry_id,etims_record_id=EXCLUDED.etims_record_id,batch_id=EXCLUDED.batch_id,matched_mpesa_transaction_ids=EXCLUDED.matched_mpesa_transaction_ids,status=EXCLUDED.status,note=EXCLUDED.note,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=now(),updated_at=now() RETURNING id,status,reviewed_at::text AS reviewedat",
          [access[0].workspaceid,input.businessId,input.period,subjectKey,input.reviewType,input.bankEntryId,input.etimsRecordId,input.batchId,JSON.stringify(ids),input.status,input.note.trim(),input.userId]) as Array<{id:string;status:string;reviewedat:string}>;
        if(!saved[0])throw new Error("Evidence review was not saved.");
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data) VALUES ($1,$2,$3,'ACCOUNTANT_EVIDENCE_REVIEW',$4,$5::jsonb,$6::jsonb)",
          [input.businessId,input.userId,input.status==="CONFIRMED"?"ACCOUNTANT_EVIDENCE_MATCH_CONFIRMED":"ACCOUNTANT_EVIDENCE_REVIEWED",saved[0].id,JSON.stringify(previous[0]??null),JSON.stringify({period:input.period,reviewType:input.reviewType,status:input.status,bankEntryId:input.bankEntryId,etimsRecordId:input.etimsRecordId,matchedMpesaTransactionIds:ids,note:input.note.trim()})]);
        return {id:saved[0].id,status:saved[0].status,reviewedAt:new Date(saved[0].reviewedat).toISOString()};
      });
    },
    async getEvidence(businessId,period,userId) {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw new ValidationError("Period must use YYYY-MM format.");
      const start=period+"-01";const end=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10);
      const access=await sql.unsafe("SELECT b.id,b.timezone FROM businesses b WHERE b.id=$1 AND ("+view+")",[businessId,userId]) as Array<{id:string;timezone:string}>;if(!access.length)return null;
      const bankRows=await sql.unsafe("SELECT x.id,x.transaction_date::text AS transactiondate,x.narration,x.reference,x.debit_minor::text AS debitminor,x.credit_minor::text AS creditminor,x.classification,EXISTS(SELECT 1 FROM accountant_evidence_reviews rv WHERE rv.business_id=x.business_id AND rv.bank_entry_id=x.id AND rv.status IN ('CONFIRMED','EXPLAINED')) AS isreviewed FROM bank_statement_entries x WHERE x.business_id=$1 AND x.transaction_date BETWEEN $2 AND $3 ORDER BY x.transaction_date",[businessId,start,end]) as Array<{id:string;transactiondate:string;narration:string;reference:string|null;debitminor:string;creditminor:string;classification:NormalizedBankEntry["classification"];isreviewed:boolean}>;
      const bankEntries=bankRows.map(row=>({id:row.id,transactionDate:row.transactiondate,narration:row.narration,reference:row.reference,debitMinor:row.debitminor,creditMinor:row.creditminor,classification:row.classification,isReviewed:row.isreviewed}));
      const etimsRows=await sql.unsafe(`SELECT e.id,e.report_type AS reporttype,e.transaction_type AS transactiontype,e.invoice_date::text AS invoicedate,e.invoice_number AS invoicenumber,e.cu_invoice_number AS cuinvoicenumber,e.total_minor::text AS totalminor,
        (jsonb_array_length(COALESCE(r.error_details,'[]'::jsonb))>0 AND NOT EXISTS(
          SELECT 1 FROM accountant_evidence_reviews rv
          WHERE rv.business_id=e.business_id AND rv.etims_record_id=e.id
            AND rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'
        )) AS hasreviewissue
        FROM etims_records e
        LEFT JOIN accountant_import_rows r ON r.id=e.import_row_id AND r.business_id=e.business_id
        WHERE e.business_id=$1 AND e.invoice_date BETWEEN $2 AND $3
        ORDER BY e.invoice_date`,[businessId,start,end]) as Array<{id:string;reporttype:"SALES"|"PURCHASES";transactiontype:"SALE"|"PURCHASE"|"CREDIT_NOTE";invoicedate:string;invoicenumber:string|null;cuinvoicenumber:string|null;totalminor:string;hasreviewissue:boolean}>;
      const etimsRecords=etimsRows.map(row=>({id:row.id,reportType:row.reporttype,transactionType:row.transactiontype,invoiceDate:row.invoicedate,invoiceNumber:row.invoicenumber,cuInvoiceNumber:row.cuinvoicenumber,totalMinor:row.totalminor,hasReviewIssue:row.hasreviewissue}));

      const mpesaRows=await sql.unsafe("SELECT t.id,(t.transaction_at AT TIME ZONE $4::text)::date::text AS transactiondate,t.receipt_code AS receiptcode,t.amount_minor::text AS amountminor FROM transactions t WHERE t.business_id=$1 AND t.transaction_type='PAYMENT' AND t.direction='CREDIT' AND t.reversal_of_transaction_id IS NULL AND NOT EXISTS(SELECT 1 FROM transactions reversed WHERE reversed.business_id=t.business_id AND reversed.reversal_of_transaction_id=t.id) AND t.transaction_at >= (($2::date - interval '1 day')::timestamp AT TIME ZONE $4::text) AND t.transaction_at < (($3::date + interval '2 days')::timestamp AT TIME ZONE $4::text) ORDER BY t.transaction_at",[businessId,start,end,access[0]!.timezone]) as Array<{id:string;transactiondate:string;receiptcode:string|null;amountminor:string}>;
      const mpesaReceipts=mpesaRows.map(row=>({id:row.id,transactionDate:row.transactiondate,receiptCode:row.receiptcode,amountMinor:row.amountminor}));
      return {bankEntries,etimsRecords,mpesaReceipts};
    },
    async listWorkspaceCloses(workspaceId,period,userId) {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw new ValidationError("Period must use YYYY-MM format.");
      const membership=await sql.unsafe("SELECT id FROM workspaces WHERE id=$1 AND EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=$1 AND wm.user_id=$2)",[workspaceId,userId]);
      if(!membership.length)return null;
      const start=period+"-01";const end=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10);
      const data=await sql.unsafe(`
        SELECT
          b.id AS "businessId",
          b.name AS "businessName",
          b.timezone AS "timezone",
          (EXISTS(SELECT 1 FROM workspace_memberships wmr WHERE wmr.workspace_id=b.workspace_id AND wmr.user_id=$5 AND wmr.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships bmr WHERE bmr.business_id=b.id AND bmr.user_id=$5 AND bmr.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))) AS "canManage",
          (EXISTS(SELECT 1 FROM workspace_memberships wrr WHERE wrr.workspace_id=b.workspace_id AND wrr.user_id=$5 AND wrr.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships brr WHERE brr.business_id=b.id AND brr.user_id=$5 AND brr.role='BUSINESS_ADMIN')) AS "canReview",
          EXISTS(SELECT 1 FROM workspace_memberships wlr WHERE wlr.workspace_id=b.workspace_id AND wlr.user_id=$5 AND wlr.role IN ('OWNER','ADMIN')) AS "canLock",
          c.status,
          c.notes,
          c.signed_off_at AS "signedOffAt",
          (SELECT count(*)::int FROM transactions t
            WHERE t.business_id=b.id AND t.transaction_type='PAYMENT' AND t.direction='CREDIT'
              AND t.transaction_at >= ($2::date::timestamp AT TIME ZONE b.timezone) AND t.transaction_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone)) AS "mpesaTransactions",
          (SELECT count(*)::int FROM accountant_import_batches i
            WHERE i.business_id=b.id AND i.source_type='BANK_STATEMENT' AND i.status='COMPLETED'
              AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "bankStatements",
          (SELECT count(*)::int FROM accountant_import_batches i
            WHERE i.business_id=b.id AND i.source_type='ETIMS_SALES' AND i.status='COMPLETED'
              AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "etimsSalesReports",
          (SELECT count(*)::int FROM accountant_import_batches i
            WHERE i.business_id=b.id AND i.source_type='ETIMS_PURCHASES' AND i.status='COMPLETED'
              AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "etimsPurchaseReports",
          (SELECT count(*)::int FROM bank_statement_entries x
            WHERE x.business_id=b.id AND x.transaction_date BETWEEN $2::date AND $3::date) AS "bankEntries",
          (SELECT count(*)::int FROM bank_statement_entries x
            WHERE x.business_id=b.id AND x.transaction_date BETWEEN $2::date AND $3::date
              AND x.classification NOT IN ('BANK_FEE','MPESA_SETTLEMENT')
              AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                WHERE rv.business_id=x.business_id AND rv.bank_entry_id=x.id AND rv.status IN ('CONFIRMED','EXPLAINED'))) AS "unmatchedBankEntries",
          (SELECT count(*)::int FROM etims_records x
            LEFT JOIN accountant_import_rows ir ON ir.id=x.import_row_id AND ir.business_id=x.business_id
            WHERE x.business_id=b.id AND x.invoice_date BETWEEN $2::date AND $3::date
              AND (
                (jsonb_array_length(COALESCE(ir.error_details,'[]'::jsonb))>0
                  AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                    WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                      AND rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))
                OR (x.transaction_type<>'CREDIT_NOTE'
                  AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                    WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                      AND ((rv.review_type='ETIMS_BANK' AND rv.status IN ('CONFIRMED','EXPLAINED'))
                        OR (rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))))
              )) AS "etimsReviewFindings",
          (SELECT count(*)::int FROM exceptions e
            WHERE e.business_id=b.id AND e.status IN ('OPEN','IN_REVIEW')
              AND (
                EXISTS(SELECT 1 FROM transactions et WHERE et.business_id=e.business_id AND et.id=e.transaction_id
                  AND et.transaction_at >= ($2::date::timestamp AT TIME ZONE b.timezone)
                  AND et.transaction_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone))
                OR EXISTS(SELECT 1 FROM invoices ei WHERE ei.business_id=e.business_id AND ei.id=e.invoice_id
                  AND ei.issue_date BETWEEN $2::date AND $3::date)
                OR (e.transaction_id IS NULL AND e.invoice_id IS NULL
                  AND e.created_at >= ($2::date::timestamp AT TIME ZONE b.timezone)
                  AND e.created_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone))
              )) AS "openExceptions",
          (SELECT COALESCE(sum(jsonb_array_length(i.source_metadata->'balance_mismatch_rows')),0)::int
            FROM accountant_import_batches i
            WHERE i.business_id=b.id AND i.source_type='BANK_STATEMENT' AND i.status='COMPLETED'
              AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date
              AND jsonb_array_length(COALESCE(i.source_metadata->'balance_mismatch_rows','[]'::jsonb))>0
              AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                WHERE rv.business_id=i.business_id AND rv.batch_id=i.id
                  AND rv.review_type='BANK_STATEMENT' AND rv.status='EXPLAINED')) AS "bankBalanceMismatches",
          (SELECT COALESCE(sum(i.rejected_rows),0)::int
            FROM accountant_import_batches i
            WHERE i.business_id=b.id AND i.status='COMPLETED'
              AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "rejectedImportRows"
        FROM businesses b
        LEFT JOIN month_end_closes c ON c.workspace_id=b.workspace_id AND c.business_id=b.id AND c.period=$1
        WHERE b.workspace_id=$4 AND b.is_active=true
          AND EXISTS(
            SELECT 1 FROM workspace_memberships wm
            LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=wm.user_id
            WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$5
              AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
          )
        ORDER BY b.name
      `,[period,start,end,workspaceId,userId]) as Array<Record<string,unknown>>;
      return data.map(row=>{
        const counts={mpesaTransactions:Number(row.mpesaTransactions),bankStatements:Number(row.bankStatements),etimsSalesReports:Number(row.etimsSalesReports),etimsPurchaseReports:Number(row.etimsPurchaseReports),bankEntries:Number(row.bankEntries),unmatchedBankEntries:Number(row.unmatchedBankEntries),etimsRecords:Number(row.etimsRecords),etimsReviewFindings:Number(row.etimsReviewFindings),openExceptions:Number(row.openExceptions),bankBalanceMismatches:Number(row.bankBalanceMismatches),rejectedImportRows:Number(row.rejectedImportRows)};
        return {businessId:String(row.businessId),businessName:String(row.businessName),timezone:String(row.timezone || "Africa/Nairobi"),status:String(row.status||"NOT_STARTED") as BusinessCloseSummary["status"],notes:row.notes==null?null:String(row.notes),readiness:blockers(counts),counts,signedOffAt:row.signedOffAt?new Date(row.signedOffAt as Date|string).toISOString():null,canManage:Boolean(row.canManage),canReview:Boolean(row.canReview),canLock:Boolean(row.canLock)};
      });
    },
    async saveClose(input) {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period))throw new ValidationError("Period must use YYYY-MM format.");
      return sql.begin(async tx=>{
        const access=await tx.unsafe("SELECT b.workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND b.is_active=true AND ("+manage+") FOR UPDATE",[input.businessId,input.userId]) as Array<{workspaceId:string}>;
        if(!access[0])return false;
        const prior=await tx.unsafe("SELECT status,notes FROM month_end_closes WHERE workspace_id=$1 AND business_id=$2 AND period=$3 FOR UPDATE",[access[0].workspaceId,input.businessId,input.period]) as Array<{status:string;notes:string|null}>;
        if(input.status==="READY_FOR_FILING"||input.status==="CLOSED") {
          const start=input.period+"-01";
          const end=new Date(Date.UTC(Number(input.period.slice(0,4)),Number(input.period.slice(5,7)),0)).toISOString().slice(0,10);
          const rows=await tx.unsafe(`
            SELECT
              (SELECT count(*)::int FROM transactions t WHERE t.business_id=b.id AND t.transaction_type='PAYMENT' AND t.direction='CREDIT' AND t.transaction_at >= ($2::date::timestamp AT TIME ZONE b.timezone) AND t.transaction_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone)) AS "mpesaTransactions",
              (SELECT count(*)::int FROM accountant_import_batches i WHERE i.business_id=b.id AND i.source_type='BANK_STATEMENT' AND i.status='COMPLETED' AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "bankStatements",
              (SELECT count(*)::int FROM accountant_import_batches i WHERE i.business_id=b.id AND i.source_type='ETIMS_SALES' AND i.status='COMPLETED' AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "etimsSalesReports",
              (SELECT count(*)::int FROM accountant_import_batches i WHERE i.business_id=b.id AND i.source_type='ETIMS_PURCHASES' AND i.status='COMPLETED' AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "etimsPurchaseReports",
              (SELECT count(*)::int FROM bank_statement_entries x WHERE x.business_id=b.id AND x.transaction_date BETWEEN $2::date AND $3::date AND x.classification NOT IN ('BANK_FEE','MPESA_SETTLEMENT') AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv WHERE rv.business_id=x.business_id AND rv.bank_entry_id=x.id AND rv.status IN ('CONFIRMED','EXPLAINED'))) AS "unmatchedBankEntries",
              (SELECT count(*)::int FROM etims_records x
            LEFT JOIN accountant_import_rows ir ON ir.id=x.import_row_id AND ir.business_id=x.business_id
            WHERE x.business_id=b.id AND x.invoice_date BETWEEN $2::date AND $3::date
              AND (
                (jsonb_array_length(COALESCE(ir.error_details,'[]'::jsonb))>0
                  AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                    WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                      AND rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))
                OR (x.transaction_type<>'CREDIT_NOTE'
                  AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                    WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                      AND ((rv.review_type='ETIMS_BANK' AND rv.status IN ('CONFIRMED','EXPLAINED'))
                        OR (rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))))
              )) AS "etimsReviewFindings",
              (SELECT count(*)::int FROM exceptions e WHERE e.business_id=b.id AND e.status IN ('OPEN','IN_REVIEW')
                AND (
                  EXISTS(SELECT 1 FROM transactions et WHERE et.business_id=e.business_id AND et.id=e.transaction_id
                    AND et.transaction_at >= ($2::date::timestamp AT TIME ZONE b.timezone)
                    AND et.transaction_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone))
                  OR EXISTS(SELECT 1 FROM invoices ei WHERE ei.business_id=e.business_id AND ei.id=e.invoice_id
                    AND ei.issue_date BETWEEN $2::date AND $3::date)
                  OR (e.transaction_id IS NULL AND e.invoice_id IS NULL
                    AND e.created_at >= ($2::date::timestamp AT TIME ZONE b.timezone)
                    AND e.created_at < (($3::date + interval '1 day')::timestamp AT TIME ZONE b.timezone))
                )) AS "openExceptions",
              (SELECT COALESCE(sum(jsonb_array_length(i.source_metadata->'balance_mismatch_rows')),0)::int FROM accountant_import_batches i WHERE i.business_id=b.id AND i.source_type='BANK_STATEMENT' AND i.status='COMPLETED' AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date AND jsonb_array_length(COALESCE(i.source_metadata->'balance_mismatch_rows','[]'::jsonb))>0 AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv WHERE rv.business_id=i.business_id AND rv.batch_id=i.id AND rv.review_type='BANK_STATEMENT' AND rv.status='EXPLAINED')) AS "bankBalanceMismatches",
              (SELECT COALESCE(sum(i.rejected_rows),0)::int FROM accountant_import_batches i WHERE i.business_id=b.id AND i.status='COMPLETED' AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "rejectedImportRows"
            FROM businesses b WHERE b.id=$1
          `,[input.businessId,start,end]) as Array<Record<string,unknown>>;
          const row=rows[0]??{};
          const readiness=blockers({
            mpesaTransactions:Number(row.mpesaTransactions),bankStatements:Number(row.bankStatements),
            etimsSalesReports:Number(row.etimsSalesReports),etimsPurchaseReports:Number(row.etimsPurchaseReports),
            unmatchedBankEntries:Number(row.unmatchedBankEntries),etimsReviewFindings:Number(row.etimsReviewFindings),
            openExceptions:Number(row.openExceptions),bankBalanceMismatches:Number(row.bankBalanceMismatches),
            rejectedImportRows:Number(row.rejectedImportRows),
          });
          if(!readiness.ready)throw new ConflictError("This period still has close blockers: "+readiness.blockers.map(item=>item.label).join(" "));
        }
        await tx.unsafe("INSERT INTO month_end_closes (workspace_id,business_id,period,status,notes,signed_off_by,signed_off_at,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$6,$6) ON CONFLICT (workspace_id,business_id,period) DO UPDATE SET status=EXCLUDED.status,notes=EXCLUDED.notes,signed_off_by=EXCLUDED.signed_off_by,signed_off_at=EXCLUDED.signed_off_at,updated_by=EXCLUDED.updated_by,updated_at=now()",
          [access[0].workspaceId,input.businessId,input.period,input.status,input.notes,input.status==="CLOSED"?input.userId:null,input.status==="CLOSED"?new Date():null]);
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data) VALUES ($1,$2,$3,'MONTH_END_CLOSE',NULL,$4::jsonb,$5::jsonb)",
          [input.businessId,input.userId,prior[0]?.status==="CLOSED"&&input.status!=="CLOSED"?"MONTH_END_CLOSE_REOPENED":"MONTH_END_CLOSE_UPDATED",JSON.stringify(prior[0]??null),JSON.stringify({period:input.period,status:input.status,notes:input.notes})]);
        return true;
      });
    },
  };
}
