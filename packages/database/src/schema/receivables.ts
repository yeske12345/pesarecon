import type { PaymentPromiseStatus } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, moneyMinorColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { customers } from "./customers.js";
import { users } from "./identity.js";
import { invoices } from "./invoices.js";
import { businesses } from "./workspaces.js";

/**
 * A manual promise to pay recorded by a collector. Promises are credit-control
 * notes only: they never create an allocation, change an invoice balance or
 * mark themselves kept/broken. Status changes are explicit and audited.
 */
export const paymentPromises = pgTable(
  "payment_promises",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    invoiceId: uuid("invoice_id"),
    promisedAmountMinor: moneyMinorColumn("promised_amount_minor"),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    promisedDate: date("promised_date", { mode: "string" }).notNull(),
    note: text("note"),
    status: varchar("status", { length: 20 }).$type<PaymentPromiseStatus>().notNull().default("OPEN"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
    completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
    completedBy: uuid("completed_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("payment_promises_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "payment_promises_business_customer_fk",
      columns: [table.businessId, table.customerId],
      foreignColumns: [customers.businessId, customers.id],
    }),
    // The linked invoice must belong to the same business AND the same customer.
    foreignKey({
      name: "payment_promises_business_customer_invoice_fk",
      columns: [table.businessId, table.customerId, table.invoiceId],
      foreignColumns: [invoices.businessId, invoices.customerId, invoices.id],
    }),
    check("payment_promises_amount_minor_positive", sql`${table.promisedAmountMinor} > 0`),
    check("payment_promises_currency_check", sql`${table.currency} = 'KES'`),
    check(
      "payment_promises_status_check",
      sql`${table.status} IN ('OPEN','KEPT','BROKEN','CANCELLED')`
    ),
    check(
      "payment_promises_completion_check",
      sql`(${table.status} = 'OPEN' AND ${table.completedAt} IS NULL) OR (${table.status} IN ('KEPT','BROKEN','CANCELLED') AND ${table.completedAt} IS NOT NULL)`
    ),
    index("payment_promises_business_customer_status_idx").on(
      table.businessId,
      table.customerId,
      table.status
    ),
    index("payment_promises_business_promised_date_idx").on(table.businessId, table.promisedDate),
  ]
);

export type PaymentPromise = typeof paymentPromises.$inferSelect;
export type NewPaymentPromise = typeof paymentPromises.$inferInsert;
