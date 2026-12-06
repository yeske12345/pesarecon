import type { DatabaseClient } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { normalizeAlias } from "@ujumu/reconciliation";
import {
  buildCustomerImportLookup,
  classifyCustomerImportRows,
  customerContactKeySet,
  type CustomerContactLookup,
  type CustomerContactValues,
  type NormalizedCustomerImportRow,
} from "./customer-import-validator.js";
import type { CustomersRepository, CustomerRecord, CustomerImportInsertResult, CustomerAliasRecord } from "./customers.service.js";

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
        SELECT c.id, c.business_id AS "businessId", c.name, c.phone, c.email,
          c.external_reference AS "externalReference", COALESCE(alias.aliases, ARRAY[]::text[]) AS aliases,
          c.archived_at AS "archivedAt", c.created_at AS "createdAt", c.updated_at AS "updatedAt"
        FROM customers c
        LEFT JOIN LATERAL (
          SELECT array_agg(ca.alias ORDER BY lower(ca.alias), ca.alias) AS aliases
          FROM customer_aliases ca WHERE ca.business_id = c.business_id AND ca.customer_id = c.id
        ) alias ON true
        WHERE c.business_id = ${businessId}
          AND (${includeArchived} OR c.archived_at IS NULL)
          AND (${search ?? null}::text IS NULL OR c.name ILIKE ${`%${search ?? ""}%`} OR COALESCE(c.phone, '') ILIKE ${`%${search ?? ""}%`} OR COALESCE(c.email, '') ILIKE ${`%${search ?? ""}%`} OR COALESCE(c.external_reference, '') ILIKE ${`%${search ?? ""}%`}
            OR EXISTS (SELECT 1 FROM customer_aliases ca WHERE ca.business_id = c.business_id AND ca.customer_id = c.id AND ca.alias ILIKE ${`%${search ?? ""}%`}))
        ORDER BY c.archived_at NULLS FIRST, lower(c.name), c.id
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
    async canImportForBusiness(businessId, userId) {
      const rows = await sql<Array<{ id: string }>>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
        LIMIT 1
      `;
      return rows.length > 0;
    },
    async findCustomerImportConflicts(businessId, userId, lookup) {
      const access = await sql<Array<{ id: string }>>`
        SELECT b.id FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
        LIMIT 1
      `;
      if (!access.length) return null;
      const externalReferences = lookup.externalReferences.length ? lookup.externalReferences : null;
      const emails = lookup.emails.length ? lookup.emails : null;
      const phoneSuffixes = lookup.phoneSuffixes.length ? lookup.phoneSuffixes : null;
      const phoneFull = lookup.phoneFull.length ? lookup.phoneFull : null;
      return sql<CustomerContactValues[]>`
        SELECT external_reference AS "externalReference", email, phone
        FROM customers
        WHERE business_id = ${businessId} AND (
          (${externalReferences}::text[] IS NOT NULL AND lower(btrim(coalesce(external_reference, ''))) = ANY(${externalReferences}::text[]))
          OR (${emails}::text[] IS NOT NULL AND lower(btrim(coalesce(email, ''))) = ANY(${emails}::text[]))
          OR (${phoneSuffixes}::text[] IS NOT NULL AND length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) >= 9 AND right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ANY(${phoneSuffixes}::text[]))
          OR (${phoneFull}::text[] IS NOT NULL AND length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) BETWEEN 1 AND 8 AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = ANY(${phoneFull}::text[]))
        )
      `;
    },
    async importCustomersForBusiness(input) {
      return sql.begin(async (tx): Promise<CustomerImportInsertResult | null> => {
        const access = await tx<Array<{ id: string }>>`
          SELECT b.id FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${input.userId}
          WHERE b.id = ${input.businessId} AND b.is_active = true AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF b
        `;
        if (!access.length) return null;
        const lookup: CustomerContactLookup = buildCustomerImportLookup(input.rows);
        const externalReferences = lookup.externalReferences.length ? lookup.externalReferences : null;
        const emails = lookup.emails.length ? lookup.emails : null;
        const phoneSuffixes = lookup.phoneSuffixes.length ? lookup.phoneSuffixes : null;
        const phoneFull = lookup.phoneFull.length ? lookup.phoneFull : null;
        const existing = await tx<CustomerContactValues[]>`
          SELECT external_reference AS "externalReference", email, phone
          FROM customers
          WHERE business_id = ${input.businessId} AND (
            (${externalReferences}::text[] IS NOT NULL AND lower(btrim(coalesce(external_reference, ''))) = ANY(${externalReferences}::text[]))
            OR (${emails}::text[] IS NOT NULL AND lower(btrim(coalesce(email, ''))) = ANY(${emails}::text[]))
            OR (${phoneSuffixes}::text[] IS NOT NULL AND length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) >= 9 AND right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ANY(${phoneSuffixes}::text[]))
            OR (${phoneFull}::text[] IS NOT NULL AND length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) BETWEEN 1 AND 8 AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = ANY(${phoneFull}::text[]))
          )
        `;
        const classification = classifyCustomerImportRows(input.rows, customerContactKeySet(existing));
        if (!classification.accepted.length) {
          return { inserted: 0, customers: [], duplicates: classification.duplicates };
        }
        const payload = classification.accepted.map((row: NormalizedCustomerImportRow) => ({
          name: row.name,
          phone: row.phone,
          email: row.email,
          external_reference: row.externalReference,
        }));
        const inserted = await tx<CustomerRecord[]>`
          INSERT INTO customers (business_id, name, phone, email, external_reference)
          SELECT ${input.businessId}, parsed.name, parsed.phone, parsed.email, parsed.external_reference
          FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS parsed(name text, phone text, email text, external_reference text)
          RETURNING id, business_id AS "businessId", name, phone, email,
            external_reference AS "externalReference", archived_at AS "archivedAt", created_at AS "createdAt", updated_at AS "updatedAt"
        `;
        return { inserted: inserted.length, customers: inserted.map(dates), duplicates: classification.duplicates };
      });
    },
    async listAliases(businessId, customerId, userId) {
      const access = await sql<Array<{ id: string }>>`
        SELECT c.id FROM customers c
        INNER JOIN workspace_memberships wm ON wm.workspace_id = (SELECT workspace_id FROM businesses WHERE id = c.business_id) AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = c.business_id AND bm.user_id = ${userId}
        WHERE c.business_id = ${businessId} AND c.id = ${customerId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL)
        LIMIT 1
      `;
      if (!access.length) return null;
      return sql<CustomerAliasRecord[]>`
        SELECT id, business_id AS "businessId", customer_id AS "customerId", alias, normalized_alias AS "normalizedAlias",
          created_by AS "createdBy", created_at AS "createdAt"
        FROM customer_aliases WHERE business_id = ${businessId} AND customer_id = ${customerId}
        ORDER BY lower(alias), alias, id
      `;
    },
    async addAlias(input) {
      const normalized = normalizeAlias(input.alias);
      if (!normalized) throw new ConflictError("Enter a non-empty customer alias.");
      return sql.begin(async (tx) => {
        const access = await tx<Array<{ id: string }>>`
          SELECT c.id FROM customers c
          INNER JOIN workspace_memberships wm ON wm.workspace_id = (SELECT workspace_id FROM businesses WHERE id = c.business_id) AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = c.business_id AND bm.user_id = ${input.userId}
          WHERE c.business_id = ${input.businessId} AND c.id = ${input.customerId} AND c.archived_at IS NULL
            AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          FOR UPDATE OF c
        `;
        if (!access.length) return null;
        try {
          const [row] = await tx<CustomerAliasRecord[]>`
            INSERT INTO customer_aliases (business_id, customer_id, alias, normalized_alias, created_by)
            VALUES (${input.businessId}, ${input.customerId}, ${input.alias}, ${normalized}, ${input.userId})
            RETURNING id, business_id AS "businessId", customer_id AS "customerId", alias, normalized_alias AS "normalizedAlias",
              created_by AS "createdBy", created_at AS "createdAt"
          `;
          if (!row) return null;
          await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
            VALUES (${input.businessId}, ${input.userId}, 'CUSTOMER_ALIAS_ADDED', 'CUSTOMER', ${input.customerId},
              ${JSON.stringify({ aliasId: row.id, alias: row.alias, normalizedAlias: row.normalizedAlias })}::jsonb)`;
          return row;
        } catch (error) {
          if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505") {
            throw new ConflictError("This alias is already used by another customer in this business.");
          }
          throw error;
        }
      });
    },
    async removeAlias(input) {
      return sql.begin(async (tx) => {
        const access = await tx<Array<{ id: string }>>`
          SELECT c.id FROM customers c
          INNER JOIN workspace_memberships wm ON wm.workspace_id = (SELECT workspace_id FROM businesses WHERE id = c.business_id) AND wm.user_id = ${input.userId}
          LEFT JOIN business_memberships bm ON bm.business_id = c.business_id AND bm.user_id = ${input.userId}
          WHERE c.business_id = ${input.businessId} AND c.id = ${input.customerId}
            AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT'))
          LIMIT 1
        `;
        if (!access.length) return null;
        const [removed] = await tx<Array<{ id: string; alias: string }>>`
          DELETE FROM customer_aliases WHERE business_id = ${input.businessId} AND customer_id = ${input.customerId} AND id = ${input.aliasId}
          RETURNING id, alias
        `;
        if (!removed) return false;
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'CUSTOMER_ALIAS_REMOVED', 'CUSTOMER', ${input.customerId},
            ${JSON.stringify({ aliasId: removed.id, alias: removed.alias })}::jsonb)`;
        return true;
      });
    },
  };
}
