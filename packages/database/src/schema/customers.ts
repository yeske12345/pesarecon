import {
  check,
  foreignKey,
  index,
  pgTable,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  timestamp,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAtColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { users } from "./identity.js";
import { businesses } from "./workspaces.js";

export const customers = pgTable(
  "customers",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 50 }),
    email: varchar("email", { length: 255 }),
    externalReference: varchar("external_reference", { length: 100 }),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("customers_business_id_id_unique").on(table.businessId, table.id),
    index("customers_business_id_idx").on(table.businessId),
  ]
);

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;

/**
 * Business-scoped alternate names for a customer. Aliases are evidence for
 * candidate suggestions only; they never create an exact match or allocation.
 */
export const customerAliases = pgTable(
  "customer_aliases",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").notNull(),
    alias: varchar("alias", { length: 100 }).notNull(),
    normalizedAlias: varchar("normalized_alias", { length: 100 }).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({
      name: "customer_aliases_business_customer_fk",
      columns: [table.businessId, table.customerId],
      foreignColumns: [customers.businessId, customers.id],
    }).onDelete("cascade"),
    uniqueIndex("customer_aliases_business_normalized_alias_unique").on(
      table.businessId,
      table.normalizedAlias
    ),
    index("customer_aliases_business_customer_idx").on(table.businessId, table.customerId),
    check(
      "customer_aliases_normalized_not_empty_check",
      sql`length(btrim(${table.normalizedAlias})) > 0`
    ),
  ]
);

export type CustomerAlias = typeof customerAliases.$inferSelect;
export type NewCustomerAlias = typeof customerAliases.$inferInsert;
