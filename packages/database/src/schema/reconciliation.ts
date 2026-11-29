import type {
  MatchConfidence,
  MatchProposalStatus,
  ReconciliationRunStatus,
  ReconciliationResultOutcome,
} from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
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
  requiredTimestampColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { invoices } from "./invoices.js";
import { transactions } from "./transactions.js";
import { businesses } from "./workspaces.js";

export const reconciliationRuns = pgTable(
  "reconciliation_runs",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    initiatedBy: uuid("initiated_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 30 })
      .$type<ReconciliationRunStatus>()
      .notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull().default(sql`gen_random_uuid()::text`),
    rulesVersion: varchar("rules_version", { length: 20 }).notNull().default("v1"),
    periodStart: date("period_start", { mode: "string" }),
    periodEnd: date("period_end", { mode: "string" }),
    transactionCount: integer("transaction_count").notNull(),
    invoiceCount: integer("invoice_count").notNull(),
    matchedCount: integer("matched_count").notNull().default(0),
    suggestedCount: integer("suggested_count").notNull().default(0),
    unmatchedCount: integer("unmatched_count").notNull().default(0),
    startedAt: requiredTimestampColumn("started_at"),
    completedAt: nullableTimestampColumn("completed_at"),
  },
  (table) => [
    unique("reconciliation_runs_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    unique("reconciliation_runs_business_id_idempotency_key_unique").on(
      table.businessId,
      table.idempotencyKey
    ),
    index("reconciliation_runs_business_id_started_at_idx").on(
      table.businessId,
      table.startedAt
    ),
  ]
);

export const matchProposals = pgTable(
  "match_proposals",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    reconciliationRunId: uuid("reconciliation_run_id").notNull(),
    transactionId: uuid("transaction_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    proposedAmountMinor: moneyMinorColumn("proposed_amount_minor"),
    matchRule: varchar("match_rule", { length: 50 }).notNull(),
    confidence: varchar("confidence", { length: 20 })
      .$type<MatchConfidence>()
      .notNull(),
    explanation: jsonb("explanation").$type<Record<string, unknown>>().notNull(),
    status: varchar("status", { length: 30 })
      .$type<MatchProposalStatus>()
      .notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("match_proposals_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "match_proposals_business_run_fk",
      columns: [table.businessId, table.reconciliationRunId],
      foreignColumns: [reconciliationRuns.businessId, reconciliationRuns.id],
    }),
    foreignKey({
      name: "match_proposals_business_transaction_fk",
      columns: [table.businessId, table.transactionId],
      foreignColumns: [transactions.businessId, transactions.id],
    }),
    foreignKey({
      name: "match_proposals_business_invoice_fk",
      columns: [table.businessId, table.invoiceId],
      foreignColumns: [invoices.businessId, invoices.id],
    }),
    check(
      "match_proposals_proposed_amount_minor_positive",
      sql`${table.proposedAmountMinor} > 0`
    ),
    unique("match_proposals_run_transaction_invoice_unique").on(
      table.businessId,
      table.reconciliationRunId,
      table.transactionId,
      table.invoiceId
    ),
    index("match_proposals_run_id_status_idx").on(
      table.reconciliationRunId,
      table.status
    ),
  ]
);


export const reconciliationResults = pgTable(
  "reconciliation_results",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "restrict" }),
    reconciliationRunId: uuid("reconciliation_run_id").notNull(),
    transactionId: uuid("transaction_id"),
    invoiceId: uuid("invoice_id"),
    outcome: varchar("outcome", { length: 30 }).$type<ReconciliationResultOutcome>().notNull(),
    reasonCode: varchar("reason_code", { length: 60 }).notNull(),
    reason: varchar("reason", { length: 1000 }).notNull(),
    proposedMatchCount: integer("proposed_match_count").notNull().default(0),
    outstandingMinor: bigint("outstanding_minor", { mode: "bigint" }),
    sourceSnapshot: jsonb("source_snapshot").$type<Record<string, unknown>>().notNull(),
    explanation: jsonb("explanation").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({ name: "reconciliation_results_business_run_fk", columns: [table.businessId, table.reconciliationRunId], foreignColumns: [reconciliationRuns.businessId, reconciliationRuns.id] }),
    foreignKey({ name: "reconciliation_results_business_transaction_fk", columns: [table.businessId, table.transactionId], foreignColumns: [transactions.businessId, transactions.id] }),
    foreignKey({ name: "reconciliation_results_business_invoice_fk", columns: [table.businessId, table.invoiceId], foreignColumns: [invoices.businessId, invoices.id] }),
    check("reconciliation_results_exactly_one_target_check", sql`(${table.transactionId} IS NOT NULL) <> (${table.invoiceId} IS NOT NULL)`),
    check("reconciliation_results_target_outcome_check", sql`(${table.transactionId} IS NOT NULL AND ${table.outcome} <> 'UNPAID_INVOICE' AND ${table.outstandingMinor} IS NULL) OR (${table.invoiceId} IS NOT NULL AND ${table.outcome} = 'UNPAID_INVOICE' AND ${table.outstandingMinor} > 0)`),
    check("reconciliation_results_proposed_match_count_nonnegative", sql`${table.proposedMatchCount} >= 0`),
    uniqueIndex("reconciliation_results_run_transaction_unique").on(table.businessId, table.reconciliationRunId, table.transactionId).where(sql`${table.transactionId} IS NOT NULL`),
    uniqueIndex("reconciliation_results_run_invoice_unique").on(table.businessId, table.reconciliationRunId, table.invoiceId).where(sql`${table.invoiceId} IS NOT NULL`),
    index("reconciliation_results_run_outcome_idx").on(table.reconciliationRunId, table.outcome),
  ]
);

export type ReconciliationResult = typeof reconciliationResults.$inferSelect;
export type NewReconciliationResult = typeof reconciliationResults.$inferInsert;
export type ReconciliationRun = typeof reconciliationRuns.$inferSelect;
export type NewReconciliationRun = typeof reconciliationRuns.$inferInsert;
export type MatchProposal = typeof matchProposals.$inferSelect;
export type NewMatchProposal = typeof matchProposals.$inferInsert;
