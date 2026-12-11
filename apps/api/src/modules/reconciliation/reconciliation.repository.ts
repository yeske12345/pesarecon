import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { ConflictError, formatMoneyMinorUnits, type MatchConfidence, type MatchProposalStatus, type ReconciliationResultOutcome, type ReconciliationRunStatus } from "@ujumu/shared";
import type { MatchProposal as DomainMatchProposal, ReconciliationInput, ReconciliationResult as DomainReconciliationResult, ReconciliationSettings, ReconciliationTransaction, ReconciliationInvoice } from "@ujumu/reconciliation";

export interface ReconciliationDataset {
  transactions: ReconciliationTransaction[];
  invoices: ReconciliationInvoice[];
  historicalPayerEvidence?: Array<{ payerPhone: string; customerPhone: string; businessId: string; successfulPayments: number }>;
  settings?: Partial<ReconciliationSettings>;
}

export interface ReconciliationRunSummary {
  id: string;
  businessId: string;
  initiatedBy: string;
  status: ReconciliationRunStatus;
  idempotencyKey: string;
  rulesVersion: string;
  periodStart: string | null;
  periodEnd: string | null;
  transactionCount: number;
  invoiceCount: number;
  matchedCount: number;
  suggestedCount: number;
  unmatchedCount: number;
  startedAt: string;
  completedAt: string | null;
  settingsSnapshot?: Record<string, unknown> | null;
}

export interface ReconciliationProposalRecord {
  id: string;
  transactionId: string;
  invoiceId: string;
  proposedAmountMinor: string;
  matchRule: string;
  confidence: MatchConfidence;
  status: MatchProposalStatus;
  explanation: Record<string, unknown>;
  transaction: Record<string, unknown> | null;
  invoice: Record<string, unknown> | null;
  createdAt: string;
}

export interface ReconciliationResultRecord {
  id: string;
  transactionId: string | null;
  invoiceId: string | null;
  outcome: ReconciliationResultOutcome;
  reasonCode: string;
  reason: string;
  proposedMatchCount: number;
  outstandingMinor: string | null;
  sourceSnapshot: Record<string, unknown>;
  explanation: Record<string, unknown>;
  createdAt: string;
}

export interface ReconciliationRunDetail {
  run: ReconciliationRunSummary;
  proposals: ReconciliationProposalRecord[];
  results: ReconciliationResultRecord[];
}

export interface ReconciliationCreateRunInput {
  businessId: string;
  userId: string;
  idempotencyKey: string;
  period?: ReconciliationInput["period"];
  dataset: ReconciliationDataset;
  result: DomainReconciliationResult;
}

export interface ReconciliationRepository {
  loadInput(input: { businessId: string; userId: string; period?: ReconciliationInput["period"] }): Promise<ReconciliationDataset | null>;
  findRunByIdempotencyKey(input: { businessId: string; userId: string; idempotencyKey: string; period?: ReconciliationInput["period"] }): Promise<ReconciliationRunDetail | null>;
  createRunWithResults(input: ReconciliationCreateRunInput): Promise<ReconciliationRunDetail | null>;
  listRuns(businessId: string, userId: string, filters: { page: number; pageSize: number; startDate?: string; endDate?: string }): Promise<{ runs: ReconciliationRunSummary[]; total: number } | null>;
  findRun(businessId: string, runId: string, userId: string): Promise<ReconciliationRunDetail | null>;
}

interface RunRow {
  id: string; businessId: string; initiatedBy: string; status: ReconciliationRunStatus; idempotencyKey: string; rulesVersion: string;
  periodStart: string | null; periodEnd: string | null; transactionCount: number; invoiceCount: number; matchedCount: number; suggestedCount: number; unmatchedCount: number;
  startedAt: Date | string; completedAt: Date | string | null; settingsSnapshot?: Record<string, unknown> | null;
}
interface TransactionRow extends Omit<ReconciliationTransaction, "amountMinor" | "availableMinor" | "transactionAt"> { amountMinor: string; availableMinor: string; transactionAt: Date | string | null; reviewRequiredReason: string | null; }
interface InvoiceRow extends Omit<ReconciliationInvoice, "amountDueMinor" | "outstandingMinor"> { amountDueMinor: string; outstandingMinor: string; }
interface ProposalRow extends Omit<ReconciliationProposalRecord, "createdAt"> { createdAt: Date | string; }
interface ResultRow extends Omit<ReconciliationResultRecord, "createdAt" | "outstandingMinor"> { outstandingMinor: string | null; createdAt: Date | string; }

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}
function mapRun(row: RunRow): ReconciliationRunSummary {
  return { ...row, startedAt: iso(row.startedAt)!, completedAt: iso(row.completedAt) };
}
function mapProposal(row: ProposalRow): ReconciliationProposalRecord {
  return { ...row, createdAt: iso(row.createdAt)! };
}
function mapResult(row: ResultRow): ReconciliationResultRecord {
  return { ...row, createdAt: iso(row.createdAt)!, outstandingMinor: row.outstandingMinor === null ? null : String(row.outstandingMinor) };
}
function samePeriod(run: ReconciliationRunSummary, period?: ReconciliationInput["period"]): boolean {
  return run.periodStart === (period?.startDate ?? null) && run.periodEnd === (period?.endDate ?? null);
}
function transactionSnapshot(transaction: ReconciliationTransaction): Record<string, unknown> {
  return {
    transactionId: transaction.id, receiptCode: transaction.receiptCode, accountReference: transaction.accountReference,
    amountMinor: transaction.amountMinor.toString(), availableMinor: transaction.availableMinor.toString(), currency: transaction.currency,
    transactionType: transaction.transactionType, direction: transaction.direction, transactionAt: transaction.transactionAt,
    transactionDate: transaction.transactionDate, payerPhone: transaction.payerPhone, payerName: transaction.payerName,
  };
}
function invoiceSnapshot(invoice: ReconciliationInvoice, projectedOutstandingMinor: bigint): Record<string, unknown> {
  return {
    invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, paymentReference: invoice.paymentReference,
    amountDueMinor: invoice.amountDueMinor.toString(), initialOutstandingMinor: invoice.outstandingMinor.toString(),
    projectedOutstandingMinor: projectedOutstandingMinor.toString(), currency: invoice.currency, status: invoice.status,
    customerName: invoice.customerName, customerPhone: invoice.customerPhone, issueDate: invoice.issueDate, dueDate: invoice.dueDate,
  };
}

async function readRunDetail(sql: SqlExecutor, businessId: string, runId: string): Promise<ReconciliationRunDetail | null> {
  const [run] = await sql<RunRow[]>`
    SELECT id, business_id AS "businessId", initiated_by AS "initiatedBy", status, idempotency_key AS "idempotencyKey", rules_version AS "rulesVersion",
      period_start AS "periodStart", period_end AS "periodEnd", transaction_count AS "transactionCount", invoice_count AS "invoiceCount",
      matched_count AS "matchedCount", suggested_count AS "suggestedCount", unmatched_count AS "unmatchedCount", started_at AS "startedAt", completed_at AS "completedAt", settings_snapshot AS "settingsSnapshot"
    FROM reconciliation_runs WHERE business_id = ${businessId} AND id = ${runId} LIMIT 1
  `;
  if (!run) return null;
  const proposals = await sql<ProposalRow[]>`
    SELECT id, transaction_id AS "transactionId", invoice_id AS "invoiceId", proposed_amount_minor::text AS "proposedAmountMinor", match_rule AS "matchRule", confidence, status, explanation, created_at AS "createdAt"
    FROM match_proposals WHERE business_id = ${businessId} AND reconciliation_run_id = ${runId}
    ORDER BY created_at, transaction_id, invoice_id, id
  `;
  const results = await sql<ResultRow[]>`
    SELECT id, transaction_id AS "transactionId", invoice_id AS "invoiceId", outcome, reason_code AS "reasonCode", reason,
      proposed_match_count AS "proposedMatchCount", outstanding_minor::text AS "outstandingMinor", source_snapshot AS "sourceSnapshot", explanation, created_at AS "createdAt"
    FROM reconciliation_results WHERE business_id = ${businessId} AND reconciliation_run_id = ${runId}
    ORDER BY CASE WHEN transaction_id IS NOT NULL THEN 0 ELSE 1 END, transaction_id, invoice_id, id
  `;
  const mappedResults = results.map(mapResult);
  const transactionSnapshots = new Map<string, Record<string, unknown>>();
  const invoiceSnapshots = new Map<string, Record<string, unknown>>();
  for (const result of mappedResults) {
    if (result.transactionId) transactionSnapshots.set(result.transactionId, result.sourceSnapshot);
    if (result.invoiceId) invoiceSnapshots.set(result.invoiceId, result.sourceSnapshot);
  }
  const mappedProposals = proposals.map((row) => ({
    ...mapProposal(row),
    transaction: transactionSnapshots.get(row.transactionId) ?? null,
    invoice: invoiceSnapshots.get(row.invoiceId) ?? null,
  }));
  return { run: mapRun(run), proposals: mappedProposals, results: mappedResults };
}

export function createPostgresReconciliationRepository(database: DatabaseClient, webhookPublisher?: WebhookPublisher): ReconciliationRepository {
  const { sql } = database;

  async function canReadBusiness(businessId: string, userId: string): Promise<boolean> {
    const [row] = await sql<{ allowed: boolean }[]>`
      SELECT true AS allowed FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
    `;
    return Boolean(row);
  }

  async function canCreateBusiness(tx: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const [row] = await tx<{ allowed: boolean }[]>`
      SELECT true AS allowed FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')) LIMIT 1
    `;
    return Boolean(row);
  }

  return {
    async loadInput(input) {
      const [business] = await sql<{ timezone: string }[]>`
        SELECT b.timezone FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
        WHERE b.id = ${input.businessId} AND b.is_active = true
          AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')) LIMIT 1
      `;
      if (!business) return null;

      const [settingsRow] = await sql<Array<{
        aliasEvidenceEnabled: boolean; referenceNormalisationEnabled: boolean; historicalPayerEvidenceEnabled: boolean;
        groupedSettlementsEnabled: boolean; probabilisticAssignmentEnabled: boolean; minimumScoreBasisPoints: number;
      }>>`
        SELECT alias_evidence_enabled AS "aliasEvidenceEnabled", reference_normalisation_enabled AS "referenceNormalisationEnabled",
          historical_payer_evidence_enabled AS "historicalPayerEvidenceEnabled", grouped_settlements_enabled AS "groupedSettlementsEnabled",
          probabilistic_assignment_enabled AS "probabilisticAssignmentEnabled", minimum_score_basis_points AS "minimumScoreBasisPoints"
        FROM business_reconciliation_settings WHERE business_id = ${input.businessId} LIMIT 1
      `;
      const settings = settingsRow ? {
        aliasEvidenceEnabled: settingsRow.aliasEvidenceEnabled,
        referenceNormalisationEnabled: settingsRow.referenceNormalisationEnabled,
        historicalPayerEvidenceEnabled: settingsRow.historicalPayerEvidenceEnabled,
        groupedSettlementsEnabled: settingsRow.groupedSettlementsEnabled,
        probabilisticAssignmentEnabled: settingsRow.probabilisticAssignmentEnabled,
        minimumProbabilisticScore: settingsRow.minimumScoreBasisPoints / 10_000,
      } : undefined;

      const transactionRows = await sql<TransactionRow[]>`
        SELECT t.id, t.business_id AS "businessId", t.receipt_code AS "receiptCode", t.account_reference AS "accountReference",
          t.amount_minor::text AS "amountMinor", t.currency, t.transaction_type AS "transactionType", t.direction,
          t.transaction_at AS "transactionAt", to_char(t.transaction_at AT TIME ZONE ${business.timezone}, 'YYYY-MM-DD') AS "transactionDate",
          t.payer_phone AS "payerPhone", t.payer_name AS "payerName",
          CASE WHEN EXISTS (
            SELECT 1 FROM transactions reversal
            WHERE reversal.business_id = t.business_id
              AND reversal.payment_account_id = t.payment_account_id
              AND reversal.transaction_type IN ('REVERSAL', 'REFUND')
              AND reversal.direction = 'DEBIT'
              AND reversal.reversal_of_transaction_id IS NULL
              AND reversal.amount_minor <= t.amount_minor
              AND reversal.transaction_at >= t.transaction_at
              AND NULLIF(BTRIM(reversal.account_reference), '') IS NOT NULL
              AND LOWER(BTRIM(reversal.account_reference)) = LOWER(BTRIM(t.account_reference))
          ) THEN 'An unlinked M-Pesa reversal has the same payment account and reference as this payment. Link the reversal to the correct original payment before considering this payment for allocation.' ELSE NULL END AS "reviewRequiredReason",
          GREATEST(t.amount_minor - COALESCE(allocated.effective_minor, 0), 0)::text AS "availableMinor"
        FROM transactions t
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.reversed_minor, 0), 0)), 0)::bigint AS effective_minor
          FROM allocations a
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0)::bigint AS reversed_minor
            FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) reversed ON true
          WHERE a.business_id = t.business_id AND a.transaction_id = t.id
        ) allocated ON true
        WHERE t.business_id = ${input.businessId}
          AND t.transaction_type = 'PAYMENT' AND t.direction = 'CREDIT' AND t.reversal_of_transaction_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM transactions reversal WHERE reversal.business_id = t.business_id AND reversal.reversal_of_transaction_id = t.id)
          AND GREATEST(t.amount_minor - COALESCE(allocated.effective_minor, 0), 0) > 0
          AND (${input.period?.startDate ?? null}::date IS NULL OR t.transaction_at >= (${input.period?.startDate ?? null}::date::timestamp AT TIME ZONE ${business.timezone}))
          AND (${input.period?.endDate ?? null}::date IS NULL OR t.transaction_at < ((${input.period?.endDate ?? null}::date + 1)::timestamp AT TIME ZONE ${business.timezone}))
        ORDER BY t.transaction_at NULLS LAST, t.id
      `;

      const invoiceRows = await sql<InvoiceRow[]>`
        SELECT i.id, i.business_id AS "businessId", i.invoice_number AS "invoiceNumber", i.payment_reference AS "paymentReference",
          i.amount_due_minor::text AS "amountDueMinor", GREATEST(i.amount_due_minor - COALESCE(allocated.effective_minor, 0), 0)::text AS "outstandingMinor",
          i.currency, CASE WHEN i.amount_due_minor <= COALESCE(allocated.effective_minor, 0) THEN 'PAID' WHEN COALESCE(allocated.effective_minor, 0) > 0 THEN 'PARTIALLY_PAID' ELSE 'OPEN' END AS status,
          COALESCE(c.name, i.customer_name) AS "customerName", COALESCE(c.phone, i.customer_phone) AS "customerPhone",
          COALESCE(alias.aliases, ARRAY[]::text[]) AS "customerAliases",
          i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate"
        FROM invoices i
        LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
        LEFT JOIN LATERAL (
          SELECT array_agg(ca.alias ORDER BY lower(ca.alias), ca.alias) AS aliases
          FROM customer_aliases ca WHERE ca.business_id = i.business_id AND ca.customer_id = i.customer_id
        ) alias ON true
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.reversed_minor, 0), 0)), 0)::bigint AS effective_minor
          FROM allocations a
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0)::bigint AS reversed_minor
            FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) reversed ON true
          WHERE a.business_id = i.business_id AND a.invoice_id = i.id
        ) allocated ON true
        WHERE i.business_id = ${input.businessId} AND i.status NOT IN ('VOID','DRAFT')
        ORDER BY i.issue_date, i.invoice_number, i.id
      `;

      const historicalPayerEvidence = await sql<Array<{ payerPhone: string; customerPhone: string; businessId: string; successfulPayments: number }>>`
        SELECT t.payer_phone AS "payerPhone", COALESCE(c.phone, i.customer_phone) AS "customerPhone",
          a.business_id AS "businessId", COUNT(DISTINCT t.id)::int AS "successfulPayments"
        FROM allocations a
        INNER JOIN transactions t ON t.business_id = a.business_id AND t.id = a.transaction_id
        INNER JOIN invoices i ON i.business_id = a.business_id AND i.id = a.invoice_id
        LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(ar.amount_minor), 0)::bigint AS reversed_minor
          FROM allocation_reversals ar WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
        ) reversed ON true
        WHERE a.business_id = ${input.businessId}
          AND NULLIF(BTRIM(t.payer_phone), '') IS NOT NULL
          AND NULLIF(BTRIM(COALESCE(c.phone, i.customer_phone)), '') IS NOT NULL
          AND a.amount_minor > COALESCE(reversed.reversed_minor, 0)
        GROUP BY t.payer_phone, COALESCE(c.phone, i.customer_phone), a.business_id
      `;

      return {
        historicalPayerEvidence,
        settings,
        transactions: transactionRows.map((row) => ({
          ...row, amountMinor: BigInt(row.amountMinor), availableMinor: BigInt(row.availableMinor),
          transactionAt: iso(row.transactionAt),
          reviewRequiredReason: row.reviewRequiredReason,
        })),
        invoices: invoiceRows.map((row) => ({ ...row, amountDueMinor: BigInt(row.amountDueMinor), outstandingMinor: BigInt(row.outstandingMinor) })),
      };
    },

    async findRunByIdempotencyKey(input) {
      if (!(await canCreateBusiness(sql, input.businessId, input.userId))) return null;
      const [row] = await sql<RunRow[]>`
        SELECT id, business_id AS "businessId", initiated_by AS "initiatedBy", status, idempotency_key AS "idempotencyKey", rules_version AS "rulesVersion",
          period_start AS "periodStart", period_end AS "periodEnd", transaction_count AS "transactionCount", invoice_count AS "invoiceCount",
          matched_count AS "matchedCount", suggested_count AS "suggestedCount", unmatched_count AS "unmatchedCount", started_at AS "startedAt", completed_at AS "completedAt"
        FROM reconciliation_runs WHERE business_id = ${input.businessId} AND idempotency_key = ${input.idempotencyKey} LIMIT 1
      `;
      if (!row) return null;
      const summary = mapRun(row);
      if (!samePeriod(summary, input.period)) throw new ConflictError("This idempotency key was already used for a different reconciliation period.");
      return readRunDetail(sql, input.businessId, row.id);
    },

    async createRunWithResults(input) {
      return sql.begin(async (tx) => {
        if (!(await canCreateBusiness(tx, input.businessId, input.userId))) return null;
        const startedAt = new Date().toISOString();
        const [run] = await tx<RunRow[]>`
          INSERT INTO reconciliation_runs (
            business_id, initiated_by, status, idempotency_key, rules_version, settings_snapshot, period_start, period_end,
            transaction_count, invoice_count, matched_count, suggested_count, unmatched_count, started_at, completed_at
          ) VALUES (
            ${input.businessId}, ${input.userId}, 'COMPLETED', ${input.idempotencyKey}, 'v2',
            ${JSON.stringify(input.result.settings)}::jsonb,
            ${input.period?.startDate ?? null}, ${input.period?.endDate ?? null},
            ${input.result.summary.transactionCount}, ${input.result.summary.invoiceCount}, ${input.result.summary.matchedCount},
            ${input.result.summary.suggestedCount}, ${input.result.summary.unmatchedCount}, ${startedAt}, ${startedAt}
          ) ON CONFLICT (business_id, idempotency_key) DO NOTHING
          RETURNING id, business_id AS "businessId", initiated_by AS "initiatedBy", status, idempotency_key AS "idempotencyKey", rules_version AS "rulesVersion",
            period_start AS "periodStart", period_end AS "periodEnd", transaction_count AS "transactionCount", invoice_count AS "invoiceCount",
            matched_count AS "matchedCount", suggested_count AS "suggestedCount", unmatched_count AS "unmatchedCount", started_at AS "startedAt", completed_at AS "completedAt"
        `;
        if (!run) {
          const [existing] = await tx<RunRow[]>`
            SELECT id, business_id AS "businessId", initiated_by AS "initiatedBy", status, idempotency_key AS "idempotencyKey", rules_version AS "rulesVersion",
              period_start AS "periodStart", period_end AS "periodEnd", transaction_count AS "transactionCount", invoice_count AS "invoiceCount",
              matched_count AS "matchedCount", suggested_count AS "suggestedCount", unmatched_count AS "unmatchedCount", started_at AS "startedAt", completed_at AS "completedAt"
            FROM reconciliation_runs WHERE business_id = ${input.businessId} AND idempotency_key = ${input.idempotencyKey} LIMIT 1
          `;
          if (!existing) throw new Error("Idempotency conflict occurred but the original reconciliation run could not be loaded.");
          const summary = mapRun(existing);
          if (!samePeriod(summary, input.period)) throw new ConflictError("This idempotency key was already used for a different reconciliation period.");
          return readRunDetail(tx, input.businessId, existing.id);
        }

        if (input.result.proposals.length > 0) {
          const proposalRows = input.result.proposals.map((proposal: DomainMatchProposal) => ({
            transaction_id: proposal.transactionId, invoice_id: proposal.invoiceId, proposed_amount_minor: proposal.proposedAmountMinor.toString(),
            match_rule: proposal.rule, confidence: proposal.confidence, status: proposal.status, explanation: proposal.explanation,
          }));
          await tx`
            INSERT INTO match_proposals (business_id, reconciliation_run_id, transaction_id, invoice_id, proposed_amount_minor, match_rule, confidence, explanation, status)
            SELECT ${input.businessId}, ${run.id}, proposal.transaction_id, proposal.invoice_id, proposal.proposed_amount_minor::bigint,
              proposal.match_rule, proposal.confidence, proposal.explanation, proposal.status
            FROM jsonb_to_recordset(${JSON.stringify(proposalRows)}::jsonb) AS proposal(
              transaction_id uuid, invoice_id uuid, proposed_amount_minor text, match_rule text, confidence text, status text, explanation jsonb
            )
          `;
        }

        const transactionById = new Map(input.dataset.transactions.map((transaction) => [transaction.id, transaction]));
        const invoiceById = new Map(input.dataset.invoices.map((invoice) => [invoice.id, invoice]));
        const proposalsByTransaction = new Map<string, DomainMatchProposal[]>();
        for (const proposal of input.result.proposals) {
          const group = proposalsByTransaction.get(proposal.transactionId) ?? [];
          group.push(proposal);
          proposalsByTransaction.set(proposal.transactionId, group);
        }
        const resultRows: Array<Record<string, unknown>> = input.result.transactionOutcomes.map((item) => {
          const transaction = transactionById.get(item.transactionId);
          if (!transaction) throw new Error(`Reconciliation outcome references unknown transaction ${item.transactionId}.`);
          const relatedProposals = (proposalsByTransaction.get(item.transactionId) ?? []).map((proposal) => ({
            invoiceId: proposal.invoiceId, proposedAmountMinor: proposal.proposedAmountMinor.toString(), rule: proposal.rule,
            confidence: proposal.confidence, status: proposal.status, explanation: proposal.explanation,
          }));
          return {
            transactionId: item.transactionId, invoiceId: null, outcome: item.outcome, reasonCode: item.reasonCode, reason: item.reason,
            proposedMatchCount: item.proposedMatchCount, outstandingMinor: null, sourceSnapshot: transactionSnapshot(transaction),
            explanation: { proposals: relatedProposals },
          };
        });
        for (const unpaid of input.result.unpaidInvoices) {
          const invoice = invoiceById.get(unpaid.invoiceId);
          if (!invoice) throw new Error(`Unpaid-invoice result references unknown invoice ${unpaid.invoiceId}.`);
          const hasConfirmedAllocation = invoice.amountDueMinor > unpaid.outstandingMinor;
          const outstandingLabel = formatMoneyMinorUnits(unpaid.outstandingMinor);
          resultRows.push({
            transactionId: null, invoiceId: unpaid.invoiceId, outcome: "UNPAID_INVOICE", reasonCode: "OUTSTANDING_BALANCE",
            reason: hasConfirmedAllocation
              ? `The invoice remains partially paid, with ${outstandingLabel} outstanding after confirmed allocations.`
              : `The invoice has no confirmed allocations and retains an outstanding balance of ${outstandingLabel}.`,
            proposedMatchCount: 0, outstandingMinor: unpaid.outstandingMinor.toString(),
            sourceSnapshot: invoiceSnapshot(invoice, unpaid.outstandingMinor),
            explanation: { initialOutstandingMinor: invoice.outstandingMinor.toString(), projectedOutstandingMinor: unpaid.outstandingMinor.toString() },
          });
        }
        if (resultRows.length > 0) {
          const databaseResultRows = resultRows.map((row) => ({
            transaction_id: row.transactionId, invoice_id: row.invoiceId, outcome: row.outcome, reason_code: row.reasonCode,
            reason: row.reason, proposed_match_count: row.proposedMatchCount, outstanding_minor: row.outstandingMinor,
            source_snapshot: row.sourceSnapshot, explanation: row.explanation,
          }));
          await tx`
            INSERT INTO reconciliation_results (
              business_id, reconciliation_run_id, transaction_id, invoice_id, outcome, reason_code, reason,
              proposed_match_count, outstanding_minor, source_snapshot, explanation
            )
            SELECT ${input.businessId}, ${run.id}, item.transaction_id, item.invoice_id, item.outcome, item.reason_code, item.reason,
              item.proposed_match_count, item.outstanding_minor::bigint, item.source_snapshot, item.explanation
            FROM jsonb_to_recordset(${JSON.stringify(databaseResultRows)}::jsonb) AS item(
              transaction_id uuid, invoice_id uuid, outcome text, reason_code text, reason text, proposed_match_count integer,
              outstanding_minor text, source_snapshot jsonb, explanation jsonb
            )
          `;
        }
        for (const item of resultRows) {
          if (item.transactionId) {
            const exceptionType = item.reasonCode === "REVERSAL_REVIEW_REQUIRED" ? "REVERSAL_REVIEW"
              : item.reasonCode === "OVERPAYMENT_REVIEW" ? "OVERPAYMENT"
              : item.outcome === "UNMATCHED" ? "UNMATCHED_PAYMENT"
              : item.outcome === "AMBIGUOUS" ? "AMBIGUOUS_MATCH"
              : item.outcome === "INSUFFICIENT_DATA" ? "DATA_ISSUE" : null;
            if (exceptionType) {
              await tx.unsafe(
                "INSERT INTO exceptions (business_id,reconciliation_run_id,transaction_id,exception_type,status,priority,description) VALUES ($1,$2,$3,$4,'OPEN',$5,$6) ON CONFLICT (business_id,transaction_id,exception_type) WHERE transaction_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET reconciliation_run_id=EXCLUDED.reconciliation_run_id,priority=EXCLUDED.priority,description=EXCLUDED.description",
                [input.businessId,run.id,item.transactionId,exceptionType,exceptionType === "AMBIGUOUS_MATCH" || exceptionType === "OVERPAYMENT" ? "HIGH" : "MEDIUM",String(item.reason)]
              );
            }
          } else if (item.invoiceId && item.outcome === "UNPAID_INVOICE") {
            const invoice = invoiceById.get(String(item.invoiceId));
            if (!invoice) throw new Error(`Unpaid-invoice exception references unknown invoice ${String(item.invoiceId)}.`);
            const hasConfirmedAllocation = invoice.amountDueMinor > BigInt(String(item.outstandingMinor));
            const exceptionType = hasConfirmedAllocation ? "PARTIAL_PAYMENT" : "UNPAID_INVOICE";
            const obsoleteType = hasConfirmedAllocation ? "UNPAID_INVOICE" : "PARTIAL_PAYMENT";
            const resolutionNote = hasConfirmedAllocation
              ? "Invoice has confirmed allocations and is now tracked as partially paid."
              : "Invoice has no effective allocations and is now tracked as unpaid.";
            const obsoleteExceptions = await tx.unsafe<{ id: string }[]>(
              "UPDATE exceptions SET status='RESOLVED',resolution_note=$4,resolved_by=$3,resolved_at=now() WHERE business_id=$1 AND invoice_id=$2 AND exception_type=$5 AND status IN ('OPEN','IN_REVIEW') RETURNING id",
              [input.businessId,item.invoiceId,input.userId,resolutionNote,obsoleteType]
            );
            for (const obsoleteException of obsoleteExceptions) {
              await tx.unsafe(
                "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'EXCEPTION_AUTO_RESOLVED','EXCEPTION',$3,$4::jsonb)",
                [input.businessId,input.userId,obsoleteException.id,JSON.stringify({reason:resolutionNote,invoiceId:item.invoiceId,exceptionType:obsoleteType})]
              );
            }
            const priority = hasConfirmedAllocation ? "MEDIUM" : "LOW";
            const description = hasConfirmedAllocation
              ? `The invoice remains partially paid. Outstanding balance: ${formatMoneyMinorUnits(String(item.outstandingMinor))}.`
              : `The invoice has no confirmed allocations. Outstanding balance: ${formatMoneyMinorUnits(String(item.outstandingMinor))}.`;
            await tx.unsafe(
              "INSERT INTO exceptions (business_id,reconciliation_run_id,invoice_id,exception_type,status,priority,description) VALUES ($1,$2,$3,$4,'OPEN',$5,$6) ON CONFLICT (business_id,invoice_id,exception_type) WHERE invoice_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET reconciliation_run_id=EXCLUDED.reconciliation_run_id,priority=EXCLUDED.priority,description=EXCLUDED.description",
              [input.businessId,run.id,item.invoiceId,exceptionType,priority,description]
            );
          }
        }

        const anomalyGroups = new Map<string, { transactionId: string; exceptionType: string; severity: string; descriptions: string[] }>();
        const severityRank: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };
        for (const anomaly of input.result.anomalies) {
          const exceptionType = anomaly.code === "POSSIBLE_DUPLICATE" ? "POSSIBLE_DUPLICATE" : "DATA_ISSUE";
          const key = `${anomaly.transactionId}:${exceptionType}`;
          const group = anomalyGroups.get(key) ?? { transactionId: anomaly.transactionId, exceptionType, severity: "LOW", descriptions: [] };
          if ((severityRank[anomaly.severity] ?? 0) > (severityRank[group.severity] ?? 0)) group.severity = anomaly.severity;
          group.descriptions.push(anomaly.explanation);
          anomalyGroups.set(key, group);
        }
        for (const anomaly of anomalyGroups.values()) {
          await tx.unsafe(
            "INSERT INTO exceptions (business_id,reconciliation_run_id,transaction_id,exception_type,status,priority,description) VALUES ($1,$2,$3,$4,'OPEN',$5,$6) ON CONFLICT (business_id,transaction_id,exception_type) WHERE transaction_id IS NOT NULL AND status IN ('OPEN','IN_REVIEW') DO UPDATE SET reconciliation_run_id=EXCLUDED.reconciliation_run_id,priority=EXCLUDED.priority,description=EXCLUDED.description",
            [input.businessId,run.id,anomaly.transactionId,anomaly.exceptionType,anomaly.severity,anomaly.descriptions.join(" ")]
          );
        }

        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_RUN_COMPLETED', 'RECONCILIATION_RUN', ${run.id},
            ${JSON.stringify({ rulesVersion: "v2", transactionCount: input.result.summary.transactionCount, invoiceCount: input.result.summary.invoiceCount, matchedCount: input.result.summary.matchedCount, suggestedCount: input.result.summary.suggestedCount, unmatchedCount: input.result.summary.unmatchedCount })}::jsonb)
        `;
        await webhookPublisher?.publish({
          businessId: input.businessId,
          eventType: "reconciliation.completed",
          dedupeKey: ["reconciliation.completed", run.id].join(":"),
          payload: {
            reconciliationRunId: run.id,
            matchedCount: input.result.summary.matchedCount,
            unmatchedCount: input.result.summary.unmatchedCount,
          },
        }, tx);
        if (input.result.summary.unmatchedCount > 0) {
          await webhookPublisher?.publish({
            businessId: input.businessId,
            eventType: "exception.created",
            dedupeKey: ["exception.created", "reconciliation", run.id].join(":"),
            payload: {
              reconciliationRunId: run.id,
              unmatchedCount: input.result.summary.unmatchedCount,
            },
          }, tx);
        }
        return readRunDetail(tx, input.businessId, run.id);
      });
    },

    async listRuns(businessId, userId, filters) {
      if (!(await canReadBusiness(businessId, userId))) return null;
      const conditions = sql`rr.business_id = ${businessId}
        AND (${filters.startDate ?? null}::date IS NULL OR (rr.started_at AT TIME ZONE b.timezone)::date >= ${filters.startDate ?? null}::date)
        AND (${filters.endDate ?? null}::date IS NULL OR (rr.started_at AT TIME ZONE b.timezone)::date <= ${filters.endDate ?? null}::date)`;
      const [count] = await sql<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM reconciliation_runs rr INNER JOIN businesses b ON b.id = rr.business_id WHERE ${conditions}`;
      const rows = await sql<RunRow[]>`
        SELECT rr.id, rr.business_id AS "businessId", rr.initiated_by AS "initiatedBy", rr.status, rr.idempotency_key AS "idempotencyKey", rr.rules_version AS "rulesVersion",
          rr.period_start AS "periodStart", rr.period_end AS "periodEnd", rr.transaction_count AS "transactionCount", rr.invoice_count AS "invoiceCount",
          rr.matched_count AS "matchedCount", rr.suggested_count AS "suggestedCount", rr.unmatched_count AS "unmatchedCount", rr.started_at AS "startedAt", rr.completed_at AS "completedAt"
        FROM reconciliation_runs rr INNER JOIN businesses b ON b.id = rr.business_id WHERE ${conditions} ORDER BY rr.started_at DESC, rr.id DESC
        LIMIT ${filters.pageSize} OFFSET ${(filters.page - 1) * filters.pageSize}
      `;
      return { runs: rows.map(mapRun), total: count?.total ?? 0 };
    },

    async findRun(businessId, runId, userId) {
      if (!(await canReadBusiness(businessId, userId))) return null;
      return readRunDetail(sql, businessId, runId);
    },
  };
}
