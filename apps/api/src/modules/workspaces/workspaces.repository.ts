import type { DatabaseClient } from "@ujumu/database";
import { createHash, randomBytes } from "node:crypto";
import type { WorkspaceRole } from "@ujumu/shared";

export interface WorkspaceRecord {
  id: string;
  name: string;
  role: WorkspaceRole;
  createdAt: Date;
}

export interface WorkspaceMemberRecord { userId: string; email: string; fullName: string; role: WorkspaceRole; businessAccess: Array<{ businessId: string; businessName: string; role: "BUSINESS_ADMIN" | "ACCOUNTANT" | "VIEWER" }>; createdAt?: Date; }
export interface WorkspaceInvitationRecord { id: string; workspaceId: string; email: string; workspaceRole: "ADMIN" | "MEMBER"; businessRole: "BUSINESS_ADMIN" | "ACCOUNTANT" | "VIEWER" | null; businessIds: string[]; expiresAt: Date; createdAt: Date; }
export interface CreateWorkspaceInvitationInput { workspaceId: string; actorUserId: string; email: string; workspaceRole: "ADMIN" | "MEMBER"; businessRole: "BUSINESS_ADMIN" | "ACCOUNTANT" | "VIEWER" | null; businessIds: string[]; }

export interface CreateWorkspaceInput {
  userId: string;
  name: string;
}

export interface WorkspaceRepository {
  createForUser(input: CreateWorkspaceInput): Promise<WorkspaceRecord>;
  listForUser(userId: string): Promise<WorkspaceRecord[]>;
  findForUserById(workspaceId: string, userId: string): Promise<WorkspaceRecord | null>;
  listMembers(workspaceId: string, actorUserId: string): Promise<WorkspaceMemberRecord[] | null>;
  createInvitation(input: CreateWorkspaceInvitationInput): Promise<{ invitation: WorkspaceInvitationRecord; token: string } | null>;
  listInvitations(workspaceId: string, actorUserId: string): Promise<WorkspaceInvitationRecord[] | null>;
  revokeInvitation(workspaceId: string, invitationId: string, actorUserId: string): Promise<boolean>;
  acceptInvitation(token: string, userId: string, email: string): Promise<{ workspaceId: string; workspaceName: string } | null>;
  removeMember(workspaceId: string, memberUserId: string, actorUserId: string): Promise<boolean>;
  setMemberRole(workspaceId: string, memberUserId: string, role: "ADMIN" | "MEMBER", actorUserId: string): Promise<boolean>;
  renameWorkspace(workspaceId: string, name: string, actorUserId: string): Promise<WorkspaceRecord | null>;
}

interface WorkspaceRow {
  id: string;
  name: string;
  createdAt: Date | string;
}

function normalizeWorkspaceDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

export function createPostgresWorkspaceRepository(
  database: DatabaseClient
): WorkspaceRepository {
  const { sql } = database;

  return {
    async createForUser(input) {
      return sql.begin(async (transaction) => {
        const [workspace] = await transaction<WorkspaceRow[]>`
          INSERT INTO workspaces (name)
          VALUES (${input.name})
          RETURNING id, name, created_at AS "createdAt"
        `;

        if (!workspace) {
          throw new Error("Failed to create workspace.");
        }

        await transaction`
          INSERT INTO workspace_memberships (workspace_id, user_id, role)
          VALUES (${workspace.id}, ${input.userId}, 'OWNER')
        `;
        await transaction`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${input.userId}, 'WORKSPACE_CREATED', 'WORKSPACE', ${workspace.id}, ${JSON.stringify({ name: workspace.name })}::jsonb)`;

        return { ...workspace, role: "OWNER" as const, createdAt: normalizeWorkspaceDate(workspace.createdAt) };
      });
    },

    async listForUser(userId) {
      const workspaces = await sql<WorkspaceRecord[]>`
        SELECT
          w.id,
          w.name,
          wm.role,
          w.created_at AS "createdAt"
        FROM workspaces w
        INNER JOIN workspace_memberships wm ON wm.workspace_id = w.id
        WHERE wm.user_id = ${userId}
        ORDER BY w.created_at ASC, w.id ASC
      `;
      return workspaces.map((workspace) => ({
        ...workspace,
        createdAt: normalizeWorkspaceDate(workspace.createdAt),
      }));
    },

    async listMembers(workspaceId, actorUserId) {
      const [access] = await sql<{ allowed: boolean }[]>`
        SELECT true AS allowed FROM workspace_memberships
        WHERE workspace_id = ${workspaceId} AND user_id = ${actorUserId} AND role IN ('OWNER', 'ADMIN') LIMIT 1
      `;
      if (!access) return null;
      return sql<WorkspaceMemberRecord[]>`
        SELECT u.id AS "userId", u.email, u.full_name AS "fullName", wm.role,
          COALESCE(json_agg(json_build_object('businessId', b.id, 'businessName', b.name, 'role', bm.role) ORDER BY b.name) FILTER (WHERE b.id IS NOT NULL), '[]'::json) AS "businessAccess"
        FROM workspace_memberships wm
        INNER JOIN users u ON u.id = wm.user_id
        LEFT JOIN business_memberships bm ON bm.user_id = wm.user_id
        LEFT JOIN businesses b ON b.id = bm.business_id AND b.workspace_id = wm.workspace_id
        WHERE wm.workspace_id = ${workspaceId}
        GROUP BY u.id, u.email, u.full_name, wm.role
        ORDER BY CASE WHEN wm.role = 'OWNER' THEN 0 WHEN wm.role = 'ADMIN' THEN 1 ELSE 2 END, u.full_name, u.id
      `;
    },
    async createInvitation(input) {
      return sql.begin(async (tx) => {
        const [actor] = await tx<{ role: string }[]>`SELECT role FROM workspace_memberships WHERE workspace_id = ${input.workspaceId} AND user_id = ${input.actorUserId} FOR UPDATE`;
        if (!actor || !["OWNER", "ADMIN"].includes(actor.role)) return null;
        if (input.workspaceRole === "ADMIN" && actor.role !== "OWNER") return null;
        const normalizedEmail = input.email.toLowerCase();
        await tx`SELECT pg_advisory_xact_lock(hashtext(${input.workspaceId}), hashtext(${normalizedEmail}))`;
        await tx`UPDATE workspace_invitations SET revoked_at = now() WHERE workspace_id = ${input.workspaceId} AND lower(email) = ${normalizedEmail} AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at <= now()`;
        const [existingMember] = await tx`SELECT 1 FROM workspace_memberships wm INNER JOIN users u ON u.id = wm.user_id WHERE wm.workspace_id = ${input.workspaceId} AND lower(u.email) = ${normalizedEmail} LIMIT 1`;
        const [existingInvite] = await tx`SELECT 1 FROM workspace_invitations WHERE workspace_id = ${input.workspaceId} AND lower(email) = ${normalizedEmail} AND accepted_at IS NULL AND revoked_at IS NULL LIMIT 1`;
        if (existingMember || existingInvite) return null;
        if (input.workspaceRole === "MEMBER" && input.businessIds.length) {
          const rows = await tx<{ id: string }[]>`SELECT id FROM businesses WHERE workspace_id = ${input.workspaceId} AND id = ANY(${input.businessIds}::uuid[])`;
          if (rows.length !== input.businessIds.length) return null;
        }
        const token = randomBytes(32).toString("base64url");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const [row] = await tx<WorkspaceInvitationRecord[]>`INSERT INTO workspace_invitations (workspace_id,email,workspace_role,business_role,business_ids,token_hash,invited_by,expires_at) VALUES (${input.workspaceId},${normalizedEmail},${input.workspaceRole},${input.businessRole},${input.businessIds}::uuid[],${tokenHash},${input.actorUserId},${expiresAt.toISOString()}) RETURNING id,workspace_id AS "workspaceId",email,workspace_role AS "workspaceRole",business_role AS "businessRole",business_ids AS "businessIds",expires_at AS "expiresAt",created_at AS "createdAt"`;
        if (!row) return null;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${input.actorUserId}, 'WORKSPACE_INVITATION_CREATED', 'WORKSPACE_INVITATION', ${row.id}, ${JSON.stringify({ email: row.email, workspaceRole: row.workspaceRole, businessRole: row.businessRole, businessIds: row.businessIds })}::jsonb)`;
        return { invitation: { ...row, expiresAt: normalizeWorkspaceDate(row.expiresAt), createdAt: normalizeWorkspaceDate(row.createdAt) }, token };
      });
    },
    async listInvitations(workspaceId, actorUserId) {
      const [actor] = await sql`SELECT 1 FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${actorUserId} AND role IN ('OWNER','ADMIN')`;
      if (!actor) return null;
      const rows = await sql<WorkspaceInvitationRecord[]>`SELECT id,workspace_id AS "workspaceId",email,workspace_role AS "workspaceRole",business_role AS "businessRole",business_ids AS "businessIds",expires_at AS "expiresAt",created_at AS "createdAt" FROM workspace_invitations WHERE workspace_id = ${workspaceId} AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at DESC`;
      return rows.map((row) => ({ ...row, expiresAt: normalizeWorkspaceDate(row.expiresAt), createdAt: normalizeWorkspaceDate(row.createdAt) }));
    },
    async revokeInvitation(workspaceId, invitationId, actorUserId) {
      return sql.begin(async (tx) => {
        const [row] = await tx<{ id: string; email: string }[]>`UPDATE workspace_invitations wi SET revoked_at = now() WHERE wi.id = ${invitationId} AND wi.workspace_id = ${workspaceId} AND wi.accepted_at IS NULL AND wi.revoked_at IS NULL AND EXISTS (SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id = wi.workspace_id AND wm.user_id = ${actorUserId} AND wm.role IN ('OWNER','ADMIN')) RETURNING wi.id, wi.email`;
        if (!row) return false;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${actorUserId}, 'WORKSPACE_INVITATION_REVOKED', 'WORKSPACE_INVITATION', ${row.id}, ${JSON.stringify({ email: row.email })}::jsonb)`;
        return true;
      });
    },
    async acceptInvitation(token, userId, email) {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      return sql.begin(async (tx) => {
        const [invite] = await tx<{ id: string; workspace_id: string; workspace_role: string; business_role: string | null; business_ids: string[]; workspace_name: string }[]>`SELECT wi.id, wi.workspace_id, wi.workspace_role, wi.business_role, wi.business_ids, w.name AS workspace_name FROM workspace_invitations wi INNER JOIN workspaces w ON w.id = wi.workspace_id WHERE wi.token_hash = ${tokenHash} AND lower(wi.email) = lower(${email}) AND wi.accepted_at IS NULL AND wi.revoked_at IS NULL AND wi.expires_at > now() FOR UPDATE OF wi`;
        if (!invite) return null;
        const [membership] = await tx<{ id: string }[]>`INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES (${invite.workspace_id},${userId},${invite.workspace_role}) ON CONFLICT (workspace_id,user_id) DO NOTHING RETURNING id`;
        if (!membership) return null;
        if (invite.workspace_role === "MEMBER" && invite.business_ids?.length) {
          const valid = await tx<{ id: string }[]>`SELECT id FROM businesses WHERE workspace_id = ${invite.workspace_id} AND id = ANY(${invite.business_ids}::uuid[])`;
          if (valid.length !== invite.business_ids.length) throw new Error("One or more invited client businesses no longer belong to this practice.");
          for (const businessId of invite.business_ids as string[]) await tx`INSERT INTO business_memberships (business_id,user_id,role) VALUES (${businessId},${userId},${invite.business_role ?? "ACCOUNTANT"}) ON CONFLICT (business_id,user_id) DO UPDATE SET role = EXCLUDED.role`;
        }
        await tx`UPDATE workspace_invitations SET accepted_at = now() WHERE id = ${invite.id}`;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${userId}, 'WORKSPACE_INVITATION_ACCEPTED', 'WORKSPACE_INVITATION', ${invite.id}, ${JSON.stringify({ workspaceId: invite.workspace_id, workspaceRole: invite.workspace_role })}::jsonb)`;
        return { workspaceId: invite.workspace_id as string, workspaceName: invite.workspace_name as string };
      });
    },
    async removeMember(workspaceId, memberUserId, actorUserId) {
      if (memberUserId === actorUserId) return false;
      return sql.begin(async (tx) => {
        const [actor] = await tx<{ role: string }[]>`SELECT role FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${actorUserId}`;
        const [target] = await tx<{ role: string }[]>`SELECT role FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${memberUserId}`;
        if (!actor || !target || !["OWNER","ADMIN"].includes(actor.role) || target.role === "OWNER" || (target.role === "ADMIN" && actor.role !== "OWNER")) return false;
        await tx`DELETE FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${memberUserId}`;
        await tx`DELETE FROM business_memberships WHERE user_id = ${memberUserId} AND business_id IN (SELECT id FROM businesses WHERE workspace_id = ${workspaceId})`;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${actorUserId}, 'WORKSPACE_MEMBER_REMOVED', 'WORKSPACE_MEMBER', ${memberUserId}, ${JSON.stringify({ workspaceId })}::jsonb)`;
        return true;
      });
    },
    async setMemberRole(workspaceId, memberUserId, role, actorUserId) {
      if (memberUserId === actorUserId) return false;
      return sql.begin(async (tx) => {
        const [actor] = await tx<{ role: string }[]>`SELECT role FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${actorUserId} FOR UPDATE`;
        const [target] = await tx<{ role: string }[]>`SELECT role FROM workspace_memberships WHERE workspace_id = ${workspaceId} AND user_id = ${memberUserId} FOR UPDATE`;
        if (!actor || !target || !["OWNER", "ADMIN"].includes(actor.role) || target.role === "OWNER" || (role === "ADMIN" && actor.role !== "OWNER") || (target.role === "ADMIN" && actor.role !== "OWNER")) return false;
        const rows = await tx`UPDATE workspace_memberships SET role = ${role} WHERE workspace_id = ${workspaceId} AND user_id = ${memberUserId} RETURNING id`;
        if (!rows.length) return false;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${actorUserId}, 'WORKSPACE_MEMBER_ROLE_CHANGED', 'WORKSPACE_MEMBER', ${memberUserId}, ${JSON.stringify({ workspaceId, role })}::jsonb)`;
        return true;
      });
    },
    async renameWorkspace(workspaceId, name, actorUserId) {
      return sql.begin(async (tx) => {
        const [row] = await tx<WorkspaceRecord[]>`UPDATE workspaces w SET name = ${name}, updated_at = now() WHERE w.id = ${workspaceId} AND EXISTS (SELECT 1 FROM workspace_memberships wm WHERE wm.workspace_id = w.id AND wm.user_id = ${actorUserId} AND wm.role = 'OWNER') RETURNING w.id,w.name,'OWNER'::varchar AS role,w.created_at AS "createdAt"`;
        if (!row) return null;
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data) VALUES (${actorUserId}, 'WORKSPACE_RENAMED', 'WORKSPACE', ${workspaceId}, ${JSON.stringify({ name })}::jsonb)`;
        return { ...row, createdAt: normalizeWorkspaceDate(row.createdAt) };
      });
    },
    async findForUserById(workspaceId, userId) {
      const [workspace] = await sql<WorkspaceRecord[]>`
        SELECT
          w.id,
          w.name,
          wm.role,
          w.created_at AS "createdAt"
        FROM workspaces w
        INNER JOIN workspace_memberships wm ON wm.workspace_id = w.id
        WHERE w.id = ${workspaceId} AND wm.user_id = ${userId}
        LIMIT 1
      `;
      return workspace
        ? { ...workspace, createdAt: normalizeWorkspaceDate(workspace.createdAt) }
        : null;
    },
  };
}
