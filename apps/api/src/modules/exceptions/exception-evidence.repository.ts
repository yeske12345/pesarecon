import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError, ValidationError } from "@ujumu/shared";

export interface ExceptionEvidenceSummary {
  id: string;
  businessId: string;
  exceptionId: string;
  fileName: string;
  contentType: string;
  fileHash: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: Date;
  voidedAt: Date | null;
  voidedBy: string | null;
  voidReason: string | null;
}
export interface ExceptionEvidenceStorageRecord extends ExceptionEvidenceSummary {
  storageKey: string;
}
export interface ExceptionEvidenceRepository {
  list(businessId: string, exceptionId: string, userId: string): Promise<ExceptionEvidenceSummary[] | null>;
  add(input: {
    businessId: string; exceptionId: string; userId: string; storageKey: string;
    fileName: string; contentType: string; fileHash: string; sizeBytes: number;
  }): Promise<ExceptionEvidenceSummary | null>;
  findFile(businessId: string, exceptionId: string, fileId: string, userId: string): Promise<ExceptionEvidenceStorageRecord | null>;
  voidFile(input: { businessId: string; exceptionId: string; fileId: string; userId: string; reason: string }): Promise<ExceptionEvidenceSummary | null>;
}

interface Row extends Record<string, unknown> {
  id: string; businessId: string; exceptionId: string; storageKey: string;
  fileName: string; contentType: string; fileHash: string; sizeBytes: number|string;
  uploadedBy: string; createdAt: Date|string; voidedAt: Date|string|null;
  voidedBy: string|null; voidReason: string|null;
}
const COLUMNS = `id,business_id AS "businessId",exception_id AS "exceptionId",
  storage_key AS "storageKey",original_filename AS "fileName",content_type AS "contentType",
  file_hash AS "fileHash",size_bytes AS "sizeBytes",uploaded_by AS "uploadedBy",
  created_at AS "createdAt",voided_at AS "voidedAt",voided_by AS "voidedBy",void_reason AS "voidReason"`;

function map(row: Row): ExceptionEvidenceSummary {
  return {
    id: row.id, businessId: row.businessId, exceptionId: row.exceptionId,
    fileName: row.fileName, contentType: row.contentType, fileHash: row.fileHash,
    sizeBytes: Number(row.sizeBytes), uploadedBy: row.uploadedBy,
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
    voidedAt: row.voidedAt == null ? null : row.voidedAt instanceof Date ? row.voidedAt : new Date(row.voidedAt),
    voidedBy: row.voidedBy, voidReason: row.voidReason,
  };
}
async function canRead(tx: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
  const rows = await tx.unsafe<{ allowed: boolean }[]>(
    `SELECT true AS allowed FROM businesses b
     JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$2
     LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2
     WHERE b.id=$1 AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1`,
    [businessId,userId]
  );
  return rows.length > 0;
}
async function canManage(tx: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
  const rows = await tx.unsafe<{ allowed: boolean }[]>(
    `SELECT true AS allowed FROM businesses b
     JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$2
     LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2
     WHERE b.id=$1 AND b.is_active=true
       AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`,
    [businessId,userId]
  );
  return rows.length > 0;
}
function mapRows(rows: Row[]): ExceptionEvidenceSummary[] {
  return rows.map(map);
}

export function createPostgresExceptionEvidenceRepository(database: DatabaseClient): ExceptionEvidenceRepository {
  const { sql } = database;
  return {
    async list(businessId,exceptionId,userId) {
      if (!await canRead(sql,businessId,userId)) return null;
      const [exception] = await sql.unsafe<{id:string}[]>(
        "SELECT id FROM exceptions WHERE business_id=$1 AND id=$2",
        [businessId,exceptionId]
      );
      if (!exception) return null;
      const rows = await sql.unsafe<Row[]>(
        `SELECT ${COLUMNS} FROM exception_evidence
         WHERE business_id=$1 AND exception_id=$2 AND voided_at IS NULL
         ORDER BY created_at,id`,
        [businessId,exceptionId]
      );
      return mapRows(rows);
    },

    async add(input) {
      return sql.begin(async (tx) => {
        if (!await canManage(tx,input.businessId,input.userId)) return null;
        const [exception] = await tx.unsafe<{status:string}[]>(
          "SELECT status FROM exceptions WHERE business_id=$1 AND id=$2 FOR UPDATE",
          [input.businessId,input.exceptionId]
        );
        if (!exception) return null;
        if (!["OPEN","IN_REVIEW"].includes(exception.status)) {
          throw new ConflictError("Evidence can only be added while an exception is open or in review.");
        }
        const [row] = await tx.unsafe<Row[]>(
          `INSERT INTO exception_evidence
            (business_id,exception_id,storage_key,original_filename,content_type,file_hash,size_bytes,uploaded_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING ${COLUMNS}`,
          [input.businessId,input.exceptionId,input.storageKey,input.fileName,input.contentType,input.fileHash,input.sizeBytes,input.userId]
        );
        if (!row) return null;
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data)
           VALUES ($1,$2,'EXCEPTION_EVIDENCE_UPLOADED','EXCEPTION',$3,$4::jsonb)`,
          [input.businessId,input.userId,input.exceptionId,JSON.stringify({
            evidenceId:row.id,fileName:input.fileName,contentType:input.contentType,sizeBytes:input.sizeBytes,fileHash:input.fileHash,
          })]
        );
        return map(row);
      });
    },

    async findFile(businessId,exceptionId,fileId,userId) {
      if (!await canRead(sql,businessId,userId)) return null;
      const rows = await sql.unsafe<Row[]>(
        `SELECT ${COLUMNS} FROM exception_evidence
         WHERE business_id=$1 AND exception_id=$2 AND id=$3 AND voided_at IS NULL LIMIT 1`,
        [businessId,exceptionId,fileId]
      );
      return rows[0] ? { ...map(rows[0]), storageKey:rows[0].storageKey } : null;
    },

    async voidFile(input) {
      const reason = input.reason.trim();
      if (reason.length < 3 || reason.length > 1_000) throw new ValidationError("A reason between 3 and 1000 characters is required.");
      return sql.begin(async (tx) => {
        if (!await canManage(tx,input.businessId,input.userId)) return null;
        const rows = await tx.unsafe<Row[]>(
          `UPDATE exception_evidence
           SET voided_at=now(),voided_by=$4,void_reason=$5
           WHERE business_id=$1 AND exception_id=$2 AND id=$3 AND voided_at IS NULL
           RETURNING ${COLUMNS}`,
          [input.businessId,input.exceptionId,input.fileId,input.userId,reason]
        );
        const row = rows[0];
        if (!row) return null;
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data)
           VALUES ($1,$2,'EXCEPTION_EVIDENCE_VOIDED','EXCEPTION',$3,$4::jsonb)`,
          [input.businessId,input.userId,input.exceptionId,JSON.stringify({ evidenceId:input.fileId,reason,retained:true })]
        );
        return map(row);
      });
    },
  };
}

export type ExceptionEvidenceRepositoryType = ReturnType<typeof createPostgresExceptionEvidenceRepository>;
