import type { DatabaseClient } from "@ujumu/database";

export interface PracticeDateFilters { from?: string; to?: string; }
export interface PracticeActivityFilters extends PracticeDateFilters {
  businessId?: string;
  actorUserId?: string;
  action?: string;
  limit: number;
  cursor?: string;
}
export interface ClientActivitySummary {
  businessId: string; businessName: string; lastActivityAt: string | null;
  openExceptions: number; lastReconciliationAt: string | null; lastImportAt: string | null;
}
export interface ClientActivityEvent {
  id: string; businessId: string; businessName: string; action: string; entityType: string;
  entityId: string | null; actorUserId: string | null; actorName: string; createdAt: string; requestId: string | null;
}
export interface ClientActivityActorOption { userId: string; name: string; }
export interface ClientActivityResult { clients: ClientActivitySummary[]; events: ClientActivityEvent[]; actors: ClientActivityActorOption[]; nextCursor: string | null; hasMore: boolean; }
export interface PracticeAnalyticsRow {
  businessId: string; businessName: string; currency: string;
  paymentVolumeMinor: string; allocatedMinor: string; unallocatedMinor: string;
  outstandingInvoicesMinor: string; openExceptions: number; reconciliationRuns: number;
  lastReconciliationAt: string | null;
}
export interface PracticeAnalyticsTotals {
  paymentVolumeMinor: string; allocatedMinor: string; unallocatedMinor: string;
  outstandingInvoicesMinor: string; openExceptions: number; reconciliationRuns: number;
}
export interface PracticeAnalyticsResult {
  workspaceId: string; workspaceName: string; from: string | null; to: string | null;
  businesses: PracticeAnalyticsRow[];
  totals: PracticeAnalyticsTotals;
  exceptionBreakdown: Array<{ type: string; count: number }>;
}
export interface PracticeReportsRepository {
  activity(workspaceId: string, userId: string, filters: PracticeActivityFilters): Promise<ClientActivityResult | null>;
  analytics(workspaceId: string, userId: string, filters: PracticeDateFilters): Promise<PracticeAnalyticsResult | null>;
}
export interface PracticeReportsService extends PracticeReportsRepository {}
export function createPracticeReportsService(repository: PracticeReportsRepository): PracticeReportsService {
  return { activity: (...args) => repository.activity(...args), analytics: (...args) => repository.analytics(...args) };
}

interface ActivityRow {
  id: string; businessId: string; businessName: string; action: string; entityType: string;
  entityId: string | null; actorUserId: string | null; actorName: string; createdAt: Date | string;
  cursorCreatedAt: string; requestId: string | null;
}
interface ClientRow {
  businessId: string; businessName: string; lastActivityAt: Date | string | null;
  openExceptions: number; lastReconciliationAt: Date | string | null; lastImportAt: Date | string | null;
}
interface AnalyticsRow {
  businessId: string; businessName: string; currency: string; paymentVolumeMinor: string; allocatedMinor: string;
  unallocatedMinor: string; outstandingInvoicesMinor: string; openExceptions: number; reconciliationRuns: number;
  lastReconciliationAt: Date | string | null;
}
function iso(value: Date | string | null): string | null {
  return value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();
}
function sumMinor(values: string[]): string {
  return values.reduce((total, value) => total + BigInt(value), 0n).toString();
}

export function createPostgresPracticeReportsRepository(database: DatabaseClient): PracticeReportsRepository {
  const { sql } = database;

  return {
    async activity(workspaceId, userId, filters) {
      const [member] = await sql<Array<{ workspaceName: string }>>`
        SELECT w.name AS "workspaceName" FROM workspaces w
        INNER JOIN workspace_memberships wm ON wm.workspace_id = w.id
        WHERE w.id = ${workspaceId} AND wm.user_id = ${userId} LIMIT 1
      `;
      if (!member) return null;
      if (filters.businessId) {
        const [allowed] = await sql<Array<{ id: string }>>`
          SELECT b.id FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.id = ${filters.businessId} AND b.is_active = true
            AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
        `;
        if (!allowed) return null;
      }
      const eventRows = await sql<ActivityRow[]>`
        WITH accessible AS (
          SELECT b.id, b.name, b.timezone FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
        )
        SELECT ae.id, ae.business_id AS "businessId", ac.name AS "businessName", ae.action,
          ae.entity_type AS "entityType", ae.entity_id AS "entityId", ae.actor_user_id AS "actorUserId", COALESCE(u.full_name, 'System') AS "actorName",
          ae.created_at AS "createdAt",
          to_char(ae.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorCreatedAt",
          ae.request_id AS "requestId"
        FROM audit_events ae
        INNER JOIN accessible ac ON ac.id = ae.business_id
        LEFT JOIN users u ON u.id = ae.actor_user_id
        WHERE (${filters.businessId ?? null}::uuid IS NULL OR ac.id = ${filters.businessId ?? null}::uuid)
          AND (${filters.actorUserId ?? null}::uuid IS NULL OR ae.actor_user_id = ${filters.actorUserId ?? null}::uuid)
          AND (${filters.action ?? null}::text IS NULL OR ae.action = ${filters.action ?? null}::text)
          AND (${filters.from ?? null}::date IS NULL OR ae.created_at >= (${filters.from ?? null}::date::timestamp AT TIME ZONE ac.timezone))
          AND (${filters.to ?? null}::date IS NULL OR ae.created_at < ((${filters.to ?? null}::date + 1)::timestamp AT TIME ZONE ac.timezone))
          AND (${filters.cursor ?? null}::text IS NULL OR (ae.created_at, ae.id) < (
            split_part(${filters.cursor ?? null}::text, '|', 1)::timestamptz,
            split_part(${filters.cursor ?? null}::text, '|', 2)::uuid
          ))
        ORDER BY ae.created_at DESC, ae.id DESC
        LIMIT ${filters.limit + 1}
      `;
      const clientRows = await sql<ClientRow[]>`
        WITH accessible AS (
          SELECT b.id, b.name FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
        )
        SELECT ac.id AS "businessId", ac.name AS "businessName",
          (SELECT MAX(ae.created_at) FROM audit_events ae WHERE ae.business_id = ac.id) AS "lastActivityAt",
          (SELECT COUNT(*)::int FROM exceptions e WHERE e.business_id = ac.id AND e.status IN ('OPEN','IN_REVIEW')) AS "openExceptions",
          (SELECT MAX(rr.started_at) FROM reconciliation_runs rr WHERE rr.business_id = ac.id) AS "lastReconciliationAt",
          (SELECT MAX(ib.created_at) FROM import_batches ib WHERE ib.business_id = ac.id) AS "lastImportAt"
        FROM accessible ac
        ORDER BY ac.name, ac.id
      `;
      const actorRows = await sql<Array<{ userId: string; name: string }>>`
        WITH accessible AS (
          SELECT b.id, b.timezone FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
        )
        SELECT DISTINCT ae.actor_user_id AS "userId", COALESCE(u.full_name, 'Former user') AS name
        FROM audit_events ae
        INNER JOIN accessible ac ON ac.id = ae.business_id
        INNER JOIN users u ON u.id = ae.actor_user_id
        WHERE ae.actor_user_id IS NOT NULL
          AND (${filters.businessId ?? null}::uuid IS NULL OR ac.id = ${filters.businessId ?? null}::uuid)
          AND (${filters.from ?? null}::date IS NULL OR ae.created_at >= (${filters.from ?? null}::date::timestamp AT TIME ZONE ac.timezone))
          AND (${filters.to ?? null}::date IS NULL OR ae.created_at < ((${filters.to ?? null}::date + 1)::timestamp AT TIME ZONE ac.timezone))
        ORDER BY name, ae.actor_user_id
        LIMIT 200
      `;
      const hasMore = eventRows.length > filters.limit;
      const pageRows = hasMore ? eventRows.slice(0, filters.limit) : eventRows;
      const lastEvent = pageRows.at(-1);
      return {
        clients: clientRows.map((row) => ({
          businessId: row.businessId, businessName: row.businessName,
          lastActivityAt: iso(row.lastActivityAt), openExceptions: row.openExceptions,
          lastReconciliationAt: iso(row.lastReconciliationAt), lastImportAt: iso(row.lastImportAt),
        })),
        events: pageRows.map((row) => ({
          id: row.id, businessId: row.businessId, businessName: row.businessName, action: row.action,
          entityType: row.entityType, entityId: row.entityId, actorUserId: row.actorUserId, actorName: row.actorName,
          createdAt: iso(row.createdAt)!, requestId: row.requestId,
        })),
        actors: actorRows,
        hasMore,
        nextCursor: hasMore && lastEvent ? `${lastEvent.cursorCreatedAt}|${lastEvent.id}` : null,
      };
    },

    async analytics(workspaceId, userId, filters) {
      const [workspace] = await sql<Array<{ name: string }>>`
        SELECT w.name FROM workspaces w
        INNER JOIN workspace_memberships wm ON wm.workspace_id = w.id
        WHERE w.id = ${workspaceId} AND wm.user_id = ${userId} LIMIT 1
      `;
      if (!workspace) return null;
      const rows = await sql<AnalyticsRow[]>`
        WITH accessible AS (
          SELECT b.id, b.name, b.currency, b.timezone FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
        ), allocation_totals AS (
          SELECT a.business_id, a.transaction_id, SUM(GREATEST(a.amount_minor - COALESCE(r.reversed_minor, 0), 0)) AS allocated_minor
          FROM allocations a
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0) AS reversed_minor FROM allocation_reversals ar
            WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) r ON true
          WHERE a.business_id IN (SELECT id FROM accessible)
          GROUP BY a.business_id, a.transaction_id
        ), reversal_totals AS (
          SELECT business_id, reversal_of_transaction_id AS transaction_id, SUM(amount_minor) AS reversed_minor
          FROM transactions WHERE business_id IN (SELECT id FROM accessible) AND reversal_of_transaction_id IS NOT NULL
          GROUP BY business_id, reversal_of_transaction_id
        ), payment_activity AS (
          SELECT t.business_id, SUM(t.amount_minor) AS payment_volume_minor,
            SUM(COALESCE(at.allocated_minor, 0)) AS allocated_minor,
            SUM(GREATEST(t.amount_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rt.reversed_minor, 0), 0)) AS unallocated_minor
          FROM transactions t
          INNER JOIN accessible ac ON ac.id = t.business_id
          LEFT JOIN allocation_totals at ON at.business_id = t.business_id AND at.transaction_id = t.id
          LEFT JOIN reversal_totals rt ON rt.business_id = t.business_id AND rt.transaction_id = t.id
          WHERE t.transaction_type = 'PAYMENT' AND t.direction = 'CREDIT'
            AND (${filters.from ?? null}::date IS NULL OR COALESCE(t.transaction_at, t.created_at) >= (${filters.from ?? null}::date::timestamp AT TIME ZONE ac.timezone))
            AND (${filters.to ?? null}::date IS NULL OR COALESCE(t.transaction_at, t.created_at) < ((${filters.to ?? null}::date + 1)::timestamp AT TIME ZONE ac.timezone))
          GROUP BY t.business_id
        ), invoice_totals AS (
          SELECT i.business_id, SUM(GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)) AS outstanding_minor
          FROM invoices i
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(r.reversed_minor, 0), 0)), 0) AS paid_minor
            FROM allocations a
            LEFT JOIN LATERAL (
              SELECT COALESCE(SUM(ar.amount_minor), 0) AS reversed_minor FROM allocation_reversals ar
              WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
            ) r ON true
            WHERE a.business_id = i.business_id AND a.invoice_id = i.id
          ) balance ON true
          WHERE i.business_id IN (SELECT id FROM accessible) AND i.status NOT IN ('VOID','DRAFT')
            AND (${filters.from ?? null}::date IS NULL OR i.issue_date >= ${filters.from ?? null}::date)
            AND (${filters.to ?? null}::date IS NULL OR i.issue_date <= ${filters.to ?? null}::date)
          GROUP BY i.business_id
        ), exception_totals AS (
          SELECT e.business_id, COUNT(*)::int AS open_exceptions
          FROM exceptions e INNER JOIN accessible ac ON ac.id = e.business_id
          WHERE e.status IN ('OPEN','IN_REVIEW')
            AND (${filters.from ?? null}::date IS NULL OR e.created_at >= (${filters.from ?? null}::date::timestamp AT TIME ZONE ac.timezone))
            AND (${filters.to ?? null}::date IS NULL OR e.created_at < ((${filters.to ?? null}::date + 1)::timestamp AT TIME ZONE ac.timezone))
          GROUP BY e.business_id
        ), run_totals AS (
          SELECT rr.business_id, COUNT(*)::int AS runs, MAX(rr.started_at) AS last_run
          FROM reconciliation_runs rr WHERE rr.business_id IN (SELECT id FROM accessible) GROUP BY rr.business_id
        )
        SELECT ac.id AS "businessId", ac.name AS "businessName", ac.currency,
          COALESCE(pa.payment_volume_minor, 0)::text AS "paymentVolumeMinor",
          COALESCE(pa.allocated_minor, 0)::text AS "allocatedMinor",
          COALESCE(pa.unallocated_minor, 0)::text AS "unallocatedMinor",
          COALESCE(it.outstanding_minor, 0)::text AS "outstandingInvoicesMinor",
          COALESCE(et.open_exceptions, 0) AS "openExceptions",
          COALESCE(rt.runs, 0) AS "reconciliationRuns",
          rt.last_run AS "lastReconciliationAt"
        FROM accessible ac
        LEFT JOIN payment_activity pa ON pa.business_id = ac.id
        LEFT JOIN invoice_totals it ON it.business_id = ac.id
        LEFT JOIN exception_totals et ON et.business_id = ac.id
        LEFT JOIN run_totals rt ON rt.business_id = ac.id
        ORDER BY ac.name, ac.id
      `;
      const breakdown = await sql<Array<{ type: string; count: number }>>`
        WITH accessible AS (
          SELECT b.id, b.timezone FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
          WHERE b.workspace_id = ${workspaceId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
        )
        SELECT e.exception_type AS type, COUNT(*)::int AS count
        FROM exceptions e INNER JOIN accessible ac ON ac.id = e.business_id
        WHERE e.status IN ('OPEN','IN_REVIEW')
          AND (${filters.from ?? null}::date IS NULL OR e.created_at >= (${filters.from ?? null}::date::timestamp AT TIME ZONE ac.timezone))
          AND (${filters.to ?? null}::date IS NULL OR e.created_at < ((${filters.to ?? null}::date + 1)::timestamp AT TIME ZONE ac.timezone))
        GROUP BY e.exception_type ORDER BY COUNT(*) DESC, e.exception_type
      `;
      const businesses = rows.map((row) => ({
        businessId: row.businessId, businessName: row.businessName, currency: row.currency,
        paymentVolumeMinor: row.paymentVolumeMinor, allocatedMinor: row.allocatedMinor,
        unallocatedMinor: row.unallocatedMinor, outstandingInvoicesMinor: row.outstandingInvoicesMinor,
        openExceptions: row.openExceptions, reconciliationRuns: row.reconciliationRuns,
        lastReconciliationAt: iso(row.lastReconciliationAt),
      }));
      return {
        workspaceId, workspaceName: workspace.name, from: filters.from ?? null, to: filters.to ?? null,
        businesses,
        totals: {
          paymentVolumeMinor: sumMinor(businesses.map((row) => row.paymentVolumeMinor)),
          allocatedMinor: sumMinor(businesses.map((row) => row.allocatedMinor)),
          unallocatedMinor: sumMinor(businesses.map((row) => row.unallocatedMinor)),
          outstandingInvoicesMinor: sumMinor(businesses.map((row) => row.outstandingInvoicesMinor)),
          openExceptions: businesses.reduce((total, row) => total + row.openExceptions, 0),
          reconciliationRuns: businesses.reduce((total, row) => total + row.reconciliationRuns, 0),
        },
        exceptionBreakdown: breakdown,
      };
    },
  };
}

function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const protectedValue = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${protectedValue.replaceAll('"', '""')}"`;
}

export function practiceAnalyticsCsv(result: PracticeAnalyticsResult): string {
  const header = ["Client", "Currency", "Payment volume (minor)", "Allocated (minor)", "Unallocated (minor)", "Outstanding invoices (minor)", "Open exceptions", "Reconciliation runs", "Last reconciliation"];
  const rows = result.businesses.map((row) => [row.businessName, row.currency, row.paymentVolumeMinor, row.allocatedMinor, row.unallocatedMinor, row.outstandingInvoicesMinor, row.openExceptions, row.reconciliationRuns, row.lastReconciliationAt ?? ""]);
  const totals = ["TOTAL", "", result.totals.paymentVolumeMinor, result.totals.allocatedMinor, result.totals.unallocatedMinor, result.totals.outstandingInvoicesMinor, result.totals.openExceptions, result.totals.reconciliationRuns, ""];
  return `\uFEFF${[header, ...rows, totals].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
