import type { DatabaseClient } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import type { InvoiceImportBatchRecord, InvoiceImportRowPreview, InvoiceImportSource, InvoiceImportValidationResult, InvoiceImportsRepository, CreateInvoiceImportBatchInput } from "./invoice-imports.service.js";
import type { NormalizedInvoiceImportRow } from "./invoice-import-validator.js";
import type { ImportCellValue } from "../imports/import-file-parser.js";

function date(value: Date | string | null): Date | null { if (value === null) return null; return value instanceof Date ? new Date(value.getTime()) : new Date(value); }
function normalizeBatch(row: InvoiceImportBatchRecord): InvoiceImportBatchRecord { return { ...row, createdAt: date(row.createdAt)!, completedAt: date(row.completedAt) }; }
function uniqueViolation(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505"; }

export function createPostgresInvoiceImportsRepository(database: DatabaseClient): InvoiceImportsRepository {
  const { sql } = database;
  return {
    async createBatchWithRows(input: CreateInvoiceImportBatchInput) {
      try {
        return await sql.begin(async (tx) => {
          const [access] = await tx<{ id: string }[]>`
            SELECT b.id FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            WHERE b.id = ${input.businessId} AND b.is_active = true
              AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')) LIMIT 1
          `;
          if (!access) return null;
          const [batch] = await tx<InvoiceImportBatchRecord[]>`
            INSERT INTO import_batches (business_id, payment_account_id, uploaded_by, import_type, original_filename, storage_key, file_hash, file_size_bytes, status, total_rows, source_headers, worksheet_name, column_mapping)
            VALUES (${input.businessId}, NULL, ${input.userId}, 'INVOICES', ${input.originalFilename}, ${input.storageKey}, ${input.fileHash}, ${input.fileSizeBytes}, 'UPLOADED', ${input.rows.length}, ${JSON.stringify(input.sourceHeaders)}::jsonb, ${input.worksheetName}, ${JSON.stringify(input.columnMapping)}::jsonb)
            RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
          `;
          if (!batch) throw new Error("Failed to create invoice import batch.");
          for (let offset = 0; offset < input.rows.length; offset += 500) {
            const chunk = input.rows.slice(offset, offset + 500).map((row) => ({ row_number: row.rowNumber, raw_data: { values: row.values } }));
            await tx`INSERT INTO import_rows (business_id, import_batch_id, row_number, raw_data, status) SELECT ${input.businessId}, ${batch.id}, parsed.row_number, parsed.raw_data, 'PENDING' FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(row_number integer, raw_data jsonb)`;
          }
          return normalizeBatch(batch);
        });
      } catch (error) {
        if (uniqueViolation(error)) throw new ConflictError("This invoice file has already been imported for this business.");
        throw error;
      }
    },
    async listForBusiness(businessId, userId) {
      const [access] = await sql<{ id: string }[]>`
        SELECT b.id FROM businesses b INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!access) return null;
      const rows = await sql<InvoiceImportBatchRecord[]>`
        SELECT id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        FROM import_batches WHERE business_id = ${businessId} AND import_type = 'INVOICES' ORDER BY created_at DESC, id DESC
      `;
      return rows.map(normalizeBatch);
    },
    async findForBusiness(businessId, batchId, userId) {
      const [batch] = await sql<InvoiceImportBatchRecord[]>`
        SELECT ib.id, ib.business_id AS "businessId", ib.payment_account_id AS "paymentAccountId", ib.uploaded_by AS "uploadedBy", ib.import_type AS "importType", ib.original_filename AS "originalFilename", ib.storage_key AS "storageKey", ib.file_hash AS "fileHash", ib.file_size_bytes AS "fileSizeBytes", ib.status, ib.total_rows AS "totalRows", ib.accepted_rows AS "acceptedRows", ib.rejected_rows AS "rejectedRows", ib.duplicate_rows AS "duplicateRows", ib.possible_duplicate_rows AS "possibleDuplicateRows", ib.source_headers AS "sourceHeaders", ib.worksheet_name AS "worksheetName", ib.column_mapping AS "columnMapping", ib.created_at AS "createdAt", ib.completed_at AS "completedAt"
        FROM import_batches ib INNER JOIN businesses b ON b.id = ib.business_id
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE ib.business_id = ${businessId} AND ib.id = ${batchId} AND ib.import_type = 'INVOICES' AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!batch) return null;
      const rows = await sql<Array<{ id: string; rowNumber: number; rawData: { values?: ImportCellValue[] }; normalizedData: NormalizedInvoiceImportRow | null; errorDetails: Array<{ code: string; message: string }> | null; status: string }>>`
        SELECT id, row_number AS "rowNumber", raw_data AS "rawData", normalized_data AS "normalizedData", error_details AS "errorDetails", status
        FROM import_rows WHERE business_id = ${businessId} AND import_batch_id = ${batchId} ORDER BY row_number LIMIT 20
      `;
      const previewRows: InvoiceImportRowPreview[] = rows.map((row) => ({ id: row.id, rowNumber: row.rowNumber, values: row.rawData.values ?? [], normalizedData: row.normalizedData, errors: row.errorDetails ?? [], status: row.status }));
      return { batch: normalizeBatch(batch), previewRows };
    },
    async getForValidation(businessId, batchId, userId): Promise<InvoiceImportSource | null> {
      const [batch] = await sql<InvoiceImportBatchRecord[]>`
        SELECT ib.id, ib.business_id AS "businessId", ib.payment_account_id AS "paymentAccountId", ib.uploaded_by AS "uploadedBy", ib.import_type AS "importType", ib.original_filename AS "originalFilename", ib.storage_key AS "storageKey", ib.file_hash AS "fileHash", ib.file_size_bytes AS "fileSizeBytes", ib.status, ib.total_rows AS "totalRows", ib.accepted_rows AS "acceptedRows", ib.rejected_rows AS "rejectedRows", ib.duplicate_rows AS "duplicateRows", ib.possible_duplicate_rows AS "possibleDuplicateRows", ib.source_headers AS "sourceHeaders", ib.worksheet_name AS "worksheetName", ib.column_mapping AS "columnMapping", ib.created_at AS "createdAt", ib.completed_at AS "completedAt"
        FROM import_batches ib INNER JOIN businesses b ON b.id = ib.business_id
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE ib.business_id = ${businessId} AND ib.id = ${batchId} AND ib.import_type = 'INVOICES' AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION') AND b.is_active = true
          AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')) LIMIT 1
      `;
      if (!batch) return null;
      const rows = await sql<Array<{ id: string; rowNumber: number; rawData: { values?: ImportCellValue[] } }>>`
        SELECT id, row_number AS "rowNumber", raw_data AS "rawData" FROM import_rows WHERE business_id = ${businessId} AND import_batch_id = ${batchId} ORDER BY row_number
      `;
      return { batch: normalizeBatch(batch), rows: rows.map((row) => ({ id: row.id, rowNumber: row.rowNumber, values: row.rawData.values ?? [] })) };
    },
    async findExistingInvoiceNumbers(businessId, numbers) {
      if (!numbers.length) return [];
      const rows = await sql<Array<{ invoiceNumber: string }>>`
        SELECT invoice_number AS "invoiceNumber" FROM invoices WHERE business_id = ${businessId} AND lower(btrim(invoice_number)) = ANY(${numbers})
      `;
      return rows.map((row) => row.invoiceNumber);
    },
    async findExistingPaymentReferences(businessId, references) {
      if (!references.length) return [];
      const rows = await sql<Array<{ paymentReference: string }>>`
        SELECT payment_reference AS "paymentReference" FROM invoices
        WHERE business_id = ${businessId} AND payment_reference IS NOT NULL
          AND lower(btrim(payment_reference)) = ANY(${references})
      `;
      return rows.map((row) => row.paymentReference);
    },
    async saveValidationResults(input) {
      return sql.begin(async (tx) => {
        const [access] = await tx<{ id: string }[]>`
          SELECT ib.id FROM import_batches ib INNER JOIN businesses b ON b.id = ib.business_id
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE ib.business_id = ${input.businessId} AND ib.id = ${input.batchId} AND ib.import_type = 'INVOICES'
            AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION') AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF ib
        `;
        if (!access) return null;
        for (let offset = 0; offset < input.results.length; offset += 500) {
          const chunk = input.results.slice(offset, offset + 500).map((row) => ({ row_number: row.rowNumber, status: row.status, normalized_data: row.normalizedData, error_details: row.errorDetails }));
          await tx`UPDATE import_rows AS target SET status = parsed.status, normalized_data = parsed.normalized_data, error_details = parsed.error_details FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(row_number integer, status varchar, normalized_data jsonb, error_details jsonb) WHERE target.business_id = ${input.businessId} AND target.import_batch_id = ${input.batchId} AND target.row_number = parsed.row_number`;
        }
        const [batch] = await tx<InvoiceImportBatchRecord[]>`
          UPDATE import_batches SET column_mapping = ${JSON.stringify(input.mapping)}::jsonb, status = 'READY_FOR_CONFIRMATION', accepted_rows = ${input.acceptedRows}, rejected_rows = ${input.rejectedRows}, duplicate_rows = ${input.duplicateRows}, possible_duplicate_rows = 0
          WHERE business_id = ${input.businessId} AND id = ${input.batchId}
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        return batch ? normalizeBatch(batch) : null;
      });
    },
    async confirmForBusiness(businessId, batchId, userId) {
      return sql.begin(async (tx) => {
        const [batch] = await tx<InvoiceImportBatchRecord[]>`
          SELECT ib.id, ib.business_id AS "businessId", ib.payment_account_id AS "paymentAccountId", ib.uploaded_by AS "uploadedBy", ib.import_type AS "importType", ib.original_filename AS "originalFilename", ib.storage_key AS "storageKey", ib.file_hash AS "fileHash", ib.file_size_bytes AS "fileSizeBytes", ib.status, ib.total_rows AS "totalRows", ib.accepted_rows AS "acceptedRows", ib.rejected_rows AS "rejectedRows", ib.duplicate_rows AS "duplicateRows", ib.possible_duplicate_rows AS "possibleDuplicateRows", ib.source_headers AS "sourceHeaders", ib.worksheet_name AS "worksheetName", ib.column_mapping AS "columnMapping", ib.created_at AS "createdAt", ib.completed_at AS "completedAt"
          FROM import_batches ib INNER JOIN businesses b ON b.id = ib.business_id
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE ib.business_id = ${businessId} AND ib.id = ${batchId} AND ib.import_type = 'INVOICES' AND ib.status = 'READY_FOR_CONFIRMATION'
            AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')) FOR UPDATE OF ib
        `;
        if (!batch) return null;
        const rows = await tx<Array<{ id: string; rowNumber: number; normalizedData: NormalizedInvoiceImportRow }>>`
          SELECT id, row_number AS "rowNumber", normalized_data AS "normalizedData" FROM import_rows
          WHERE business_id = ${businessId} AND import_batch_id = ${batchId} AND status = 'VALID' AND normalized_data IS NOT NULL ORDER BY row_number
        `;
        if (!rows.length) {
          if (batch.rejectedRows + batch.duplicateRows === 0) throw new ConflictError("There are no validated invoice rows to finish.");
          const [finished] = await tx<InvoiceImportBatchRecord[]>`
            UPDATE import_batches SET status = 'COMPLETED_WITH_ERRORS', accepted_rows = 0, completed_at = now()
            WHERE business_id = ${businessId} AND id = ${batchId}
            RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
          `;
          await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${businessId}, ${userId}, 'INVOICE_IMPORT_CONFIRMED', 'IMPORT_BATCH', ${batchId}, ${JSON.stringify({ importedRows: 0, rejectedRows: batch.rejectedRows, duplicateRows: batch.duplicateRows })}::jsonb)`;
          return finished ? normalizeBatch(finished) : null;
        }
        let insertedCount = 0;
        const lateDuplicates: string[] = [];
        for (let offset = 0; offset < rows.length; offset += 500) {
          const chunk = rows.slice(offset, offset + 500).map((row) => ({
            import_row_id: row.id, invoice_number: row.normalizedData.invoiceNumber, customer_name: row.normalizedData.customerName, customer_phone: row.normalizedData.customerPhone, customer_email: row.normalizedData.customerEmail,
            amount_due_minor: row.normalizedData.amountDueMinor, currency: row.normalizedData.currency,
            issue_date: row.normalizedData.issueDate, due_date: row.normalizedData.dueDate,
            payment_reference: row.normalizedData.paymentReference, description: row.normalizedData.description,
          }));
          const inserted = await tx<Array<{ importRowId: string }>>`
            INSERT INTO invoices (business_id, import_row_id, invoice_number, customer_name, customer_phone, customer_email, amount_due_minor, currency, issue_date, due_date, payment_reference, description, status)
            SELECT ${businessId}, parsed.import_row_id, parsed.invoice_number, parsed.customer_name, parsed.customer_phone, parsed.customer_email, parsed.amount_due_minor::bigint, parsed.currency, parsed.issue_date::date, parsed.due_date::date, parsed.payment_reference, parsed.description, 'OPEN'
            FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(import_row_id uuid, invoice_number varchar, customer_name varchar, customer_phone varchar, customer_email varchar, amount_due_minor text, currency char(3), issue_date text, due_date text, payment_reference varchar, description text)
            ON CONFLICT DO NOTHING RETURNING import_row_id AS "importRowId"
          `;
          const insertedIds = new Set(inserted.map((row) => row.importRowId));
          insertedCount += inserted.length;
          for (const row of chunk) if (!insertedIds.has(row.import_row_id)) lateDuplicates.push(row.import_row_id);
        }
        await tx`UPDATE import_rows SET status = 'IMPORTED' WHERE business_id = ${businessId} AND import_batch_id = ${batchId} AND status = 'VALID'`;
        if (lateDuplicates.length) {
          const duplicatePayload = lateDuplicates.map((id) => ({ id, error_details: [{ code: "DUPLICATE_INVOICE_NUMBER", message: "An invoice number or payment reference was imported concurrently or already exists." }] }));
          await tx`UPDATE import_rows AS target SET status = 'DUPLICATE', error_details = parsed.error_details FROM jsonb_to_recordset(${JSON.stringify(duplicatePayload)}::jsonb) AS parsed(id uuid, error_details jsonb) WHERE target.business_id = ${businessId} AND target.import_batch_id = ${batchId} AND target.id = parsed.id`;
        }
        const duplicateRows = batch.duplicateRows + lateDuplicates.length;
        const status = batch.rejectedRows > 0 || duplicateRows > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
        const [completed] = await tx<InvoiceImportBatchRecord[]>`
          UPDATE import_batches SET status = ${status}, accepted_rows = ${insertedCount}, duplicate_rows = ${duplicateRows}, completed_at = now()
          WHERE business_id = ${businessId} AND id = ${batchId}
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${businessId}, ${userId}, 'INVOICE_IMPORT_CONFIRMED', 'IMPORT_BATCH', ${batchId}, ${JSON.stringify({ importedRows: insertedCount, rejectedRows: batch.rejectedRows, duplicateRows })}::jsonb)`;
        return completed ? normalizeBatch(completed) : null;
      });
    },
    async cancelForBusiness(businessId, batchId, userId) {
      return sql.begin(async (tx) => {
        const [batch] = await tx<InvoiceImportBatchRecord[]>`
          UPDATE import_batches ib SET status = 'CANCELLED'
          WHERE ib.business_id = ${businessId} AND ib.id = ${batchId} AND ib.import_type = 'INVOICES' AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION')
            AND EXISTS (SELECT 1 FROM businesses b INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId} LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId} WHERE b.id = ib.business_id AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')))
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        if (!batch) return null;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data) VALUES (${businessId}, ${userId}, 'INVOICE_IMPORT_CANCELLED', 'IMPORT_BATCH', ${batchId}, '{}'::jsonb)`;
        return normalizeBatch(batch);
      });
    },
  };
}
