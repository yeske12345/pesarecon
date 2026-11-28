import type { PaymentAccountType } from "@pesarecon/shared";
import {
  boolean,
  index,
  pgTable,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { businesses } from "./workspaces.js";

export const paymentAccounts = pgTable(
  "payment_accounts",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    accountType: varchar("account_type", { length: 30 })
      .$type<PaymentAccountType>()
      .notNull(),
    accountIdentifier: varchar("account_identifier", { length: 100 }).notNull(),
    displayName: varchar("display_name", { length: 255 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("payment_accounts_business_id_id_unique").on(table.businessId, table.id),
    index("payment_accounts_business_id_account_type_idx").on(
      table.businessId,
      table.accountType
    ),
    index("payment_accounts_business_id_account_identifier_idx").on(
      table.businessId,
      table.accountIdentifier
    ),
  ]
);

export type PaymentAccount = typeof paymentAccounts.$inferSelect;
export type NewPaymentAccount = typeof paymentAccounts.$inferInsert;
