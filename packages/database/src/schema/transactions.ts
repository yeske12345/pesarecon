import type { TransactionDirection, TransactionType } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  char,
  check,
  foreignKey,
  index,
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
  uuidPrimaryKey,
} from "./columns.js";
import { importRows } from "./imports.js";
import { paymentAccounts } from "./payment-accounts.js";
import { businesses } from "./workspaces.js";

export const transactions = pgTable(
  "transactions",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    paymentAccountId: uuid("payment_account_id").notNull(),
    importRowId: uuid("import_row_id").notNull(),
    receiptCode: varchar("receipt_code", { length: 100 }),
    transactionType: varchar("transaction_type", { length: 30 })
      .$type<TransactionType>()
      .notNull(),
    direction: varchar("direction", { length: 10 })
      .$type<TransactionDirection>()
      .notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    currency: char("currency", { length: 3 }).notNull(),
    payerName: varchar("payer_name", { length: 255 }),
    payerPhone: varchar("payer_phone", { length: 50 }),
    accountReference: varchar("account_reference", { length: 255 }),
    transactionAt: nullableTimestampColumn("transaction_at"),
    sourceFingerprint: varchar("source_fingerprint", { length: 128 }).notNull(),
    reversalOfTransactionId: uuid("reversal_of_transaction_id"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("transactions_business_id_id_unique").on(table.businessId, table.id),
    uniqueIndex("transactions_import_row_id_unique").on(table.importRowId),
    foreignKey({
      name: "transactions_business_payment_account_fk",
      columns: [table.businessId, table.paymentAccountId],
      foreignColumns: [paymentAccounts.businessId, paymentAccounts.id],
    }),
    foreignKey({
      name: "transactions_business_import_row_fk",
      columns: [table.businessId, table.importRowId],
      foreignColumns: [importRows.businessId, importRows.id],
    }),
    foreignKey({
      name: "transactions_business_reversal_of_fk",
      columns: [table.businessId, table.reversalOfTransactionId],
      foreignColumns: [table.businessId, table.id],
    }),
    check("transactions_amount_minor_positive", sql`${table.amountMinor} > 0`),
    index("transactions_business_id_transaction_at_idx").on(
      table.businessId,
      table.transactionAt
    ),
    index("transactions_business_id_receipt_code_idx").on(
      table.businessId,
      table.receiptCode
    ),
    index("transactions_business_id_account_reference_idx").on(
      table.businessId,
      table.accountReference
    ),
    index("transactions_business_id_payer_phone_idx").on(
      table.businessId,
      table.payerPhone
    ),
    index("transactions_payment_account_id_transaction_at_idx").on(
      table.paymentAccountId,
      table.transactionAt
    ),
    uniqueIndex("transactions_business_id_source_fingerprint_unique").on(
      table.businessId,
      table.sourceFingerprint
    ),
    uniqueIndex("transactions_business_id_receipt_code_unique")
      .on(table.businessId, table.receiptCode)
      .where(sql`${table.receiptCode} IS NOT NULL`),
  ]
);

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
