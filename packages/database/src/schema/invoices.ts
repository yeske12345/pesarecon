import type { InvoiceStatus } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, moneyMinorColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { customers } from "./customers.js";
import { importRows } from "./imports.js";
import { businesses } from "./workspaces.js";

export const invoices = pgTable(
  "invoices",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id"),
    customerName: varchar("customer_name", { length: 255 }),
    customerPhone: varchar("customer_phone", { length: 50 }),
    customerEmail: varchar("customer_email", { length: 255 }),
    importRowId: uuid("import_row_id"),
    invoiceNumber: varchar("invoice_number", { length: 100 }).notNull(),
    amountDueMinor: moneyMinorColumn("amount_due_minor"),
    currency: char("currency", { length: 3 }).notNull(),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    paymentReference: varchar("payment_reference", { length: 255 }),
    description: text("description"),
    status: varchar("status", { length: 30 }).$type<InvoiceStatus>().notNull(),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("invoices_business_id_id_unique").on(table.businessId, table.id),
    // Lets receivables records reference an invoice only when it belongs to the
    // same business and customer. Trivially unique because id is the primary key.
    unique("invoices_business_customer_id_id_unique").on(
      table.businessId,
      table.customerId,
      table.id
    ),
    uniqueIndex("invoices_business_id_invoice_number_normalized_unique").on(
      table.businessId,
      sql`lower(btrim(${table.invoiceNumber}))`
    ),
    uniqueIndex("invoices_import_row_id_unique").on(table.importRowId),
    foreignKey({
      name: "invoices_business_customer_fk",
      columns: [table.businessId, table.customerId],
      foreignColumns: [customers.businessId, customers.id],
    }),
    foreignKey({
      name: "invoices_business_import_row_fk",
      columns: [table.businessId, table.importRowId],
      foreignColumns: [importRows.businessId, importRows.id],
    }),
    check("invoices_amount_due_minor_positive", sql`${table.amountDueMinor} > 0`),
    index("invoices_business_id_status_idx").on(table.businessId, table.status),
    index("invoices_business_id_due_date_idx").on(table.businessId, table.dueDate),
    index("invoices_business_id_payment_reference_idx").on(
      table.businessId,
      table.paymentReference
    ),
    uniqueIndex("invoices_business_id_payment_reference_unique")
      .on(table.businessId, sql`lower(btrim(${table.paymentReference}))`)
      .where(sql`${table.paymentReference} IS NOT NULL`),
  ]
);

export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
