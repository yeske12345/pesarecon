import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { type ReconciliationScheduleCadence, type ReconciliationScheduleRunStatus, type ReconciliationScheduleRunTrigger } from "@ujumu/shared";
import { assertValidScheduleTiming, computeNextRunAt, type ScheduleTiming } from "./reconciliation.schedule-domain.js";

export interface ReconciliationScheduleView {
  id: string; businessId: string; name: string; cadence: ReconciliationScheduleCadence;
  timeOfDay: string; dayOfWeek: number | null; dayOfMonth: number | null; isActive: boolean;
  nextRunAt: string; lastRunAt: string | null; createdAt: string; updatedAt: string;
  timezone: string; lastRunStatus: ReconciliationScheduleRunStatus | null;
}
export interface ReconciliationScheduleRunView {
  id: string; scheduleId: string; businessId: string; scheduledFor: string;
  trigger: ReconciliationScheduleRunTrigger; status: ReconciliationScheduleRunStatus;
  reconciliationRunId: string | null; startedAt: string; completedAt: string | null;
  errorMessage: string | null; createdAt: string;
}
export interface CreateReconciliationScheduleInput extends ScheduleTiming {
  businessId: string; userId: string; name: string; isActive?: boolean;
}
export interface UpdateReconciliationScheduleInput {
  businessId: string; scheduleId: string; userId: string;
  changes: Partial<ScheduleTiming & { name: string; isActive: boolean }>;
}
export interface ClaimedScheduleRun {
  run: ReconciliationScheduleRunView;
  schedule: ReconciliationScheduleView;
  actorUserId: string | null;
}

export interface ReconciliationSchedulesRepository {
  list(businessId: string, userId: string): Promise<ReconciliationScheduleView[] | null>;
  create(input: CreateReconciliationScheduleInput): Promise<ReconciliationScheduleView | null>;
  update(input: UpdateReconciliationScheduleInput): Promise<ReconciliationScheduleView | null>;
  archive(input: { businessId: string; scheduleId: string; userId: string }): Promise<boolean | null>;
  listRuns(businessId: string, scheduleId: string, userId: string): Promise<ReconciliationScheduleRunView[] | null>;
  createManualRun(input: { businessId: string; scheduleId: string; userId: string }): Promise<ReconciliationScheduleRunView | null>;
  claimDueSchedules(limit: number, now?: Date): Promise<ClaimedScheduleRun[]>;
  completeRun(input: { runId: string; scheduleId: string; scheduledFor: string; reconciliationRunId: string }): Promise<void>;
  failRun(input: { runId: string; errorMessage: string }): Promise<void>;
  recoverStaleRuns(olderThanMinutes?: number): Promise<number>;
}

interface ScheduleRow {
  id: string; businessId: string; name: string; cadence: ReconciliationScheduleCadence; timeOfDay: string;
  dayOfWeek: number | null; dayOfMonth: number | null; isActive: boolean; nextRunAt: Date | string;
  lastRunAt: Date | string | null; createdAt: Date | string; updatedAt: Date | string; timezone: string;
  lastRunStatus: ReconciliationScheduleRunStatus | null;
}
interface RunRow {
  id: string; scheduleId: string; businessId: string; scheduledFor: Date | string; trigger: ReconciliationScheduleRunTrigger;
  status: ReconciliationScheduleRunStatus; reconciliationRunId: string | null; startedAt: Date | string;
  completedAt: Date | string | null; errorMessage: string | null; createdAt: Date | string;
}
function iso(value: Date | string): string { return (value instanceof Date ? value : new Date(value)).toISOString(); }
function isoOrNull(value: Date | string | null): string | null { return value === null ? null : iso(value); }
function mapSchedule(row: ScheduleRow): ReconciliationScheduleView {
  return {
    id: row.id, businessId: row.businessId, name: row.name, cadence: row.cadence, timeOfDay: row.timeOfDay,
    dayOfWeek: row.dayOfWeek, dayOfMonth: row.dayOfMonth, isActive: row.isActive,
    nextRunAt: iso(row.nextRunAt), lastRunAt: isoOrNull(row.lastRunAt), createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt), timezone: row.timezone, lastRunStatus: row.lastRunStatus,
  };
}
function mapRun(row: RunRow): ReconciliationScheduleRunView {
  return {
    id: row.id, scheduleId: row.scheduleId, businessId: row.businessId, scheduledFor: iso(row.scheduledFor),
    trigger: row.trigger, status: row.status, reconciliationRunId: row.reconciliationRunId,
    startedAt: iso(row.startedAt), completedAt: isoOrNull(row.completedAt), errorMessage: row.errorMessage,
    createdAt: iso(row.createdAt),
  };
}
const scheduleSelect = `s.id, s.business_id AS "businessId", s.name, s.cadence, s.time_of_day AS "timeOfDay",
  s.day_of_week AS "dayOfWeek", s.day_of_month AS "dayOfMonth", s.is_active AS "isActive", s.next_run_at AS "nextRunAt",
  s.last_run_at AS "lastRunAt", s.created_at AS "createdAt", s.updated_at AS "updatedAt", b.timezone,
  (SELECT r.status FROM reconciliation_schedule_runs r WHERE r.schedule_id = s.id ORDER BY r.started_at DESC, r.id DESC LIMIT 1) AS "lastRunStatus"`;
const runSelect = `r.id, r.schedule_id AS "scheduleId", r.business_id AS "businessId", r.scheduled_for AS "scheduledFor",
  r.trigger, r.status, r.reconciliation_run_id AS "reconciliationRunId", r.started_at AS "startedAt",
  r.completed_at AS "completedAt", r.error_message AS "errorMessage", r.created_at AS "createdAt"`;

function timingOf(row: { cadence: ReconciliationScheduleCadence; timeOfDay: string; dayOfWeek: number | null; dayOfMonth: number | null }): ScheduleTiming {
  return { cadence: row.cadence, timeOfDay: row.timeOfDay, dayOfWeek: row.dayOfWeek, dayOfMonth: row.dayOfMonth };
}

export function createPostgresReconciliationSchedulesRepository(database: DatabaseClient): ReconciliationSchedulesRepository {
  const { sql } = database;

  async function canRead(executor: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await executor`SELECT 1 FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1`;
    return rows.length > 0;
  }
  async function canManage(executor: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await executor`SELECT 1 FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`;
    return rows.length > 0;
  }

  async function getSchedule(executor: SqlExecutor, businessId: string, scheduleId: string): Promise<ScheduleRow | null> {
    const rows = await executor.unsafe<ScheduleRow[]>(`SELECT ${scheduleSelect} FROM reconciliation_schedules s INNER JOIN businesses b ON b.id = s.business_id WHERE s.business_id = $1 AND s.id = $2 LIMIT 1`, [businessId, scheduleId]);
    return rows[0] ?? null;
  }

  return {
    async list(businessId, userId) {
      if (!(await canRead(sql, businessId, userId))) return null;
      const rows = await sql.unsafe<ScheduleRow[]>(`SELECT ${scheduleSelect} FROM reconciliation_schedules s INNER JOIN businesses b ON b.id = s.business_id WHERE s.business_id = $1 AND s.archived_at IS NULL ORDER BY s.created_at DESC, s.id`, [businessId]);
      return rows.map(mapSchedule);
    },

    async create(input) {
      assertValidScheduleTiming(input);
      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const [business] = await tx<Array<{ timezone: string }>>`SELECT timezone FROM businesses WHERE id = ${input.businessId} FOR UPDATE`;
        if (!business) return null;
        const nextRunAt = computeNextRunAt(input, business.timezone, new Date());
        const [row] = await tx<ScheduleRow[]>`
          INSERT INTO reconciliation_schedules (business_id, name, cadence, time_of_day, day_of_week, day_of_month, is_active, next_run_at, created_by)
          VALUES (${input.businessId}, ${input.name}, ${input.cadence}, ${input.timeOfDay}, ${input.dayOfWeek ?? null}, ${input.dayOfMonth ?? null}, ${input.isActive ?? true}, ${nextRunAt.toISOString()}, ${input.userId})
          RETURNING id, business_id AS "businessId", name, cadence, time_of_day AS "timeOfDay", day_of_week AS "dayOfWeek",
            day_of_month AS "dayOfMonth", is_active AS "isActive", next_run_at AS "nextRunAt", last_run_at AS "lastRunAt",
            created_at AS "createdAt", updated_at AS "updatedAt", ${business.timezone} AS timezone, NULL::varchar AS "lastRunStatus"
        `;
        if (!row) return null;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_SCHEDULE_CREATED', 'RECONCILIATION_SCHEDULE', ${row.id},
            ${JSON.stringify({ name: row.name, cadence: row.cadence, timeOfDay: row.timeOfDay, dayOfWeek: row.dayOfWeek, dayOfMonth: row.dayOfMonth, nextRunAt: row.nextRunAt })}::jsonb)`;
        return mapSchedule(row);
      });
    },

    async update(input) {
      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const existingRows = await tx.unsafe<Array<ScheduleRow & { timezone: string }>>(
          `SELECT ${scheduleSelect} FROM reconciliation_schedules s INNER JOIN businesses b ON b.id = s.business_id
           WHERE s.business_id = $1 AND s.id = $2 AND s.archived_at IS NULL FOR UPDATE OF s`,
          [input.businessId, input.scheduleId]
        );
        const existing = existingRows[0];
        if (!existing) return null;
        const merged = {
          cadence: input.changes.cadence ?? existing.cadence,
          timeOfDay: input.changes.timeOfDay ?? existing.timeOfDay,
          dayOfWeek: input.changes.dayOfWeek === undefined ? existing.dayOfWeek : input.changes.dayOfWeek,
          dayOfMonth: input.changes.dayOfMonth === undefined ? existing.dayOfMonth : input.changes.dayOfMonth,
        };
        assertValidScheduleTiming(merged);
        const name = input.changes.name ?? existing.name;
        const isActive = input.changes.isActive ?? existing.isActive;
        const nextRunAt = computeNextRunAt(merged, existing.timezone, new Date());
        await tx`UPDATE reconciliation_schedules SET name = ${name}, cadence = ${merged.cadence}, time_of_day = ${merged.timeOfDay},
          day_of_week = ${merged.dayOfWeek}, day_of_month = ${merged.dayOfMonth}, is_active = ${isActive},
          next_run_at = ${nextRunAt.toISOString()}, updated_at = now() WHERE business_id = ${input.businessId} AND id = ${input.scheduleId}`;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_SCHEDULE_UPDATED', 'RECONCILIATION_SCHEDULE', ${input.scheduleId},
            ${JSON.stringify({ name: existing.name, cadence: existing.cadence, timeOfDay: existing.timeOfDay, dayOfWeek: existing.dayOfWeek, dayOfMonth: existing.dayOfMonth, isActive: existing.isActive })}::jsonb,
            ${JSON.stringify({ name, ...merged, isActive, nextRunAt: nextRunAt.toISOString() })}::jsonb)`;
        const updated = await getSchedule(tx, input.businessId, input.scheduleId);
        return updated ? mapSchedule(updated) : null;
      });
    },

    async archive(input) {
      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const [row] = await tx<Array<{ id: string }>>`
          UPDATE reconciliation_schedules SET archived_at = now(), is_active = false, updated_at = now()
          WHERE business_id = ${input.businessId} AND id = ${input.scheduleId} AND archived_at IS NULL RETURNING id
        `;
        if (!row) return false;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_SCHEDULE_ARCHIVED', 'RECONCILIATION_SCHEDULE', ${row.id}, '{}'::jsonb)`;
        return true;
      });
    },

    async listRuns(businessId, scheduleId, userId) {
      if (!(await canRead(sql, businessId, userId))) return null;
      const [schedule] = await sql`SELECT 1 FROM reconciliation_schedules WHERE business_id = ${businessId} AND id = ${scheduleId}`;
      if (!schedule) return null;
      const rows = await sql.unsafe<RunRow[]>(`SELECT ${runSelect} FROM reconciliation_schedule_runs r WHERE r.business_id = $1 AND r.schedule_id = $2 ORDER BY r.started_at DESC, r.id DESC LIMIT 50`, [businessId, scheduleId]);
      return rows.map(mapRun);
    },

    async createManualRun(input) {
      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const [schedule] = await tx<Array<{ id: string; archivedAt: Date | null }>>`
          SELECT id, archived_at AS "archivedAt" FROM reconciliation_schedules WHERE business_id = ${input.businessId} AND id = ${input.scheduleId} FOR UPDATE
        `;
        if (!schedule || schedule.archivedAt) return null;
        const now = new Date();
        const [row] = await tx<RunRow[]>`
          INSERT INTO reconciliation_schedule_runs (schedule_id, business_id, scheduled_for, trigger, status, started_at, created_by)
          VALUES (${input.scheduleId}, ${input.businessId}, ${now.toISOString()}, 'MANUAL', 'RUNNING', ${now.toISOString()}, ${input.userId})
          RETURNING id, schedule_id AS "scheduleId", business_id AS "businessId", scheduled_for AS "scheduledFor", trigger, status,
            reconciliation_run_id AS "reconciliationRunId", started_at AS "startedAt", completed_at AS "completedAt", error_message AS "errorMessage", created_at AS "createdAt"
        `;
        if (!row) return null;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_SCHEDULE_RUN_STARTED', 'RECONCILIATION_SCHEDULE_RUN', ${row.id},
            ${JSON.stringify({ scheduleId: input.scheduleId, trigger: "MANUAL" })}::jsonb)`;
        return mapRun(row);
      });
    },

    async claimDueSchedules(limit, now = new Date()) {
      return sql.begin(async (tx) => {
        const [lock] = await tx<Array<{ locked: boolean }>>`SELECT pg_try_advisory_xact_lock(hashtext('ujumu-reconciliation-scheduler')) AS locked`;
        if (!lock?.locked) return [];
        const due = await tx<Array<{
          id: string; businessId: string; name: string; cadence: ReconciliationScheduleCadence; timeOfDay: string;
          dayOfWeek: number | null; dayOfMonth: number | null; isActive: boolean; nextRunAt: Date; lastRunAt: Date | null;
          createdAt: Date; updatedAt: Date; timezone: string; createdBy: string | null;
        }>>`
          SELECT s.id, s.business_id AS "businessId", s.name, s.cadence, s.time_of_day AS "timeOfDay", s.day_of_week AS "dayOfWeek",
            s.day_of_month AS "dayOfMonth", s.is_active AS "isActive", s.next_run_at AS "nextRunAt", s.last_run_at AS "lastRunAt",
            s.created_at AS "createdAt", s.updated_at AS "updatedAt", s.created_by AS "createdBy", b.timezone
          FROM reconciliation_schedules s INNER JOIN businesses b ON b.id = s.business_id
          WHERE s.is_active = true AND s.archived_at IS NULL AND s.next_run_at <= ${now.toISOString()}
          ORDER BY s.next_run_at, s.id FOR UPDATE OF s SKIP LOCKED LIMIT ${limit}
        `;
        const claimed: ClaimedScheduleRun[] = [];
        for (const schedule of due) {
          try {
            const nextRunAt = computeNextRunAt(timingOf(schedule), schedule.timezone, now);
            await tx`UPDATE reconciliation_schedules SET next_run_at = ${nextRunAt.toISOString()}, updated_at = now() WHERE id = ${schedule.id}`;
            const [run] = await tx<RunRow[]>`
              INSERT INTO reconciliation_schedule_runs (schedule_id, business_id, scheduled_for, trigger, status, started_at, created_by)
              VALUES (${schedule.id}, ${schedule.businessId}, ${new Date(schedule.nextRunAt).toISOString()}, 'SCHEDULED', 'RUNNING', ${now.toISOString()}, ${schedule.createdBy})
              ON CONFLICT DO NOTHING
              RETURNING id, schedule_id AS "scheduleId", business_id AS "businessId", scheduled_for AS "scheduledFor", trigger, status,
                reconciliation_run_id AS "reconciliationRunId", started_at AS "startedAt", completed_at AS "completedAt", error_message AS "errorMessage", created_at AS "createdAt"
            `;
            if (run) claimed.push({
              run: mapRun(run),
              schedule: mapSchedule({
                ...schedule, nextRunAt, lastRunAt: schedule.lastRunAt, lastRunStatus: null,
              } as ScheduleRow),
              actorUserId: schedule.createdBy,
            });
          } catch {
            // Corrupt timing data must not wedge the scheduler in a hot loop.
            await tx`UPDATE reconciliation_schedules SET next_run_at = ${new Date(now.getTime() + 3_600_000).toISOString()}, updated_at = now() WHERE id = ${schedule.id}`;
          }
        }
        return claimed;
      });
    },

    async completeRun(input) {
      await sql.begin(async (tx) => {
        const [row] = await tx<Array<{ id: string }>>`
          UPDATE reconciliation_schedule_runs SET status = 'COMPLETED', completed_at = now(), reconciliation_run_id = ${input.reconciliationRunId}
          WHERE id = ${input.runId} AND status = 'RUNNING' RETURNING id
        `;
        if (!row) return;
        await tx`UPDATE reconciliation_schedules SET last_run_at = ${input.scheduledFor}, updated_at = now() WHERE id = ${input.scheduleId}`;
        await tx`INSERT INTO audit_events (business_id, action, entity_type, entity_id, after_data)
          SELECT business_id, 'RECONCILIATION_SCHEDULE_RUN_COMPLETED', 'RECONCILIATION_SCHEDULE_RUN', ${input.runId},
            ${JSON.stringify({ reconciliationRunId: input.reconciliationRunId })}::jsonb
          FROM reconciliation_schedule_runs WHERE id = ${input.runId}`;
      });
    },

    async failRun(input) {
      await sql.begin(async (tx) => {
        const message = input.errorMessage.slice(0, 500);
        const [row] = await tx<Array<{ id: string }>>`
          UPDATE reconciliation_schedule_runs SET status = 'FAILED', completed_at = now(), error_message = ${message}
          WHERE id = ${input.runId} AND status = 'RUNNING' RETURNING id
        `;
        if (!row) return;
        await tx`INSERT INTO audit_events (business_id, action, entity_type, entity_id, after_data)
          SELECT business_id, 'RECONCILIATION_SCHEDULE_RUN_FAILED', 'RECONCILIATION_SCHEDULE_RUN', ${input.runId}, ${JSON.stringify({ error: message })}::jsonb
          FROM reconciliation_schedule_runs WHERE id = ${input.runId}`;
      });
    },

    async recoverStaleRuns(olderThanMinutes = 30) {
      const rows = await sql<Array<{ id: string }>>`
        UPDATE reconciliation_schedule_runs SET status = 'FAILED', completed_at = now(),
          error_message = 'The scheduled run was interrupted before it completed. Retry it manually after checking the reconciliation history.'
        WHERE status = 'RUNNING' AND started_at < now() - (${olderThanMinutes} * interval '1 minute')
        RETURNING id
      `;
      return rows.length;
    },
  };
}

export function assertScheduleCanBeScheduled(timing: ScheduleTiming): void {
  assertValidScheduleTiming(timing);
}
