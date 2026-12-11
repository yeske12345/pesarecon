import type { DatabaseClient } from "@ujumu/database";
import type { ExceptionPreviewItem, ReconciliationSummaryMetrics, TransactionPreviewItem } from "@ujumu/shared";
import type { LedgerDashboard, LedgerFilters, LedgerRepository, LedgerTransaction, LedgerTransactionPage } from "./ledger.service.js";

type Row = Record<string, unknown>;
function iso(value: unknown): string { return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString(); }
function money(value: unknown): string { return String(value ?? "0"); }
function mapTransaction(row: Row): LedgerTransaction {
  return {
    id:String(row.id), businessId:String(row.businessId), paymentAccountId:String(row.paymentAccountId),
    receiptCode:String(row.receiptCode ?? ""), transactionType:row.transactionType as LedgerTransaction["transactionType"], direction:row.direction as LedgerTransaction["direction"],
    occurredAt:iso(row.occurredAt), payerName:String(row.payerName ?? "Unknown payer"), payerPhoneMasked:String(row.payerPhoneMasked ?? ""),
    reference:row.reference == null ? null : String(row.reference), accountLabel:String(row.accountLabel ?? "Payment account"),
    amountMinor:money(row.amountMinor), allocatedMinor:money(row.allocatedMinor), reversedMinor:money(row.reversedMinor), unallocatedMinor:money(row.unallocatedMinor),
    status:row.status as LedgerTransaction["status"], reversalOfTransactionId:row.reversalOfTransactionId == null ? null : String(row.reversalOfTransactionId), currency:String(row.currency), sourceImportBatchId:row.sourceImportBatchId == null ? null : String(row.sourceImportBatchId),
    sourceRowNumber:row.sourceRowNumber == null ? null : Number(row.sourceRowNumber), sourceFilename:row.sourceFilename == null ? null : String(row.sourceFilename),
  };
}
const transactionCtes = `
  WITH allocation_totals AS (
    SELECT a.business_id,a.transaction_id,SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)) AS allocated_minor
    FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true
    GROUP BY a.business_id,a.transaction_id
  ), reversal_totals AS (
    SELECT business_id,reversal_of_transaction_id AS transaction_id,SUM(amount_minor) AS reversed_minor
    FROM transactions WHERE reversal_of_transaction_id IS NOT NULL GROUP BY business_id,reversal_of_transaction_id
  ), latest_result AS (
    SELECT DISTINCT ON (rr.business_id,rr.transaction_id) rr.business_id,rr.transaction_id,rr.outcome
    FROM reconciliation_results rr ORDER BY rr.business_id,rr.transaction_id,rr.created_at DESC,rr.id DESC
  ), ledger_rows AS (
    SELECT t.id,t.business_id AS "businessId",t.payment_account_id AS "paymentAccountId",t.receipt_code AS "receiptCode",
      t.transaction_type AS "transactionType",t.direction,t.reversal_of_transaction_id AS "reversalOfTransactionId",t.amount_minor::text AS "amountMinor",t.currency,
      COALESCE(at.allocated_minor,0)::text AS "allocatedMinor",COALESCE(rt.reversed_minor,0)::text AS "reversedMinor",
      CASE WHEN t.transaction_type='PAYMENT' AND t.direction='CREDIT' THEN GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0) ELSE 0 END::text AS "unallocatedMinor",
      COALESCE(t.payer_name,'Unknown payer') AS "payerName",t.payer_phone AS "payerPhone",
      CASE WHEN t.payer_phone IS NULL OR t.payer_phone='' THEN '' ELSE '••••' || RIGHT(REGEXP_REPLACE(t.payer_phone,'[^0-9]','','g'),4) END AS "payerPhoneMasked",
      t.account_reference AS reference,COALESCE(pa.display_name,pa.account_identifier) AS "accountLabel",
      COALESCE(t.transaction_at,t.created_at) AS "occurredAt",business_timezone.timezone AS "businessTimezone",ib.id AS "sourceImportBatchId",ir.row_number AS "sourceRowNumber",ib.original_filename AS "sourceFilename",
      CASE
        WHEN t.transaction_type IN ('REVERSAL','REFUND') THEN
          CASE WHEN t.reversal_of_transaction_id IS NULL THEN 'REVERSAL_REVIEW' ELSE 'LINKED_REVERSAL' END
        WHEN t.transaction_type<>'PAYMENT' AND t.direction='DEBIT' THEN 'OUTGOING'
        WHEN t.transaction_type<>'PAYMENT' OR t.direction<>'CREDIT' THEN 'NOT_ALLOCATABLE'
        WHEN COALESCE(rt.reversed_minor,0)>=t.amount_minor AND COALESCE(rt.reversed_minor,0)>0 THEN 'REVERSED'
        WHEN COALESCE(rt.reversed_minor,0)>0 THEN 'PARTIALLY_REVERSED'
        WHEN COALESCE(at.allocated_minor,0)>=t.amount_minor THEN 'MATCHED'
        WHEN COALESCE(at.allocated_minor,0)>0 THEN 'PARTIALLY_ALLOCATED'
        WHEN lr.outcome IN ('SUGGESTED','AMBIGUOUS') THEN 'SUGGESTED' ELSE 'UNMATCHED' END AS status
    FROM transactions t INNER JOIN payment_accounts pa ON pa.business_id=t.business_id AND pa.id=t.payment_account_id
    INNER JOIN businesses business_timezone ON business_timezone.id=t.business_id
    LEFT JOIN allocation_totals at ON at.business_id=t.business_id AND at.transaction_id=t.id
    LEFT JOIN reversal_totals rt ON rt.business_id=t.business_id AND rt.transaction_id=t.id
    LEFT JOIN latest_result lr ON lr.business_id=t.business_id AND lr.transaction_id=t.id
    LEFT JOIN import_rows ir ON ir.business_id=t.business_id AND ir.id=t.import_row_id
    LEFT JOIN import_batches ib ON ib.business_id=ir.business_id AND ib.id=ir.import_batch_id
    WHERE t.business_id=$1
  )`;

const transactionFilterSql = `
    ($2::text IS NULL OR "receiptCode" ILIKE '%'||$2||'%' OR "payerName" ILIKE '%'||$2||'%' OR COALESCE("payerPhone",'') ILIKE '%'||$2||'%' OR COALESCE(reference,'') ILIKE '%'||$2||'%' OR "accountLabel" ILIKE '%'||$2||'%')
    AND ($3::varchar IS NULL OR status=$3)
    AND ($4::date IS NULL OR "occurredAt" >= ($4::date::timestamp AT TIME ZONE "businessTimezone"))
    AND ($5::date IS NULL OR "occurredAt" < (($5::date + 1)::timestamp AT TIME ZONE "businessTimezone"))
    AND ($6::bigint IS NULL OR "amountMinor"::bigint >= $6::bigint)
    AND ($7::bigint IS NULL OR "amountMinor"::bigint <= $7::bigint)
  `;

export function createPostgresLedgerRepository(database: DatabaseClient): LedgerRepository {
  const {sql}=database;
  async function canRead(businessId:string,userId:string):Promise<boolean> {
    const rows=await sql.unsafe("SELECT true AS allowed FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$1 LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$1 WHERE b.id=$2 AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1",[userId,businessId]);
    return rows.length>0;
  }
  async function transactionRows(businessId:string,filters:LedgerFilters,limit:number,offset:number):Promise<Row[]> {
    const values = [businessId, filters.search?.trim() || null, filters.status ?? null, filters.from ?? null, filters.to ?? null, filters.minAmountMinor ?? null, filters.maxAmountMinor ?? null];
    return sql.unsafe<Row[]>(transactionCtes+` SELECT * FROM ledger_rows WHERE ${transactionFilterSql} ORDER BY "occurredAt" DESC,id DESC LIMIT $8 OFFSET $9`,[...values,limit,offset]);
  }
  return {
    async listTransactions(businessId,userId,filters) {
      if (!(await canRead(businessId,userId))) return null;
      const values = [businessId, filters.search?.trim() || null, filters.status ?? null, filters.from ?? null, filters.to ?? null, filters.minAmountMinor ?? null, filters.maxAmountMinor ?? null];
      const [count] = await sql.unsafe<{total:number}[]>(transactionCtes+` SELECT COUNT(*)::int AS total FROM ledger_rows WHERE ${transactionFilterSql}`,values);
      const rows=await transactionRows(businessId,filters,filters.pageSize,(filters.page-1)*filters.pageSize);
      return {items:rows.map(mapTransaction),page:filters.page,pageSize:filters.pageSize,total:Number(count?.total ?? 0)} satisfies LedgerTransactionPage;
    },
    async dashboard(businessId,userId) {
      if (!(await canRead(businessId,userId))) return null;
      const [summaryRow] = await sql.unsafe<Row[]>(`
        WITH allocation_totals AS (
          SELECT a.business_id,a.transaction_id,SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)) AS allocated_minor
          FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true GROUP BY a.business_id,a.transaction_id
        ), invoice_totals AS (
          SELECT i.business_id,i.id,i.amount_due_minor,i.status,COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0) AS paid_minor
          FROM invoices i LEFT JOIN allocations a ON a.business_id=i.business_id AND a.invoice_id=i.id
          LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true
          WHERE i.business_id=$1 GROUP BY i.business_id,i.id
        ), reversal_totals AS (
          SELECT business_id,reversal_of_transaction_id AS transaction_id,SUM(amount_minor) AS reversed_minor FROM transactions WHERE reversal_of_transaction_id IS NOT NULL GROUP BY business_id,reversal_of_transaction_id
        ), transaction_totals AS (
          SELECT t.id,t.amount_minor,COALESCE(at.allocated_minor,0) AS allocated_minor,COALESCE(rt.reversed_minor,0) AS reversed_minor,
            GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0) AS unallocated_minor,
            EXISTS(SELECT 1 FROM exceptions e WHERE e.business_id=t.business_id AND e.transaction_id=t.id AND e.exception_type='OVERPAYMENT' AND e.status IN ('OPEN','IN_REVIEW')) AS is_overpayment
          FROM transactions t LEFT JOIN allocation_totals at ON at.business_id=t.business_id AND at.transaction_id=t.id LEFT JOIN reversal_totals rt ON rt.business_id=t.business_id AND rt.transaction_id=t.id
          WHERE t.business_id=$1 AND t.transaction_type='PAYMENT' AND t.direction='CREDIT'
        )
        SELECT COALESCE((SELECT SUM(amount_minor) FROM transaction_totals),0)::text AS "totalImportedMinor",
          COALESCE((SELECT SUM(LEAST(amount_minor,reversed_minor)) FROM transaction_totals),0)::text AS "reversedMinor",
          COALESCE((SELECT SUM(allocated_minor) FROM transaction_totals),0)::text AS "matchedMinor",
          COALESCE((SELECT SUM(CASE WHEN is_overpayment THEN 0 ELSE unallocated_minor END) FROM transaction_totals),0)::text AS "unmatchedMinor",
          COALESCE((SELECT SUM(GREATEST(amount_due_minor-paid_minor,0)) FROM invoice_totals WHERE status NOT IN ('VOID','DRAFT')),0)::text AS "outstandingInvoicesMinor",
          COALESCE((SELECT COUNT(*) FROM invoice_totals WHERE status NOT IN ('VOID','DRAFT') AND paid_minor>0 AND paid_minor<amount_due_minor),0)::int AS "partialInvoicesCount",
          COALESCE((SELECT SUM(unallocated_minor) FROM transaction_totals WHERE is_overpayment),0)::text AS "overpaymentsMinor",
          (SELECT COUNT(*)::int FROM exceptions WHERE business_id=$1 AND status IN ('OPEN','IN_REVIEW')) AS "openExceptionsCount"
      `,[businessId]);
      const total=BigInt(String(summaryRow?.totalImportedMinor ?? "0"));
      const reversed=BigInt(String(summaryRow?.reversedMinor ?? "0"));
      const netReceived=total-reversed;
      const matched=BigInt(String(summaryRow?.matchedMinor ?? "0"));
      const summary:ReconciliationSummaryMetrics={businessId,periodLabel:"All time",totalImportedMinor:String(total),reversedMinor:String(reversed),matchedMinor:String(matched),unmatchedMinor:String(summaryRow?.unmatchedMinor ?? "0"),outstandingInvoicesMinor:String(summaryRow?.outstandingInvoicesMinor ?? "0"),partialInvoicesCount:Number(summaryRow?.partialInvoicesCount ?? 0),overpaymentsMinor:String(summaryRow?.overpaymentsMinor ?? "0"),openExceptionsCount:Number(summaryRow?.openExceptionsCount ?? 0),completionBasisPoints:netReceived>0n?Number((matched*10000n)/netReceived):0};
      const recent=await transactionRows(businessId,{page:1,pageSize:8},8,0);
      const exceptions=await sql.unsafe<Row[]>(`SELECT e.id,e.exception_type AS type,e.description AS title,COALESCE(t.receipt_code,i.invoice_number,e.id::text) AS "referenceCode",CASE WHEN t.id IS NOT NULL THEN GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0)::text WHEN i.id IS NOT NULL THEN GREATEST(i.amount_due_minor-COALESCE(it.paid_minor,0),0)::text ELSE '0' END AS "amountMinor",e.created_at AS "detectedAt",e.priority AS severity
        FROM exceptions e LEFT JOIN transactions t ON t.business_id=e.business_id AND t.id=e.transaction_id LEFT JOIN invoices i ON i.business_id=e.business_id AND i.id=e.invoice_id
        LEFT JOIN LATERAL (SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0) AS allocated_minor FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=e.business_id AND a.transaction_id=t.id) at ON true
        LEFT JOIN LATERAL (SELECT COALESCE(SUM(r.amount_minor),0) AS reversed_minor FROM transactions r WHERE r.business_id=t.business_id AND r.reversal_of_transaction_id=t.id) rt ON true
        LEFT JOIN LATERAL (SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0) AS paid_minor FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=e.business_id AND a.invoice_id=i.id) it ON true
        WHERE e.business_id=$1 AND e.status IN ('OPEN','IN_REVIEW') AND (i.id IS NULL OR i.status NOT IN ('VOID','DRAFT')) ORDER BY CASE e.priority WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END,e.created_at DESC LIMIT 5`,[businessId]);
      const openExceptions:ExceptionPreviewItem[]=exceptions.map((row)=>({id:String(row.id),type:row.type as ExceptionPreviewItem["type"],title:String(row.title),referenceCode:String(row.referenceCode),amountMinor:String(row.amountMinor),detectedAt:iso(row.detectedAt),severity:String(row.severity) as ExceptionPreviewItem["severity"]}));
      return {summary,recentTransactions:recent.map(mapTransaction) as TransactionPreviewItem[],openExceptions};
    },
  };
}
