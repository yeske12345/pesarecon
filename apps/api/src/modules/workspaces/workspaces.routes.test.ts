import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import {
  createWorkspaceService,
  type WorkspaceRecord,
  type WorkspaceRepository,
} from "./index.js";

const testEnv = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });

function createWorkspaceTestApp() {
  const records: Array<WorkspaceRecord & { ownerUserId: string }> = [];
  const repository: WorkspaceRepository = {
    async createForUser(input) {
      const record = {
        id: randomUUID(),
        name: input.name,
        role: "OWNER" as const,
        createdAt: new Date("2026-11-28T10:00:00.000Z"),
        ownerUserId: input.userId,
      };
      records.push(record);
      return {
        id: record.id,
        name: record.name,
        role: record.role,
        createdAt: record.createdAt,
      };
    },
    async listMembers(workspaceId, actorUserId) {
      const record = records.find((item) => item.id === workspaceId && item.ownerUserId === actorUserId);
      return record ? [{ userId: actorUserId, email: "owner@example.test", fullName: "Workspace Owner", role: "OWNER" as const, businessAccess: [] }] : null;
    },
    async listForUser(userId) {
      return records
        .filter((record) => record.ownerUserId === userId)
        .map(({ id, name, role, createdAt }) => ({ id, name, role, createdAt }));
    },
    async createInvitation() { return null; },
    async listInvitations() { return null; },
    async revokeInvitation() { return false; },
    async acceptInvitation() { return null; },
    async removeMember() { return false; },
    async setMemberRole() { return false; },
    async renameWorkspace() { return null; },
    async findForUserById(workspaceId, userId) {
      const record = records.find(
        (item) => item.id === workspaceId && item.ownerUserId === userId
      );
      if (!record) return null;
      return {
        id: record.id,
        name: record.name,
        role: record.role,
        createdAt: record.createdAt,
      };
    },
  };

  const authService: AuthService = {
    async register() {
      throw new Error("Not used by this test.");
    },
    async login() {
      throw new Error("Not used by this test.");
    },
    async authenticateSession(token) {
      if (token === "user-a-token") return { userId: "user-a", sessionId: "session-a" };
      if (token === "user-b-token") return { userId: "user-b", sessionId: "session-b" };
      throw new Error("Unknown session token.");
    },
    async logout() {},
    async getCurrentUser() {
      throw new Error("Not used by this test.");
    },
  };

  const appPromise = buildApp({
    env: testEnv,
    logger: false,
    authService,
    workspaceService: createWorkspaceService(repository),
  });

  return { appPromise };
}

describe("workspace routes", () => {
  it("creates a workspace and grants its creator the OWNER role", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
        payload: { name: "  Wanjiku Books  " },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json().data.workspace).toMatchObject({
        name: "Wanjiku Books",
        role: "OWNER",
        createdAt: "2026-11-28T10:00:00.000Z",
      });
      expect(response.json().data.workspace.id).toBeTypeOf("string");
    } finally {
      await app.close();
    }
  });

  it("lists only workspaces belonging to the authenticated user", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const create = await app.inject({
        method: "POST",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
        payload: { name: "Client Portfolio" },
      });
      expect(create.statusCode).toBe(201);

      const own = await app.inject({
        method: "GET",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
      });
      expect(own.statusCode).toBe(200);
      expect(own.json().data.workspaces).toHaveLength(1);
      expect(own.json().data.workspaces[0].name).toBe("Client Portfolio");

      const other = await app.inject({
        method: "GET",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-b-token` },
      });
      expect(other.statusCode).toBe(200);
      expect(other.json().data.workspaces).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("allows a member to access a workspace but hides it from non-members", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const create = await app.inject({
        method: "POST",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
        payload: { name: "Private Practice" },
      });
      const workspaceId = create.json().data.workspace.id as string;

      const ownerAccess = await app.inject({
        method: "GET",
        url: `/api/v1/workspaces/${workspaceId}`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
      });
      expect(ownerAccess.statusCode).toBe(200);
      expect(ownerAccess.json().data.workspace).toMatchObject({
        id: workspaceId,
        name: "Private Practice",
        role: "OWNER",
      });

      const outsiderAccess = await app.inject({
        method: "GET",
        url: `/api/v1/workspaces/${workspaceId}`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-b-token` },
      });
      expect(outsiderAccess.statusCode).toBe(404);
      expect(outsiderAccess.json().error.code).toBe("NOT_FOUND");
    } finally {
      await app.close();
    }
  });

  it("lists workspace members only for authenticated workspace members", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const created = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` }, payload: { name: "Member Directory" } });
      const workspaceId = created.json().data.workspace.id;
      const members = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/members`, headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` } });
      expect(members.statusCode).toBe(200);
      expect(members.json().data.members).toEqual([expect.objectContaining({ userId: "user-a", role: "OWNER" })]);
      const denied = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/members`, headers: { cookie: `${SESSION_COOKIE_NAME}=user-b-token` } });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("rejects unauthenticated workspace access", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/workspaces" });
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("rejects invalid workspace names", async () => {
    const { appPromise } = createWorkspaceTestApp();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/workspaces",
        headers: { cookie: `${SESSION_COOKIE_NAME}=user-a-token` },
        payload: { name: " " },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
    } finally {
      await app.close();
    }
  });
});
