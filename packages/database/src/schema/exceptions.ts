import type { ExceptionStatus, ExceptionType } from "@pesarecon/shared";
import {
  foreignKey,
  index,
  pgTable,
  text,
  uuid,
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
  ]
);

export type ExceptionRecord = typeof exceptions.$inferSelect;
export type NewExceptionRecord = typeof exceptions.$inferInsert;
