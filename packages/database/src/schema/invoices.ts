import type { InvoiceStatus, RecurringInvoiceCadence } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  smallint,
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
import { users } from "./identity.js";

/**
 * Recurring invoice instructions. Only a human action generates a DRAFT; no
 * scheduler issues, sends, allocates or posts invoices. Each generated invoice
 * snapshots customer and amount fields so later template edits cannot rewrite
 * historical drafts.
 */
export const recurringInvoiceTemplates = pgTable(
  "recurring_invoice_templates",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    description: varchar("description", { length: 1_000 }).notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    cadence: varchar("cadence", { length: 20 }).$type<RecurringInvoiceCadence>().notNull(),
    nextOccurrenceDate: date("next_occurrence_date", { mode: "string" }).notNull(),
    anchorDay: smallint("anchor_day").notNull(),
    dueDays: smallint("due_days").notNull().default(0),
    invoiceNumberPrefix: varchar("invoice_number_prefix", { length: 20 }).notNull().default("INV"),
    paymentReference: varchar("payment_reference", { length: 255 }),
    endDate: date("end_date", { mode: "string" }),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("recurring_invoice_templates_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "recurring_invoice_templates_business_customer_fk",
      columns: [table.businessId, table.customerId],
      foreignColumns: [customers.businessId, customers.id],
    }),
    check("recurring_invoice_templates_amount_positive", sql`${table.amountMinor} > 0`),
    check("recurring_invoice_templates_currency_check", sql`${table.currency} = 'KES'`),
    check("recurring_invoice_templates_cadence_check", sql`${table.cadence} IN ('MONTHLY','QUARTERLY','ANNUAL')`),
    check("recurring_invoice_templates_anchor_day_check", sql`${table.anchorDay} BETWEEN 1 AND 31`),
    check("recurring_invoice_templates_due_days_check", sql`${table.dueDays} BETWEEN 0 AND 365`),
    check("recurring_invoice_templates_prefix_check", sql`${table.invoiceNumberPrefix} ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,19}$'`),
    index("recurring_invoice_templates_business_active_next_idx").on(table.businessId, table.isActive, table.nextOccurrenceDate),
  ]
);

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
    recurringTemplateId: uuid("recurring_template_id"),
    occurrenceDate: date("occurrence_date", { mode: "string" }),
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
      name: "invoices_business_recurring_template_fk",
      columns: [table.businessId, table.recurringTemplateId],
      foreignColumns: [recurringInvoiceTemplates.businessId, recurringInvoiceTemplates.id],
    }),
    foreignKey({
      name: "invoices_business_import_row_fk",
      columns: [table.businessId, table.importRowId],
      foreignColumns: [importRows.businessId, importRows.id],
    }),
    check("invoices_amount_due_minor_positive", sql`${table.amountDueMinor} > 0`),
    check("invoices_recurring_occurrence_check", sql`(${table.recurringTemplateId} IS NULL AND ${table.occurrenceDate} IS NULL) OR (${table.recurringTemplateId} IS NOT NULL AND ${table.occurrenceDate} IS NOT NULL)`),
    uniqueIndex("invoices_recurring_template_occurrence_unique").on(table.businessId, table.recurringTemplateId, table.occurrenceDate).where(sql`${table.recurringTemplateId} IS NOT NULL`),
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

export type RecurringInvoiceTemplate = typeof recurringInvoiceTemplates.$inferSelect;
export type NewRecurringInvoiceTemplate = typeof recurringInvoiceTemplates.$inferInsert;
