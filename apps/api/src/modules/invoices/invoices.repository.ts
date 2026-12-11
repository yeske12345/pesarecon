import type { DatabaseClient } from "@ujumu/database";
import { ConflictError, ValidationError } from "@ujumu/shared";
import type { CreateInvoiceInput, InvoicePaymentHistoryRecord, InvoiceRecord, InvoicesRepository, UpdateInvoiceInput } from "./invoices.service.js";

function dates<T extends { createdAt: Date | string; updatedAt: Date | string }>(row: T): T & { createdAt: Date; updatedAt: Date } {
  return { ...row, createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt), updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt) };
}
function uniqueViolation(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505"; }
function uniqueViolationMessage(error: unknown): string {
  const constraint = typeof error === "object" && error !== null && "constraint" in error ? String((error as { constraint?: unknown }).constraint ?? "") : "";
  return constraint.includes("payment_reference") ? "This payment reference is already assigned to another invoice in this business." : "An invoice with this number already exists in this business.";
}

export function createPostgresInvoicesRepository(database: DatabaseClient): InvoicesRepository {
  const { sql } = database;
  const selectInvoice = (businessId: string, invoiceId: string, userId: string) => sql<InvoiceRecord[]>`
    SELECT i.id, i.business_id AS "businessId", i.customer_id AS "customerId", COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone", COALESCE(c.email, i.customer_email) AS "customerEmail",
      i.import_row_id AS "importRowId", ib.id AS "sourceImportBatchId", ir.row_number AS "sourceRowNumber", ib.original_filename AS "sourceFilename",
      i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency,
      i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference",
      i.description, CASE WHEN i.status = 'VOID' THEN 'VOID' WHEN i.status = 'DRAFT' THEN 'DRAFT'
        WHEN COALESCE(balance.paid_minor, 0) >= i.amount_due_minor THEN 'PAID'
        WHEN COALESCE(balance.paid_minor, 0) > 0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END AS status,
      COALESCE(balance.paid_minor, 0)::text AS "paidMinor",
      GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)::text AS "outstandingMinor",
      EXISTS (SELECT 1 FROM allocations allocation_check WHERE allocation_check.business_id = i.business_id AND allocation_check.invoice_id = i.id) AS "hasAllocations",
      i.created_at AS "createdAt", i.updated_at AS "updatedAt"
    FROM invoices i
    LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
    LEFT JOIN import_rows ir ON ir.business_id = i.business_id AND ir.id = i.import_row_id
    LEFT JOIN import_batches ib ON ib.business_id = ir.business_id AND ib.id = ir.import_batch_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0)), 0) AS paid_minor
      FROM allocations a
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(ar.amount_minor), 0) AS amount_minor
        FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
      ) reversed ON TRUE
      WHERE a.business_id = i.business_id AND a.invoice_id = i.id
    ) balance ON TRUE
    WHERE i.business_id = ${businessId} AND i.id = ${invoiceId}
      AND EXISTS (
        SELECT 1 FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = i.business_id AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL)
      )
    LIMIT 1
  `;

  return {
    async listForBusiness(businessId, userId, filters = {}) {
      const [access] = await sql<{ id: string }[]>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!access) return null;
      const rows = await sql<InvoiceRecord[]>`
        SELECT i.id, i.business_id AS "businessId", i.customer_id AS "customerId", COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone", COALESCE(c.email, i.customer_email) AS "customerEmail",
          i.import_row_id AS "importRowId", ib.id AS "sourceImportBatchId", ir.row_number AS "sourceRowNumber", ib.original_filename AS "sourceFilename",
          i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency,
          i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference",
          i.description, CASE WHEN i.status = 'VOID' THEN 'VOID' WHEN i.status = 'DRAFT' THEN 'DRAFT'
            WHEN COALESCE(balance.paid_minor, 0) >= i.amount_due_minor THEN 'PAID'
            WHEN COALESCE(balance.paid_minor, 0) > 0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END AS status,
          COALESCE(balance.paid_minor, 0)::text AS "paidMinor",
          GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)::text AS "outstandingMinor",
          EXISTS (SELECT 1 FROM allocations allocation_check WHERE allocation_check.business_id = i.business_id AND allocation_check.invoice_id = i.id) AS "hasAllocations",
          i.created_at AS "createdAt", i.updated_at AS "updatedAt"
        FROM invoices i
        LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
        LEFT JOIN import_rows ir ON ir.business_id = i.business_id AND ir.id = i.import_row_id
        LEFT JOIN import_batches ib ON ib.business_id = ir.business_id AND ib.id = ir.import_batch_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0)), 0) AS paid_minor
          FROM allocations a
          LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor), 0) AS amount_minor FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id) reversed ON TRUE
          WHERE a.business_id = i.business_id AND a.invoice_id = i.id
        ) balance ON TRUE
        WHERE i.business_id = ${businessId}
          AND (${filters.search ?? null}::text IS NULL OR i.invoice_number ILIKE ${`%${filters.search ?? ""}%`} OR COALESCE(c.name, i.customer_name, '') ILIKE ${`%${filters.search ?? ""}%`} OR COALESCE(i.customer_name, '') ILIKE ${`%${filters.search ?? ""}%`})
          AND (${filters.status ?? null}::varchar IS NULL OR CASE WHEN i.status = 'VOID' THEN 'VOID' WHEN i.status = 'DRAFT' THEN 'DRAFT'
            WHEN COALESCE(balance.paid_minor, 0) >= i.amount_due_minor THEN 'PAID'
            WHEN COALESCE(balance.paid_minor, 0) > 0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END = ${filters.status ?? null})
        ORDER BY i.issue_date DESC, i.invoice_number, i.id
      `;
      return rows.map(dates);
    },
    async findForBusiness(businessId, invoiceId, userId) {
      const [row] = await selectInvoice(businessId, invoiceId, userId);
      if (!row) return null;
      const history = await sql<InvoicePaymentHistoryRecord[]>`
        SELECT a.id AS "allocationId", a.transaction_id AS "transactionId", t.receipt_code AS "receiptCode",
          t.transaction_at AS "transactionAt", a.amount_minor::text AS "allocatedMinor",
          COALESCE(SUM(ar.amount_minor), 0)::text AS "reversedMinor",
          GREATEST(a.amount_minor - COALESCE(SUM(ar.amount_minor), 0), 0)::text AS "effectiveMinor",
          a.allocation_type AS "allocationType", a.source, a.created_at AS "allocatedAt", u.full_name AS "allocatedBy",
          COALESCE(jsonb_agg(jsonb_build_object('id', ar.id, 'amountMinor', ar.amount_minor::text, 'reason', ar.reason, 'reversedAt', ar.created_at, 'reversedBy', reversal_user.full_name) ORDER BY ar.created_at) FILTER (WHERE ar.id IS NOT NULL), '[]'::jsonb) AS reversals
        FROM allocations a
        INNER JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
        LEFT JOIN users u ON u.id = a.created_by
        LEFT JOIN allocation_reversals ar ON ar.business_id = a.business_id AND ar.allocation_id = a.id
        LEFT JOIN users reversal_user ON reversal_user.id = ar.reversed_by
        WHERE a.business_id = ${businessId} AND a.invoice_id = ${invoiceId}
        GROUP BY a.id, t.id, u.id
        ORDER BY a.created_at DESC, a.id
      `;
      return { ...dates(row), paymentHistory: history.map((item) => ({ ...item, transactionAt: item.transactionAt ? (item.transactionAt instanceof Date ? item.transactionAt : new Date(item.transactionAt)) : null, allocatedAt: item.allocatedAt instanceof Date ? item.allocatedAt : new Date(item.allocatedAt), reversals: item.reversals.map((reversal) => ({ ...reversal, reversedAt: reversal.reversedAt instanceof Date ? reversal.reversedAt : new Date(reversal.reversedAt) })) })) };
    },
    async createForBusiness(input: CreateInvoiceInput) {
      try {
        return await sql.begin(async (tx) => {
          const [row] = await tx<InvoiceRecord[]>`
            INSERT INTO invoices (business_id, customer_id, customer_name, customer_phone, customer_email, invoice_number, amount_due_minor, currency, issue_date, due_date, payment_reference, description, status)
            SELECT b.id, ${input.customerId ?? null}, COALESCE(c.name, ${input.customerName ?? null}), COALESCE(c.phone, ${input.customerPhone ?? null}), COALESCE(c.email, ${input.customerEmail ?? null}), ${input.invoiceNumber}, ${input.amountDueMinor}::bigint, ${input.currency ?? "KES"}, ${input.issueDate}::date, ${input.dueDate ?? null}::date, ${input.paymentReference ?? null}, ${input.description ?? null}, 'OPEN'
            FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            LEFT JOIN customers c ON c.business_id = b.id AND c.id = ${input.customerId ?? null}
            WHERE b.id = ${input.businessId} AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
              AND (${input.customerId ?? null}::uuid IS NULL OR (c.id IS NOT NULL AND c.archived_at IS NULL))
            RETURNING id, business_id AS "businessId", customer_id AS "customerId", invoice_number AS "invoiceNumber", amount_due_minor::text AS "amountDueMinor", currency, issue_date::text AS "issueDate", due_date::text AS "dueDate", payment_reference AS "paymentReference", description, status, created_at AS "createdAt", updated_at AS "updatedAt"
          `;
          if (!row) return null;
          await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${input.businessId}, ${input.userId}, 'INVOICE_CREATED', 'INVOICE', ${row.id}, ${JSON.stringify({ invoiceNumber: row.invoiceNumber, amountDueMinor: row.amountDueMinor, importRowId: null })}::jsonb)`;
          const [full] = await tx<InvoiceRecord[]>`
            SELECT i.id, i.business_id AS "businessId", i.customer_id AS "customerId", COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone", COALESCE(c.email, i.customer_email) AS "customerEmail", i.import_row_id AS "importRowId", NULL::uuid AS "sourceImportBatchId", NULL::integer AS "sourceRowNumber", NULL::text AS "sourceFilename", i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference", i.description, 'OPEN' AS status, '0' AS "paidMinor", i.amount_due_minor::text AS "outstandingMinor", EXISTS (SELECT 1 FROM allocations allocation_check WHERE allocation_check.business_id=i.business_id AND allocation_check.invoice_id=i.id) AS "hasAllocations", i.created_at AS "createdAt", i.updated_at AS "updatedAt"
            FROM invoices i LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id WHERE i.business_id = ${input.businessId} AND i.id = ${row.id}
          `;
          return full ? dates(full) : null;
        });
      } catch (error) {
        if (uniqueViolation(error)) throw new ConflictError(uniqueViolationMessage(error));
        throw error;
      }
    },
    async updateForBusiness(input: UpdateInvoiceInput) {
      try {
        return await sql.begin(async (tx) => {
          const [existing] = await tx<{ id: string; issueDate: string; dueDate: string | null; hasAllocations: boolean }[]>`
            SELECT i.id, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", EXISTS (SELECT 1 FROM allocations a WHERE a.business_id = i.business_id AND a.invoice_id = i.id) AS "hasAllocations"
            FROM invoices i INNER JOIN businesses b ON b.id = i.business_id
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            WHERE i.business_id = ${input.businessId} AND i.id = ${input.invoiceId} AND i.status <> 'VOID' AND b.is_active = true
              AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
            FOR UPDATE OF i
          `;
          if (!existing) return null;
          if (existing.hasAllocations && ["invoiceNumber", "customerId", "customerName", "customerPhone", "customerEmail", "amountDueMinor", "issueDate"].some((field) => Object.hasOwn(input.changes, field))) {
            throw new ConflictError("Invoice number, customer details, issue date and amount cannot be changed after payment allocations exist.");
          }
          const nextIssueDate = input.changes.issueDate ?? existing.issueDate;
          const nextDueDate = Object.hasOwn(input.changes, "dueDate") ? input.changes.dueDate ?? null : existing.dueDate;
          if (nextDueDate && nextDueDate < nextIssueDate) throw new ValidationError("Due date cannot be earlier than issue date.");
          const [updated] = await tx<InvoiceRecord[]>`
            UPDATE invoices i SET
              invoice_number = COALESCE(${input.changes.invoiceNumber ?? null}, i.invoice_number),
              customer_id = CASE WHEN ${Object.hasOwn(input.changes, "customerId")} THEN ${input.changes.customerId ?? null}::uuid ELSE i.customer_id END,
              customer_name = CASE WHEN ${Object.hasOwn(input.changes, "customerName")} THEN ${input.changes.customerName ?? null} ELSE i.customer_name END,
              customer_phone = CASE WHEN ${Object.hasOwn(input.changes, "customerPhone")} THEN ${input.changes.customerPhone ?? null} ELSE i.customer_phone END,
              customer_email = CASE WHEN ${Object.hasOwn(input.changes, "customerEmail")} THEN ${input.changes.customerEmail ?? null} ELSE i.customer_email END,
              amount_due_minor = COALESCE(${input.changes.amountDueMinor ?? null}::bigint, i.amount_due_minor),
              issue_date = COALESCE(${input.changes.issueDate ?? null}::date, i.issue_date),
              due_date = CASE WHEN ${Object.hasOwn(input.changes, "dueDate")} THEN ${input.changes.dueDate ?? null}::date ELSE i.due_date END,
              payment_reference = CASE WHEN ${Object.hasOwn(input.changes, "paymentReference")} THEN ${input.changes.paymentReference ?? null} ELSE i.payment_reference END,
              description = CASE WHEN ${Object.hasOwn(input.changes, "description")} THEN ${input.changes.description ?? null} ELSE i.description END,
              updated_at = now()
            WHERE i.business_id = ${input.businessId} AND i.id = ${input.invoiceId}
              AND (${input.changes.customerId ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM customers c WHERE c.business_id = i.business_id AND c.id = ${input.changes.customerId ?? null} AND c.archived_at IS NULL))
            RETURNING i.id, i.business_id AS "businessId", i.customer_id AS "customerId", i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference", i.description, i.status, i.created_at AS "createdAt", i.updated_at AS "updatedAt"
          `;
          if (!updated) return null;
          await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${input.businessId}, ${input.userId}, 'INVOICE_UPDATED', 'INVOICE', ${input.invoiceId}, ${JSON.stringify(input.changes)}::jsonb)`;
          const [full] = await tx<InvoiceRecord[]>`
            SELECT i.id, i.business_id AS "businessId", i.customer_id AS "customerId", COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone", COALESCE(c.email, i.customer_email) AS "customerEmail", i.import_row_id AS "importRowId", ib.id AS "sourceImportBatchId", ir.row_number AS "sourceRowNumber", ib.original_filename AS "sourceFilename", i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference", i.description, CASE WHEN COALESCE(balance.paid_minor,0) >= i.amount_due_minor THEN 'PAID' WHEN COALESCE(balance.paid_minor,0) > 0 THEN 'PARTIALLY_PAID' ELSE i.status END AS status, COALESCE(balance.paid_minor,0)::text AS "paidMinor", GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor,0),0)::text AS "outstandingMinor", EXISTS (SELECT 1 FROM allocations allocation_check WHERE allocation_check.business_id=i.business_id AND allocation_check.invoice_id=i.id) AS "hasAllocations", i.created_at AS "createdAt", i.updated_at AS "updatedAt"
            FROM invoices i LEFT JOIN customers c ON c.business_id=i.business_id AND c.id=i.customer_id
            LEFT JOIN import_rows ir ON ir.business_id=i.business_id AND ir.id=i.import_row_id
            LEFT JOIN import_batches ib ON ib.business_id=ir.business_id AND ib.id=ir.import_batch_id
            LEFT JOIN LATERAL (SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(reversed.amount_minor,0),0)),0) AS paid_minor FROM allocations a LEFT JOIN LATERAL (SELECT COALESCE(SUM(ar.amount_minor),0) AS amount_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) reversed ON TRUE WHERE a.business_id=i.business_id AND a.invoice_id=i.id) balance ON TRUE
            WHERE i.business_id=${input.businessId} AND i.id=${input.invoiceId}
          `;
          return full ? dates(full) : null;
        });
      } catch (error) {
        if (uniqueViolation(error)) throw new ConflictError(uniqueViolationMessage(error));
        throw error;
      }
    },
    async voidForBusiness(input) {
      return sql.begin(async (tx) => {
        const [row] = await tx<InvoiceRecord[]>`
          UPDATE invoices i SET status = 'VOID', updated_at = now()
          WHERE i.business_id = ${input.businessId} AND i.id = ${input.invoiceId} AND i.status <> 'VOID'
            AND EXISTS (SELECT 1 FROM businesses b INNER JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=${input.userId} LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=${input.userId} WHERE b.id=i.business_id AND b.is_active=true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')))
            AND NOT EXISTS (SELECT 1 FROM allocations a WHERE a.business_id=i.business_id AND a.invoice_id=i.id AND a.amount_minor > COALESCE((SELECT SUM(ar.amount_minor) FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id),0))
          RETURNING i.id, i.business_id AS "businessId", i.customer_id AS "customerId", COALESCE((SELECT c.name FROM customers c WHERE c.business_id=i.business_id AND c.id=i.customer_id), i.customer_name) AS "customerName", COALESCE((SELECT c.phone FROM customers c WHERE c.business_id=i.business_id AND c.id=i.customer_id), i.customer_phone) AS "customerPhone", COALESCE((SELECT c.email FROM customers c WHERE c.business_id=i.business_id AND c.id=i.customer_id), i.customer_email) AS "customerEmail", i.import_row_id AS "importRowId", (SELECT ir.import_batch_id FROM import_rows ir WHERE ir.business_id=i.business_id AND ir.id=i.import_row_id) AS "sourceImportBatchId", (SELECT ir.row_number FROM import_rows ir WHERE ir.business_id=i.business_id AND ir.id=i.import_row_id) AS "sourceRowNumber", (SELECT ib.original_filename FROM import_batches ib INNER JOIN import_rows ir ON ir.business_id=ib.business_id AND ir.import_batch_id=ib.id WHERE ir.business_id=i.business_id AND ir.id=i.import_row_id) AS "sourceFilename", i.invoice_number AS "invoiceNumber", i.amount_due_minor::text AS "amountDueMinor", i.currency, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.payment_reference AS "paymentReference", i.description, i.status, '0' AS "paidMinor", i.amount_due_minor::text AS "outstandingMinor", EXISTS (SELECT 1 FROM allocations allocation_check WHERE allocation_check.business_id=i.business_id AND allocation_check.invoice_id=i.id) AS "hasAllocations", i.created_at AS "createdAt", i.updated_at AS "updatedAt"
        `;
        if (!row) return null;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${input.businessId}, ${input.userId}, 'INVOICE_VOIDED', 'INVOICE', ${input.invoiceId}, '{}'::jsonb)`;
        return dates(row);
      });
    },
  };
}
