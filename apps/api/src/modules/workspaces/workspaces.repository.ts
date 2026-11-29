import type { DatabaseClient } from "@ujumu/database";
import type { WorkspaceRole } from "@ujumu/shared";

export interface WorkspaceRecord {
  id: string;
  name: string;
  role: WorkspaceRole;
  createdAt: Date;
}

export interface WorkspaceMemberRecord { userId: string; email: string; fullName: string; role: WorkspaceRole; }

export interface CreateWorkspaceInput {
  userId: string;
  name: string;
}

export interface WorkspaceRepository {
  createForUser(input: CreateWorkspaceInput): Promise<WorkspaceRecord>;
  listForUser(userId: string): Promise<WorkspaceRecord[]>;
  findForUserById(workspaceId: string, userId: string): Promise<WorkspaceRecord | null>;
  listMembers(workspaceId: string, actorUserId: string): Promise<WorkspaceMemberRecord[] | null>;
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
        WHERE workspace_id = ${workspaceId} AND user_id = ${actorUserId} AND role = 'OWNER' LIMIT 1
      `;
      if (!access) return null;
      return sql<WorkspaceMemberRecord[]>`
        SELECT u.id AS "userId", u.email, u.full_name AS "fullName", wm.role
        FROM workspace_memberships wm INNER JOIN users u ON u.id = wm.user_id
        WHERE wm.workspace_id = ${workspaceId}
        ORDER BY CASE WHEN wm.role = 'OWNER' THEN 0 ELSE 1 END, u.full_name, u.id
      `;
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
