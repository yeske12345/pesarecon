import type { DatabaseClient } from "@ujumu/database";
import { findCustomerDuplicates, toCustomerImportIdentity } from "./customer-import-validator.js";
import type {
  CustomerImportIdentityRecord,
  CustomerImportsRepository,
} from "./customer-imports.service.js";

interface CustomerIdentityRow {
  externalReference: string | null;
  email: string | null;
  phone: string | null;
}

export function createPostgresCustomerImportsRepository(database: DatabaseClient): CustomerImportsRepository {
  const { sql } = database;

  const canImport = async (businessId: string, userId: string): Promise<boolean> => {
    const rows = await sql<Array<{ id: string }>>`
      SELECT b.id FROM businesses b
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (
          EXISTS (
            SELECT 1 FROM workspace_memberships wm
            WHERE wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
              AND wm.role IN ('OWNER', 'ADMIN')
          )
          OR EXISTS (
            SELECT 1 FROM business_memberships bm
            WHERE bm.business_id = b.id AND bm.user_id = ${userId}
              AND bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')
          )
        )
      LIMIT 1
    `;
    return rows.length > 0;
  };

  return {
    canImportForBusiness: canImport,

    async listCustomerIdentities(businessId, userId) {
      if (!(await canImport(businessId, userId))) return null;
      return sql<CustomerImportIdentityRecord[]>`
        SELECT external_reference AS "externalReference", email, phone
        FROM customers
        WHERE business_id = ${businessId}
      `;
    },

    async insertValidCustomers(input) {
      return sql.begin(async (tx) => {
        const [access] = await tx<Array<{ id: string }>>`
          SELECT b.id FROM businesses b
          WHERE b.id = ${input.businessId} AND b.is_active = true
            AND (
              EXISTS (
                SELECT 1 FROM workspace_memberships wm
                WHERE wm.workspace_id = b.workspace_id AND wm.user_id = ${input.userId}
                  AND wm.role IN ('OWNER', 'ADMIN')
              )
              OR EXISTS (
                SELECT 1 FROM business_memberships bm
                WHERE bm.business_id = b.id AND bm.user_id = ${input.userId}
                  AND bm.role IN ('BUSINESS_ADMIN', 'ACCOUNTANT')
              )
            )
          FOR UPDATE
        `;
        if (!access) return null;

        const existing = await tx<CustomerIdentityRow[]>`
          SELECT external_reference AS "externalReference", email, phone
          FROM customers
          WHERE business_id = ${input.businessId}
        `;
        const duplicates = new Set(
          findCustomerDuplicates(input.candidates, existing.map((customer) => toCustomerImportIdentity(customer)))
            .map((duplicate) => duplicate.rowNumber)
        );
        const accepted = input.candidates.filter((candidate) => !duplicates.has(candidate.rowNumber));
        if (accepted.length === 0) return { importedRows: 0 };

        for (let offset = 0; offset < accepted.length; offset += 500) {
          const chunk = accepted.slice(offset, offset + 500).map(({ data }) => ({
            name: data.name,
            phone: data.phone,
            email: data.email,
            external_reference: data.externalReference,
          }));
          await tx`
            INSERT INTO customers (business_id, name, phone, email, external_reference)
            SELECT ${input.businessId}, parsed.name, parsed.phone, parsed.email, parsed.external_reference
            FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb)
              AS parsed(name text, phone text, email text, external_reference text)
          `;
        }
        return { importedRows: accepted.length };
      });
    },
  };
}
