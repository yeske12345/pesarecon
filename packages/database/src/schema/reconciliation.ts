import type {
  MatchConfidence,
  MatchProposalStatus,
  ReconciliationRunStatus,
  ReconciliationResultOutcome,
} from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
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
  updatedAtColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { invoices } from "./invoices.js";
import { transactions } from "./transactions.js";
import { businesses, workspaces } from "./workspaces.js";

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
    settingsSnapshot: jsonb("settings_snapshot").$type<Record<string, unknown>>(),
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

/**
 * Per-business matching configuration. Every option is conservative: it can
 * only add review evidence or reduce suggestions. There is deliberately no
 * option that auto-accepts a proposal or auto-allocates a payment.
 */
export const businessReconciliationSettings = pgTable(
  "business_reconciliation_settings",
  {
    businessId: uuid("business_id")
      .primaryKey()
      .references(() => businesses.id, { onDelete: "cascade" }),
    aliasEvidenceEnabled: boolean("alias_evidence_enabled").notNull().default(true),
    referenceNormalisationEnabled: boolean("reference_normalisation_enabled").notNull().default(false),
    historicalPayerEvidenceEnabled: boolean("historical_payer_evidence_enabled").notNull().default(true),
    groupedSettlementsEnabled: boolean("grouped_settlements_enabled").notNull().default(true),
    probabilisticAssignmentEnabled: boolean("probabilistic_assignment_enabled").notNull().default(true),
    minimumScoreBasisPoints: integer("minimum_score_basis_points").notNull().default(6500),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    check(
      "business_reconciliation_settings_minimum_score_check",
      sql`${table.minimumScoreBasisPoints} BETWEEN 6500 AND 9500`
    ),
  ]
);

export const reconciliationSchedules = pgTable(
  "reconciliation_schedules",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    cadence: varchar("cadence", { length: 20 }).notNull(),
    timeOfDay: varchar("time_of_day", { length: 5 }).notNull(),
    dayOfWeek: smallint("day_of_week"),
    dayOfMonth: smallint("day_of_month"),
    isActive: boolean("is_active").notNull().default(true),
    nextRunAt: requiredTimestampColumn("next_run_at"),
    lastRunAt: nullableTimestampColumn("last_run_at"),
    archivedAt: nullableTimestampColumn("archived_at"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    index("reconciliation_schedules_due_idx").on(table.isActive, table.nextRunAt),
    index("reconciliation_schedules_business_created_idx").on(table.businessId, table.createdAt),
    check(
      "reconciliation_schedules_cadence_check",
      sql`${table.cadence} IN ('DAILY','WEEKLY','MONTHLY')`
    ),
    check(
      "reconciliation_schedules_time_of_day_check",
      sql`${table.timeOfDay} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check(
      "reconciliation_schedules_cadence_fields_check",
      sql`(${table.cadence} = 'DAILY' AND ${table.dayOfWeek} IS NULL AND ${table.dayOfMonth} IS NULL)
        OR (${table.cadence} = 'WEEKLY' AND ${table.dayOfWeek} BETWEEN 1 AND 7 AND ${table.dayOfMonth} IS NULL)
        OR (${table.cadence} = 'MONTHLY' AND ${table.dayOfMonth} BETWEEN 1 AND 28 AND ${table.dayOfWeek} IS NULL)`
    ),
  ]
);

export const reconciliationScheduleRuns = pgTable(
  "reconciliation_schedule_runs",
  {
    id: uuidPrimaryKey(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => reconciliationSchedules.id, { onDelete: "restrict" }),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    scheduledFor: requiredTimestampColumn("scheduled_for"),
    trigger: varchar("trigger", { length: 20 }).notNull(),
    status: varchar("status", { length: 20 }).notNull(),
    reconciliationRunId: uuid("reconciliation_run_id"),
    startedAt: requiredTimestampColumn("started_at"),
    completedAt: nullableTimestampColumn("completed_at"),
    errorMessage: varchar("error_message", { length: 500 }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({
      name: "reconciliation_schedule_runs_business_run_fk",
      columns: [table.businessId, table.reconciliationRunId],
      foreignColumns: [reconciliationRuns.businessId, reconciliationRuns.id],
    }),
    uniqueIndex("reconciliation_schedule_runs_scheduled_unique")
      .on(table.scheduleId, table.scheduledFor)
      .where(sql`${table.trigger} = 'SCHEDULED'`),
    index("reconciliation_schedule_runs_schedule_started_idx").on(table.scheduleId, table.startedAt),
    index("reconciliation_schedule_runs_status_started_idx").on(table.status, table.startedAt),
    check(
      "reconciliation_schedule_runs_trigger_check",
      sql`${table.trigger} IN ('SCHEDULED','MANUAL')`
    ),
    check(
      "reconciliation_schedule_runs_status_check",
      sql`${table.status} IN ('RUNNING','COMPLETED','FAILED','SKIPPED')`
    ),
  ]
);

/** Durable idempotency record for multi-record operations. */
export const bulkOperations = pgTable(
  "bulk_operations",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull(),
    operationType: varchar("operation_type", { length: 50 }).notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("PENDING"),
    response: jsonb("response").$type<Record<string, unknown>>(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    completedAt: nullableTimestampColumn("completed_at"),
  },
  (table) => [
    uniqueIndex("bulk_operations_workspace_idempotency_unique")
      .on(table.workspaceId, table.idempotencyKey)
      .where(sql`${table.workspaceId} IS NOT NULL`),
    uniqueIndex("bulk_operations_business_idempotency_unique")
      .on(table.businessId, table.idempotencyKey)
      .where(sql`${table.businessId} IS NOT NULL`),
    index("bulk_operations_workspace_created_idx").on(table.workspaceId, table.createdAt),
    index("bulk_operations_business_created_idx").on(table.businessId, table.createdAt),
    check(
      "bulk_operations_single_scope_check",
      sql`(${table.workspaceId} IS NOT NULL) <> (${table.businessId} IS NOT NULL)`
    ),
    check(
      "bulk_operations_status_check",
      sql`${table.status} IN ('PENDING','COMPLETED','FAILED')`
    ),
  ]
);

export type BusinessReconciliationSettings = typeof businessReconciliationSettings.$inferSelect;
export type NewBusinessReconciliationSettings = typeof businessReconciliationSettings.$inferInsert;
export type ReconciliationSchedule = typeof reconciliationSchedules.$inferSelect;
export type NewReconciliationSchedule = typeof reconciliationSchedules.$inferInsert;
export type ReconciliationScheduleRun = typeof reconciliationScheduleRuns.$inferSelect;
export type NewReconciliationScheduleRun = typeof reconciliationScheduleRuns.$inferInsert;
export type BulkOperation = typeof bulkOperations.$inferSelect;
export type NewBulkOperation = typeof bulkOperations.$inferInsert;
