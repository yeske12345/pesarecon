import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { ConflictError, ValidationError, type ExceptionStatus, type ExceptionType } from "@ujumu/shared";

export interface ExceptionFilters { status?: ExceptionStatus; type?: ExceptionType; }
export interface ExceptionView {
  id: string; businessId: string; reconciliationRunId: string | null; transactionId: string | null;
  invoiceId: string | null; exceptionType: ExceptionType; status: ExceptionStatus; priority: string;
  description: string; resolutionNote: string | null; assignedTo: string | null; assignedToName: string | null;
  resolvedBy: string | null; createdAt: string; resolvedAt: string | null;
}
export interface ExceptionsRepository {
  listForBusiness(businessId: string, userId: string, filters?: ExceptionFilters): Promise<ExceptionView[] | null>;
  assign(input: {businessId:string;exceptionId:string;userId:string;assignedTo:string}): Promise<ExceptionView | null>;
  resolve(input: {businessId:string;exceptionId:string;userId:string;note:string;status:"RESOLVED"|"DISMISSED"}): Promise<ExceptionView | null>;
}
type Row = Record<string, unknown>;
function map(row: Row): ExceptionView {
  const date = (value: unknown) => value == null ? null : new Date(value as Date | string).toISOString();
  return {
    id:String(row.id), businessId:String(row.businessId), reconciliationRunId:row.reconciliationRunId == null ? null : String(row.reconciliationRunId),
    transactionId:row.transactionId == null ? null : String(row.transactionId), invoiceId:row.invoiceId == null ? null : String(row.invoiceId),
    exceptionType:row.exceptionType as ExceptionType, status:row.status as ExceptionStatus, priority:String(row.priority),
    description:String(row.description), resolutionNote:row.resolutionNote == null ? null : String(row.resolutionNote),
    assignedTo:row.assignedTo == null ? null : String(row.assignedTo), assignedToName:row.assignedToName == null ? null : String(row.assignedToName),
    resolvedBy:row.resolvedBy == null ? null : String(row.resolvedBy), createdAt:date(row.createdAt)!, resolvedAt:date(row.resolvedAt),
  };
}
const select = "e.id,e.business_id AS \"businessId\",e.reconciliation_run_id AS \"reconciliationRunId\",e.transaction_id AS \"transactionId\",e.invoice_id AS \"invoiceId\",e.exception_type AS \"exceptionType\",e.status,e.priority,e.description,e.resolution_note AS \"resolutionNote\",e.assigned_to AS \"assignedTo\",u.full_name AS \"assignedToName\",e.resolved_by AS \"resolvedBy\",e.created_at AS \"createdAt\",e.resolved_at AS \"resolvedAt\"";

export function createPostgresExceptionsRepository(database: DatabaseClient, webhookPublisher?: WebhookPublisher): ExceptionsRepository {
  const {sql} = database;
  async function canRead(executor: SqlExecutor, businessId: string, userId: string) {
    const rows = await executor.unsafe("SELECT true AS allowed FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$1 LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$1 WHERE b.id=$2 AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1",[userId,businessId]);
    return rows.length > 0;
  }
  async function canManage(executor: SqlExecutor, businessId: string, userId: string) {
    const rows = await executor.unsafe("SELECT true AS allowed FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$1 LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$1 WHERE b.id=$2 AND b.is_active=true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1",[userId,businessId]);
    return rows.length > 0;
  }
  async function getOne(executor: SqlExecutor, businessId: string, exceptionId: string) {
    const rows = await executor.unsafe<Row[]>("SELECT "+select+" FROM exceptions e LEFT JOIN users u ON u.id=e.assigned_to WHERE e.business_id=$1 AND e.id=$2 LIMIT 1",[businessId,exceptionId]);
    return rows[0] ? map(rows[0]) : null;
  }
  return {
    async listForBusiness(businessId,userId,filters={}) {
      if (!(await canRead(sql,businessId,userId))) return null;
      const rows = await sql.unsafe<Row[]>(
        "SELECT "+select+" FROM exceptions e LEFT JOIN users u ON u.id=e.assigned_to WHERE e.business_id=$1 AND ($2::varchar IS NULL OR e.status=$2) AND ($3::varchar IS NULL OR e.exception_type=$3) ORDER BY CASE e.priority WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END,e.created_at DESC,e.id LIMIT 200",
        [businessId,filters.status ?? null,filters.type ?? null]
      );
      return rows.map(map);
    },
    async assign(input) {
      return sql.begin(async (tx) => {
        if (!(await canManage(tx,input.businessId,input.userId))) return null;
        const currentRows = await tx.unsafe<{status:string}[]>("SELECT status FROM exceptions WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.exceptionId]);
        const current = currentRows[0];
        if (!current) return null;
        if (!["OPEN","IN_REVIEW"].includes(current.status)) throw new ConflictError("Only open or in-review exceptions can be assigned.");
        const targetRows = await tx.unsafe(
          "SELECT true AS allowed FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$2 LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2 WHERE b.id=$1 AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1",
          [input.businessId,input.assignedTo]
        );
        if (!targetRows.length) throw new ValidationError("The assignee must be a member of this business workspace.");
        await tx.unsafe("UPDATE exceptions SET assigned_to=$3,status='IN_REVIEW' WHERE business_id=$1 AND id=$2",[input.businessId,input.exceptionId,input.assignedTo]);
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,'EXCEPTION_ASSIGNED','EXCEPTION',$3,$4::jsonb)",[input.businessId,input.userId,input.exceptionId,JSON.stringify({assignedTo:input.assignedTo,status:"IN_REVIEW"})]);
        await webhookPublisher?.publish({
          businessId: input.businessId,
          eventType: "exception.assigned",
          dedupeKey: ["exception.assigned", input.exceptionId, input.assignedTo].join(":"),
          payload: { exceptionId: input.exceptionId, assignedTo: input.assignedTo, status: "IN_REVIEW" },
        }, tx);
        return getOne(tx,input.businessId,input.exceptionId);
      });
    },
    async resolve(input) {
      const note=input.note.trim();
      if (note.length<3 || note.length>1000) throw new ValidationError("A resolution note between 3 and 1000 characters is required.");
      return sql.begin(async (tx) => {
        if (!(await canManage(tx,input.businessId,input.userId))) return null;
        const currentRows = await tx.unsafe<{status:string}[]>("SELECT status FROM exceptions WHERE business_id=$1 AND id=$2 FOR UPDATE",[input.businessId,input.exceptionId]);
        const current = currentRows[0];
        if (!current) return null;
        if (!["OPEN","IN_REVIEW"].includes(current.status)) throw new ConflictError("Only open or in-review exceptions can be resolved or dismissed.");
        await tx.unsafe("UPDATE exceptions SET status=$3,resolution_note=$4,resolved_by=$5,resolved_at=now() WHERE business_id=$1 AND id=$2",[input.businessId,input.exceptionId,input.status,note,input.userId]);
        await tx.unsafe("INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES ($1,$2,$3,'EXCEPTION',$4,$5::jsonb)",[input.businessId,input.userId,input.status==="RESOLVED"?"EXCEPTION_RESOLVED":"EXCEPTION_DISMISSED",input.exceptionId,JSON.stringify({status:input.status,resolutionNote:note})]);
        return getOne(tx,input.businessId,input.exceptionId);
      });
    },
  };
}
