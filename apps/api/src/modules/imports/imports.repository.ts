import { createHash } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import type { ImportCellValue } from "./import-file-parser.js";
import type { CreateImportBatchInput, ImportBatchRecord, ImportBatchWithPreview, ImportRowPreview, ImportValidationSource, ImportValidationResult, ImportsRepository } from "./imports.service.js";

function date(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}
function normalizeBatch(row: ImportBatchRecord): ImportBatchRecord {
  return { ...row, createdAt: date(row.createdAt)!, completedAt: date(row.completedAt) };
}
function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505";
}


export function createPostgresImportsRepository(database: DatabaseClient): ImportsRepository {
  const { sql } = database;
  return {
    async createBatchWithRows(input: CreateImportBatchInput) {
      try {
        return await sql.begin(async (tx) => {
          const [access] = await tx<{ id: string }[]>`
            SELECT b.id FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            INNER JOIN payment_accounts pa ON pa.business_id = b.id AND pa.id = ${input.paymentAccountId} AND pa.is_active = true
            WHERE b.id = ${input.businessId} AND b.is_active = true
              AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
            LIMIT 1
          `;
          if (!access) return null;
          const [row] = await tx<ImportBatchRecord[]>`
            INSERT INTO import_batches (
              business_id, payment_account_id, uploaded_by, import_type, original_filename,
              storage_key, file_hash, file_size_bytes, status, total_rows, accepted_rows,
              rejected_rows, duplicate_rows, source_headers, worksheet_name, column_mapping
            ) VALUES (
              ${input.businessId}, ${input.paymentAccountId}, ${input.userId}, ${input.importType},
              ${input.originalFilename}, ${input.storageKey}, ${input.fileHash}, ${input.fileSizeBytes},
              'UPLOADED', ${input.rows.length}, 0, 0, 0, ${JSON.stringify(input.sourceHeaders)}::jsonb, ${input.worksheetName}, ${JSON.stringify(input.columnMapping)}::jsonb
            ) RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
          `;
          if (!row) throw new Error("Failed to create import batch.");
          for (let offset = 0; offset < input.rows.length; offset += 500) {
            const chunk = input.rows.slice(offset, offset + 500).map((sourceRow) => ({
              row_number: sourceRow.rowNumber,
              raw_data: { values: sourceRow.values },
            }));
            await tx`
              INSERT INTO import_rows (business_id, import_batch_id, row_number, raw_data, status)
              SELECT ${input.businessId}, ${row.id}, parsed.row_number, parsed.raw_data, 'PENDING'
              FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(row_number integer, raw_data jsonb)
            `;
          }
          return normalizeBatch(row);
        });
      } catch (error) {
        if (uniqueViolation(error)) throw new ConflictError("This statement file has already been imported for this business and payment account.");
        throw error;
      }
    },

    async listForBusiness(businessId, userId) {
      const [access] = await sql<{ id: string }[]>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!access) return null;
      const rows = await sql<ImportBatchRecord[]>`
        SELECT id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt" FROM import_batches
        WHERE business_id = ${businessId}
        ORDER BY created_at DESC, id DESC
      `;
      return rows.map(normalizeBatch);
    },

    async findForBusiness(businessId, batchId, userId): Promise<ImportBatchWithPreview | null> {
      const [access] = await sql<{ id: string }[]>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!access) return null;
      const [row] = await sql<ImportBatchRecord[]>`
        SELECT id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt" FROM import_batches
        WHERE business_id = ${businessId} AND id = ${batchId} LIMIT 1
      `;
      if (!row) return null;
      const rows = await sql<Array<{ id: string; rowNumber: number; rawData: { values?: ImportCellValue[] }; normalizedData: Record<string, unknown> | null; errorDetails: ImportRowPreview["errors"] | null; status: string }>>`
        SELECT id, row_number AS "rowNumber", raw_data AS "rawData", normalized_data AS "normalizedData", error_details AS "errorDetails", status
        FROM import_rows WHERE business_id = ${businessId} AND import_batch_id = ${batchId}
        ORDER BY row_number ASC LIMIT 20
      `;
      const previewRows: ImportRowPreview[] = rows.map((sourceRow) => ({
        id: sourceRow.id,
        rowNumber: sourceRow.rowNumber,
        values: sourceRow.rawData.values ?? [],
        status: sourceRow.status,
        normalizedData: sourceRow.normalizedData as ImportRowPreview["normalizedData"],
        errors: sourceRow.errorDetails ?? [],
      }));
      return { batch: normalizeBatch(row), previewRows };
    },

    async getForValidation(businessId, batchId, userId): Promise<ImportValidationSource | null> {
      const [batch] = await sql<ImportBatchRecord[]>`
        SELECT id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        FROM import_batches ib
        WHERE ib.business_id = ${businessId} AND ib.id = ${batchId}
          AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION')
          AND EXISTS (
            SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
            WHERE b.id = ib.business_id AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          )
        LIMIT 1
      `;
      if (!batch) return null;
      const rows = await sql<Array<{ id: string; rowNumber: number; rawData: { values?: ImportCellValue[] } }>>`
        SELECT id, row_number AS "rowNumber", raw_data AS "rawData"
        FROM import_rows WHERE business_id = ${businessId} AND import_batch_id = ${batchId}
        ORDER BY row_number ASC
      `;
      return { batch: normalizeBatch(batch), rows: rows.map((row) => ({ id: row.id, rowNumber: row.rowNumber, values: row.rawData.values ?? [] })) };
    },

    async findExistingReceiptCodes(businessId, receiptCodes) {
      if (receiptCodes.length === 0) return [];
      const rows = await sql<Array<{ receiptCode: string }>>`
        SELECT receipt_code AS "receiptCode" FROM transactions
        WHERE business_id = ${businessId}
          AND UPPER(BTRIM(receipt_code)) = ANY(${receiptCodes})
      `;
      return rows.map((row) => row.receiptCode);
    },

    async findPotentialDuplicateCandidates(businessId, candidates) {
      if (candidates.length === 0) return [];
      const payload = candidates.map((candidate) => ({ row_number: candidate.rowNumber, amount_minor: candidate.amountMinor, payer_phone: candidate.payerPhone, transaction_at: candidate.transactionAt, direction: candidate.direction }));
      const rows = await sql<Array<{ rowNumber: number; transactionId: string; receiptCode: string | null; transactionAt: Date | null; amountMinor: string; payerPhone: string | null; direction: string }>>`
        WITH matches AS (
          SELECT candidate.row_number AS "rowNumber", t.id AS "transactionId",
            t.receipt_code AS "receiptCode", t.transaction_at AS "transactionAt",
            t.amount_minor::text AS "amountMinor", t.payer_phone AS "payerPhone", t.direction,
            ROW_NUMBER() OVER (
              PARTITION BY candidate.row_number
              ORDER BY ABS(EXTRACT(EPOCH FROM (t.transaction_at - candidate.transaction_at))) ASC
            ) AS match_number
          FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS candidate(
            row_number integer, amount_minor text, payer_phone text, transaction_at timestamptz, direction varchar
          )
          INNER JOIN transactions t ON t.business_id = ${businessId}
            AND t.amount_minor = candidate.amount_minor::bigint
            AND t.payer_phone = candidate.payer_phone
            AND t.direction = candidate.direction
            AND t.transaction_at BETWEEN candidate.transaction_at - INTERVAL '2 minutes'
              AND candidate.transaction_at + INTERVAL '2 minutes'
        )
        SELECT "rowNumber", "transactionId", "receiptCode", "transactionAt", "amountMinor", "payerPhone", direction
        FROM matches WHERE match_number <= 5
        ORDER BY "rowNumber", "transactionAt"
      `;
      const grouped = new Map<number, Array<{ transactionId: string; receiptCode: string | null; transactionAt: Date | null; amountMinor: string; payerPhone: string | null; direction: string }>>();
      for (const row of rows) {
        const existing = grouped.get(row.rowNumber) ?? [];
        existing.push({ transactionId: row.transactionId, receiptCode: row.receiptCode, transactionAt: row.transactionAt, amountMinor: row.amountMinor, payerPhone: row.payerPhone, direction: row.direction });
        grouped.set(row.rowNumber, existing);
      }
      return [...grouped.entries()].map(([rowNumber, matches]) => ({ rowNumber, candidates: matches }));
    },

    async saveValidationResults(input) {
      return sql.begin(async (tx) => {
        const [access] = await tx<{ id: string }[]>`
          SELECT ib.id FROM import_batches ib
          INNER JOIN businesses b ON b.id = ib.business_id
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE ib.business_id = ${input.businessId} AND ib.id = ${input.batchId}
            AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION')
            AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF ib
        `;
        if (!access) return null;
        for (let offset = 0; offset < input.results.length; offset += 500) {
          const chunk = input.results.slice(offset, offset + 500).map((row: ImportValidationResult) => ({
            row_number: row.rowNumber,
            status: row.status,
            normalized_data: row.normalizedData,
            error_details: row.errorDetails,
          }));
          await tx`
            UPDATE import_rows AS target
            SET status = parsed.status,
                normalized_data = parsed.normalized_data,
                error_details = parsed.error_details
            FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(row_number integer, status varchar, normalized_data jsonb, error_details jsonb)
            WHERE target.business_id = ${input.businessId}
              AND target.import_batch_id = ${input.batchId}
              AND target.row_number = parsed.row_number
          `;
        }
        const [updated] = await tx<ImportBatchRecord[]>`
          UPDATE import_batches SET column_mapping = ${JSON.stringify(input.mapping)}::jsonb,
            status = 'READY_FOR_CONFIRMATION', accepted_rows = ${input.acceptedRows},
            rejected_rows = ${input.rejectedRows}, duplicate_rows = ${input.duplicateRows},
            possible_duplicate_rows = ${input.possibleDuplicateRows}
          WHERE business_id = ${input.businessId} AND id = ${input.batchId}
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        return updated ? normalizeBatch(updated) : null;
      });
    },

    async resolvePotentialDuplicate(input) {
      return sql.begin(async (tx) => {
        const [batch] = await tx<ImportBatchRecord[]>`
          SELECT ib.id, ib.business_id AS "businessId", ib.payment_account_id AS "paymentAccountId", ib.uploaded_by AS "uploadedBy", ib.import_type AS "importType", ib.original_filename AS "originalFilename", ib.storage_key AS "storageKey", ib.file_hash AS "fileHash", ib.file_size_bytes AS "fileSizeBytes", ib.status, ib.total_rows AS "totalRows", ib.accepted_rows AS "acceptedRows", ib.rejected_rows AS "rejectedRows", ib.duplicate_rows AS "duplicateRows", ib.possible_duplicate_rows AS "possibleDuplicateRows", ib.source_headers AS "sourceHeaders", ib.worksheet_name AS "worksheetName", ib.column_mapping AS "columnMapping", ib.created_at AS "createdAt", ib.completed_at AS "completedAt"
          FROM import_batches ib
          INNER JOIN businesses b ON b.id = ib.business_id
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE ib.business_id = ${input.businessId} AND ib.id = ${input.batchId}
            AND ib.status = 'READY_FOR_CONFIRMATION' AND ib.possible_duplicate_rows > 0
            AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF ib
        `;
        if (!batch) return null;
        const [candidateRow] = await tx<Array<{ normalizedData: Record<string, unknown> | null; errorDetails: Array<{ candidateTransactions?: Array<{ transactionId?: string }> }> | null }>>`
          SELECT normalized_data AS "normalizedData", error_details AS "errorDetails"
          FROM import_rows
          WHERE business_id = ${input.businessId} AND import_batch_id = ${input.batchId}
            AND id = ${input.rowId} AND status = 'POSSIBLE_DUPLICATE'
          FOR UPDATE
        `;
        if (!candidateRow) return null;
        const reviewedDuplicateTransactionIds = (candidateRow.errorDetails ?? [])
          .flatMap((error) => error.candidateTransactions ?? [])
          .flatMap((candidate) => candidate.transactionId ? [candidate.transactionId] : []);
        const newStatus = input.decision === "IMPORT" ? "VALID" : "DUPLICATE";
        const errors = input.decision === "IMPORT" ? [] : [{ code: "DUPLICATE_CONFIRMED_BY_USER", message: "The reviewer chose not to import this possible duplicate." }];
        const [row] = await tx<{ id: string }[]>`
          UPDATE import_rows SET status = ${newStatus}, error_details = ${JSON.stringify(errors)}::jsonb,
            normalized_data = CASE WHEN ${input.decision === "IMPORT"}
              THEN jsonb_set(normalized_data, '{reviewedDuplicateTransactionIds}', ${JSON.stringify(reviewedDuplicateTransactionIds)}::jsonb, true)
              ELSE normalized_data END
          WHERE business_id = ${input.businessId} AND import_batch_id = ${input.batchId}
            AND id = ${input.rowId} AND status = 'POSSIBLE_DUPLICATE'
          RETURNING id
        `;
        if (!row) return null;
        const [updated] = await tx<ImportBatchRecord[]>`
          UPDATE import_batches SET possible_duplicate_rows = possible_duplicate_rows - 1,
            accepted_rows = accepted_rows + ${input.decision === "IMPORT" ? 1 : 0},
            duplicate_rows = duplicate_rows + ${input.decision === "SKIP" ? 1 : 0}
          WHERE business_id = ${input.businessId} AND id = ${input.batchId}
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'IMPORT_POSSIBLE_DUPLICATE_RESOLVED', 'IMPORT_ROW', ${input.rowId}, ${JSON.stringify({ batchId: input.batchId, decision: input.decision })}::jsonb)
        `;
        return updated ? normalizeBatch(updated) : null;
      });
    },

    async confirmForBusiness(businessId, batchId, userId) {
      return sql.begin(async (tx) => {
        const [batch] = await tx<ImportBatchRecord[]>`
          SELECT ib.id, ib.business_id AS "businessId", ib.payment_account_id AS "paymentAccountId", ib.uploaded_by AS "uploadedBy", ib.import_type AS "importType", ib.original_filename AS "originalFilename", ib.storage_key AS "storageKey", ib.file_hash AS "fileHash", ib.file_size_bytes AS "fileSizeBytes", ib.status, ib.total_rows AS "totalRows", ib.accepted_rows AS "acceptedRows", ib.rejected_rows AS "rejectedRows", ib.duplicate_rows AS "duplicateRows", ib.possible_duplicate_rows AS "possibleDuplicateRows", ib.source_headers AS "sourceHeaders", ib.worksheet_name AS "worksheetName", ib.column_mapping AS "columnMapping", ib.created_at AS "createdAt", ib.completed_at AS "completedAt"
          FROM import_batches ib
          INNER JOIN businesses b ON b.id = ib.business_id
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE ib.business_id = ${businessId} AND ib.id = ${batchId}
            AND ib.status = 'READY_FOR_CONFIRMATION'
            AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF ib
        `;
        if (!batch || !batch.paymentAccountId) return null;
        if (batch.possibleDuplicateRows > 0) throw new ConflictError("Review all possible duplicate rows before confirming this import.");

        // Serialize confirmations for a business. Without this lock, two separately
        // validated batches containing the same receipt-less payment can both observe
        // an empty ledger and insert duplicates because their batch/row fingerprints differ.
        const [business] = await tx<{ id: string }[]>`
          SELECT id FROM businesses WHERE id = ${businessId} AND is_active = true FOR UPDATE
        `;
        if (!business) return null;

        const rows = await tx<Array<{ importRowId: string; rowNumber: number; normalizedData: Record<string, unknown> }>>`
          SELECT id AS "importRowId", row_number AS "rowNumber", normalized_data AS "normalizedData"
          FROM import_rows
          WHERE business_id = ${businessId} AND import_batch_id = ${batchId}
            AND status = 'VALID' AND normalized_data IS NOT NULL
          ORDER BY row_number ASC
        `;
        if (rows.length === 0) throw new ConflictError("There are no valid rows to import. Correct the mapping or upload a different statement.");

        // Receipt-less rows use amount + payer + time as a review heuristic, not a
        // uniqueness key. Recheck under the business lock so overlapping confirmations
        // cannot bypass the preview-time possible-duplicate review.
        const receiptlessCandidates = rows.flatMap((row) => {
          const data = row.normalizedData as { receiptCode?: string | null; amountMinor?: string; payerPhone?: string | null; transactionAt?: string | null; direction?: string; reviewedDuplicateTransactionIds?: string[] };
          return !data.receiptCode?.trim() && data.payerPhone && data.transactionAt && data.amountMinor && data.direction
            ? [{ row_number: row.rowNumber, amount_minor: data.amountMinor, payer_phone: data.payerPhone, transaction_at: data.transactionAt, direction: data.direction, reviewed_duplicate_transaction_ids: data.reviewedDuplicateTransactionIds ?? [] }]
            : [];
        });
        if (receiptlessCandidates.length > 0) {
          const possibleDuplicates = await tx<Array<{ rowNumber: number }>>`
            WITH incoming AS (
              SELECT * FROM jsonb_to_recordset(${JSON.stringify(receiptlessCandidates)}::jsonb) AS candidate(
                row_number integer, amount_minor text, payer_phone text, transaction_at timestamptz, direction varchar,
              reviewed_duplicate_transaction_ids jsonb
              )
            )
            SELECT DISTINCT incoming.row_number AS "rowNumber"
            FROM incoming
            INNER JOIN transactions t ON t.business_id = ${businessId}
              AND t.amount_minor = incoming.amount_minor::bigint
              AND t.payer_phone = incoming.payer_phone
              AND t.direction = incoming.direction
              AND t.transaction_at BETWEEN incoming.transaction_at - INTERVAL '2 minutes'
                AND incoming.transaction_at + INTERVAL '2 minutes'
              AND NOT (COALESCE(incoming.reviewed_duplicate_transaction_ids, '[]'::jsonb) ? t.id::text)
            ORDER BY "rowNumber"
          `;
          if (possibleDuplicates.length > 0) {
            throw new ConflictError("A receipt-less payment now resembles a transaction imported after this batch was reviewed. Validate the import again and resolve the possible duplicate before confirming.", {
              rowNumbers: possibleDuplicates.map((row) => row.rowNumber),
            });
          }
        }

        let insertedCount = 0;
        const lateDuplicateIds: string[] = [];
        for (let offset = 0; offset < rows.length; offset += 500) {
          const chunk = rows.slice(offset, offset + 500).map((row) => {
            const data = row.normalizedData as {
              receiptCode?: string | null; transactionAt?: string | null; amountMinor: string;
              currency: string; direction: string; transactionType: string; payerName?: string | null;
              payerPhone?: string | null; accountReference?: string | null;
            };
            const receiptCode = data.receiptCode?.trim() || null;
            const fingerprintSource = receiptCode
              ? `${businessId}|${receiptCode.toUpperCase()}`
              : `${businessId}|${batch.paymentAccountId}|${batchId}|${row.rowNumber}`;
            return {
              import_row_id: row.importRowId,
              receipt_code: receiptCode,
              transaction_type: data.transactionType,
              direction: data.direction,
              amount_minor: data.amountMinor,
              currency: data.currency,
              payer_name: data.payerName ?? null,
              payer_phone: data.payerPhone ?? null,
              account_reference: data.accountReference ?? null,
              transaction_at: data.transactionAt ?? null,
              source_fingerprint: createHash("sha256").update(fingerprintSource).digest("hex"),
            };
          });
          const inserted = await tx<Array<{ importRowId: string }>>`
            INSERT INTO transactions (
              business_id, payment_account_id, import_row_id, receipt_code, transaction_type,
              direction, amount_minor, currency, payer_name, payer_phone, account_reference,
              transaction_at, source_fingerprint
            )
            SELECT ${businessId}, ${batch.paymentAccountId}, parsed.import_row_id, parsed.receipt_code,
              parsed.transaction_type, parsed.direction, parsed.amount_minor::bigint, parsed.currency,
              parsed.payer_name, parsed.payer_phone, parsed.account_reference,
              parsed.transaction_at::timestamptz, parsed.source_fingerprint
            FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS parsed(
              import_row_id uuid, receipt_code varchar, transaction_type varchar, direction varchar,
              amount_minor text, currency char(3), payer_name varchar, payer_phone varchar,
              account_reference varchar, transaction_at text, source_fingerprint varchar
            )
            ON CONFLICT DO NOTHING
            RETURNING import_row_id AS "importRowId"
          `;
          const insertedIds = new Set(inserted.map((row) => row.importRowId));
          insertedCount += inserted.length;
          for (const row of chunk) if (!insertedIds.has(row.import_row_id)) lateDuplicateIds.push(row.import_row_id);
        }

        await tx`
          UPDATE import_rows SET status = 'IMPORTED'
          WHERE business_id = ${businessId} AND import_batch_id = ${batchId} AND status = 'VALID'
        `;
        if (lateDuplicateIds.length > 0) {
          const duplicatePayload = lateDuplicateIds.map((id) => ({ import_row_id: id, error_details: [{ code: "DUPLICATE_RECEIPT", message: "A transaction with this M-Pesa receipt code was imported concurrently or already exists." }] }));
          await tx`
            UPDATE import_rows AS target
            SET status = 'DUPLICATE', error_details = parsed.error_details
            FROM jsonb_to_recordset(${JSON.stringify(duplicatePayload)}::jsonb) AS parsed(import_row_id uuid, error_details jsonb)
            WHERE target.business_id = ${businessId} AND target.import_batch_id = ${batchId}
              AND target.id = parsed.import_row_id
          `;
        }
        const duplicateRows = batch.duplicateRows + lateDuplicateIds.length;
        const finalStatus = batch.rejectedRows > 0 || duplicateRows > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
        const [completed] = await tx<ImportBatchRecord[]>`
          UPDATE import_batches SET status = ${finalStatus}, accepted_rows = ${insertedCount},
            duplicate_rows = ${duplicateRows}, completed_at = now()
          WHERE business_id = ${businessId} AND id = ${batchId}
          RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${businessId}, ${userId}, 'IMPORT_CONFIRMED', 'IMPORT_BATCH', ${batchId}, ${JSON.stringify({ importedRows: insertedCount, rejectedRows: batch.rejectedRows, duplicateRows })}::jsonb)
        `;
        return completed ? normalizeBatch(completed) : null;
      });
    },

    async cancelForBusiness(businessId, batchId, userId) {
      const [row] = await sql<ImportBatchRecord[]>`
        UPDATE import_batches ib SET status = 'CANCELLED'
        WHERE ib.business_id = ${businessId} AND ib.id = ${batchId} AND ib.status IN ('UPLOADED', 'READY_FOR_CONFIRMATION')
          AND EXISTS (
            SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
            WHERE b.id = ib.business_id AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          )
        RETURNING id, business_id AS "businessId", payment_account_id AS "paymentAccountId", uploaded_by AS "uploadedBy", import_type AS "importType", original_filename AS "originalFilename", storage_key AS "storageKey", file_hash AS "fileHash", file_size_bytes AS "fileSizeBytes", status, total_rows AS "totalRows", accepted_rows AS "acceptedRows", rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows", possible_duplicate_rows AS "possibleDuplicateRows", source_headers AS "sourceHeaders", worksheet_name AS "worksheetName", column_mapping AS "columnMapping", created_at AS "createdAt", completed_at AS "completedAt"
      `;
      return row ? normalizeBatch(row) : null;
    },
  };
}
