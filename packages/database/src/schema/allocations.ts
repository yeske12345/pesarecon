import type { AllocationSource, AllocationType } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, moneyMinorColumn, uuidPrimaryKey } from "./columns.js";
import { users } from "./identity.js";
import { invoices } from "./invoices.js";
import { matchProposals, reconciliationRuns } from "./reconciliation.js";
import { transactions } from "./transactions.js";
import { businesses } from "./workspaces.js";

export const allocations = pgTable(
  "allocations",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    transactionId: uuid("transaction_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    allocationType: varchar("allocation_type", { length: 30 })
      .$type<AllocationType>()
      .notNull(),
    source: varchar("source", { length: 30 }).$type<AllocationSource>().notNull(),
    reconciliationRunId: uuid("reconciliation_run_id"),
    matchProposalId: uuid("match_proposal_id"),
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull().default(sql`gen_random_uuid()::text`),
    requestFingerprint: varchar("request_fingerprint", { length: 128 }).notNull().default("legacy"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("allocations_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "allocations_business_transaction_fk",
      columns: [table.businessId, table.transactionId],
      foreignColumns: [transactions.businessId, transactions.id],
    }),
    foreignKey({
      name: "allocations_business_invoice_fk",
      columns: [table.businessId, table.invoiceId],
      foreignColumns: [invoices.businessId, invoices.id],
    }),
    foreignKey({
      name: "allocations_business_run_fk",
      columns: [table.businessId, table.reconciliationRunId],
      foreignColumns: [reconciliationRuns.businessId, reconciliationRuns.id],
    }),
    foreignKey({
      name: "allocations_business_proposal_fk",
      columns: [table.businessId, table.matchProposalId],
      foreignColumns: [matchProposals.businessId, matchProposals.id],
    }),
    check("allocations_amount_minor_positive", sql`${table.amountMinor} > 0`),
    index("allocations_business_id_transaction_id_idx").on(
      table.businessId,
      table.transactionId
    ),
    index("allocations_business_id_invoice_id_idx").on(table.businessId, table.invoiceId),
    unique("allocations_business_id_idempotency_key_unique").on(table.businessId, table.idempotencyKey),
    uniqueIndex("allocations_business_match_proposal_unique").on(table.businessId, table.matchProposalId).where(sql`${table.matchProposalId} IS NOT NULL`),
  ]
);

export const allocationReversals = pgTable(
  "allocation_reversals",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    allocationId: uuid("allocation_id").notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    reason: text("reason").notNull(),
    reversedBy: uuid("reversed_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull().default(sql`gen_random_uuid()::text`),
    requestFingerprint: varchar("request_fingerprint", { length: 128 }).notNull().default("legacy"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({
      name: "allocation_reversals_business_allocation_fk",
      columns: [table.businessId, table.allocationId],
      foreignColumns: [allocations.businessId, allocations.id],
    }),
    check(
      "allocation_reversals_amount_minor_positive",
      sql`${table.amountMinor} > 0`
    ),
    index("allocation_reversals_allocation_id_idx").on(table.allocationId),
    unique("allocation_reversals_business_id_idempotency_key_unique").on(table.businessId, table.idempotencyKey),
  ]
);

export type Allocation = typeof allocations.$inferSelect;
export type NewAllocation = typeof allocations.$inferInsert;
export type AllocationReversal = typeof allocationReversals.$inferSelect;
export type NewAllocationReversal = typeof allocationReversals.$inferInsert;
