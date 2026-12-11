import type { ExceptionStatus, ExceptionType } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uuid,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  createdAtColumn,
  nullableTimestampColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { invoices } from "./invoices.js";
import { reconciliationRuns } from "./reconciliation.js";
import { transactions } from "./transactions.js";
import { businesses } from "./workspaces.js";

export const exceptions = pgTable(
  "exceptions",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    reconciliationRunId: uuid("reconciliation_run_id"),
    transactionId: uuid("transaction_id"),
    invoiceId: uuid("invoice_id"),
    exceptionType: varchar("exception_type", { length: 40 })
      .$type<ExceptionType>()
      .notNull(),
    status: varchar("status", { length: 30 }).$type<ExceptionStatus>().notNull(),
    priority: varchar("priority", { length: 20 }).notNull(),
    description: text("description").notNull(),
    resolutionNote: text("resolution_note"),
    assignedTo: uuid("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedBy: uuid("resolved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAtColumn(),
    resolvedAt: nullableTimestampColumn("resolved_at"),
  },
  (table) => [
    uniqueIndex("exceptions_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "exceptions_business_run_fk",
      columns: [table.businessId, table.reconciliationRunId],
      foreignColumns: [reconciliationRuns.businessId, reconciliationRuns.id],
    }),
    foreignKey({
      name: "exceptions_business_transaction_fk",
      columns: [table.businessId, table.transactionId],
      foreignColumns: [transactions.businessId, transactions.id],
    }),
    foreignKey({
      name: "exceptions_business_invoice_fk",
      columns: [table.businessId, table.invoiceId],
      foreignColumns: [invoices.businessId, invoices.id],
    }),
    index("exceptions_business_id_status_created_at_idx").on(
      table.businessId,
      table.status,
      table.createdAt
    ),
    uniqueIndex("exceptions_active_transaction_type_unique").on(table.businessId, table.transactionId, table.exceptionType).where(sql`${table.transactionId} IS NOT NULL AND ${table.status} IN ('OPEN', 'IN_REVIEW')`),
    uniqueIndex("exceptions_active_invoice_type_unique").on(table.businessId, table.invoiceId, table.exceptionType).where(sql`${table.invoiceId} IS NOT NULL AND ${table.status} IN ('OPEN', 'IN_REVIEW')`),
  ]
);

export type ExceptionRecord = typeof exceptions.$inferSelect;
export type NewExceptionRecord = typeof exceptions.$inferInsert;


/**
 * Supporting files for a specific exception are separate from client document
 * requests. Voids are soft, audited events; original evidence is retained.
 */
export const exceptionEvidence = pgTable(
  "exception_evidence",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "restrict" }),
    exceptionId: uuid("exception_id").notNull(),
    storageKey: varchar("storage_key", { length: 80 }).notNull().unique(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    contentType: varchar("content_type", { length: 120 }).notNull(),
    fileHash: varchar("file_hash", { length: 64 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    voidedAt: nullableTimestampColumn("voided_at"),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    voidReason: text("void_reason"),
  },
  (table) => [
    foreignKey({
      name: "exception_evidence_business_exception_fk",
      columns: [table.businessId, table.exceptionId],
      foreignColumns: [exceptions.businessId, exceptions.id],
    }),
    check("exception_evidence_size_positive", sql`${table.sizeBytes} BETWEEN 1 AND 26214400`),
    check("exception_evidence_void_consistency", sql`(${table.voidedAt} IS NULL AND ${table.voidedBy} IS NULL AND ${table.voidReason} IS NULL) OR (${table.voidedAt} IS NOT NULL AND ${table.voidReason} IS NOT NULL)`),
    index("exception_evidence_business_exception_created_idx").on(table.businessId, table.exceptionId, table.createdAt),
  ]
);

export type ExceptionEvidenceRecord = typeof exceptionEvidence.$inferSelect;
export type NewExceptionEvidenceRecord = typeof exceptionEvidence.$inferInsert;
