import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError, type ExceptionStatus, type ExceptionType } from "@ujumu/shared";
import { createHash } from "node:crypto";

export type BulkExceptionAction = "ASSIGN" | "RESOLVE" | "DISMISS";

export interface BulkExceptionInput {
  businessId: string;
  userId: string;
  idempotencyKey: string;
  action: BulkExceptionAction;
  exceptionIds: string[];
  assignedTo?: string;
  note?: string;
}

export interface BulkExceptionView {
  id: string; businessId: string; reconciliationRunId: string | null; transactionId: string | null;
  invoiceId: string | null; exceptionType: ExceptionType; status: ExceptionStatus; priority: string;
  description: string; resolutionNote: string | null; assignedTo: string | null; assignedToName: string | null;
  resolvedBy: string | null; createdAt: string; resolvedAt: string | null;
}
export interface BulkExceptionOutcome {
  exceptionId: string;
  status: "SUCCEEDED" | "SKIPPED" | "FAILED";
  message: string;
  exception?: BulkExceptionView;
}
export interface BulkExceptionResult {
  operationId: string;
  action: BulkExceptionAction;
  outcomes: BulkExceptionOutcome[];
  succeeded: number;
  failed: number;
  replayed: boolean;
}

export interface BulkExceptionsRepository {
  execute(input: BulkExceptionInput): Promise<BulkExceptionResult | null>;
}

type Row = Record<string, unknown>;
const select = `e.id,e.business_id AS "businessId",e.reconciliation_run_id AS "reconciliationRunId",e.transaction_id AS "transactionId",e.invoice_id AS "invoiceId",e.exception_type AS "exceptionType",e.status,e.priority,e.description,e.resolution_note AS "resolutionNote",e.assigned_to AS "assignedTo",u.full_name AS "assignedToName",e.resolved_by AS "resolvedBy",e.created_at AS "createdAt",e.resolved_at AS "resolvedAt"`;

function map(row: Row): BulkExceptionView {
  const date = (value: unknown) => value == null ? null : new Date(value as Date | string).toISOString();
  return {
    id: String(row.id), businessId: String(row.businessId), reconciliationRunId: row.reconciliationRunId == null ? null : String(row.reconciliationRunId),
    transactionId: row.transactionId == null ? null : String(row.transactionId), invoiceId: row.invoiceId == null ? null : String(row.invoiceId),
    exceptionType: row.exceptionType as ExceptionType, status: row.status as ExceptionStatus, priority: String(row.priority),
    description: String(row.description), resolutionNote: row.resolutionNote == null ? null : String(row.resolutionNote),
    assignedTo: row.assignedTo == null ? null : String(row.assignedTo), assignedToName: row.assignedToName == null ? null : String(row.assignedToName),
    resolvedBy: row.resolvedBy == null ? null : String(row.resolvedBy), createdAt: date(row.createdAt)!, resolvedAt: date(row.resolvedAt),
  };
}

interface StoredResult { action: BulkExceptionAction; outcomes: BulkExceptionOutcome[]; succeeded: number; failed: number; }
interface OperationRow { id: string; requestHash: string; status: string; response: StoredResult | null; }

export function createPostgresBulkExceptionsRepository(database: DatabaseClient): BulkExceptionsRepository {
  const { sql } = database;

  async function canManage(executor: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await executor`SELECT 1 FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`;
    return rows.length > 0;
  }

  async function getOne(executor: SqlExecutor, businessId: string, exceptionId: string): Promise<BulkExceptionView | null> {
    const rows = await executor.unsafe<Row[]>("SELECT " + select + " FROM exceptions e LEFT JOIN users u ON u.id=e.assigned_to WHERE e.business_id=$1 AND e.id=$2 LIMIT 1", [businessId, exceptionId]);
    return rows[0] ? map(rows[0]) : null;
  }

  return {
    async execute(input) {
      const exceptionIds = [...new Set(input.exceptionIds)].sort();
      const requestHash = createHash("sha256").update(JSON.stringify({
        action: input.action,
        exceptionIds,
        assignedTo: input.assignedTo ?? null,
        note: input.note ?? null,
      })).digest("hex");

      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;

        const [created] = await tx<Array<{ id: string }>>`
          INSERT INTO bulk_operations (business_id, idempotency_key, operation_type, request_hash, status, actor_user_id)
          VALUES (${input.businessId}, ${input.idempotencyKey}, 'BULK_EXCEPTIONS', ${requestHash}, 'PENDING', ${input.userId})
          ON CONFLICT DO NOTHING
          RETURNING id
        `;
        if (!created) {
          const [existing] = await tx<OperationRow[]>`
            SELECT id, request_hash AS "requestHash", status, response
            FROM bulk_operations WHERE business_id = ${input.businessId} AND idempotency_key = ${input.idempotencyKey} FOR UPDATE
          `;
          if (!existing) throw new ConflictError("The idempotency key could not be matched to an operation.");
          if (existing.requestHash !== requestHash) throw new ConflictError("This idempotency key was already used for a different bulk request.");
          if (existing.status !== "COMPLETED" || !existing.response) throw new ConflictError("This bulk request is still being processed. Retry shortly.");
          return { operationId: existing.id, ...existing.response, replayed: true };
        }

        if (input.action === "ASSIGN" && input.assignedTo) {
          const target = await tx`SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.assignedTo}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.assignedTo}
            WHERE b.id = ${input.businessId} AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`;
          if (!target.length) throw new ConflictError("The assignee must be a member of this business workspace.");
        }

        const currentRows = await tx<Array<{ id: string; status: string }>>`
          SELECT id, status FROM exceptions WHERE business_id = ${input.businessId} AND id = ANY(${exceptionIds}::uuid[])
          ORDER BY id FOR UPDATE
        `;
        const current = new Map(currentRows.map((row) => [row.id, row.status]));
        const outcomes: BulkExceptionOutcome[] = [];

        for (const exceptionId of exceptionIds) {
          const status = current.get(exceptionId);
          if (!status) {
            outcomes.push({ exceptionId, status: "FAILED", message: "Exception not found in this business." });
            continue;
          }
          if (status !== "OPEN" && status !== "IN_REVIEW") {
            outcomes.push({ exceptionId, status: "SKIPPED", message: `Exception is already ${status.toLowerCase()}.` });
            continue;
          }
          if (input.action === "ASSIGN") {
            await tx`UPDATE exceptions SET assigned_to = ${input.assignedTo!}, status = 'IN_REVIEW' WHERE business_id = ${input.businessId} AND id = ${exceptionId}`;
            await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
              VALUES (${input.businessId}, ${input.userId}, 'EXCEPTION_ASSIGNED', 'EXCEPTION', ${exceptionId}, ${JSON.stringify({ assignedTo: input.assignedTo, status: "IN_REVIEW", bulk: true })}::jsonb)`;
          } else {
            const nextStatus = input.action === "RESOLVE" ? "RESOLVED" : "DISMISSED";
            await tx`UPDATE exceptions SET status = ${nextStatus}, resolution_note = ${input.note!}, resolved_by = ${input.userId}, resolved_at = now()
              WHERE business_id = ${input.businessId} AND id = ${exceptionId}`;
            await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
              VALUES (${input.businessId}, ${input.userId}, ${nextStatus === "RESOLVED" ? "EXCEPTION_RESOLVED" : "EXCEPTION_DISMISSED"}, 'EXCEPTION', ${exceptionId},
                ${JSON.stringify({ status: nextStatus, resolutionNote: input.note, bulk: true })}::jsonb)`;
          }
          const exception = await getOne(tx, input.businessId, exceptionId);
          outcomes.push({ exceptionId, status: "SUCCEEDED", message: input.action === "ASSIGN" ? "Assigned for review." : input.action === "RESOLVE" ? "Resolved." : "Dismissed.", ...(exception ? { exception } : {}) });
        }

        const result: StoredResult = {
          action: input.action,
          outcomes,
          succeeded: outcomes.filter((item) => item.status === "SUCCEEDED").length,
          failed: outcomes.filter((item) => item.status !== "SUCCEEDED").length,
        };
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'BULK_EXCEPTION_OPERATION', 'BUSINESS', ${input.businessId},
            ${JSON.stringify({ operationId: created.id, action: input.action, requested: exceptionIds.length, succeeded: result.succeeded, failed: result.failed })}::jsonb)`;
        await tx`UPDATE bulk_operations SET status = 'COMPLETED', response = ${JSON.stringify(result)}::jsonb, completed_at = now() WHERE id = ${created.id}`;
        return { operationId: created.id, ...result, replayed: false };
      });
    },
  };
}
