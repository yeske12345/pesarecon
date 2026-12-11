import type { DatabaseClient } from "@ujumu/database";
import { ConflictError, NotFoundError, ValidationError } from "@ujumu/shared";
import { suggestBankMatches } from "./bank-reconciliation.domain.js";

export interface BankMatchEntry {
  id: string; transactionDate: string; narration: string; reference: string | null;
  debitMinor: string; creditMinor: string; classification: string;
  matchId: string | null; matchTargetType: "INVOICE" | "EXPENSE" | null;
  matchTargetLabel: string | null; matchStatus: "CONFIRMED" | "UNLINKED" | null;
}
export interface BankMatchInvoice {
  id: string; invoiceNumber: string; paymentReference: string | null; customerName: string | null;
  issueDate: string; dueDate: string | null; amountDueMinor: string; paidMinor: string; outstandingMinor: string;
}
export interface BankMatchExpense {
  id: string; expenseDate: string; supplier: string | null; description: string; amountMinor: string; status: "RECORDED" | "PAID";
}
export interface BankReconciliationResult {
  period: string; bankEntries: BankMatchEntry[]; invoices: BankMatchInvoice[]; expenses: BankMatchExpense[];
  suggestions: ReturnType<typeof suggestBankMatches>;
  matches: Array<{ id:string; bankEntryId:string; targetType:"INVOICE"|"EXPENSE"; targetId:string;
    targetLabel:string; status:"CONFIRMED"|"UNLINKED"; note:string; matchedAt:string;
    unlinkedAt:string|null; unlinkReason:string|null }>;
}
export interface BankMatchInput {
  businessId:string; period:string; userId:string; bankEntryId:string; targetType:"INVOICE"|"EXPENSE"; targetId:string; note:string;
}
export interface BankUnlinkInput { businessId:string; period:string; userId:string; matchId:string; reason:string }
export interface BankReconciliationRepository {
  get(businessId:string,period:string,userId:string):Promise<BankReconciliationResult|null>;
  confirm(input:BankMatchInput):Promise<{id:string;status:string;matchedAt:string}|null>;
  unlink(input:BankUnlinkInput):Promise<{id:string;status:string;unlinkedAt:string}|null>;
}

function validPeriod(value:string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new ValidationError("Period must use YYYY-MM format.");
}
function periodEnd(period:string) {
  return new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10);
}
const managePredicate = "(EXISTS (SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2 AND wm.role IN ('OWNER','ADMIN')) OR EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2 AND bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')))";
const viewPredicate = "(EXISTS (SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2) OR EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2))";

export function createPostgresBankReconciliationRepository(database:DatabaseClient):BankReconciliationRepository {
  const sql=database.sql;
  return {
    async get(businessId,period,userId) {
      validPeriod(period);
      const end=periodEnd(period);
      const allowed=await sql.unsafe("SELECT b.id FROM businesses b WHERE b.id=$1 AND b.is_active=true AND "+viewPredicate,[businessId,userId]);
      if(!allowed.length)return null;
      const bankEntries=await sql.unsafe<BankMatchEntry[]>(
        "SELECT x.id,x.transaction_date::text AS \"transactionDate\",x.narration,x.reference,x.debit_minor::text AS \"debitMinor\",x.credit_minor::text AS \"creditMinor\",x.classification,m.id AS \"matchId\",m.target_type AS \"matchTargetType\",CASE WHEN m.target_type='INVOICE' THEN i.invoice_number WHEN m.target_type='EXPENSE' THEN COALESCE(e.supplier,e.description) END AS \"matchTargetLabel\",m.status AS \"matchStatus\" FROM bank_statement_entries x LEFT JOIN bank_reconciliation_matches m ON m.business_id=x.business_id AND m.bank_entry_id=x.id AND m.status='CONFIRMED' LEFT JOIN invoices i ON i.business_id=m.business_id AND i.id=m.invoice_id LEFT JOIN expenses e ON e.business_id=m.business_id AND e.id=m.expense_id WHERE x.business_id=$1 AND x.transaction_date BETWEEN $2::date AND $3::date ORDER BY x.transaction_date,x.id",
        [businessId,period+"-01",end]
      );
      const invoices=await sql.unsafe<BankMatchInvoice[]>(
        "SELECT i.id,i.invoice_number AS \"invoiceNumber\",i.payment_reference AS \"paymentReference\",COALESCE(c.name,i.customer_name) AS \"customerName\",i.issue_date::text AS \"issueDate\",i.due_date::text AS \"dueDate\",i.amount_due_minor::text AS \"amountDueMinor\",COALESCE(balance.paid,0)::text AS \"paidMinor\",GREATEST(i.amount_due_minor-COALESCE(balance.paid,0),0)::text AS \"outstandingMinor\" FROM invoices i LEFT JOIN customers c ON c.business_id=i.business_id AND c.id=i.customer_id LEFT JOIN LATERAL (SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed,0),0)),0)::bigint AS paid FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON TRUE WHERE a.business_id=i.business_id AND a.invoice_id=i.id) balance ON TRUE WHERE i.business_id=$1 AND i.issue_date<=$2::date AND i.status NOT IN ('DRAFT','VOID') AND GREATEST(i.amount_due_minor-COALESCE(balance.paid,0),0)>0 AND NOT EXISTS (SELECT 1 FROM bank_reconciliation_matches m WHERE m.business_id=i.business_id AND m.invoice_id=i.id AND m.status='CONFIRMED') ORDER BY i.due_date NULLS LAST,i.issue_date,i.invoice_number LIMIT 250",
        [businessId,end]
      );
      const expenses=await sql.unsafe<BankMatchExpense[]>(
        "SELECT e.id,e.expense_date::text AS \"expenseDate\",e.supplier,e.description,e.amount_minor::text AS \"amountMinor\",e.status FROM expenses e WHERE e.business_id=$1 AND e.expense_date<=$2::date AND e.status IN ('RECORDED','PAID') AND NOT EXISTS (SELECT 1 FROM bank_reconciliation_matches m WHERE m.business_id=e.business_id AND m.expense_id=e.id AND m.status='CONFIRMED') ORDER BY e.expense_date DESC,e.created_at DESC LIMIT 250",
        [businessId,end]
      );
      const matches=await sql.unsafe<BankReconciliationResult["matches"]>(
        "SELECT m.id,m.bank_entry_id AS \"bankEntryId\",m.target_type AS \"targetType\",COALESCE(m.invoice_id,m.expense_id) AS \"targetId\",CASE WHEN m.target_type='INVOICE' THEN i.invoice_number ELSE COALESCE(e.supplier,e.description) END AS \"targetLabel\",m.status,m.note,m.matched_at::text AS \"matchedAt\",m.unlinked_at::text AS \"unlinkedAt\",m.unlink_reason AS \"unlinkReason\" FROM bank_reconciliation_matches m LEFT JOIN invoices i ON i.business_id=m.business_id AND i.id=m.invoice_id LEFT JOIN expenses e ON e.business_id=m.business_id AND e.id=m.expense_id WHERE m.business_id=$1 AND m.period=$2 ORDER BY m.created_at DESC",
        [businessId,period]
      );
      return {period,bankEntries,invoices,expenses,matches,suggestions:suggestBankMatches({bankEntries,invoices,expenses})};
    },
    async confirm(input) {
      validPeriod(input.period);
      if(input.note.trim().length<4)throw new ValidationError("Add a short note for this bank match.");
      return sql.begin(async tx=>{
        const business=await tx.unsafe("SELECT b.workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND b.is_active=true AND "+managePredicate+" LIMIT 1",[input.businessId,input.userId]);
        if(!business[0])return null;
        const rows=await tx.unsafe("SELECT transaction_date::text AS \"transactionDate\",debit_minor::text AS \"debitMinor\",credit_minor::text AS \"creditMinor\" FROM bank_statement_entries WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.bankEntryId]);
        const bank=rows[0];
        if(!bank)throw new NotFoundError("Bank entry not found in this business.");
        if(bank.transactionDate.slice(0,7)!==input.period)throw new ValidationError("Bank entry does not belong to the selected period.");
        if(input.targetType==="INVOICE") {
          if(BigInt(bank.creditMinor)<=0n||BigInt(bank.debitMinor)!==0n)throw new ConflictError("Only a bank credit can be matched to an invoice.");
          const target=await tx.unsafe("SELECT i.status,GREATEST(i.amount_due_minor-COALESCE(balance.paid,0),0)::text AS outstanding FROM invoices i LEFT JOIN LATERAL (SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed,0),0)),0)::bigint AS paid FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0)::bigint AS reversed FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON TRUE WHERE a.business_id=i.business_id AND a.invoice_id=i.id) balance ON TRUE WHERE i.business_id=$1 AND i.id=$2 FOR UPDATE OF i",[input.businessId,input.targetId]);
          if(!target[0]||["DRAFT","VOID"].includes(target[0].status))throw new NotFoundError("An issued invoice in this business is required.");
          if(BigInt(target[0].outstanding)<=0n||BigInt(target[0].outstanding)!==BigInt(bank.creditMinor))throw new ConflictError("Bank credit must equal the invoice's exact outstanding balance. Use payment allocations for partial payments.");
        } else {
          if(BigInt(bank.debitMinor)<=0n||BigInt(bank.creditMinor)!==0n)throw new ConflictError("Only a bank debit can be matched to an expense.");
          const target=await tx.unsafe("SELECT expense_date::text AS \"expenseDate\",amount_minor::text AS amount,status FROM expenses WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.targetId]);
          if(!target[0]||!["RECORDED","PAID"].includes(target[0].status))throw new NotFoundError("A recorded or paid expense in this business is required.");
          if(target[0].expenseDate>bank.transactionDate||BigInt(target[0].amount)!==BigInt(bank.debitMinor))throw new ConflictError("Bank debit must post on or after the expense date and equal its exact amount.");
        }
        const duplicate=await tx.unsafe("SELECT id FROM bank_reconciliation_matches WHERE business_id=$1 AND status='CONFIRMED' AND (bank_entry_id=$2 OR (target_type=$3 AND COALESCE(invoice_id,expense_id)=$4)) FOR UPDATE",[input.businessId,input.bankEntryId,input.targetType,input.targetId]);
        if(duplicate.length)throw new ConflictError("This bank entry or target already has an active match.");
        const inserted=await tx.unsafe("INSERT INTO bank_reconciliation_matches (workspace_id,business_id,period,bank_entry_id,target_type,invoice_id,expense_id,status,note,matched_by,matched_at) VALUES ($1,$2,$3,$4,$5,$6,$7,'CONFIRMED',$8,$9,now()) RETURNING id,matched_at::text AS \"matchedAt\"",[business[0].workspaceId,input.businessId,input.period,input.bankEntryId,input.targetType,input.targetType==="INVOICE"?input.targetId:null,input.targetType==="EXPENSE"?input.targetId:null,input.note.trim(),input.userId]);
        const match=inserted[0]!;
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'BANK_RECONCILIATION_MATCH_CONFIRMED','BANK_RECONCILIATION_MATCH',$3,$4::jsonb)",[input.businessId,input.userId,match.id,JSON.stringify({period:input.period,bankEntryId:input.bankEntryId,targetType:input.targetType,targetId:input.targetId,note:input.note.trim(),evidenceOnly:true,noPosting:true})]);
        return {id:match.id,status:"CONFIRMED",matchedAt:new Date(match.matchedAt).toISOString()};
      });
    },
    async unlink(input) {
      validPeriod(input.period);
      if(input.reason.trim().length<4)throw new ValidationError("Provide a reason for unlinking this match.");
      return sql.begin(async tx=>{
        const allowed=await tx.unsafe("SELECT b.id FROM businesses b WHERE b.id=$1 AND "+managePredicate,[input.businessId,input.userId]);
        if(!allowed.length)return null;
        const rows=await tx.unsafe("SELECT status,period FROM bank_reconciliation_matches WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.matchId]);
        if(!rows[0]||rows[0].period!==input.period)throw new NotFoundError("Bank match not found in this period.");
        if(rows[0].status!=="CONFIRMED")throw new ConflictError("Only an active bank match can be unlinked.");
        const updated=await tx.unsafe("UPDATE bank_reconciliation_matches SET status='UNLINKED',unlinked_by=$3,unlinked_at=now(),unlink_reason=$4,updated_at=now() WHERE business_id=$1 AND id=$2 RETURNING unlinked_at::text AS \"unlinkedAt\"",[input.businessId,input.matchId,input.userId,input.reason.trim()]);
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'BANK_RECONCILIATION_MATCH_UNLINKED','BANK_RECONCILIATION_MATCH',$3,$4::jsonb)",[input.businessId,input.userId,input.matchId,JSON.stringify({period:input.period,reason:input.reason.trim()})]);
        return {id:input.matchId,status:"UNLINKED",unlinkedAt:new Date(updated[0]!.unlinkedAt).toISOString()};
      });
    },
  };
}
