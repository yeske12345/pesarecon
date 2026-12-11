import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import type {
  AddDocumentFileInput,
  CreateDocumentRequestInput,
  DocumentRequestDetail,
  DocumentRequestEventRecord,
  DocumentRequestFileSummary,
  DocumentRequestFilters,
  DocumentRequestListResult,
  DocumentRequestRecord,
  DocumentRequestStorageRecord,
  DocumentRequestsRepository,
  PublicDocumentRequestRecord,
  PublicUploadResult,
} from "./document-requests.service.js";

interface AccessRow {
  canWrite: boolean;
}

interface RawRequest {
  id: string;
  businessId: string;
  customerId: string | null;
  customerName: string | null;
  title: string;
  description: string | null;
  documentCategory: DocumentRequestRecord["documentCategory"];
  period: string | null;
  dueDate: string | null;
  allowedContentTypes: DocumentRequestRecord["allowedContentTypes"];
  maxFileSizeBytes: string | number;
  maxUploads: number;
  status: DocumentRequestRecord["status"];
  expiresAt: Date | string;
  revokedAt: Date | string | null;
  createdBy: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  uploadCount: number;
  lastUploadAt: Date | string | null;
}

interface RawFile extends Omit<DocumentRequestFileSummary, "createdAt" | "sizeBytes"> {
  sizeBytes: string | number;
  createdAt: Date | string;
  storageKey: string;
}

interface RawEvent extends Omit<DocumentRequestEventRecord, "createdAt"> {
  createdAt: Date | string;
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function mapRequest(row: RawRequest): DocumentRequestRecord {
  return {
    ...row,
    maxFileSizeBytes: Number(row.maxFileSizeBytes),
    uploadCount: Number(row.uploadCount),
    expiresAt: asDate(row.expiresAt),
    revokedAt: row.revokedAt ? asDate(row.revokedAt) : null,
    createdAt: asDate(row.createdAt),
    updatedAt: asDate(row.updatedAt),
    lastUploadAt: row.lastUploadAt ? asDate(row.lastUploadAt) : null,
  } as DocumentRequestRecord;
}

function mapFile(row: RawFile): DocumentRequestFileSummary {
  return {
    id: row.id,
    businessId: row.businessId,
    documentRequestId: row.documentRequestId,
    fileName: row.fileName,
    contentType: row.contentType,
    sizeBytes: Number(row.sizeBytes),
    uploadSource: row.uploadSource,
    createdAt: asDate(row.createdAt),
  };
}

function mapEvent(row: RawEvent): DocumentRequestEventRecord {
  return { ...row, createdAt: asDate(row.createdAt) };
}

const REQUEST_COLUMNS = `
  dr.id, dr.business_id AS "businessId", dr.customer_id AS "customerId",
  c.name AS "customerName", dr.title, dr.description,
  dr.document_category AS "documentCategory", dr.period,
  dr.due_date::text AS "dueDate", dr.allowed_content_types AS "allowedContentTypes",
  dr.max_file_size_bytes::text AS "maxFileSizeBytes", dr.max_uploads AS "maxUploads",
  dr.status, dr.expires_at AS "expiresAt", dr.revoked_at AS "revokedAt",
  dr.created_by AS "createdBy", dr.created_at AS "createdAt", dr.updated_at AS "updatedAt",
  COALESCE(f.upload_count, 0)::int AS "uploadCount", f.last_upload_at AS "lastUploadAt"
`;

const REQUEST_FROM = `
  FROM document_requests dr
  LEFT JOIN customers c ON c.business_id = dr.business_id AND c.id = dr.customer_id
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS upload_count, max(created_at) AS last_upload_at
    FROM document_request_files df
    WHERE df.business_id = dr.business_id AND df.document_request_id = dr.id
  ) f ON TRUE
`;

const FILE_COLUMNS = `
  df.id, df.business_id AS "businessId", df.document_request_id AS "documentRequestId",
  df.original_filename AS "fileName", df.content_type AS "contentType",
  df.size_bytes::text AS "sizeBytes", df.file_hash AS "fileHash",
  df.uploaded_by_user_id AS "uploadedByUserId", df.upload_source AS "uploadSource",
  df.created_at AS "createdAt", df.storage_key AS "storageKey"
`;

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23503"
  );
}

export function createPostgresDocumentRequestsRepository(
  database: DatabaseClient,
  webhookPublisher?: WebhookPublisher
): DocumentRequestsRepository {
  const { sql } = database;

  async function loadAccess(
    executor: SqlExecutor,
    businessId: string,
    userId: string,
    requireWrite: boolean
  ): Promise<AccessRow | null> {
    const [row] = await executor<AccessRow[]>`
      SELECT CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')
        THEN true ELSE false END AS "canWrite"
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
      LIMIT 1
    `;
    if (!row || (requireWrite && !row.canWrite)) return null;
    return row;
  }

  async function loadRequest(
    executor: SqlExecutor,
    businessId: string,
    requestId: string
  ): Promise<DocumentRequestRecord | null> {
    const [row] = await executor<RawRequest[]>`
      SELECT ${executor.unsafe(REQUEST_COLUMNS)}
      ${executor.unsafe(REQUEST_FROM)}
      WHERE dr.business_id = ${businessId} AND dr.id = ${requestId}
      LIMIT 1
    `;
    return row ? mapRequest(row) : null;
  }

  async function loadFiles(
    executor: SqlExecutor,
    businessId: string,
    requestId: string
  ): Promise<DocumentRequestFileSummary[]> {
    const rows = await executor<RawFile[]>`
      SELECT ${executor.unsafe(FILE_COLUMNS)}
      FROM document_request_files df
      WHERE df.business_id = ${businessId} AND df.document_request_id = ${requestId}
      ORDER BY df.created_at, df.id
    `;
    return rows.map(mapFile);
  }

  return {
    async create(input) {
      try {
        return await sql.begin(async (tx) => {
          const access = await loadAccess(tx, input.businessId, input.userId, true);
          if (!access) return null;
          const [inserted] = await tx<{ id: string }[]>`
            INSERT INTO document_requests (
              business_id, customer_id, title, description, document_category, period,
              due_date, allowed_content_types, max_file_size_bytes, max_uploads,
              token_hash, status, expires_at, created_by
            ) VALUES (
              ${input.businessId}, ${input.customerId ?? null}, ${input.title},
              ${input.description ?? null}, ${input.documentCategory}, ${input.period ?? null},
              ${input.dueDate ?? null}, ${input.allowedContentTypes}::text[], ${input.maxFileSizeBytes},
              ${input.maxUploads}, ${input.tokenHash}, 'ACTIVE', ${input.expiresAt.toISOString()}::timestamptz, ${input.userId}
            )
            RETURNING id
          `;
          if (!inserted) return null;
          await tx`
            INSERT INTO document_request_events (business_id, document_request_id, event_type, actor_user_id, metadata)
            VALUES (${input.businessId}, ${inserted.id}, 'CREATED', ${input.userId},
              ${JSON.stringify({ documentCategory: input.documentCategory, period: input.period ?? null })}::jsonb)
          `;
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
            VALUES (${input.businessId}, ${input.userId}, 'DOCUMENT_REQUEST_CREATED', 'DOCUMENT_REQUEST', ${inserted.id},
              ${JSON.stringify({ title: input.title, documentCategory: input.documentCategory, period: input.period ?? null, customerId: input.customerId ?? null, dueDate: input.dueDate ?? null, expiresAt: input.expiresAt.toISOString() })}::jsonb)
          `;
          await webhookPublisher?.publish({
            businessId: input.businessId,
            eventType: "document_request.created",
            dedupeKey: ["document_request.created", inserted.id].join(":"),
            payload: { documentRequestId: inserted.id, documentCategory: input.documentCategory },
          }, tx);
          return loadRequest(tx, input.businessId, inserted.id);
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) return null;
        throw error;
      }
    },

    async list(businessId, userId, filters) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        const search = filters.search?.trim() || null;
        const status = filters.status ?? null;
        const customerId = filters.customerId ?? null;
        const offset = (filters.page - 1) * filters.pageSize;
        const rows = await tx<RawRequest[]>`
          SELECT ${tx.unsafe(REQUEST_COLUMNS)}
          ${tx.unsafe(REQUEST_FROM)}
          WHERE dr.business_id = ${businessId}
            AND (${status}::text IS NULL OR dr.status = ${status})
            AND (${customerId}::uuid IS NULL OR dr.customer_id = ${customerId})
            AND (${search}::text IS NULL OR dr.title ILIKE ${"%" + (search ?? "") + "%"} OR COALESCE(c.name,'') ILIKE ${"%" + (search ?? "") + "%"})
          ORDER BY dr.created_at DESC, dr.id DESC
          LIMIT ${filters.pageSize} OFFSET ${offset}
        `;
        const [count] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total
          FROM document_requests dr
          LEFT JOIN customers c ON c.business_id = dr.business_id AND c.id = dr.customer_id
          WHERE dr.business_id = ${businessId}
            AND (${status}::text IS NULL OR dr.status = ${status})
            AND (${customerId}::uuid IS NULL OR dr.customer_id = ${customerId})
            AND (${search}::text IS NULL OR dr.title ILIKE ${"%" + (search ?? "") + "%"} OR COALESCE(c.name,'') ILIKE ${"%" + (search ?? "") + "%"})
        `;
        const result: DocumentRequestListResult = {
          items: rows.map(mapRequest),
          total: count?.total ?? 0,
          page: filters.page,
          pageSize: filters.pageSize,
        };
        return result;
      });
    },

    async find(businessId, requestId, userId) {
      const access = await sql.begin(async (tx) => loadAccess(tx, businessId, userId, false));
      if (!access) return null;
      const [request] = await sql<RawRequest[]>`
        SELECT ${sql.unsafe(REQUEST_COLUMNS)}
        ${sql.unsafe(REQUEST_FROM)}
        WHERE dr.business_id = ${businessId} AND dr.id = ${requestId}
        LIMIT 1
      `;
      if (!request) return null;
      const [files, events] = await Promise.all([
        sql<RawFile[]>`
          SELECT ${sql.unsafe(FILE_COLUMNS)}
          FROM document_request_files df
          WHERE df.business_id = ${businessId} AND df.document_request_id = ${requestId}
          ORDER BY df.created_at DESC, df.id DESC
        `,
        sql<RawEvent[]>`
          SELECT id, event_type AS "eventType", actor_user_id AS "actorUserId", metadata, created_at AS "createdAt"
          FROM document_request_events
          WHERE business_id = ${businessId} AND document_request_id = ${requestId}
          ORDER BY created_at DESC, id DESC
          LIMIT 50
        `,
      ]);
      const detail: DocumentRequestDetail = {
        ...mapRequest(request),
        files: files.map(mapFile),
        events: events.map(mapEvent),
      };
      return detail;
    },

    async revoke(businessId, requestId, userId) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, true);
        if (!access) return null;
        const [updated] = await tx<{ id: string }[]>`
          UPDATE document_requests
          SET status = 'REVOKED', revoked_at = now(), revoked_by = ${userId}, updated_at = now()
          WHERE business_id = ${businessId} AND id = ${requestId} AND status = 'ACTIVE'
          RETURNING id
        `;
        if (!updated) return null;
        await tx`
          INSERT INTO document_request_events (business_id, document_request_id, event_type, actor_user_id)
          VALUES (${businessId}, ${requestId}, 'REVOKED', ${userId})
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${businessId}, ${userId}, 'DOCUMENT_REQUEST_REVOKED', 'DOCUMENT_REQUEST', ${requestId},
            ${JSON.stringify({ status: "REVOKED" })}::jsonb)
        `;
        return loadRequest(tx, businessId, requestId);
      });
    },

    async rotateToken(businessId, requestId, userId, tokenHash, expiresAt) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, true);
        if (!access) return null;
        const [updated] = await tx<{ id: string }[]>`
          UPDATE document_requests
          SET token_hash = ${tokenHash}, expires_at = ${expiresAt.toISOString()}::timestamptz,
              updated_at = now()
          WHERE business_id = ${businessId} AND id = ${requestId} AND status = 'ACTIVE'
          RETURNING id
        `;
        if (!updated) return null;
        await tx`
          INSERT INTO document_request_events (business_id, document_request_id, event_type, actor_user_id, metadata)
          VALUES (${businessId}, ${requestId}, 'CREATED', ${userId}, ${JSON.stringify({ rotated: true })}::jsonb)
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, metadata)
          VALUES (${businessId}, ${userId}, 'DOCUMENT_REQUEST_TOKEN_REGENERATED', 'DOCUMENT_REQUEST', ${requestId},
            ${JSON.stringify({ expiresAt: expiresAt.toISOString() })}::jsonb)
        `;
        return loadRequest(tx, businessId, requestId);
      });
    },

    async findPublicByHash(tokenHash, now) {
      await sql`
        UPDATE document_requests
        SET status = 'EXPIRED', updated_at = now()
        WHERE token_hash = ${tokenHash} AND status = 'ACTIVE' AND expires_at <= ${now.toISOString()}::timestamptz
      `;
      const [request] = await sql<RawRequest[]>`
        SELECT ${sql.unsafe(REQUEST_COLUMNS)}
        ${sql.unsafe(REQUEST_FROM)}
        WHERE dr.token_hash = ${tokenHash} AND dr.status = 'ACTIVE' AND dr.expires_at > ${now.toISOString()}::timestamptz
        LIMIT 1
      `;
      if (!request) return null;
      const mapped = mapRequest(request);
      const [business] = await sql<{ name: string }[]>`
        SELECT name FROM businesses WHERE id = ${mapped.businessId} LIMIT 1
      `;
      const files = await loadFiles(sql, mapped.businessId, mapped.id);
      const publicRecord: PublicDocumentRequestRecord = {
        title: mapped.title,
        description: mapped.description,
        documentCategory: mapped.documentCategory,
        period: mapped.period,
        dueDate: mapped.dueDate,
        allowedContentTypes: mapped.allowedContentTypes,
        maxFileSizeBytes: mapped.maxFileSizeBytes,
        maxUploads: mapped.maxUploads,
        uploadCount: mapped.uploadCount,
        expiresAt: mapped.expiresAt,
        businessName: business?.name ?? "Client business",
        customerName: mapped.customerName,
        files: files.map((file) => ({
          fileName: file.fileName,
          contentType: file.contentType,
          sizeBytes: file.sizeBytes,
          createdAt: file.createdAt,
        })),
      };
      return publicRecord;
    },

    async addFile(input: AddDocumentFileInput) {
      return sql.begin(async (tx): Promise<PublicUploadResult | null> => {
        let requestId: string | null = null;
        let businessId: string | null = null;
        if (input.tokenHash) {
          const [row] = await tx<{ id: string; businessId: string; maxUploads: number }[]>`
            SELECT id, business_id AS "businessId", max_uploads AS "maxUploads"
            FROM document_requests
            WHERE token_hash = ${input.tokenHash} AND status = 'ACTIVE' AND expires_at > now()
            FOR UPDATE
          `;
          if (!row) return null;
          requestId = row.id;
          businessId = row.businessId;
        } else {
          if (!input.businessId || !input.documentRequestId) return null;
          const access = await loadAccess(tx, input.businessId, input.userId ?? "", true);
          if (!access) return null;
          const [row] = await tx<{ id: string; businessId: string; maxUploads: number }[]>`
            SELECT id, business_id AS "businessId", max_uploads AS "maxUploads"
            FROM document_requests
            WHERE business_id = ${input.businessId} AND id = ${input.documentRequestId}
              AND status = 'ACTIVE' AND expires_at > now()
            FOR UPDATE
          `;
          if (!row) return null;
          requestId = row.id;
          businessId = row.businessId;
        }
        const [count] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total FROM document_request_files
          WHERE business_id = ${businessId} AND document_request_id = ${requestId}
        `;
        const [requestRow] = await tx<{ maxUploads: number }[]>`
          SELECT max_uploads AS "maxUploads" FROM document_requests
          WHERE business_id = ${businessId} AND id = ${requestId}
        `;
        if ((count?.total ?? 0) >= (requestRow?.maxUploads ?? 0)) {
          return { status: "LIMIT" };
        }
        const [file] = await tx<RawFile[]>`
          INSERT INTO document_request_files (
            business_id, document_request_id, storage_key, original_filename,
            content_type, file_hash, size_bytes, uploaded_by_user_id, upload_source
          ) VALUES (
            ${businessId}, ${requestId}, ${input.storageKey}, ${input.fileName},
            ${input.contentType}, ${input.fileHash}, ${input.sizeBytes},
            ${input.userId ?? null}, ${input.uploadSource}
          )
          RETURNING id, business_id AS "businessId", document_request_id AS "documentRequestId",
            original_filename AS "fileName", content_type AS "contentType",
            size_bytes::text AS "sizeBytes", file_hash AS "fileHash",
            uploaded_by_user_id AS "uploadedByUserId", upload_source AS "uploadSource",
            created_at AS "createdAt", storage_key AS "storageKey"
        `;
        if (!file) return null;
        await tx`
          INSERT INTO document_request_events (business_id, document_request_id, event_type, actor_user_id, metadata)
          VALUES (${businessId}, ${requestId}, 'UPLOADED', ${input.userId ?? null},
            ${JSON.stringify({ fileId: file.id, fileName: file.fileName, sizeBytes: input.sizeBytes, source: input.uploadSource })}::jsonb)
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, metadata)
          VALUES (${businessId}, ${input.userId ?? null}, 'DOCUMENT_REQUEST_FILE_UPLOADED', 'DOCUMENT_REQUEST', ${requestId},
            ${JSON.stringify({ fileId: file.id, fileName: file.fileName, contentType: input.contentType, sizeBytes: input.sizeBytes, source: input.uploadSource })}::jsonb)
        `;
        return { status: "OK", file: mapFile(file) };
      });
    },

    async findFile(businessId, requestId, fileId, userId) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        const [row] = await tx<RawFile[]>`
          SELECT ${tx.unsafe(FILE_COLUMNS)}
          FROM document_request_files df
          WHERE df.business_id = ${businessId} AND df.document_request_id = ${requestId} AND df.id = ${fileId}
          LIMIT 1
        `;
        if (!row) return null;
        return { ...mapFile(row), storageKey: row.storageKey } satisfies DocumentRequestStorageRecord;
      });
    },

    async listFiles(businessId, requestId, userId) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        return loadFiles(tx, businessId, requestId);
      });
    },
  };
}
