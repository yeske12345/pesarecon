import type { ImportColumnMapping, ImportRowStatus, ImportStatus, ImportType } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  byteCountColumn,
  createdAtColumn,
  nullableTimestampColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { paymentAccounts } from "./payment-accounts.js";
import { businesses } from "./workspaces.js";

export const importBatches = pgTable(
  "import_batches",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    paymentAccountId: uuid("payment_account_id"),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    importType: varchar("import_type", { length: 30 }).$type<ImportType>().notNull(),
    originalFilename: text("original_filename").notNull(),
    storageKey: text("storage_key").notNull(),
    fileHash: varchar("file_hash", { length: 128 }).notNull(),
    sourceHeaders: jsonb("source_headers").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    worksheetName: varchar("worksheet_name", { length: 255 }),
    columnMapping: jsonb("column_mapping").$type<ImportColumnMapping>(),
    fileSizeBytes: byteCountColumn("file_size_bytes"),
    status: varchar("status", { length: 30 }).$type<ImportStatus>().notNull(),
    totalRows: integer("total_rows"),
    acceptedRows: integer("accepted_rows").notNull().default(0),
    rejectedRows: integer("rejected_rows").notNull().default(0),
    duplicateRows: integer("duplicate_rows").notNull().default(0),
    possibleDuplicateRows: integer("possible_duplicate_rows").notNull().default(0),
    createdAt: createdAtColumn(),
    completedAt: nullableTimestampColumn("completed_at"),
  },
  (table) => [
    unique("import_batches_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "import_batches_business_payment_account_fk",
      columns: [table.businessId, table.paymentAccountId],
      foreignColumns: [paymentAccounts.businessId, paymentAccounts.id],
    }),
    uniqueIndex("import_batches_business_type_account_file_hash_unique")
      .on(table.businessId, table.importType, table.paymentAccountId, table.fileHash)
      .where(sql`${table.paymentAccountId} IS NOT NULL`),
    uniqueIndex("import_batches_business_invoice_file_hash_unique")
      .on(table.businessId, table.fileHash)
      .where(sql`${table.importType} = 'INVOICES' AND ${table.paymentAccountId} IS NULL`),
    index("import_batches_business_id_created_at_idx").on(table.businessId, table.createdAt),
    index("import_batches_business_id_status_idx").on(table.businessId, table.status),
  ]
);

export const importRows = pgTable(
  "import_rows",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    importBatchId: uuid("import_batch_id").notNull(),
    rowNumber: integer("row_number").notNull(),
    rawData: jsonb("raw_data").$type<Record<string, unknown>>().notNull(),
    status: varchar("status", { length: 30 }).$type<ImportRowStatus>().notNull(),
    normalizedData: jsonb("normalized_data").$type<Record<string, unknown>>(),
    errorDetails: jsonb("error_details").$type<Record<string, unknown>>(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("import_rows_import_batch_id_row_number_unique").on(
      table.importBatchId,
      table.rowNumber
    ),
    unique("import_rows_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "import_rows_business_import_batch_fk",
      columns: [table.businessId, table.importBatchId],
      foreignColumns: [importBatches.businessId, importBatches.id],
    }),
    index("import_rows_business_id_status_idx").on(table.businessId, table.status),
  ]
);

export type ImportBatch = typeof importBatches.$inferSelect;
export type NewImportBatch = typeof importBatches.$inferInsert;
export type ImportRow = typeof importRows.$inferSelect;
export type NewImportRow = typeof importRows.$inferInsert;
