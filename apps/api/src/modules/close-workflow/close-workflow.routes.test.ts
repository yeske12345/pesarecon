import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { CloseWorkflowRepository } from "./close-workflow.repository.js";
import type { AuthService } from "../auth/auth.service.js";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const businessId = "22222222-2222-4222-8222-222222222222";
const taskId = "33333333-3333-4333-8333-333333333333";
const templateId = "44444444-4444-4444-8444-444444444444";

function setup() {
  const authService: AuthService = {
    async register() { throw new Error("not used"); },
    async login() { throw new Error("not used"); },
    async authenticateSession(token) {
      if (token === "session") return { userId: "user-a", sessionId: "session-a" };
      throw new Error("invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("not used"); },
  };
  const repository = {
    listTemplates: vi.fn().mockResolvedValue({ custom: [] }),
    listTemplatesForGeneration: vi.fn().mockResolvedValue({ id: templateId, name: "Office monthly", tasks: [{ id: taskId, key: "task", title: "Prepare records", instructions: null, category: "GENERAL", priority: "NORMAL", isRequired: true, dueDay: 5 }] }),
    workspaceIdForBusiness: vi.fn().mockResolvedValue(workspaceId),
    createTemplate: vi.fn().mockResolvedValue({ id: templateId, name: "Office monthly", tasks: [] }),
    updateTemplate: vi.fn().mockResolvedValue({ id: templateId, name: "Office monthly", tasks: [] }),
    listTasks: vi.fn().mockResolvedValue([{ id: taskId, title: "Prepare records", status: "TODO" }]),
    listAssignees: vi.fn().mockResolvedValue([{ id: "user-a", fullName: "Accountant", email: "accountant@example.test" }]),
    generate: vi.fn().mockResolvedValue({ inserted: 1, existing: 0 }),
    createTask: vi.fn().mockResolvedValue({ id: taskId, title: "Check statement", status: "TODO" }),
    updateTask: vi.fn().mockResolvedValue({ id: taskId, title: "Check statement", status: "COMPLETED" }),
    deleteTask: vi.fn().mockResolvedValue(true),
    workload: vi.fn().mockResolvedValue([{ businessId, taskCount: 4, completedCount: 2 }]),
    transition: vi.fn().mockResolvedValue({ businessId, period: "2026-12", status: "READY_FOR_FILING" }),
  } as unknown as CloseWorkflowRepository;
  const appPromise = buildApp({
    env: loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
    logger: false,
    authService,
    closeWorkflowRepository: repository,
  });
  return { appPromise, repository };
}
const session = { cookie: SESSION_COOKIE_NAME + "=session" };

describe("monthly close workflow routes", () => {
  it("requires an authenticated workspace session", async () => {
    const { appPromise } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/workspaces/" + workspaceId + "/close-templates" });
      expect(response.statusCode).toBe(401);
    } finally { await app.close(); }
  });

  it("returns starter and workspace-owned custom templates", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/workspaces/" + workspaceId + "/close-templates", headers: session });
      expect(response.statusCode).toBe(200);
      expect(response.json().data.starterTemplates).toHaveLength(3);
      expect(response.json().data.customTemplates).toEqual([]);
      expect(repository.listTemplates).toHaveBeenCalledWith(workspaceId, "user-a");
    } finally { await app.close(); }
  });

  it("creates a custom reusable template with validated task definitions", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "POST", url: "/api/v1/workspaces/" + workspaceId + "/close-templates",
        headers: session,
        payload: { name: "Office close", tasks: [{ title: "Review statement", category: "BANK", priority: "HIGH", isRequired: true, dueDay: 8 }] },
      });
      expect(response.statusCode).toBe(201);
      expect(repository.createTemplate).toHaveBeenCalledWith(expect.objectContaining({ workspaceId, userId: "user-a", name: "Office close" }));
    } finally { await app.close(); }
  });

  it("generates an idempotent starter checklist for a business period", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "POST", url: "/api/v1/businesses/" + businessId + "/close-periods/2026-12/generate",
        headers: session, payload: { builtinTemplateId: "NON_VAT_SME" },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().data).toEqual({ inserted: 1, existing: 0 });
      expect(repository.generate).toHaveBeenCalledWith(expect.objectContaining({
        businessId, period: "2026-12", userId: "user-a", templateId: null,
        template: expect.objectContaining({ id: "NON_VAT_SME" }),
      }));
    } finally { await app.close(); }
  });

  it("lists close tasks and supports an explicit task status change", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const list = await app.inject({ method: "GET", url: "/api/v1/businesses/" + businessId + "/close-periods/2026-12/tasks", headers: session });
      expect(list.statusCode).toBe(200);
      expect(list.json().data.tasks).toHaveLength(1);
      const update = await app.inject({
        method: "PATCH", url: "/api/v1/businesses/" + businessId + "/close-period-tasks/" + taskId,
        headers: session, payload: { status: "COMPLETED" },
      });
      expect(update.statusCode).toBe(200);
      expect(repository.updateTask).toHaveBeenCalledWith(expect.objectContaining({ businessId, taskId, userId: "user-a", changes: { status: "COMPLETED" } }));
    } finally { await app.close(); }
  });

  it("aggregates practice workload on the server for the selected period", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "GET", url: "/api/v1/workspaces/" + workspaceId + "/close-workload?period=2026-12&status=TODO",
        headers: session,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data.businesses[0]).toMatchObject({ businessId, taskCount: 4, completedCount: 2 });
      expect(repository.workload).toHaveBeenCalledWith({ workspaceId, period: "2026-12", status: "TODO", userId: "user-a" });
    } finally { await app.close(); }
  });

  it("passes the authenticated actor and requested transition into the database-backed state machine", async () => {
    const { appPromise, repository } = setup();
    const app = await appPromise;
    try {
      const response = await app.inject({
        method: "POST", url: "/api/v1/businesses/" + businessId + "/close-periods/2026-12/actions",
        headers: session, payload: { action: "SUBMIT", note: "Preparer review complete" },
      });
      expect(response.statusCode).toBe(200);
      expect(repository.workspaceIdForBusiness).toHaveBeenCalledWith(businessId, "user-a");
      expect(repository.transition).toHaveBeenCalledWith({
        businessId, period: "2026-12", userId: "user-a", action: "SUBMIT", note: "Preparer review complete",
      });
    } finally { await app.close(); }
  });
});
