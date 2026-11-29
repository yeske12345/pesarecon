import type { DatabaseClient } from "@ujumu/database";
import { ConflictError, NotFoundError } from "@ujumu/shared";
import type { BusinessesRepository, BusinessRecord, PaymentAccountRecord, SetBusinessMemberRoleInput, BusinessMemberRecord, CreateBusinessWithPaymentAccountInput, BusinessSetupRecord, BusinessWorkspaceMemberRecord } from "./businesses.service.js";

function date(value: Date | string): Date { return value instanceof Date ? new Date(value.getTime()) : new Date(value); }
function dates<T extends { createdAt: Date | string; updatedAt: Date | string }>(row: T): T & { createdAt: Date; updatedAt: Date } { return { ...row, createdAt: date(row.createdAt), updatedAt: date(row.updatedAt) }; }
function uniqueViolation(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505"; }

export function createPostgresBusinessesRepository(database: DatabaseClient): BusinessesRepository {
  const { sql } = database;
  return {
    async createForWorkspace(input) {
      return sql.begin(async (tx) => {
        const [membership] = await tx`SELECT role FROM workspace_memberships WHERE workspace_id = ${input.workspaceId} AND user_id = ${input.userId} LIMIT 1`;
        if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) return null;
        const [row] = await tx<BusinessRecord[]>`
          INSERT INTO businesses (workspace_id, name, business_type, registration_number)
          VALUES (${input.workspaceId}, ${input.name}, ${input.businessType ?? null}, ${input.registrationNumber ?? null})
          RETURNING id, workspace_id AS "workspaceId", name, business_type AS "businessType", registration_number AS "registrationNumber", currency, timezone, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
        `;
        if (!row) throw new Error("Failed to create business.");
        await tx`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${row.id}, ${input.userId}, 'BUSINESS_ADMIN')`;
        return { ...dates(row), role: "BUSINESS_ADMIN" as const };
      });
    },
    async createForWorkspaceWithPaymentAccount(input: CreateBusinessWithPaymentAccountInput): Promise<BusinessSetupRecord | null> {
      try {
        return await sql.begin(async (tx) => {
          const [membership] = await tx`SELECT role FROM workspace_memberships WHERE workspace_id = ${input.workspaceId} AND user_id = ${input.userId} LIMIT 1`;
          if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) return null;
          const [businessRow] = await tx<BusinessRecord[]>`
            INSERT INTO businesses (workspace_id, name, business_type, registration_number)
            VALUES (${input.workspaceId}, ${input.name}, ${input.businessType ?? null}, ${input.registrationNumber ?? null})
            RETURNING id, workspace_id AS "workspaceId", name, business_type AS "businessType", registration_number AS "registrationNumber", currency, timezone, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
          `;
          if (!businessRow) throw new Error("Failed to create business.");
          await tx`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessRow.id}, ${input.userId}, 'BUSINESS_ADMIN')`;
          const [accountRow] = await tx<PaymentAccountRecord[]>`
            INSERT INTO payment_accounts (business_id, account_type, account_identifier, display_name)
            VALUES (${businessRow.id}, ${input.paymentAccount.accountType}, ${input.paymentAccount.accountIdentifier}, ${input.paymentAccount.displayName ?? null})
            RETURNING id, business_id AS "businessId", account_type AS "accountType", account_identifier AS "accountIdentifier", display_name AS "displayName", is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
          `;
          if (!accountRow) throw new Error("Failed to create initial payment account.");
          return { business: { ...dates(businessRow), role: "BUSINESS_ADMIN" as const }, paymentAccount: dates(accountRow) };
        });
      } catch (error) {
        if (uniqueViolation(error)) throw new ConflictError("This payment account is already registered for the business.");
        throw error;
      }
    },
    async listForWorkspace(workspaceId, userId) {
      const rows = await sql<BusinessRecord[]>`
        SELECT b.id, b.workspace_id AS "workspaceId", b.name, b.business_type AS "businessType", b.registration_number AS "registrationNumber", b.currency, b.timezone, b.is_active AS "isActive", CASE WHEN wm.role IN ('OWNER', 'ADMIN') THEN 'WORKSPACE_OWNER' ELSE COALESCE(bm.role, 'VIEWER') END AS role, b.created_at AS "createdAt", b.updated_at AS "updatedAt"
        FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.workspace_id = ${workspaceId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL)
        ORDER BY b.created_at, b.id
      `;
      return rows.map(dates);
    },
    async findForUser(businessId, userId) {
      const [row] = await sql<BusinessRecord[]>`
        SELECT b.id, b.workspace_id AS "workspaceId", b.name, b.business_type AS "businessType", b.registration_number AS "registrationNumber", b.currency, b.timezone, b.is_active AS "isActive", CASE WHEN wm.role IN ('OWNER', 'ADMIN') THEN 'WORKSPACE_OWNER' ELSE COALESCE(bm.role, 'VIEWER') END AS role, b.created_at AS "createdAt", b.updated_at AS "updatedAt"
        FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
        LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1
      `;
      return row ? dates(row) : null;
    },
    async updateForUser(businessId, userId, changes) {
      const [row] = await sql<BusinessRecord[]>`
        UPDATE businesses b SET
          name = COALESCE(${changes.name ?? null}, b.name),
          business_type = CASE WHEN ${Object.hasOwn(changes, "businessType")} THEN ${changes.businessType ?? null} ELSE b.business_type END,
          registration_number = CASE WHEN ${Object.hasOwn(changes, "registrationNumber")} THEN ${changes.registrationNumber ?? null} ELSE b.registration_number END,
          timezone = COALESCE(${changes.timezone ?? null}, b.timezone), updated_at = now()
        WHERE b.id = ${businessId} AND EXISTS (
          SELECT 1 FROM workspace_memberships wm LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = wm.user_id
          WHERE wm.workspace_id = b.workspace_id AND wm.user_id = ${userId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role = 'BUSINESS_ADMIN')
        )
        RETURNING b.id, b.workspace_id AS "workspaceId", b.name, b.business_type AS "businessType", b.registration_number AS "registrationNumber", b.currency, b.timezone, b.is_active AS "isActive", b.created_at AS "createdAt", b.updated_at AS "updatedAt"
      `;
      if (!row) return null;
      const access = await this.findForUser(businessId, userId);
      return { ...dates(row), role: access?.role ?? "VIEWER" };
    },
    async archiveForUser(businessId, userId) {
      const [row] = await sql<BusinessRecord[]>`
        UPDATE businesses b SET is_active = false, updated_at = now()
        WHERE b.id = ${businessId} AND b.is_active = true AND EXISTS (
          SELECT 1 FROM workspace_memberships wm LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = wm.user_id
          WHERE wm.workspace_id = b.workspace_id AND wm.user_id = ${userId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role = 'BUSINESS_ADMIN')
        )
        RETURNING b.id, b.workspace_id AS "workspaceId", b.name, b.business_type AS "businessType", b.registration_number AS "registrationNumber", b.currency, b.timezone, b.is_active AS "isActive", b.created_at AS "createdAt", b.updated_at AS "updatedAt"
      `;
      if (!row) return null;
      const access = await this.findForUser(businessId, userId);
      return { ...dates(row), role: access?.role ?? "VIEWER" };
    },
    async restoreForUser(businessId, userId) {
      const [row] = await sql<BusinessRecord[]>`
        UPDATE businesses b SET is_active = true, updated_at = now()
        WHERE b.id = ${businessId} AND b.is_active = false AND EXISTS (
          SELECT 1 FROM workspace_memberships wm LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = wm.user_id
          WHERE wm.workspace_id = b.workspace_id AND wm.user_id = ${userId} AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role = 'BUSINESS_ADMIN')
        )
        RETURNING b.id, b.workspace_id AS "workspaceId", b.name, b.business_type AS "businessType", b.registration_number AS "registrationNumber", b.currency, b.timezone, b.is_active AS "isActive", b.created_at AS "createdAt", b.updated_at AS "updatedAt"
      `;
      if (!row) return null;
      const access = await this.findForUser(businessId, userId);
      return { ...dates(row), role: access?.role ?? "VIEWER" };
    },
    async deleteEmptyForUser(businessId, userId) {
      return sql.begin(async (tx) => {
        const [business] = await tx.unsafe(
          "SELECT b.id FROM businesses b WHERE b.id = $1 AND b.is_active = false AND EXISTS (SELECT 1 FROM workspace_memberships wm LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = wm.user_id WHERE wm.workspace_id = b.workspace_id AND wm.user_id = $2 AND (wm.role IN ('OWNER', 'ADMIN') OR bm.role = 'BUSINESS_ADMIN')) FOR UPDATE",
          [businessId, userId]
        );
        if (!business) throw new NotFoundError("Business not found or you do not have permission to delete it.");
        const [usage] = await tx.unsafe(
          "SELECT (EXISTS (SELECT 1 FROM customers WHERE business_id = $1) OR EXISTS (SELECT 1 FROM invoices WHERE business_id = $1) OR EXISTS (SELECT 1 FROM import_batches WHERE business_id = $1) OR EXISTS (SELECT 1 FROM import_rows WHERE business_id = $1) OR EXISTS (SELECT 1 FROM transactions WHERE business_id = $1) OR EXISTS (SELECT 1 FROM allocations WHERE business_id = $1) OR EXISTS (SELECT 1 FROM allocation_reversals WHERE business_id = $1) OR EXISTS (SELECT 1 FROM reconciliation_runs WHERE business_id = $1) OR EXISTS (SELECT 1 FROM match_proposals WHERE business_id = $1) OR EXISTS (SELECT 1 FROM reconciliation_results WHERE business_id = $1) OR EXISTS (SELECT 1 FROM exceptions WHERE business_id = $1)) AS has_records",
          [businessId]
        );
        if (usage?.has_records) throw new ConflictError("This client has records, so it cannot be permanently deleted. Archive it instead to remove it from your active list while keeping its history safe.");
        await tx.unsafe("DELETE FROM payment_accounts WHERE business_id = $1", [businessId]);
        const deleted = await tx.unsafe("DELETE FROM businesses WHERE id = $1 RETURNING id", [businessId]);
        if (!deleted.length) throw new NotFoundError("Business could not be deleted.");
        return true;
      });
    },
    async listPaymentAccounts(businessId, userId) {
      if (!(await this.findForUser(businessId, userId))) return null;
      const rows = await sql<PaymentAccountRecord[]>`SELECT id, business_id AS "businessId", account_type AS "accountType", account_identifier AS "accountIdentifier", display_name AS "displayName", is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt" FROM payment_accounts WHERE business_id = ${businessId} ORDER BY created_at, id`;
      return rows.map(dates);
    },
    async createPaymentAccount(input) {
      const business = await this.findForUser(input.businessId, input.userId);
      if (!business || business.role === "VIEWER") return null;
      try {
        const [row] = await sql<PaymentAccountRecord[]>`INSERT INTO payment_accounts (business_id, account_type, account_identifier, display_name) VALUES (${input.businessId}, ${input.accountType}, ${input.accountIdentifier}, ${input.displayName ?? null}) RETURNING id, business_id AS "businessId", account_type AS "accountType", account_identifier AS "accountIdentifier", display_name AS "displayName", is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"`;
        return row ? dates(row) : null;
      } catch (error) { if (uniqueViolation(error)) throw new ConflictError("This payment account is already registered for the business."); throw error; }
    },
    async updatePaymentAccount(input) {
      const business = await this.findForUser(input.businessId, input.userId);
      if (!business || business.role === "VIEWER") return null;
      const [row] = await sql<PaymentAccountRecord[]>`UPDATE payment_accounts SET account_type = COALESCE(${input.changes.accountType ?? null}, account_type), display_name = CASE WHEN ${Object.hasOwn(input.changes, "displayName")} THEN ${input.changes.displayName ?? null} ELSE display_name END, is_active = COALESCE(${input.changes.isActive ?? null}, is_active), updated_at = now() WHERE id = ${input.accountId} AND business_id = ${input.businessId} RETURNING id, business_id AS "businessId", account_type AS "accountType", account_identifier AS "accountIdentifier", display_name AS "displayName", is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"`;
      return row ? dates(row) : null;
    },
    async listMembers(businessId: string, actorUserId: string) {
      const [access] = await sql<{ allowed: boolean }[]>`
        SELECT true AS allowed FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${actorUserId}
        LEFT JOIN business_memberships actor ON actor.business_id = b.id AND actor.user_id = ${actorUserId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR actor.role = 'BUSINESS_ADMIN') LIMIT 1
      `;
      if (!access) return null;
      const rows = await sql<BusinessMemberRecord[]>`
        SELECT u.id AS "userId", u.email, u.full_name AS "fullName", bm.role
        FROM business_memberships bm
        INNER JOIN users u ON u.id = bm.user_id
        WHERE bm.business_id = ${businessId}
        ORDER BY u.full_name, u.id
      `;
      return rows;
    },
    async listWorkspaceMembersForBusiness(businessId: string, actorUserId: string) {
      const [business] = await sql<{ workspaceId: string }[]>`
        SELECT b.workspace_id AS "workspaceId" FROM businesses b
        INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${actorUserId}
        LEFT JOIN business_memberships actor ON actor.business_id = b.id AND actor.user_id = ${actorUserId}
        WHERE b.id = ${businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR actor.role = 'BUSINESS_ADMIN') LIMIT 1
      `;
      if (!business) return null;
      return sql<BusinessWorkspaceMemberRecord[]>`
        SELECT u.id AS "userId", u.email, u.full_name AS "fullName", wm.role
        FROM workspace_memberships wm INNER JOIN users u ON u.id = wm.user_id
        WHERE wm.workspace_id = ${business.workspaceId}
        ORDER BY CASE WHEN wm.role IN ('OWNER', 'ADMIN') THEN 0 ELSE 1 END, u.full_name, u.id
      `;
    },
    async removeMember(input) {
      return sql.begin(async (tx) => {
        const [business] = await tx<{ workspaceId: string }[]>`
          SELECT b.workspace_id AS "workspaceId"
          FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.actorUserId}
          LEFT JOIN business_memberships actor ON actor.business_id = b.id AND actor.user_id = ${input.actorUserId}
          WHERE b.id = ${input.businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR actor.role = 'BUSINESS_ADMIN')
          FOR UPDATE OF b
        `;
        if (!business) return false;
        const [target] = await tx<{ userId: string; role: string }[]>`
          SELECT bm.user_id AS "userId", bm.role FROM business_memberships bm
          WHERE bm.business_id = ${input.businessId} AND bm.user_id = ${input.memberUserId} LIMIT 1
        `;
        if (!target || target.role === "BUSINESS_ADMIN" && input.memberUserId === input.actorUserId) return false;
        await tx`DELETE FROM business_memberships WHERE business_id = ${input.businessId} AND user_id = ${input.memberUserId}`;
        return true;
      });
    },
    async setMemberRole(input: SetBusinessMemberRoleInput) {
      return sql.begin(async (tx) => {
        const [business] = await tx<{ workspaceId: string }[]>`
          SELECT b.workspace_id AS "workspaceId"
          FROM businesses b
          INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${input.actorUserId}
          LEFT JOIN business_memberships actor ON actor.business_id = b.id AND actor.user_id = ${input.actorUserId}
          WHERE b.id = ${input.businessId} AND (wm.role IN ('OWNER', 'ADMIN') OR actor.role = 'BUSINESS_ADMIN')
          FOR UPDATE OF b
        `;
        if (!business) return false;
        const [target] = await tx<{ userId: string }[]>`
          SELECT user_id AS "userId" FROM workspace_memberships
          WHERE workspace_id = ${business.workspaceId} AND user_id = ${input.memberUserId} LIMIT 1
        `;
        if (!target) return false;
        await tx`
          INSERT INTO business_memberships (business_id, user_id, role)
          VALUES (${input.businessId}, ${input.memberUserId}, ${input.role})
          ON CONFLICT (business_id, user_id) DO UPDATE SET role = EXCLUDED.role
        `;
        return true;
      });
    },
  };
}
