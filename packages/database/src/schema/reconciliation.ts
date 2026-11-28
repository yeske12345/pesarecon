import type {
  MatchConfidence,
  MatchProposalStatus,
  ReconciliationRunStatus,
} from "@pesarecon/shared";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  unique,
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
    index("match_proposals_run_id_status_idx").on(
      table.reconciliationRunId,
      table.status
    ),
  ]
);

export type ReconciliationRun = typeof reconciliationRuns.$inferSelect;
export type NewReconciliationRun = typeof reconciliationRuns.$inferInsert;
export type MatchProposal = typeof matchProposals.$inferSelect;
export type NewMatchProposal = typeof matchProposals.$inferInsert;
