import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import type { PaymentPromiseStatus } from "@ujumu/shared";
import { canTransitionPromise, summariseAgeing, type StatementEvent } from "./receivables.domain.js";
import { localDateInTimeZone, type AgeingPromiseSummary, type BusinessIdentity, type CreatePromiseInput, type InvoicePaymentSummary, type InvoicePdfData, type PaymentAccountSummary, type PaymentPromiseRecord, type PromiseFilters, type ReceivablesInvoice, type ReceivablesRepository, type StatementSource, type UpdatePromiseInput } from "./receivables.service.js";

interface AccessRow {
  id: string;
  name: string;
  registrationNumber: string | null;
  businessType: string | null;
  currency: string;
  timezone: string;
  canWrite: boolean;
  practiceName: string | null;
  accentColor: string | null;
  footerNote: string | null;
}

interface PromiseRow {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  promisedAmountMinor: string;
  currency: string;
  promisedDate: string;
  note: string | null;
  status: PaymentPromiseStatus;
  createdBy: string;
  createdByName: string | null;
  updatedBy: string | null;
  completedAt: Date | string | null;
  completedBy: string | null;
  completedByName: string | null;
  isOverdue: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function promiseRecord(row: PromiseRow): PaymentPromiseRecord {
  return {
    ...row,
    completedAt: row.completedAt ? asDate(row.completedAt) : null,
    createdAt: asDate(row.createdAt),
    updatedAt: asDate(row.updatedAt),
  };
}

function identity(row: AccessRow): BusinessIdentity {
  return {
    id: row.id,
    name: row.name,
    registrationNumber: row.registrationNumber,
    businessType: row.businessType,
    currency: row.currency,
    timezone: row.timezone,
    canWrite: row.canWrite,
    branding: { practiceName: row.practiceName, accentColor: row.accentColor, footerNote: row.footerNote },
  };
}

export function createPostgresReceivablesRepository(database: DatabaseClient): ReceivablesRepository {
  const { sql } = database;

  async function access(businessId: string, userId: string): Promise<AccessRow | null> {
    const [row] = await sql<AccessRow[]>`
      SELECT b.id, b.name, b.registration_number AS "registrationNumber", b.business_type AS "businessType",
        b.currency, b.timezone,
        CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT') THEN true ELSE false END AS "canWrite",
        wb.practice_name AS "practiceName", wb.accent_color AS "accentColor", wb.footer_note AS "footerNote"
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      LEFT JOIN workspace_report_branding wb ON wb.workspace_id = b.workspace_id
      WHERE b.id = ${businessId} AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
      LIMIT 1
    `;
    return row ?? null;
  }

  async function loadInvoice(businessId: string, invoiceId: string): Promise<ReceivablesInvoice | null> {
    const [row] = await sql<ReceivablesInvoice[]>`
      SELECT i.id, i.business_id AS "businessId", i.customer_id AS "customerId", i.invoice_number AS "invoiceNumber",
        COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone",
        COALESCE(c.email, i.customer_email) AS "customerEmail", i.amount_due_minor::text AS "amountDueMinor",
        COALESCE(balance.paid_minor, 0)::text AS "paidMinor",
        GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)::text AS "outstandingMinor",
        i.currency, i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate",
        i.payment_reference AS "paymentReference", i.description,
        CASE WHEN i.status = 'VOID' THEN 'VOID' WHEN i.status = 'DRAFT' THEN 'DRAFT'
          WHEN COALESCE(balance.paid_minor, 0) >= i.amount_due_minor THEN 'PAID'
          WHEN COALESCE(balance.paid_minor, 0) > 0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END AS status
      FROM invoices i
      LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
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
      LIMIT 1
    `;
    return row ?? null;
  }

  async function loadPromise(executor: SqlExecutor, businessId: string, promiseId: string, timezone: string): Promise<PaymentPromiseRecord | null> {
    const [row] = await executor<PromiseRow[]>`
      SELECT p.id, p.business_id AS "businessId", p.customer_id AS "customerId", c.name AS "customerName",
        p.invoice_id AS "invoiceId", i.invoice_number AS "invoiceNumber",
        p.promised_amount_minor::text AS "promisedAmountMinor", p.currency, p.promised_date::text AS "promisedDate",
        p.note, p.status, p.created_by AS "createdBy", creator.full_name AS "createdByName",
        p.updated_by AS "updatedBy", p.completed_at AS "completedAt", p.completed_by AS "completedBy",
        completer.full_name AS "completedByName",
        (p.status = 'OPEN' AND p.promised_date < (now() AT TIME ZONE ${timezone})::date) AS "isOverdue",
        p.created_at AS "createdAt", p.updated_at AS "updatedAt"
      FROM payment_promises p
      INNER JOIN customers c ON c.business_id = p.business_id AND c.id = p.customer_id
      LEFT JOIN invoices i ON i.business_id = p.business_id AND i.id = p.invoice_id
      LEFT JOIN users creator ON creator.id = p.created_by
      LEFT JOIN users completer ON completer.id = p.completed_by
      WHERE p.business_id = ${businessId} AND p.id = ${promiseId}
      LIMIT 1
    `;
    return row ? promiseRecord(row) : null;
  }

  return {
    async getInvoicePdfData(businessId, invoiceId, userId) {
      const businessAccess = await access(businessId, userId);
      if (!businessAccess) return null;
      const invoice = await loadInvoice(businessId, invoiceId);
      if (!invoice) return null;
      const paymentAccounts = await sql<PaymentAccountSummary[]>`
        SELECT id, account_type AS "accountType", account_identifier AS "accountIdentifier", display_name AS "displayName"
        FROM payment_accounts WHERE business_id = ${businessId} AND is_active = true
        ORDER BY CASE account_type WHEN 'PAYBILL' THEN 0 WHEN 'TILL' THEN 1 WHEN 'POCHI' THEN 2 ELSE 3 END, created_at, id
      `;
      const payments = await sql<InvoicePaymentSummary[]>`
        SELECT a.id, t.receipt_code AS "receiptCode", COALESCE(t.transaction_at, a.created_at) AS "occurredAt",
          GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0)::text AS "amountMinor",
          COALESCE(reversed.amount_minor, 0)::text AS "reversedMinor", a.allocation_type AS "allocationType"
        FROM allocations a
        LEFT JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(ar.amount_minor), 0) AS amount_minor
          FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
        ) reversed ON TRUE
        WHERE a.business_id = ${businessId} AND a.invoice_id = ${invoiceId}
          AND GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0) > 0
        ORDER BY COALESCE(t.transaction_at, a.created_at), a.id
      `;
      return {
        business: identity(businessAccess),
        invoice,
        paymentAccounts,
        payments: payments.map((payment) => ({ ...payment, occurredAt: asDate(payment.occurredAt) })),
      };
    },

    async getStatementSource(businessId, customerId, userId) {
      const businessAccess = await access(businessId, userId);
      if (!businessAccess) return null;
      const [customer] = await sql<StatementSource["customer"][]>`
        SELECT id, name, phone, email FROM customers WHERE business_id = ${businessId} AND id = ${customerId} LIMIT 1
      `;
      if (!customer) return null;
      const timezone = businessAccess.timezone;
      const events = await sql<StatementEvent[]>`
        SELECT * FROM (
          SELECT i.id::text AS id, 'INVOICE' AS kind, i.issue_date::text AS "occurredOn",
            i.invoice_number AS reference,
            'Invoice ' || i.invoice_number || ' issued' || CASE WHEN NULLIF(btrim(i.description), '') IS NOT NULL THEN ': ' || i.description ELSE '' END AS description,
            i.amount_due_minor::text AS "debitMinor", '0' AS "creditMinor"
          FROM invoices i
          WHERE i.business_id = ${businessId} AND i.customer_id = ${customerId} AND i.status NOT IN ('VOID','DRAFT')
          UNION ALL
          SELECT a.id::text, 'ALLOCATION', (COALESCE(t.transaction_at, a.created_at) AT TIME ZONE ${timezone})::date::text,
            COALESCE(t.receipt_code, 'ALLOC-' || left(a.id::text, 8)),
            'Payment allocated to ' || i.invoice_number || CASE WHEN t.receipt_code IS NOT NULL THEN ' (' || t.receipt_code || ')' ELSE '' END,
            '0', a.amount_minor::text
          FROM allocations a
          INNER JOIN invoices i ON i.business_id = a.business_id AND i.id = a.invoice_id
          LEFT JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
          WHERE a.business_id = ${businessId} AND i.customer_id = ${customerId}
          UNION ALL
          SELECT ar.id::text, 'ALLOCATION_REVERSAL', (ar.created_at AT TIME ZONE ${timezone})::date::text,
            'REV-' || left(ar.id::text, 8),
            'Reversal of payment on ' || i.invoice_number || ': ' || ar.reason,
            ar.amount_minor::text, '0'
          FROM allocation_reversals ar
          INNER JOIN allocations a ON a.business_id = ar.business_id AND a.id = ar.allocation_id
          INNER JOIN invoices i ON i.business_id = a.business_id AND i.id = a.invoice_id
          WHERE ar.business_id = ${businessId} AND i.customer_id = ${customerId}
        ) events
        ORDER BY "occurredOn", kind, reference, id
      `;
      return { business: identity(businessAccess), customer, events };
    },

    async getAgeing(businessId, userId, asOf) {
      const businessAccess = await access(businessId, userId);
      if (!businessAccess) return null;
      const effectiveAsOf = asOf ?? localDateInTimeZone(businessAccess.timezone);
      const invoices = await sql<Array<{ invoiceId: string; invoiceNumber: string; customerId: string | null; customerName: string | null; issueDate: string; dueDate: string | null; outstandingMinor: string }>>`
        SELECT i.id AS "invoiceId", i.invoice_number AS "invoiceNumber", i.customer_id AS "customerId",
          COALESCE(c.name, i.customer_name) AS "customerName", i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate",
          GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)::text AS "outstandingMinor"
        FROM invoices i
        LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0)), 0) AS paid_minor
          FROM allocations a
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0) AS amount_minor
            FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) reversed ON TRUE
          WHERE a.business_id = i.business_id AND a.invoice_id = i.id
        ) balance ON TRUE
        WHERE i.business_id = ${businessId} AND i.status NOT IN ('VOID','DRAFT')
          AND i.amount_due_minor > COALESCE(balance.paid_minor, 0)
        ORDER BY i.due_date NULLS LAST, i.issue_date, i.invoice_number, i.id
      `;
      const promises = await sql<AgeingPromiseSummary[]>`
        SELECT p.id, p.customer_id AS "customerId", c.name AS "customerName", p.invoice_id AS "invoiceId", i.invoice_number AS "invoiceNumber",
          p.promised_amount_minor::text AS "promisedAmountMinor", p.promised_date::text AS "promisedDate",
          p.status, p.note,
          (p.promised_date < ${effectiveAsOf}::date) AS "isOverdue"
        FROM payment_promises p
        INNER JOIN customers c ON c.business_id = p.business_id AND c.id = p.customer_id
        LEFT JOIN invoices i ON i.business_id = p.business_id AND i.id = p.invoice_id
        WHERE p.business_id = ${businessId} AND p.status = 'OPEN'
        ORDER BY p.promised_date, p.created_at, p.id
      `;
      return { business: identity(businessAccess), asOf: effectiveAsOf, summary: summariseAgeing(invoices, effectiveAsOf), promises };
    },

    async listPromises(businessId, userId, filters) {
      const businessAccess = await access(businessId, userId);
      if (!businessAccess) return null;
      const customerId = filters.customerId ?? null;
      const status = filters.status ?? null;
      const rows = await sql<PromiseRow[]>`
        SELECT p.id, p.business_id AS "businessId", p.customer_id AS "customerId", c.name AS "customerName",
          p.invoice_id AS "invoiceId", i.invoice_number AS "invoiceNumber",
          p.promised_amount_minor::text AS "promisedAmountMinor", p.currency, p.promised_date::text AS "promisedDate",
          p.note, p.status, p.created_by AS "createdBy", creator.full_name AS "createdByName",
          p.updated_by AS "updatedBy", p.completed_at AS "completedAt", p.completed_by AS "completedBy",
          completer.full_name AS "completedByName",
          (p.status = 'OPEN' AND p.promised_date < (now() AT TIME ZONE ${businessAccess.timezone})::date) AS "isOverdue",
          p.created_at AS "createdAt", p.updated_at AS "updatedAt"
        FROM payment_promises p
        INNER JOIN customers c ON c.business_id = p.business_id AND c.id = p.customer_id
        LEFT JOIN invoices i ON i.business_id = p.business_id AND i.id = p.invoice_id
        LEFT JOIN users creator ON creator.id = p.created_by
        LEFT JOIN users completer ON completer.id = p.completed_by
        WHERE p.business_id = ${businessId}
          AND (${customerId}::uuid IS NULL OR p.customer_id = ${customerId}::uuid)
          AND (${status}::varchar IS NULL OR p.status = ${status}::varchar)
          AND (${filters.overdueOnly ?? false} = false OR (p.status = 'OPEN' AND p.promised_date < (now() AT TIME ZONE ${businessAccess.timezone})::date))
        ORDER BY CASE WHEN p.status = 'OPEN' THEN 0 ELSE 1 END, p.promised_date, p.created_at, p.id
      `;
      return rows.map(promiseRecord);
    },

    async listCustomerPromises(businessId, customerId, userId, status) {
      const businessAccess = await access(businessId, userId);
      if (!businessAccess) return null;
      const [customer] = await sql<{ id: string }[]>`SELECT id FROM customers WHERE business_id = ${businessId} AND id = ${customerId} LIMIT 1`;
      if (!customer) return null;
      const rows = await sql<PromiseRow[]>`
        SELECT p.id, p.business_id AS "businessId", p.customer_id AS "customerId", c.name AS "customerName",
          p.invoice_id AS "invoiceId", i.invoice_number AS "invoiceNumber",
          p.promised_amount_minor::text AS "promisedAmountMinor", p.currency, p.promised_date::text AS "promisedDate",
          p.note, p.status, p.created_by AS "createdBy", creator.full_name AS "createdByName",
          p.updated_by AS "updatedBy", p.completed_at AS "completedAt", p.completed_by AS "completedBy",
          completer.full_name AS "completedByName",
          (p.status = 'OPEN' AND p.promised_date < (now() AT TIME ZONE ${businessAccess.timezone})::date) AS "isOverdue",
          p.created_at AS "createdAt", p.updated_at AS "updatedAt"
        FROM payment_promises p
        INNER JOIN customers c ON c.business_id = p.business_id AND c.id = p.customer_id
        LEFT JOIN invoices i ON i.business_id = p.business_id AND i.id = p.invoice_id
        LEFT JOIN users creator ON creator.id = p.created_by
        LEFT JOIN users completer ON completer.id = p.completed_by
        WHERE p.business_id = ${businessId} AND p.customer_id = ${customerId}
          AND (${status ?? null}::varchar IS NULL OR p.status = ${status ?? null}::varchar)
        ORDER BY CASE WHEN p.status = 'OPEN' THEN 0 ELSE 1 END, p.promised_date, p.created_at, p.id
      `;
      return rows.map(promiseRecord);
    },

    async createPromise(input: CreatePromiseInput) {
      return sql.begin(async (tx) => {
        const [businessAccess] = await tx<AccessRow[]>`
          SELECT b.id, b.name, b.registration_number AS "registrationNumber", b.business_type AS "businessType",
            b.currency, b.timezone,
            CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT') THEN true ELSE false END AS "canWrite",
            NULL::varchar AS "practiceName", NULL::varchar AS "accentColor", NULL::varchar AS "footerNote"
          FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE b.id = ${input.businessId} AND b.is_active = true
            AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))
          LIMIT 1
        `;
        if (!businessAccess) return null;
        const invoiceId = input.invoiceId ?? null;
        const [inserted] = await tx<{ id: string }[]>`
          INSERT INTO payment_promises (business_id, customer_id, invoice_id, promised_amount_minor, currency, promised_date, note, status, created_by, updated_by)
          SELECT b.id, c.id, ${invoiceId}::uuid, ${input.promisedAmountMinor}::bigint, 'KES', ${input.promisedDate}::date, ${input.note ?? null}, 'OPEN', ${input.userId}, ${input.userId}
          FROM businesses b
          INNER JOIN customers c ON c.business_id = b.id AND c.id = ${input.customerId}
          WHERE b.id = ${input.businessId}
            AND (${invoiceId}::uuid IS NULL OR EXISTS (
              SELECT 1 FROM invoices i WHERE i.business_id = b.id AND i.id = ${invoiceId}::uuid AND i.customer_id = c.id AND i.status NOT IN ('VOID','DRAFT')
            ))
          RETURNING id
        `;
        if (!inserted) return null;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'PAYMENT_PROMISE_CREATED', 'PAYMENT_PROMISE', ${inserted.id},
            ${JSON.stringify({ customerId: input.customerId, invoiceId, promisedAmountMinor: input.promisedAmountMinor, promisedDate: input.promisedDate, status: "OPEN" })}::jsonb)`;
        return loadPromise(tx, input.businessId, inserted.id, businessAccess.timezone);
      });
    },

    async updatePromise(input: UpdatePromiseInput) {
      return sql.begin(async (tx) => {
        const [businessAccess] = await tx<AccessRow[]>`
          SELECT b.id, b.name, b.registration_number AS "registrationNumber", b.business_type AS "businessType",
            b.currency, b.timezone,
            CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT') THEN true ELSE false END AS "canWrite",
            NULL::varchar AS "practiceName", NULL::varchar AS "accentColor", NULL::varchar AS "footerNote"
          FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE b.id = ${input.businessId} AND b.is_active = true
            AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))
          LIMIT 1
        `;
        if (!businessAccess) return null;
        const [current] = await tx<PromiseRow[]>`
          SELECT p.id, p.business_id AS "businessId", p.customer_id AS "customerId", c.name AS "customerName",
            p.invoice_id AS "invoiceId", i.invoice_number AS "invoiceNumber",
            p.promised_amount_minor::text AS "promisedAmountMinor", p.currency, p.promised_date::text AS "promisedDate",
            p.note, p.status, p.created_by AS "createdBy", NULL::text AS "createdByName",
            p.updated_by AS "updatedBy", p.completed_at AS "completedAt", p.completed_by AS "completedBy", NULL::text AS "completedByName",
            false AS "isOverdue", p.created_at AS "createdAt", p.updated_at AS "updatedAt"
          FROM payment_promises p
          INNER JOIN customers c ON c.business_id = p.business_id AND c.id = p.customer_id
          LEFT JOIN invoices i ON i.business_id = p.business_id AND i.id = p.invoice_id
          WHERE p.business_id = ${input.businessId} AND p.customer_id = ${input.customerId} AND p.id = ${input.promiseId}
          FOR UPDATE OF p
        `;
        if (!current) return null;
        if (input.expectedStatus && current.status !== input.expectedStatus) {
          throw new ConflictError("This promise was changed by someone else. Refresh and try again.");
        }
        if (current.status !== "OPEN") {
          throw new ConflictError(`This promise is ${current.status.toLowerCase()} and cannot be changed. Record a new promise instead.`);
        }
        const nextStatus = input.changes.status ?? current.status;
        if (nextStatus !== current.status && !canTransitionPromise(current.status, nextStatus)) {
          throw new ConflictError(`A promise cannot move from ${current.status} to ${nextStatus}.`);
        }
        const nextInvoiceId = input.changes.invoiceId === undefined ? current.invoiceId : input.changes.invoiceId;
        if (input.changes.invoiceId !== undefined && nextInvoiceId !== null) {
          const [invoice] = await tx<{ id: string }[]>`
            SELECT i.id FROM invoices i
            INNER JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
            WHERE i.business_id = ${input.businessId} AND i.id = ${nextInvoiceId} AND i.customer_id = ${input.customerId} AND i.status NOT IN ('VOID','DRAFT')
            LIMIT 1
          `;
          if (!invoice) throw new ConflictError("The linked invoice must belong to this customer and must not be void.");
        }
        const nextAmount = input.changes.promisedAmountMinor ?? current.promisedAmountMinor;
        if (BigInt(nextAmount) <= 0n) throw new ConflictError("Promised amount must be greater than zero.");
        const [updated] = await tx<{ id: string }[]>`
          UPDATE payment_promises SET
            invoice_id = CASE WHEN ${input.changes.invoiceId !== undefined} THEN ${nextInvoiceId}::uuid ELSE invoice_id END,
            promised_amount_minor = ${nextAmount}::bigint,
            promised_date = COALESCE(${input.changes.promisedDate ?? null}::date, promised_date),
            note = CASE WHEN ${input.changes.note !== undefined} THEN ${input.changes.note ?? null} ELSE note END,
            status = ${nextStatus}::varchar,
            completed_at = CASE WHEN ${nextStatus} = 'OPEN' THEN NULL ELSE now() END,
            completed_by = CASE WHEN ${nextStatus} = 'OPEN' THEN NULL ELSE ${input.userId}::uuid END,
            updated_by = ${input.userId},
            updated_at = now()
          WHERE business_id = ${input.businessId} AND customer_id = ${input.customerId} AND id = ${input.promiseId}
          RETURNING id
        `;
        if (!updated) return null;
        const statusChanged = nextStatus !== current.status;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, ${statusChanged ? "PAYMENT_PROMISE_STATUS_CHANGED" : "PAYMENT_PROMISE_UPDATED"}, 'PAYMENT_PROMISE', ${input.promiseId},
            ${JSON.stringify({ status: current.status, promisedAmountMinor: current.promisedAmountMinor, promisedDate: current.promisedDate, invoiceId: current.invoiceId, note: current.note })}::jsonb,
            ${JSON.stringify({ status: nextStatus, promisedAmountMinor: nextAmount, promisedDate: input.changes.promisedDate ?? current.promisedDate, invoiceId: nextInvoiceId, note: input.changes.note === undefined ? current.note : input.changes.note })}::jsonb)`;
        return loadPromise(tx, input.businessId, input.promiseId, businessAccess.timezone);
      });
    },
  };
}
