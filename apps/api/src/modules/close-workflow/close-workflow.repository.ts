import { randomUUID } from "node:crypto";
import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError, NotFoundError, ValidationError } from "@ujumu/shared";
import type { BuiltinCloseTemplate, CloseTaskDefinition } from "./close-workflow.templates.js";

export interface CloseTemplateTaskInput {
  id?: string;
  title: string;
  instructions?: string | null;
  category: string;
  priority: string;
  isRequired: boolean;
  dueDay: number | null;
}
export interface CloseTaskPatch {
  title?: string;
  instructions?: string | null;
  category?: string;
  priority?: string;
  isRequired?: boolean;
  status?: string;
  dueDate?: string | null;
  assignedTo?: string | null;
  notes?: string | null;
}
export type CloseAction = "START" | "SUBMIT" | "REQUEST_CHANGES" | "APPROVE" | "LOCK" | "REOPEN";

const viewAccess = "(EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2))";
const manageAccess = "(EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2 AND wm.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2 AND bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')))";
const reviewerAccess = "(EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2 AND wm.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$2 AND bm.role='BUSINESS_ADMIN'))";
const ownerAccess = "EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$2 AND wm.role IN ('OWNER','ADMIN'))";

function dueDate(period: string, dueDay: number | null): string | null {
  if (dueDay === null) return null;
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return period + "-" + String(Math.min(dueDay, last)).padStart(2, "0");
}
function json(value: unknown): string { return JSON.stringify(value); }
function assertDueDateInPeriod(period: string, value: string | null | undefined): void {
  if (!value) return;
  const start = period + "-01";
  const end = period + "-" + String(new Date(Date.UTC(Number(period.slice(0,4)), Number(period.slice(5,7)), 0)).getUTCDate()).padStart(2,"0");
  if (value < start || value > end) throw new ValidationError("A close task due date must fall within the selected accounting period.");
}

export interface CloseWorkflowRepository {
  listTemplates(workspaceId: string, userId: string): Promise<{ custom: unknown[] } | null>;
  listTemplatesForGeneration(templateId: string, userId: string): Promise<{ id: string; name: string; tasks: Array<CloseTaskDefinition & { id: string }> } | null>;
  workspaceIdForBusiness(businessId: string, userId: string): Promise<string | null>;
  createTemplate(input: { workspaceId: string; userId: string; name: string; description: string | null; tasks: CloseTemplateTaskInput[] }): Promise<unknown>;
  updateTemplate(input: { workspaceId: string; templateId: string; userId: string; name?: string; description?: string | null; isActive?: boolean; tasks?: CloseTemplateTaskInput[] }): Promise<unknown | null>;
  listTasks(input: { businessId: string; period: string; userId: string }): Promise<unknown[] | null>;
  listAssignees(businessId: string, userId: string): Promise<unknown[] | null>;
  listWorkspaceAssignees(workspaceId: string, userId: string): Promise<unknown[] | null>;
  generate(input: { businessId: string; period: string; userId: string; template: BuiltinCloseTemplate | { id: string; name: string; tasks: Array<CloseTaskDefinition & { id: string }> }; templateId: string | null }): Promise<{ inserted: number; existing: number } | null>;
  createTask(input: { businessId: string; period: string; userId: string; task: CloseTaskPatch & { title: string; category: string; priority: string; isRequired: boolean } }): Promise<unknown | null>;
  updateTask(input: { businessId: string; taskId: string; userId: string; changes: CloseTaskPatch }): Promise<unknown | null>;
  deleteTask(input: { businessId: string; taskId: string; userId: string }): Promise<boolean>;
  workload(input: { workspaceId: string; period: string; userId: string; assigneeId?: string; status?: string }): Promise<unknown[] | null>;
  transition(input: { businessId: string; period: string; userId: string; action: CloseAction; note: string | null }): Promise<unknown>;
}

export function createPostgresCloseWorkflowRepository(database: DatabaseClient): CloseWorkflowRepository {
  const { sql } = database;

  async function ensureManage(businessId: string, userId: string, tx: SqlExecutor = sql) {
    const rows = await tx.unsafe<Array<{ workspaceId: string; timezone: string }>>(
      "SELECT b.workspace_id AS \"workspaceId\",b.timezone FROM businesses b WHERE b.id=$1 AND b.is_active=true AND " + manageAccess,
      [businessId, userId],
    );
    if (!rows[0]) throw new NotFoundError("Business not found or access denied.");
    return rows[0];
  }
  async function ensurePeriodOpen(businessId: string, period: string, tx: SqlExecutor = sql) {
    const rows = await tx.unsafe<Array<{ status: string }>>(
      "SELECT status FROM month_end_closes WHERE business_id=$1 AND period=$2",
      [businessId, period],
    );
    if (["READY_FOR_FILING", "APPROVED", "CLOSED"].includes(rows[0]?.status ?? "")) {
      throw new ConflictError("This close is submitted for independent review or locked. The reviewer must request changes or an authorised owner must reopen it before tasks can be edited.");
    }
  }
  async function currentReadiness(tx: SqlExecutor, businessId: string, period: string) {
    const start = period + "-01";
    const end = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const rows = await tx.unsafe<Array<Record<string, unknown>>>(`
      SELECT
        (SELECT count(*)::int FROM exceptions e
          WHERE e.business_id=b.id AND e.status IN ('OPEN','IN_REVIEW')) AS "openExceptions",
        (SELECT count(*)::int FROM bank_statement_entries x
          WHERE x.business_id=b.id AND x.transaction_date BETWEEN $2::date AND $3::date
            AND x.classification NOT IN ('BANK_FEE','MPESA_SETTLEMENT')
            AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
              WHERE rv.business_id=x.business_id AND rv.bank_entry_id=x.id AND rv.status IN ('CONFIRMED','EXPLAINED'))) AS "unmatchedBankEntries",
        (SELECT count(*)::int FROM etims_records x
          LEFT JOIN accountant_import_rows ir ON ir.id=x.import_row_id AND ir.business_id=x.business_id
          WHERE x.business_id=b.id AND x.invoice_date BETWEEN $2::date AND $3::date
            AND (
              (jsonb_array_length(COALESCE(ir.error_details,'[]'::jsonb))>0
                AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                  WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                    AND rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))
              OR (x.transaction_type<>'CREDIT_NOTE'
                AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
                  WHERE rv.business_id=x.business_id AND rv.etims_record_id=x.id
                    AND ((rv.review_type='ETIMS_BANK' AND rv.status IN ('CONFIRMED','EXPLAINED'))
                      OR (rv.review_type='ETIMS_RECORD' AND rv.status='EXPLAINED'))))
            )) AS "etimsReviewFindings",
        (SELECT COALESCE(sum(jsonb_array_length(i.source_metadata->'balance_mismatch_rows')),0)::int
          FROM accountant_import_batches i
          WHERE i.business_id=b.id AND i.source_type='BANK_STATEMENT' AND i.status='COMPLETED'
            AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date
            AND jsonb_array_length(COALESCE(i.source_metadata->'balance_mismatch_rows','[]'::jsonb))>0
            AND NOT EXISTS(SELECT 1 FROM accountant_evidence_reviews rv
              WHERE rv.business_id=i.business_id AND rv.batch_id=i.id
                AND rv.review_type='BANK_STATEMENT' AND rv.status='EXPLAINED')) AS "bankBalanceMismatches",
        (SELECT COALESCE(sum(i.rejected_rows),0)::int
          FROM accountant_import_batches i
          WHERE i.business_id=b.id AND i.status='COMPLETED'
            AND COALESCE(i.period_start,$2::date)<=$3::date AND COALESCE(i.period_end,$3::date)>=$2::date) AS "rejectedImportRows"
      FROM businesses b WHERE b.id=$1
    `, [businessId, start, end]);
    if (!rows[0]) throw new NotFoundError("Business not found.");
    const counts = rows[0]!;
    const blockers: Array<{ code: string; label: string; count?: number }> = [];
    const openExceptions = Number(counts.openExceptions);
    const unmatchedBankEntries = Number(counts.unmatchedBankEntries);
    const etimsReviewFindings = Number(counts.etimsReviewFindings);
    const bankBalanceMismatches = Number(counts.bankBalanceMismatches);
    const rejectedImportRows = Number(counts.rejectedImportRows);
    if (openExceptions) blockers.push({ code: "OPEN_EXCEPTIONS", label: "Open reconciliation exceptions remain.", count: openExceptions });
    if (unmatchedBankEntries) blockers.push({ code: "UNMATCHED_BANK_ENTRIES", label: "Bank entries still need review.", count: unmatchedBankEntries });
    if (etimsReviewFindings) blockers.push({ code: "ETIMS_REVIEW_REQUIRED", label: "eTIMS records need review.", count: etimsReviewFindings });
    if (bankBalanceMismatches) blockers.push({ code: "BANK_BALANCE_MISMATCH", label: "Bank running-balance checks do not reconcile.", count: bankBalanceMismatches });
    if (rejectedImportRows) blockers.push({ code: "REJECTED_IMPORT_ROWS", label: "Imported source rows were rejected and need correction.", count: rejectedImportRows });
    return { ready: blockers.length === 0, blockers };
  }

  async function ensureAssignee(workspaceId: string, businessId: string, userId: string | null, tx: SqlExecutor = sql) {
    if (!userId) return;
    const rows = await tx.unsafe(
      "SELECT 1 FROM users u WHERE u.id=$3 AND (EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=$1 AND wm.user_id=u.id) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=$2 AND bm.user_id=u.id)) LIMIT 1",
      [workspaceId, businessId, userId],
    );
    if (!rows.length) throw new ValidationError("The assignee must be a member of this practice or client business.");
  }
  async function ensureCloseRow(businessId: string, workspaceId: string, period: string, userId: string, tx: SqlExecutor) {
    await tx.unsafe(
      "INSERT INTO month_end_closes (workspace_id,business_id,period,status,created_by,updated_by) VALUES ($1,$2,$3,'NOT_STARTED',$4,$4) ON CONFLICT (workspace_id,business_id,period) DO NOTHING",
      [workspaceId, businessId, period, userId],
    );
  }
  async function audit(tx: SqlExecutor, input: { businessId: string; userId: string; action: string; entityType: string; entityId?: string | null; before?: unknown; after?: unknown }) {
    await tx.unsafe(
      "INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)",
      [input.businessId, input.userId, input.action, input.entityType, input.entityId ?? null, input.before === undefined ? null : json(input.before), input.after === undefined ? null : json(input.after)],
    );
  }

  return {
    async listTemplates(workspaceId, userId) {
      const access = await sql.unsafe("SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2", [workspaceId, userId]);
      if (!access.length) return null;
      const templates = await sql.unsafe<Array<Record<string, unknown>>>(
        "SELECT id,name,description,is_active AS \"isActive\",created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM close_templates WHERE workspace_id=$1 ORDER BY is_active DESC,name",
        [workspaceId],
      );
      const tasks = await sql.unsafe<Array<Record<string, unknown>>>(
        "SELECT id,template_id AS \"templateId\",title,instructions,category,priority,is_required AS \"isRequired\",is_active AS \"isActive\",due_day AS \"dueDay\",sort_order AS \"sortOrder\" FROM close_template_tasks WHERE workspace_id=$1 ORDER BY template_id,sort_order,id",
        [workspaceId],
      );
      return { custom: templates.map((item) => ({ ...item, tasks: tasks.filter((task) => task.templateId === item.id && task.isActive === true) })) };
    },

    async listTemplatesForGeneration(templateId, userId) {
      const rows = await sql.unsafe<Array<{ id: string; name: string }>>(
        "SELECT t.id,t.name FROM close_templates t JOIN workspace_memberships wm ON wm.workspace_id=t.workspace_id AND wm.user_id=$2 WHERE t.id=$1 AND t.is_active=true",
        [templateId, userId],
      );
      if (!rows[0]) return null;
      const tasks = await sql.unsafe<Array<Record<string, unknown>>>(
        "SELECT id,title,instructions,category,priority,is_required AS \"isRequired\",due_day AS \"dueDay\" FROM close_template_tasks WHERE template_id=$1 AND is_active=true ORDER BY sort_order,id",
        [templateId],
      );
      if (!tasks.length) throw new ConflictError("This template has no active tasks.");
      return { ...rows[0], tasks: tasks as unknown as Array<CloseTaskDefinition & { id: string }> };
    },

    async workspaceIdForBusiness(businessId, userId) {
      const rows = await sql.unsafe<Array<{ workspaceId: string }>>(
        "SELECT b.workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND " + viewAccess,
        [businessId, userId],
      );
      return rows[0]?.workspaceId ?? null;
    },

    async createTemplate(input) {
      return sql.begin(async (tx) => {
        const membership = await tx.unsafe<Array<{ role: string }>>("SELECT role FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2", [input.workspaceId, input.userId]);
        if (!membership[0]) throw new NotFoundError("Workspace not found or access denied.");
        const [row] = await tx.unsafe<Array<Record<string, unknown>>>(
          "INSERT INTO close_templates (workspace_id,name,description,created_by,updated_by) VALUES ($1,$2,$3,$4,$4) RETURNING id,name,description,is_active AS \"isActive\"",
          [input.workspaceId, input.name.trim(), input.description, input.userId],
        );
        for (let i = 0; i < input.tasks.length; i++) {
          const task = input.tasks[i]!;
          await tx.unsafe(
            "INSERT INTO close_template_tasks (workspace_id,template_id,title,instructions,category,priority,is_required,due_day,sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [input.workspaceId, String(row!.id), task.title.trim(), task.instructions ?? null, task.category, task.priority, task.isRequired, task.dueDay, i],
          );
        }
        await tx.unsafe("INSERT INTO audit_events (actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,'CLOSE_TEMPLATE_CREATED','CLOSE_TEMPLATE',$2,$3::jsonb)", [input.userId, String(row!.id), json({ name: input.name, taskCount: input.tasks.length })]);
        return { ...row, tasks: input.tasks };
      });
    },

    async updateTemplate(input) {
      return sql.begin(async (tx) => {
        const rows = await tx.unsafe<Array<Record<string, unknown>>>(
          "SELECT t.id,t.name,t.description,t.is_active AS \"isActive\" FROM close_templates t JOIN workspace_memberships wm ON wm.workspace_id=t.workspace_id AND wm.user_id=$3 WHERE t.workspace_id=$1 AND t.id=$2 FOR UPDATE",
          [input.workspaceId, input.templateId, input.userId],
        );
        if (!rows[0]) return null;
        const before = rows[0];
        const [updated] = await tx.unsafe<Array<Record<string, unknown>>>(
          "UPDATE close_templates SET name=COALESCE($3,name),description=CASE WHEN $4 THEN $5 ELSE description END,is_active=COALESCE($6,is_active),updated_by=$7,updated_at=now() WHERE workspace_id=$1 AND id=$2 RETURNING id,name,description,is_active AS \"isActive\"",
          [input.workspaceId, input.templateId, input.name?.trim() ?? null, input.description !== undefined, input.description ?? null, input.isActive ?? null, input.userId],
        );
        if (input.tasks) {
          const current = await tx.unsafe<Array<{ id: string }>>("SELECT id FROM close_template_tasks WHERE workspace_id=$1 AND template_id=$2 AND is_active=true", [input.workspaceId, input.templateId]);
          const supplied = new Set(input.tasks.flatMap((task) => task.id ? [task.id] : []));
          for (const old of current) {
            if (!supplied.has(old.id)) await tx.unsafe("UPDATE close_template_tasks SET is_active=false,updated_at=now() WHERE id=$1", [old.id]);
          }
          for (let i = 0; i < input.tasks.length; i++) {
            const task = input.tasks[i]!;
            if (task.id && current.some((row) => row.id === task.id)) {
              await tx.unsafe(
                "UPDATE close_template_tasks SET title=$3,instructions=$4,category=$5,priority=$6,is_required=$7,due_day=$8,sort_order=$9,is_active=true,updated_at=now() WHERE workspace_id=$1 AND template_id=$2 AND id=$10",
                [input.workspaceId, input.templateId, task.title.trim(), task.instructions ?? null, task.category, task.priority, task.isRequired, task.dueDay, i, task.id],
              );
            } else {
              await tx.unsafe(
                "INSERT INTO close_template_tasks (workspace_id,template_id,title,instructions,category,priority,is_required,due_day,sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
                [input.workspaceId, input.templateId, task.title.trim(), task.instructions ?? null, task.category, task.priority, task.isRequired, task.dueDay, i],
              );
            }
          }
        }
        await tx.unsafe("INSERT INTO audit_events (actor_user_id,action,entity_type,entity_id,before_data,after_data) VALUES ($1,'CLOSE_TEMPLATE_UPDATED','CLOSE_TEMPLATE',$2,$3::jsonb,$4::jsonb)", [input.userId, input.templateId, json(before), json({ ...updated, taskCount: input.tasks?.length })]);
        const tasks = await tx.unsafe("SELECT id,title,instructions,category,priority,is_required AS \"isRequired\",due_day AS \"dueDay\",sort_order AS \"sortOrder\" FROM close_template_tasks WHERE workspace_id=$1 AND template_id=$2 AND is_active=true ORDER BY sort_order,id", [input.workspaceId, input.templateId]);
        return { ...updated, tasks };
      });
    },

    async listTasks(input) {
      const access = await sql.unsafe("SELECT b.workspace_id FROM businesses b WHERE b.id=$1 AND " + viewAccess, [input.businessId, input.userId]);
      if (!access[0]) return null;
      return sql.unsafe(
        "SELECT t.id,t.business_id AS \"businessId\",t.period,t.source_key AS \"sourceKey\",t.template_id AS \"templateId\",t.title,t.instructions,t.category,t.priority,t.is_required AS \"isRequired\",t.status,t.due_date AS \"dueDate\",t.assigned_to AS \"assignedTo\",u.full_name AS \"assigneeName\",t.notes,t.created_by AS \"createdBy\",t.completed_by AS \"completedBy\",t.completed_at AS \"completedAt\",t.created_at AS \"createdAt\",t.updated_at AS \"updatedAt\" FROM close_period_tasks t LEFT JOIN users u ON u.id=t.assigned_to WHERE t.business_id=$1 AND t.period=$2 ORDER BY t.due_date NULLS LAST,CASE t.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,t.created_at",
        [input.businessId, input.period],
      );
    },

    async listAssignees(businessId, userId) {
      const business = await sql.unsafe<Array<{ workspaceId: string }>>("SELECT workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND " + viewAccess, [businessId, userId]);
      if (!business[0]) return null;
      return sql.unsafe(
        "SELECT DISTINCT u.id,u.full_name AS \"fullName\",u.email FROM users u WHERE EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=$1 AND wm.user_id=u.id) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=$2 AND bm.user_id=u.id) ORDER BY u.full_name",
        [business[0].workspaceId, businessId],
      );
    },

    async listWorkspaceAssignees(workspaceId, userId) {
      const membership = await sql.unsafe("SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2", [workspaceId, userId]);
      if (!membership.length) return null;
      return sql.unsafe(
        "SELECT DISTINCT u.id,u.full_name AS \"fullName\",u.email FROM users u WHERE EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=$1 AND wm.user_id=u.id) OR EXISTS(SELECT 1 FROM businesses b JOIN business_memberships bm ON bm.business_id=b.id WHERE b.workspace_id=$1 AND bm.user_id=u.id) ORDER BY u.full_name",
        [workspaceId],
      );
    },

    async generate(input) {
      return sql.begin(async (tx) => {
        const business = await ensureManage(input.businessId, input.userId, tx);
        await ensurePeriodOpen(input.businessId, input.period, tx);
        await ensureCloseRow(input.businessId, business.workspaceId, input.period, input.userId, tx);
        const tasks = input.template.tasks;
        let inserted = 0;
        for (const task of tasks) {
          const taskDefinition = task as CloseTaskDefinition & { id?: string; key?: string };
          const sourceTaskId: string | null = input.templateId ? (taskDefinition.id ?? null) : null;
          if (input.templateId && !sourceTaskId) throw new ValidationError("Custom template task is missing its source identifier.");
          const sourceKey = input.templateId
            ? "custom:" + input.templateId + ":" + sourceTaskId
            : "builtin:" + input.template.id + ":v1:" + (taskDefinition.key ?? "task");
          const result = await tx.unsafe(
            "INSERT INTO close_period_tasks (workspace_id,business_id,period,source_key,template_id,template_task_id,title,instructions,category,priority,is_required,due_date,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) ON CONFLICT (business_id,period,source_key) DO NOTHING RETURNING id",
            [business.workspaceId, input.businessId, input.period, sourceKey, input.templateId, sourceTaskId, task.title, task.instructions ?? null, task.category, task.priority, task.isRequired, dueDate(input.period, task.dueDay), input.userId],
          );
          inserted += result.length;
        }
        const existing = tasks.length - inserted;
        await audit(tx, { businessId: input.businessId, userId: input.userId, action: "CLOSE_TASKS_GENERATED", entityType: "MONTH_END_CLOSE", after: { period: input.period, templateId: input.templateId ?? input.template.id, inserted, existing } });
        return { inserted, existing };
      });
    },

    async createTask(input) {
      return sql.begin(async (tx) => {
        const business = await ensureManage(input.businessId, input.userId, tx);
        await ensurePeriodOpen(input.businessId, input.period, tx);
        assertDueDateInPeriod(input.period, input.task.dueDate);
        await ensureAssignee(business.workspaceId, input.businessId, input.task.assignedTo ?? null, tx);
        await ensureCloseRow(input.businessId, business.workspaceId, input.period, input.userId, tx);
        const sourceKey = "manual:" + randomUUID();
        const [row] = await tx.unsafe<Array<Record<string, unknown>>>(
          "INSERT INTO close_period_tasks (workspace_id,business_id,period,source_key,title,instructions,category,priority,is_required,due_date,assigned_to,notes,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING id,title,status,due_date AS \"dueDate\",assigned_to AS \"assignedTo\"",
          [business.workspaceId, input.businessId, input.period, sourceKey, input.task.title.trim(), input.task.instructions ?? null, input.task.category, input.task.priority, input.task.isRequired, input.task.dueDate ?? null, input.task.assignedTo ?? null, input.task.notes ?? null, input.userId],
        );
        await audit(tx, { businessId: input.businessId, userId: input.userId, action: "CLOSE_TASK_CREATED", entityType: "CLOSE_TASK", entityId: String(row!.id), after: row });
        return row;
      });
    },

    async updateTask(input) {
      return sql.begin(async (tx) => {
        await ensureManage(input.businessId, input.userId, tx);
        const currentRows = await tx.unsafe<Array<Record<string, unknown>>>(
          "SELECT * FROM close_period_tasks WHERE business_id=$1 AND id=$2 FOR UPDATE",
          [input.businessId, input.taskId],
        );
        const current = currentRows[0];
        if (!current) return null;
        await ensurePeriodOpen(input.businessId, String(current.period), tx);
        if (input.changes.dueDate !== undefined) assertDueDateInPeriod(String(current.period), input.changes.dueDate);
        if (input.changes.assignedTo !== undefined) {
          const business = await ensureManage(input.businessId, input.userId, tx);
          await ensureAssignee(business.workspaceId, input.businessId, input.changes.assignedTo, tx);
        }
        const status = input.changes.status ?? String(current.status);
        const completed = status === "COMPLETED";
        const [row] = await tx.unsafe<Array<Record<string, unknown>>>(
          "UPDATE close_period_tasks SET title=COALESCE($3,title),instructions=CASE WHEN $4 THEN $5 ELSE instructions END,category=COALESCE($6,category),priority=COALESCE($7,priority),is_required=COALESCE($8,is_required),status=$9,due_date=CASE WHEN $10 THEN $11::date ELSE due_date END,assigned_to=CASE WHEN $12 THEN $13::uuid ELSE assigned_to END,notes=CASE WHEN $14 THEN $15 ELSE notes END,completed_by=CASE WHEN $16 THEN $17::uuid ELSE NULL END,completed_at=CASE WHEN $16 THEN now() ELSE NULL END,updated_by=$18,updated_at=now() WHERE business_id=$1 AND id=$2 RETURNING id,title,instructions,category,priority,is_required AS \"isRequired\",status,due_date AS \"dueDate\",assigned_to AS \"assignedTo\",notes,completed_by AS \"completedBy\",completed_at AS \"completedAt\"",
          [input.businessId, input.taskId, input.changes.title?.trim() ?? null, input.changes.instructions !== undefined, input.changes.instructions ?? null, input.changes.category ?? null, input.changes.priority ?? null, input.changes.isRequired ?? null, status, input.changes.dueDate !== undefined, input.changes.dueDate ?? null, input.changes.assignedTo !== undefined, input.changes.assignedTo ?? null, input.changes.notes !== undefined, input.changes.notes ?? null, completed, completed ? input.userId : null, input.userId],
        );
        await audit(tx, { businessId: input.businessId, userId: input.userId, action: "CLOSE_TASK_UPDATED", entityType: "CLOSE_TASK", entityId: input.taskId, before: { id: current.id, status: current.status, assignedTo: current.assigned_to, dueDate: current.due_date }, after: row });
        return row;
      });
    },

    async deleteTask(input) {
      return sql.begin(async (tx) => {
        await ensureManage(input.businessId, input.userId, tx);
        const rows = await tx.unsafe<Array<Record<string, unknown>>>("SELECT * FROM close_period_tasks WHERE business_id=$1 AND id=$2 FOR UPDATE", [input.businessId, input.taskId]);
        if (!rows[0]) return false;
        await ensurePeriodOpen(input.businessId, String(rows[0].period), tx);
        await tx.unsafe("DELETE FROM close_period_tasks WHERE business_id=$1 AND id=$2", [input.businessId, input.taskId]);
        await audit(tx, { businessId: input.businessId, userId: input.userId, action: "CLOSE_TASK_DELETED", entityType: "CLOSE_TASK", entityId: input.taskId, before: { id: rows[0].id, title: rows[0].title } });
        return true;
      });
    },

    async workload(input) {
      const membership = await sql.unsafe("SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2", [input.workspaceId, input.userId]);
      if (!membership.length) return null;
      const where: string[] = ["b.workspace_id=$1", "b.is_active=true"];
      const params: Array<string | number | boolean | Date | null> = [input.workspaceId, input.period, input.userId];
      if (input.assigneeId) { params.push(input.assigneeId); where.push("EXISTS(SELECT 1 FROM close_period_tasks af WHERE af.business_id=b.id AND af.period=$2 AND af.assigned_to=$" + params.length + ")"); }
      if (input.status) { params.push(input.status); where.push("EXISTS(SELECT 1 FROM close_period_tasks sf WHERE sf.business_id=b.id AND sf.period=$2 AND sf.status=$" + params.length + ")"); }
      return sql.unsafe(
        "SELECT b.id AS \"businessId\",b.name AS \"businessName\",COALESCE(c.status,'NOT_STARTED') AS status,COUNT(t.id)::int AS \"taskCount\",COUNT(t.id) FILTER (WHERE t.status='COMPLETED')::int AS \"completedCount\",COUNT(t.id) FILTER (WHERE t.status='BLOCKED')::int AS \"blockedCount\",COUNT(t.id) FILTER (WHERE t.assigned_to IS NULL AND t.status<>'COMPLETED')::int AS \"unassignedCount\",COUNT(t.id) FILTER (WHERE t.due_date<(now() AT TIME ZONE b.timezone)::date AND t.status<>'COMPLETED')::int AS \"overdueCount\",MIN(t.due_date) FILTER (WHERE t.due_date>=(now() AT TIME ZONE b.timezone)::date AND t.status<>'COMPLETED') AS \"nextDueDate\" FROM businesses b LEFT JOIN month_end_closes c ON c.business_id=b.id AND c.period=$2 LEFT JOIN close_period_tasks t ON t.business_id=b.id AND t.period=$2 WHERE " + where.join(" AND ") + " AND (EXISTS(SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id=b.workspace_id AND wm.user_id=$3 AND wm.role IN ('OWNER','ADMIN')) OR EXISTS(SELECT 1 FROM business_memberships bm WHERE bm.business_id=b.id AND bm.user_id=$3)) GROUP BY b.id,b.name,c.status ORDER BY b.name",
        params,
      );
    },

    async transition(input) {
      return sql.begin(async (tx) => {
        const businessRows = await tx.unsafe<Array<{ workspaceId: string }>>("SELECT b.workspace_id AS \"workspaceId\" FROM businesses b WHERE b.id=$1 AND b.is_active=true", [input.businessId]);
        if (!businessRows[0]) throw new NotFoundError("Business not found.");
        const workspaceId = businessRows[0].workspaceId;
        const [close] = await tx.unsafe<Array<Record<string, unknown>>>(
          "SELECT * FROM month_end_closes WHERE business_id=$1 AND period=$2 FOR UPDATE",
          [input.businessId, input.period],
        );
        if (!close && input.action !== "START") throw new ConflictError("Start the close before performing this review action.");
        const access = await tx.unsafe<Array<{ role: string }>>(
          "SELECT role FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2",
          [workspaceId, input.userId],
        );
        const businessRole = await tx.unsafe<Array<{ role: string }>>(
          "SELECT role FROM business_memberships WHERE business_id=$1 AND user_id=$2",
          [input.businessId, input.userId],
        );
        const workspaceRole = access[0]?.role ?? null;
        const memberRole = businessRole[0]?.role ?? null;
        const canManage = ["OWNER","ADMIN"].includes(workspaceRole ?? "") || ["BUSINESS_ADMIN","ACCOUNTANT"].includes(memberRole ?? "");
        const canReview = ["OWNER","ADMIN"].includes(workspaceRole ?? "") || memberRole === "BUSINESS_ADMIN";
        const canOwnLock = ["OWNER","ADMIN"].includes(workspaceRole ?? "");
        if (input.action === "START" && !canManage) throw new NotFoundError("Business not found or access denied.");
        if ((input.action === "REQUEST_CHANGES" || input.action === "APPROVE") && !canReview) throw new NotFoundError("Reviewer permission is required.");
        if ((input.action === "LOCK" || input.action === "REOPEN") && !canOwnLock) throw new NotFoundError("Workspace owner or administrator permission is required.");

        // The close row is already locked FOR UPDATE. Source-write triggers
        // take FOR SHARE on the same row, so this fresh query sees all commits
        // that completed before the lock and no new dated writes can race it.
        const readiness = ["SUBMIT", "APPROVE", "LOCK"].includes(input.action)
          ? await currentReadiness(tx, input.businessId, input.period)
          : { ready: true, blockers: [] as Array<{ code: string; label: string; count?: number }> };
        const currentStatus = String(close?.status ?? "NOT_STARTED");
        const nextStatus: Record<CloseAction, string> = {
          START: "IN_REVIEW",
          SUBMIT: "READY_FOR_FILING",
          REQUEST_CHANGES: "CHANGES_REQUESTED",
          APPROVE: "APPROVED",
          LOCK: "CLOSED",
          REOPEN: "IN_REVIEW",
        };
        if (input.action === "START") {
          if (!["NOT_STARTED","CHANGES_REQUESTED"].includes(currentStatus)) throw new ConflictError("This close cannot be started from its current status.");
          await ensureCloseRow(input.businessId, workspaceId, input.period, input.userId, tx);
        } else if (input.action === "SUBMIT") {
          if (!canManage) throw new NotFoundError("Business not found or access denied.");
          if (currentStatus !== "IN_REVIEW") throw new ConflictError("Only an in-progress close can be submitted.");
          if (!readiness.ready) throw new ConflictError("Resolve the financial readiness blockers before submitting.", { blockers: readiness.blockers });
          const tasks = await tx.unsafe<Array<{ total: number; required: number; incomplete: number }>>(
            "SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE is_required=true)::int AS required,COUNT(*) FILTER (WHERE is_required=true AND status<>'COMPLETED')::int AS incomplete FROM close_period_tasks WHERE business_id=$1 AND period=$2",
            [input.businessId, input.period],
          );
          if (!tasks[0] || Number(tasks[0].total) === 0 || Number(tasks[0].required) === 0 || Number(tasks[0].incomplete) > 0) throw new ConflictError("Generate or add a checklist with required tasks, then complete every required task before submitting.");
        } else if (input.action === "REQUEST_CHANGES" || input.action === "APPROVE") {
          if (currentStatus !== "READY_FOR_FILING") throw new ConflictError("Only a submitted close can be reviewed.");
          if (close!.submitted_by === input.userId) throw new ConflictError("The reviewer must be different from the person who submitted this close.");
          if (input.action === "REQUEST_CHANGES" && !input.note?.trim()) throw new ValidationError("A review note is required when requesting changes.");
          if (input.action === "APPROVE") {
            if (!readiness.ready) throw new ConflictError("Financial readiness changed after submission. Request changes and resolve the blockers before approval.", { blockers: readiness.blockers });
            const tasks = await tx.unsafe<Array<{ total: number; required: number; incomplete: number }>>(
              "SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE is_required=true)::int AS required,COUNT(*) FILTER (WHERE is_required=true AND status<>'COMPLETED')::int AS incomplete FROM close_period_tasks WHERE business_id=$1 AND period=$2",
              [input.businessId, input.period],
            );
            if (!tasks[0] || Number(tasks[0].total) === 0 || Number(tasks[0].required) === 0 || Number(tasks[0].incomplete) > 0) throw new ConflictError("Required close tasks must remain complete before approval.");
          }
        } else if (input.action === "LOCK") {
          if (currentStatus !== "APPROVED") throw new ConflictError("Only an approved period can be locked.");
          if (!input.note?.trim()) throw new ValidationError("A reason is required when locking the period.");
          if (!readiness.ready) throw new ConflictError("Financial readiness changed. Review the blockers before locking.", { blockers: readiness.blockers });
          const tasks = await tx.unsafe<Array<{ incomplete: number }>>("SELECT COUNT(*) FILTER (WHERE is_required=true AND status<>'COMPLETED')::int AS incomplete FROM close_period_tasks WHERE business_id=$1 AND period=$2", [input.businessId, input.period]);
          if (Number(tasks[0]?.incomplete ?? 0) > 0) throw new ConflictError("Required close tasks are no longer complete.");
        } else if (input.action === "REOPEN") {
          if (currentStatus !== "CLOSED") throw new ConflictError("Only a locked period can be reopened.");
          if (!input.note?.trim()) throw new ValidationError("A reason is required when reopening the period.");
        }

        if (input.action === "START") {
          await tx.unsafe("UPDATE month_end_closes SET status='IN_REVIEW',notes=COALESCE($3,notes),submitted_by=NULL,submitted_at=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_by=$4,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.note, input.userId]);
        } else if (input.action === "SUBMIT") {
          await tx.unsafe("UPDATE month_end_closes SET status='READY_FOR_FILING',submitted_by=$3,submitted_at=now(),reviewed_by=NULL,reviewed_at=NULL,notes=COALESCE($4,notes),updated_by=$3,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.userId, input.note]);
        } else if (input.action === "REQUEST_CHANGES") {
          await tx.unsafe("UPDATE month_end_closes SET status='CHANGES_REQUESTED',notes=$3,reviewed_by=$4,reviewed_at=now(),updated_by=$4,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.note, input.userId]);
        } else if (input.action === "APPROVE") {
          await tx.unsafe("UPDATE month_end_closes SET status='APPROVED',reviewed_by=$3,reviewed_at=now(),notes=COALESCE($4,notes),updated_by=$3,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.userId, input.note]);
        } else if (input.action === "LOCK") {
          await tx.unsafe("UPDATE month_end_closes SET status='CLOSED',signed_off_by=$3,signed_off_at=now(),lock_reason=$4,reopen_reason=NULL,updated_by=$3,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.userId, input.note]);
        } else {
          await tx.unsafe("UPDATE month_end_closes SET status='IN_REVIEW',signed_off_by=NULL,signed_off_at=NULL,lock_reason=NULL,reopen_reason=$3,submitted_by=NULL,submitted_at=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_by=$4,updated_at=now() WHERE business_id=$1 AND period=$2", [input.businessId, input.period, input.note, input.userId]);
        }
        await audit(tx, {
          businessId: input.businessId, userId: input.userId,
          action: "MONTH_END_" + input.action,
          entityType: "MONTH_END_CLOSE",
          after: { period: input.period, fromStatus: currentStatus, status: nextStatus[input.action], note: input.note },
        });
        return { businessId: input.businessId, period: input.period, previousStatus: currentStatus, status: nextStatus[input.action] };
      });
    },
  };
}
