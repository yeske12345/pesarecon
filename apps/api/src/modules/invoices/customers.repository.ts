import type { DatabaseClient } from "@ujumu/database";
import type { CustomersRepository, CustomerRecord } from "./customers.service.js";

function dates(row: CustomerRecord): CustomerRecord {
  return { ...row, createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt), updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt), archivedAt: row.archivedAt ? (row.archivedAt instanceof Date ? row.archivedAt : new Date(row.archivedAt)) : null };
}

export function createPostgresCustomersRepository(database: DatabaseClient): CustomersRepository {
  const { sql } = database;
  return {
    async listForBusiness(businessId, userId, search, includeArchived = false) {
      const access = await sql<Array<{ id: string }>>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      if (!access.length) return null;
      const rows = await sql<CustomerRecord[]>`
        SELECT id, business_id AS "businessId", name, phone, email,
          external_reference AS "externalReference", archived_at AS "archivedAt", created_at AS "createdAt", updated_at AS "updatedAt"
        FROM customers WHERE business_id = ${businessId}
          AND (${includeArchived} OR archived_at IS NULL)
          AND (${search ?? null}::text IS NULL OR name ILIKE ${`%${search ?? ""}%`} OR COALESCE(phone, '') ILIKE ${`%${search ?? ""}%`} OR COALESCE(email, '') ILIKE ${`%${search ?? ""}%`} OR COALESCE(external_reference, '') ILIKE ${`%${search ?? ""}%`})
        ORDER BY archived_at NULLS FIRST, lower(name), id
      `;
      return rows.map(dates);
    },
    async createForBusiness(input) {
      const [row] = await sql<CustomerRecord[]>`
        INSERT INTO customers (business_id, name, phone, email, external_reference)
        SELECT b.id, ${input.name}, ${input.phone ?? null}, ${input.email ?? null}, ${input.externalReference ?? null}
        FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
        WHERE b.id = ${input.businessId} AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
        RETURNING id, business_id AS "businessId", name, phone, email,
          external_reference AS "externalReference", created_at AS "createdAt", updated_at AS "updatedAt"
      `;
      return row ? dates(row) : null;
    },
    async archiveForBusiness(input) {
      const [row] = await sql<CustomerRecord[]>`
        UPDATE customers c SET archived_at = now(), updated_at = now()
        WHERE c.business_id = ${input.businessId} AND c.id = ${input.customerId} AND c.archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            WHERE b.id = c.business_id AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          )
        RETURNING c.id, c.business_id AS "businessId", c.name, c.phone, c.email,
          c.external_reference AS "externalReference", c.archived_at AS "archivedAt", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
      `;
      return row ? dates(row) : null;
    },
    async restoreForBusiness(input) {
      const [row] = await sql<CustomerRecord[]>`
        UPDATE customers c SET archived_at = NULL, updated_at = now()
        WHERE c.business_id = ${input.businessId} AND c.id = ${input.customerId} AND c.archived_at IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            WHERE b.id = c.business_id AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          )
        RETURNING c.id, c.business_id AS "businessId", c.name, c.phone, c.email,
          c.external_reference AS "externalReference", c.archived_at AS "archivedAt", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
      `;
      return row ? dates(row) : null;
    },
    async updateForBusiness(input) {
      const [row] = await sql<CustomerRecord[]>`
        UPDATE customers c SET
          name = COALESCE(${input.changes.name ?? null}, c.name),
          phone = CASE WHEN ${Object.hasOwn(input.changes, "phone")} THEN ${input.changes.phone ?? null} ELSE c.phone END,
          email = CASE WHEN ${Object.hasOwn(input.changes, "email")} THEN ${input.changes.email ?? null} ELSE c.email END,
          external_reference = CASE WHEN ${Object.hasOwn(input.changes, "externalReference")} THEN ${input.changes.externalReference ?? null} ELSE c.external_reference END,
          updated_at = now()
        WHERE c.business_id = ${input.businessId} AND c.id = ${input.customerId} AND c.archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM businesses b
            INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
            LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
            WHERE b.id = c.business_id AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          )
        RETURNING c.id, c.business_id AS "businessId", c.name, c.phone, c.email,
          c.external_reference AS "externalReference", c.archived_at AS "archivedAt", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
      `;
      return row ? dates(row) : null;
    },
  };
}
