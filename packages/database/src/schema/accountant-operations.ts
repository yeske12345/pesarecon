import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  text,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  createdAtColumn,
  moneyMinorColumn,
  nullableTimestampColumn,
  updatedAtColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { businesses, workspaces } from "./workspaces.js";

export const accountantImportBatches = pgTable(
  "accountant_import_batches",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "restrict" }),
    businessId: uuid("business_id").notNull(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    sourceType: varchar("source_type", { length: 30 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    storageKey: varchar("storage_key", { length: 255 }).notNull(),
    fileHash: varchar("file_hash", { length: 64 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    sourceHeaders: jsonb("source_headers").$type<string[]>().notNull().default(sql.raw("'[]'::jsonb")),
    sourceMetadata: jsonb("source_metadata").$type<Record<string, unknown>>().notNull().default(sql.raw("'{}'::jsonb")),
    periodStart: date("period_start", { mode: "string" }),
    periodEnd: date("period_end", { mode: "string" }),
    status: varchar("status", { length: 24 }).notNull().default("UPLOADED"),
    totalRows: integer("total_rows").notNull().default(0),
    acceptedRows: integer("accepted_rows").notNull().default(0),
    rejectedRows: integer("rejected_rows").notNull().default(0),
    duplicateRows: integer("duplicate_rows").notNull().default(0),
    createdAt: createdAtColumn(),
    completedAt: nullableTimestampColumn("completed_at"),
  },
  (table) => [
    unique("accountant_import_batches_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({ name: "accountant_import_batches_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
    uniqueIndex("accountant_import_batches_source_hash_unique").on(table.workspaceId, table.businessId, table.sourceType, table.fileHash),
    index("accountant_import_batches_business_created_idx").on(table.businessId, table.createdAt),
    index("accountant_import_batches_business_period_idx").on(table.businessId, table.periodStart, table.periodEnd),
  ]
);

export const accountantImportRows = pgTable(
  "accountant_import_rows",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    rowNumber: integer("row_number").notNull(),
    rawData: jsonb("raw_data").$type<Record<string, unknown>>().notNull(),
    normalizedData: jsonb("normalized_data").$type<Record<string, unknown>>(),
    status: varchar("status", { length: 24 }).notNull().default("VALID"),
    errorDetails: jsonb("error_details").$type<Array<{ code: string; message: string }>>(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("accountant_import_rows_batch_row_unique").on(table.batchId, table.rowNumber),
    unique("accountant_import_rows_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({ name: "accountant_import_rows_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
    foreignKey({ name: "accountant_import_rows_business_batch_fk", columns: [table.businessId, table.batchId], foreignColumns: [accountantImportBatches.businessId, accountantImportBatches.id] }),
    index("accountant_import_rows_business_status_idx").on(table.businessId, table.status),
  ]
);

export const bankStatementEntries = pgTable(
  "bank_statement_entries",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    importRowId: uuid("import_row_id").notNull(),
    accountName: varchar("account_name", { length: 255 }),
    accountNumber: varchar("account_number", { length: 100 }),
    currency: varchar("currency", { length: 3 }).notNull().default("KES"),
    transactionDate: date("transaction_date", { mode: "string" }).notNull(),
    valueDate: date("value_date", { mode: "string" }),
    narration: varchar("narration", { length: 1000 }).notNull(),
    reference: varchar("reference", { length: 255 }),
    debitMinor: moneyMinorColumn("debit_minor").notNull().default(sql.raw("0")),
    creditMinor: moneyMinorColumn("credit_minor").notNull().default(sql.raw("0")),
    runningBalanceMinor: bigint("running_balance_minor", { mode: "bigint" }),
    classification: varchar("classification", { length: 40 }).notNull(),
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("bank_statement_entries_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({ name: "bank_statement_entries_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
    foreignKey({ name: "bank_statement_entries_business_batch_fk", columns: [table.businessId, table.batchId], foreignColumns: [accountantImportBatches.businessId, accountantImportBatches.id] }),
    foreignKey({ name: "bank_statement_entries_business_row_fk", columns: [table.businessId, table.importRowId], foreignColumns: [accountantImportRows.businessId, accountantImportRows.id] }),
    check("bank_statement_entries_one_direction_check", sql.raw("(debit_minor = 0 AND credit_minor > 0) OR (credit_minor = 0 AND debit_minor > 0)")),
    uniqueIndex("bank_statement_entries_business_fingerprint_unique").on(table.businessId, table.fingerprint),
    index("bank_statement_entries_business_date_idx").on(table.businessId, table.transactionDate),
    index("bank_statement_entries_business_reference_idx").on(table.businessId, table.reference),
    index("bank_statement_entries_business_classification_idx").on(table.businessId, table.classification),
  ]
);

export const etimsRecords = pgTable(
  "etims_records",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    importRowId: uuid("import_row_id").notNull(),
    reportType: varchar("report_type", { length: 16 }).notNull(),
    transactionType: varchar("transaction_type", { length: 20 }).notNull(),
    invoiceDate: date("invoice_date", { mode: "string" }).notNull(),
    invoiceNumber: varchar("invoice_number", { length: 120 }),
    cuInvoiceNumber: varchar("cu_invoice_number", { length: 120 }),
    counterpartyPin: varchar("counterparty_pin", { length: 20 }),
    counterpartyName: varchar("counterparty_name", { length: 255 }),
    description: varchar("description", { length: 1000 }),
    taxableMinor: moneyMinorColumn("taxable_minor").notNull(),
    vatMinor: moneyMinorColumn("vat_minor").notNull(),
    totalMinor: moneyMinorColumn("total_minor").notNull(),
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("etims_records_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({ name: "etims_records_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
    foreignKey({ name: "etims_records_business_batch_fk", columns: [table.businessId, table.batchId], foreignColumns: [accountantImportBatches.businessId, accountantImportBatches.id] }),
    foreignKey({ name: "etims_records_business_row_fk", columns: [table.businessId, table.importRowId], foreignColumns: [accountantImportRows.businessId, accountantImportRows.id] }),
    check("etims_records_report_type_check", sql.raw("report_type IN ('SALES','PURCHASES')")),
    check("etims_records_transaction_type_check", sql.raw("transaction_type IN ('SALE','PURCHASE','CREDIT_NOTE')")),
    check("etims_records_amounts_nonnegative_check", sql.raw("taxable_minor >= 0 AND vat_minor >= 0 AND total_minor >= 0")),
    uniqueIndex("etims_records_business_fingerprint_unique").on(table.businessId, table.fingerprint),
    index("etims_records_business_date_idx").on(table.businessId, table.invoiceDate),
    index("etims_records_business_invoice_idx").on(table.businessId, table.invoiceNumber),
    index("etims_records_business_cu_number_idx").on(table.businessId, table.cuInvoiceNumber),
  ]
);

export const monthEndCloses = pgTable(
  "month_end_closes",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("NOT_STARTED"),
    notes: varchar("notes", { length: 4000 }),
    signedOffBy: uuid("signed_off_by").references(() => users.id, { onDelete: "set null" }),
    signedOffAt: nullableTimestampColumn("signed_off_at"),
    submittedBy: uuid("submitted_by").references(() => users.id, { onDelete: "set null" }),
    submittedAt: nullableTimestampColumn("submitted_at"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: nullableTimestampColumn("reviewed_at"),
    lockReason: varchar("lock_reason", { length: 1000 }),
    reopenReason: varchar("reopen_reason", { length: 1000 }),
    createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("month_end_closes_workspace_business_period_unique").on(table.workspaceId, table.businessId, table.period),
    foreignKey({ name: "month_end_closes_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
    check("month_end_closes_period_check", sql.raw("period ~ '^\\d{4}-(0[1-9]|1[0-2])$'")),
    check("month_end_closes_status_check", sql.raw("status IN ('NOT_STARTED','IN_REVIEW','READY_FOR_FILING','CHANGES_REQUESTED','APPROVED','CLOSED')")),
    index("month_end_closes_workspace_period_idx").on(table.workspaceId, table.period),
    index("month_end_closes_business_period_idx").on(table.businessId, table.period),
  ]
);

export const accountantEvidenceReviews = pgTable(
  "accountant_evidence_reviews",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    subjectKey: varchar("subject_key", { length: 160 }).notNull(),
    reviewType: varchar("review_type", { length: 24 }).notNull(),
    bankEntryId: uuid("bank_entry_id"),
    etimsRecordId: uuid("etims_record_id"),
    batchId: uuid("batch_id"),
    matchedMpesaTransactionIds: jsonb("matched_mpesa_transaction_ids").$type<string[]>().notNull().default(sql.raw("'[]'::jsonb")),
    status: varchar("status", { length: 16 }).notNull(),
    note: varchar("note", { length: 2000 }).notNull(),
    reviewedBy: uuid("reviewed_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    reviewedAt: nullableTimestampColumn("reviewed_at"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("accountant_evidence_reviews_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "accountant_evidence_reviews_workspace_business_fk",
      columns: [table.workspaceId, table.businessId],
      foreignColumns: [businesses.workspaceId, businesses.id],
    }),
    foreignKey({
      name: "accountant_evidence_reviews_business_bank_entry_fk",
      columns: [table.businessId, table.bankEntryId],
      foreignColumns: [bankStatementEntries.businessId, bankStatementEntries.id],
    }),
    foreignKey({
      name: "accountant_evidence_reviews_business_etims_record_fk",
      columns: [table.businessId, table.etimsRecordId],
      foreignColumns: [etimsRecords.businessId, etimsRecords.id],
    }),
    foreignKey({
      name: "accountant_evidence_reviews_business_batch_fk",
      columns: [table.businessId, table.batchId],
      foreignColumns: [accountantImportBatches.businessId, accountantImportBatches.id],
    }),
    check("accountant_evidence_reviews_period_check", sql.raw("period ~ '^\\d{4}-(0[1-9]|1[0-2])$'")),
    check("accountant_evidence_reviews_type_check", sql.raw("review_type IN ('MPESA_SETTLEMENT','ETIMS_BANK','BANK_ENTRY','ETIMS_RECORD','BANK_STATEMENT')")),
    check("accountant_evidence_reviews_status_check", sql.raw("status IN ('CONFIRMED','EXPLAINED')")),
    check("accountant_evidence_reviews_subject_check", sql.raw("((review_type = 'MPESA_SETTLEMENT' AND bank_entry_id IS NOT NULL AND etims_record_id IS NULL) OR (review_type = 'ETIMS_BANK' AND bank_entry_id IS NOT NULL AND etims_record_id IS NOT NULL) OR (review_type = 'BANK_ENTRY' AND bank_entry_id IS NOT NULL AND etims_record_id IS NULL AND status = 'EXPLAINED') OR (review_type = 'ETIMS_RECORD' AND bank_entry_id IS NULL AND etims_record_id IS NOT NULL AND batch_id IS NULL AND status = 'EXPLAINED') OR (review_type = 'BANK_STATEMENT' AND bank_entry_id IS NULL AND etims_record_id IS NULL AND batch_id IS NOT NULL AND status = 'EXPLAINED'))")),
    uniqueIndex("accountant_evidence_reviews_subject_unique").on(table.businessId, table.reviewType, table.subjectKey),
    index("accountant_evidence_reviews_business_period_idx").on(table.businessId, table.period),
    index("accountant_evidence_reviews_workspace_period_idx").on(table.workspaceId, table.period),
  ]
);
