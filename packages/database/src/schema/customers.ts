import {
  index,
  pgTable,
  unique,
  uuid,
  varchar,
  timestamp,
} from "drizzle-orm/pg-core";
import { createdAtColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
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
