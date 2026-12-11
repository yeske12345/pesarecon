import type { DatabaseClient } from "@ujumu/database";
import { ValidationError } from "@ujumu/shared";
import { DEFAULT_REPORT_ACCENT_COLOR } from "./reports.branding.js";
import type { ReportBranding, ReportColumn, ReportDataset, ReportFilters, ReportType, ReportsRepository } from "./reports.service.js";

type Row = Record<string, unknown>;
type BusinessInfo = { name: string; currency: string; timezone: string; branding: ReportBranding };
const MAX_EXPORT_ROWS = 50_000;
const LIMIT = MAX_EXPORT_ROWS + 1;

function text(value: unknown): string { return value === null || value === undefined ? "" : String(value); }
function dateTime(value: unknown): string { return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString(); }
function money(value: unknown, currency: string): string {
  const minor = BigInt(String(value ?? "0"));
  const sign = minor < 0n ? "-" : "";
  const absolute = minor < 0n ? -minor : minor;
  const major = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${currency} ${major}.${(absolute % 100n).toString().padStart(2, "0")}`;
}
function periodLabel(filters: ReportFilters): string {
  if (filters.from && filters.to) return `${filters.from} to ${filters.to}`;
  if (filters.from) return `From ${filters.from}`;
  if (filters.to) return `Through ${filters.to}`;
  return "All time";
}
function assertRowLimit(rows: Row[]): void {
  if (rows.length > MAX_EXPORT_ROWS) throw new ValidationError(`This report exceeds ${MAX_EXPORT_ROWS.toLocaleString()} rows. Narrow the date range and try again.`);
}

const summaryColumns: ReportColumn[] = [
  { key: "metric", header: "Metric" },
  { key: "value", header: "Value" },
  { key: "period", header: "Period" },
];
const invoiceColumns: ReportColumn[] = [
  { key: "invoiceNumber", header: "Invoice Number" },
  { key: "customerName", header: "Customer" },
  { key: "issueDate", header: "Issue Date" },
  { key: "dueDate", header: "Due Date" },
  { key: "invoiceAmount", header: "Invoice Amount" },
  { key: "paidAmount", header: "Paid" },
  { key: "outstandingAmount", header: "Outstanding" },
  { key: "status", header: "Status" },
  { key: "paymentReference", header: "Payment Reference" },
  { key: "sourceFilename", header: "Source File" },
  { key: "sourceRowNumber", header: "Source Row" },
];
const paymentColumns: ReportColumn[] = [
  { key: "receiptCode", header: "M-Pesa Receipt" },
  { key: "occurredAt", header: "Transaction Date" },
  { key: "payerName", header: "Payer" },
  { key: "payerPhoneMasked", header: "Payer Phone (Masked)" },
  { key: "accountLabel", header: "Payment Account" },
  { key: "reference", header: "Account Reference" },
  { key: "paymentAmount", header: "Payment Amount" },
  { key: "allocatedAmount", header: "Allocated" },
  { key: "reversedAmount", header: "Reversed" },
  { key: "unallocatedAmount", header: "Unallocated" },
  { key: "latestOutcome", header: "Latest Matching Outcome" },
  { key: "sourceFilename", header: "Source File" },
  { key: "sourceRowNumber", header: "Source Row" },
];
const auditColumns: ReportColumn[] = [
  { key: "occurredAt", header: "Occurred At" },
  { key: "action", header: "Action" },
  { key: "entityType", header: "Entity Type" },
  { key: "entityId", header: "Entity ID" },
  { key: "actorName", header: "Actor" },
  { key: "requestId", header: "Request ID" },
];

export function createPostgresReportsRepository(database: DatabaseClient): ReportsRepository {
  const { sql } = database;

  async function businessInfo(businessId: string, userId: string): Promise<BusinessInfo | null> {
    const rows = await sql.unsafe<Row[]>(
      `SELECT b.name,b.currency,b.timezone,w.name AS workspace_name,rb.practice_name,rb.accent_color,rb.footer_note
       FROM businesses b
       INNER JOIN workspaces w ON w.id=b.workspace_id
       INNER JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$1
       LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$1
       LEFT JOIN workspace_report_branding rb ON rb.workspace_id=b.workspace_id
       WHERE b.id=$2 AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1`,
      [userId, businessId],
    );
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      name: text(row.name),
      currency: text(row.currency).trim() || "KES",
      timezone: text(row.timezone) || "Africa/Nairobi",
      branding: {
        practiceName: text(row.practice_name) || text(row.workspace_name) || "Ujumu",
        accentColor: text(row.accent_color) || DEFAULT_REPORT_ACCENT_COLOR,
        footerNote: row.footer_note === null || row.footer_note === undefined ? null : text(row.footer_note),
      },
    };
  }

  return {
    async exportReport(businessId, userId, reportType, filters) {
      const business = await businessInfo(businessId, userId);
      if (!business) return null;
      const params = [businessId, filters.from ?? null, filters.to ?? null];
      const timestampParams = [...params, business.timezone];
      let columns: ReportColumn[];
      let rows: Row[];

      if (reportType === "SUMMARY") {
        const [summary] = await sql.unsafe<Row[]>(`
          WITH allocation_totals AS (
            SELECT a.business_id,a.transaction_id,SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)) AS allocated_minor
            FROM allocations a LEFT JOIN LATERAL (
              SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar
              WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id
            ) r ON true WHERE a.business_id=$1 GROUP BY a.business_id,a.transaction_id
          ), reversal_totals AS (
            SELECT business_id,reversal_of_transaction_id AS transaction_id,SUM(amount_minor) AS reversed_minor
            FROM transactions WHERE business_id=$1 AND reversal_of_transaction_id IS NOT NULL GROUP BY business_id,reversal_of_transaction_id
          ), transaction_totals AS (
            SELECT t.id,t.amount_minor,COALESCE(at.allocated_minor,0) AS allocated_minor,COALESCE(rt.reversed_minor,0) AS reversed_minor,
              GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0) AS unallocated_minor,
              EXISTS(SELECT 1 FROM exceptions e WHERE e.business_id=t.business_id AND e.transaction_id=t.id AND e.exception_type='OVERPAYMENT' AND e.status IN ('OPEN','IN_REVIEW')) AS is_overpayment
            FROM transactions t LEFT JOIN allocation_totals at ON at.business_id=t.business_id AND at.transaction_id=t.id
            LEFT JOIN reversal_totals rt ON rt.business_id=t.business_id AND rt.transaction_id=t.id
            WHERE t.business_id=$1 AND t.transaction_type='PAYMENT' AND t.direction='CREDIT'
              AND ($2::date IS NULL OR COALESCE(t.transaction_at,t.created_at)>=($2::date::timestamp AT TIME ZONE ($4::text)))
              AND ($3::date IS NULL OR COALESCE(t.transaction_at,t.created_at)<(($3::date+1)::timestamp AT TIME ZONE ($4::text)))
          ), invoice_totals AS (
            SELECT i.id,i.amount_due_minor,i.status,COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(ar.reversed_minor,0),0)),0) AS paid_minor
            FROM invoices i LEFT JOIN allocations a ON a.business_id=i.business_id AND a.invoice_id=i.id
            LEFT JOIN LATERAL (SELECT COALESCE(SUM(x.amount_minor),0) AS reversed_minor FROM allocation_reversals x WHERE x.business_id=a.business_id AND x.allocation_id=a.id) ar ON true
            WHERE i.business_id=$1 AND ($2::date IS NULL OR i.issue_date>=$2::date) AND ($3::date IS NULL OR i.issue_date<=$3::date)
            GROUP BY i.id
          )
          SELECT COALESCE((SELECT SUM(amount_minor) FROM transaction_totals),0)::text AS total_imported_minor,
            COALESCE((SELECT SUM(LEAST(amount_minor,reversed_minor)) FROM transaction_totals),0)::text AS reversed_minor,
            COALESCE((SELECT SUM(GREATEST(amount_minor-LEAST(amount_minor,reversed_minor),0)) FROM transaction_totals),0)::text AS net_received_minor,
            COALESCE((SELECT SUM(allocated_minor) FROM transaction_totals),0)::text AS matched_minor,
            COALESCE((SELECT SUM(CASE WHEN is_overpayment THEN 0 ELSE unallocated_minor END) FROM transaction_totals),0)::text AS unmatched_minor,
            COALESCE((SELECT SUM(unallocated_minor) FROM transaction_totals WHERE is_overpayment),0)::text AS overpayments_minor,
            COALESCE((SELECT SUM(GREATEST(amount_due_minor-paid_minor,0)) FROM invoice_totals WHERE status NOT IN ('VOID','DRAFT')),0)::text AS outstanding_invoices_minor,
            COALESCE((SELECT COUNT(*) FROM invoice_totals WHERE status NOT IN ('VOID','DRAFT') AND paid_minor>0 AND paid_minor<amount_due_minor),0)::text AS partial_invoices_count,
            (SELECT COUNT(*) FROM exceptions e WHERE e.business_id=$1 AND e.status IN ('OPEN','IN_REVIEW')
              AND ($2::date IS NULL OR e.created_at>=($2::date::timestamp AT TIME ZONE ($4::text))) AND ($3::date IS NULL OR e.created_at<(($3::date+1)::timestamp AT TIME ZONE ($4::text))))::text AS open_exceptions_count
        `, timestampParams);
        const netReceived = BigInt(text(summary?.net_received_minor));
        const matched = BigInt(text(summary?.matched_minor));
        const basisPoints = netReceived > 0n ? Number((matched * 10_000n) / netReceived) : 0;
        const metrics: Array<[string, string]> = [
          ["Gross imported payment volume", money(summary?.total_imported_minor, business.currency)],
          ["Linked reversal volume", money(summary?.reversed_minor, business.currency)],
          ["Net payment volume after reversals", money(summary?.net_received_minor, business.currency)],
          ["Effectively allocated volume", money(summary?.matched_minor, business.currency)],
          ["Unmatched payment volume", money(summary?.unmatched_minor, business.currency)],
          ["Outstanding invoice balance", money(summary?.outstanding_invoices_minor, business.currency)],
          ["Overpayment value awaiting review", money(summary?.overpayments_minor, business.currency)],
          ["Partially paid invoices", text(summary?.partial_invoices_count)],
          ["Open exceptions", text(summary?.open_exceptions_count)],
          ["Allocation completion of net payment volume", `${Math.floor(basisPoints / 100)}.${String(basisPoints % 100).padStart(2, "0")}%`],
        ];
        columns = summaryColumns;
        rows = metrics.map(([metric, value]) => ({ metric, value, period: periodLabel(filters) }));
      } else if (reportType === "OUTSTANDING_INVOICES") {
        columns = invoiceColumns;
        rows = await sql.unsafe<Row[]>(`
          SELECT i.invoice_number AS invoice_number,COALESCE(c.name,i.customer_name,'Unlinked customer') AS customer_name,
            i.issue_date::text AS issue_date,i.due_date::text AS due_date,i.amount_due_minor::text AS invoice_amount_minor,
            COALESCE(balance.paid_minor,0)::text AS paid_minor,GREATEST(i.amount_due_minor-COALESCE(balance.paid_minor,0),0)::text AS outstanding_minor,
            CASE WHEN COALESCE(balance.paid_minor,0)>0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END AS status,
            i.payment_reference AS payment_reference,ib.original_filename AS source_filename,ir.row_number::text AS source_row_number
          FROM invoices i LEFT JOIN customers c ON c.business_id=i.business_id AND c.id=i.customer_id
          LEFT JOIN import_rows ir ON ir.business_id=i.business_id AND ir.id=i.import_row_id
          LEFT JOIN import_batches ib ON ib.business_id=ir.business_id AND ib.id=ir.import_batch_id
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0) AS paid_minor
            FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true
            WHERE a.business_id=i.business_id AND a.invoice_id=i.id
          ) balance ON true
          WHERE i.business_id=$1 AND i.status NOT IN ('VOID','DRAFT') AND GREATEST(i.amount_due_minor-COALESCE(balance.paid_minor,0),0)>0
            AND ($2::date IS NULL OR i.issue_date>=$2::date) AND ($3::date IS NULL OR i.issue_date<=$3::date)
          ORDER BY i.due_date NULLS LAST,i.issue_date,i.invoice_number,i.id LIMIT ${LIMIT}
        `, params);
        assertRowLimit(rows);
        rows = rows.map((row) => ({
          invoiceNumber: text(row.invoice_number), customerName: text(row.customer_name), issueDate: text(row.issue_date), dueDate: text(row.due_date),
          invoiceAmount: money(row.invoice_amount_minor, business.currency), paidAmount: money(row.paid_minor, business.currency),
          outstandingAmount: money(row.outstanding_minor, business.currency), status: text(row.status), paymentReference: text(row.payment_reference),
          sourceFilename: text(row.source_filename), sourceRowNumber: text(row.source_row_number),
        }));
      } else if (reportType === "UNALLOCATED_PAYMENTS") {
        columns = paymentColumns;
        rows = await sql.unsafe<Row[]>(`
          WITH allocation_totals AS (
            SELECT a.business_id,a.transaction_id,SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)) AS allocated_minor
            FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true
            WHERE a.business_id=$1 GROUP BY a.business_id,a.transaction_id
          ), reversal_totals AS (
            SELECT business_id,reversal_of_transaction_id AS transaction_id,SUM(amount_minor) AS reversed_minor
            FROM transactions WHERE business_id=$1 AND reversal_of_transaction_id IS NOT NULL GROUP BY business_id,reversal_of_transaction_id
          ), latest_result AS (
            SELECT DISTINCT ON (business_id,transaction_id) business_id,transaction_id,outcome
            FROM reconciliation_results WHERE business_id=$1 ORDER BY business_id,transaction_id,created_at DESC,id DESC
          )
          SELECT t.receipt_code AS receipt_code,COALESCE(t.transaction_at,t.created_at) AS occurred_at,COALESCE(t.payer_name,'Unknown payer') AS payer_name,
            CASE WHEN t.payer_phone IS NULL OR t.payer_phone='' THEN '' ELSE '••••'||RIGHT(REGEXP_REPLACE(t.payer_phone,'[^0-9]','','g'),4) END AS payer_phone_masked,
            COALESCE(pa.display_name,pa.account_identifier) AS account_label,t.account_reference AS reference,t.amount_minor::text AS payment_amount_minor,
            COALESCE(at.allocated_minor,0)::text AS allocated_minor,COALESCE(rt.reversed_minor,0)::text AS reversed_minor,
            GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0)::text AS unallocated_minor,
            COALESCE(lr.outcome,'NOT_RUN') AS latest_outcome,ib.original_filename AS source_filename,ir.row_number::text AS source_row_number
          FROM transactions t INNER JOIN payment_accounts pa ON pa.business_id=t.business_id AND pa.id=t.payment_account_id
          LEFT JOIN allocation_totals at ON at.business_id=t.business_id AND at.transaction_id=t.id
          LEFT JOIN reversal_totals rt ON rt.business_id=t.business_id AND rt.transaction_id=t.id
          LEFT JOIN latest_result lr ON lr.business_id=t.business_id AND lr.transaction_id=t.id
          LEFT JOIN import_rows ir ON ir.business_id=t.business_id AND ir.id=t.import_row_id
          LEFT JOIN import_batches ib ON ib.business_id=ir.business_id AND ib.id=ir.import_batch_id
          WHERE t.business_id=$1 AND t.transaction_type='PAYMENT' AND t.direction='CREDIT'
            AND ($2::date IS NULL OR COALESCE(t.transaction_at,t.created_at)>=($2::date::timestamp AT TIME ZONE ($4::text)))
            AND ($3::date IS NULL OR COALESCE(t.transaction_at,t.created_at)<(($3::date+1)::timestamp AT TIME ZONE ($4::text)))
            AND GREATEST(t.amount_minor-COALESCE(at.allocated_minor,0)-COALESCE(rt.reversed_minor,0),0)>0
          ORDER BY occurred_at DESC,t.id DESC LIMIT ${LIMIT}
        `, timestampParams);
        assertRowLimit(rows);
        rows = rows.map((row) => ({
          receiptCode: text(row.receipt_code), occurredAt: dateTime(row.occurred_at), payerName: text(row.payer_name), payerPhoneMasked: text(row.payer_phone_masked),
          accountLabel: text(row.account_label), reference: text(row.reference), paymentAmount: money(row.payment_amount_minor, business.currency),
          allocatedAmount: money(row.allocated_minor, business.currency), reversedAmount: money(row.reversed_minor, business.currency),
          unallocatedAmount: money(row.unallocated_minor, business.currency), latestOutcome: text(row.latest_outcome),
          sourceFilename: text(row.source_filename), sourceRowNumber: text(row.source_row_number),
        }));
      } else {
        columns = auditColumns;
        rows = await sql.unsafe<Row[]>(`
          SELECT a.created_at AS occurred_at,a.action,a.entity_type AS entity_type,a.entity_id::text AS entity_id,
            CASE WHEN a.actor_user_id IS NULL THEN 'System' ELSE COALESCE(u.full_name,'Former user') END AS actor_name,a.request_id::text AS request_id
          FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id
          WHERE a.business_id=$1 AND ($2::date IS NULL OR a.created_at>=($2::date::timestamp AT TIME ZONE ($4::text)))
            AND ($3::date IS NULL OR a.created_at<(($3::date+1)::timestamp AT TIME ZONE ($4::text)))
          ORDER BY a.created_at DESC,a.id DESC LIMIT ${LIMIT}
        `, timestampParams);
        assertRowLimit(rows);
        rows = rows.map((row) => ({ occurredAt: dateTime(row.occurred_at), action: text(row.action), entityType: text(row.entity_type), entityId: text(row.entity_id), actorName: text(row.actor_name), requestId: text(row.request_id) }));
      }

      return {
        businessId,
        businessName: business.name,
        currency: business.currency,
        reportType,
        periodLabel: periodLabel(filters),
        columns,
        rows: rows as Array<Record<string, string | null>>,
        branding: business.branding,
      };
    },
  };
}
