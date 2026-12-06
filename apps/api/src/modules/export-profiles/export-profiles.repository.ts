import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type { ExportEntity } from "./export-profiles.domain.js";
import type {
  ExportCountsResult,
  ExportFilters,
  ExportProfilesRepository,
  ExportRawDataset,
  ExportRawRow,
} from "./export-profiles.service.js";

interface AccessRow {
  businessName: string;
  currency: string;
}

export function createPostgresExportProfilesRepository(
  database: DatabaseClient
): ExportProfilesRepository {
  const { sql } = database;

  async function loadAccess(
    executor: SqlExecutor,
    businessId: string,
    userId: string
  ): Promise<AccessRow | null> {
    const [row] = await executor<AccessRow[]>`
      SELECT b.name AS "businessName", b.currency
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
      LIMIT 1
    `;
    return row ?? null;
  }

  return {
    async listCounts(businessId, userId, filters) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId);
        if (!access) return null;
        const from = filters.from ?? null;
        const to = filters.to ?? null;
        const [expenses] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total FROM expenses
          WHERE business_id = ${businessId} AND status IN ('RECORDED','PAID')
            AND (${from}::text IS NULL OR expense_date >= ${from}::date)
            AND (${to}::text IS NULL OR expense_date <= ${to}::date)
        `;
        const [invoices] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total FROM invoices
          WHERE business_id = ${businessId}
            AND (${from}::text IS NULL OR issue_date >= ${from}::date)
            AND (${to}::text IS NULL OR issue_date <= ${to}::date)
        `;
        const [payments] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total
          FROM allocations a
          INNER JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
          WHERE a.business_id = ${businessId}
            AND (${from}::text IS NULL OR COALESCE(t.transaction_at::date, a.created_at::date) >= ${from}::date)
            AND (${to}::text IS NULL OR COALESCE(t.transaction_at::date, a.created_at::date) <= ${to}::date)
        `;
        const result: ExportCountsResult = {
          businessName: access.businessName,
          counts: {
            EXPENSES: expenses?.total ?? 0,
            INVOICES: invoices?.total ?? 0,
            PAYMENTS: payments?.total ?? 0,
          },
        };
        return result;
      });
    },

    async loadDataset(businessId, userId, entity, filters) {
      const access = await loadAccess(sql, businessId, userId);
      if (!access) return null;
      const from = filters.from ?? null;
      const to = filters.to ?? null;
      let rows: ExportRawRow[] = [];
      if (entity === "EXPENSES") {
        rows = await sql<ExportRawRow[]>`
          SELECT e.id AS "sourceId", e.status, e.expense_date::text AS "expenseDate",
            e.due_date::text AS "dueDate", e.supplier, e.description,
            c.name AS "category", e.amount_minor::text AS "amountMinor", e.currency
          FROM expenses e
          INNER JOIN expense_categories c ON c.business_id = e.business_id AND c.id = e.category_id
          WHERE e.business_id = ${businessId} AND e.status IN ('RECORDED','PAID')
            AND (${from}::text IS NULL OR e.expense_date >= ${from}::date)
            AND (${to}::text IS NULL OR e.expense_date <= ${to}::date)
          ORDER BY e.expense_date, e.id
        `;
      } else if (entity === "INVOICES") {
        rows = await sql<ExportRawRow[]>`
          SELECT i.id AS "sourceId", i.invoice_number AS "invoiceNumber",
            COALESCE(i.customer_name, c.name, '') AS "customerName",
            i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate",
            i.description, i.amount_due_minor::text AS "amountMinor", i.currency,
            i.status, i.payment_reference AS "paymentReference"
          FROM invoices i
          LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
          WHERE i.business_id = ${businessId}
            AND (${from}::text IS NULL OR i.issue_date >= ${from}::date)
            AND (${to}::text IS NULL OR i.issue_date <= ${to}::date)
          ORDER BY i.issue_date, i.id
        `;
      } else {
        rows = await sql<ExportRawRow[]>`
          SELECT a.id AS "sourceId", t.receipt_code AS "receiptCode",
            COALESCE(t.transaction_at::date, a.created_at::date)::text AS "paymentDate",
            COALESCE(i.customer_name, c.name, '') AS "customerName",
            i.invoice_number AS "invoiceNumber",
            t.amount_minor::text AS "paymentAmountMinor",
            a.amount_minor::text AS "allocatedAmountMinor",
            COALESCE(r.reversed_minor, 0)::text AS "reversedAmountMinor",
            t.currency, t.account_reference AS "accountReference",
            a.allocation_type AS "allocationType", a.source,
            CASE WHEN COALESCE(r.reversed_minor, 0) = 0 THEN 'NONE'
              WHEN COALESCE(r.reversed_minor, 0) >= a.amount_minor THEN 'REVERSED'
              ELSE 'PARTIALLY_REVERSED' END AS "reversalStatus"
          FROM allocations a
          INNER JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
          INNER JOIN invoices i ON i.business_id = a.business_id AND i.id = a.invoice_id
          LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0) AS reversed_minor
            FROM allocation_reversals ar
            WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) r ON TRUE
          WHERE a.business_id = ${businessId}
            AND (${from}::text IS NULL OR COALESCE(t.transaction_at::date, a.created_at::date) >= ${from}::date)
            AND (${to}::text IS NULL OR COALESCE(t.transaction_at::date, a.created_at::date) <= ${to}::date)
          ORDER BY COALESCE(t.transaction_at, a.created_at), a.id
        `;
      }
      const dataset: ExportRawDataset = {
        businessName: access.businessName,
        currency: access.currency,
        rows,
      };
      return dataset;
    },

    async auditExport(input) {
      await sql`
        INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, metadata)
        VALUES (${input.businessId}, ${input.userId}, 'ACCOUNTING_EXPORT_DOWNLOADED', 'EXPORT_PROFILE',
          ${JSON.stringify({
            profile: input.profile,
            entity: input.entity,
            rowCount: input.rowCount,
            from: input.filters.from ?? null,
            to: input.filters.to ?? null,
          })}::jsonb)
      `;
    },
  };
}
