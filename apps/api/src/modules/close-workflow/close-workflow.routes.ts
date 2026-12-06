import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { BUILTIN_CLOSE_TEMPLATES, getBuiltinCloseTemplate } from "./close-workflow.templates.js";
import { createPostgresCloseWorkflowRepository, type CloseAction, type CloseTemplateTaskInput, type CloseWorkflowRepository } from "./close-workflow.repository.js";

export interface CloseWorkflowRoutesOptions {
  authService?: AuthService;
  closeWorkflowRepository?: CloseWorkflowRepository;
}
const workspaceParams = z.object({ workspaceId: z.string().uuid() });
const businessParams = z.object({ businessId: z.string().uuid() });
const templateParams = z.object({ workspaceId: z.string().uuid(), templateId: z.string().uuid() });
const businessPeriodParams = z.object({ businessId: z.string().uuid(), period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
const taskParams = z.object({ businessId: z.string().uuid(), taskId: z.string().uuid() });
const periodQuery = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  assigneeId: z.string().uuid().optional(),
  status: z.enum(["TODO","IN_PROGRESS","BLOCKED","COMPLETED"]).optional(),
});
const taskDefinition = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(180),
  instructions: z.string().max(2000).nullable().optional(),
  category: z.enum(["MPESA","BANK","ETIMS","RECEIVABLES","EXPENSES","DOCUMENTS","TAX","REVIEW","GENERAL"]),
  priority: z.enum(["LOW","NORMAL","HIGH","URGENT"]),
  isRequired: z.boolean(),
  dueDay: z.number().int().min(1).max(31).nullable(),
}).strict();
const createTemplateBody = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(1000).nullable().optional(),
  tasks: z.array(taskDefinition).min(1).max(40),
}).strict();
const updateTemplateBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
  tasks: z.array(taskDefinition).min(1).max(40).optional(),
}).strict();
const generateBody = z.object({
  builtinTemplateId: z.enum(["VAT_REGISTERED_SME","NON_VAT_SME","PAYROLL_ONLY"]).optional(),
  templateId: z.string().uuid().optional(),
}).strict().refine((body) => Boolean(body.builtinTemplateId) !== Boolean(body.templateId), "Choose exactly one starter or custom template.");
const createTaskBody = z.object({
  title: z.string().trim().min(2).max(180),
  instructions: z.string().max(2000).nullable().optional(),
  category: z.enum(["MPESA","BANK","ETIMS","RECEIVABLES","EXPENSES","DOCUMENTS","TAX","REVIEW","GENERAL"]).default("GENERAL"),
  priority: z.enum(["LOW","NORMAL","HIGH","URGENT"]).default("NORMAL"),
  isRequired: z.boolean().default(true),
  dueDate: z.string().date().nullable().optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
}).strict();
const updateTaskBody = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  instructions: z.string().max(2000).nullable().optional(),
  category: z.enum(["MPESA","BANK","ETIMS","RECEIVABLES","EXPENSES","DOCUMENTS","TAX","REVIEW","GENERAL"]).optional(),
  priority: z.enum(["LOW","NORMAL","HIGH","URGENT"]).optional(),
  isRequired: z.boolean().optional(),
  status: z.enum(["TODO","IN_PROGRESS","BLOCKED","COMPLETED"]).optional(),
  dueDate: z.string().date().nullable().optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
}).strict().refine((body) => Object.keys(body).length > 0, "Provide at least one task change.");
const actionBody = z.object({
  action: z.enum(["START","SUBMIT","REQUEST_CHANGES","APPROVE","LOCK","REOPEN"]),
  note: z.string().trim().max(1000).nullable().optional(),
}).strict();

const routes: FastifyPluginAsync<CloseWorkflowRoutesOptions> = async (app, options = {}) => {
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();
  let repository = options.closeWorkflowRepository;
  const repo = () => {
    if (repository) return repository;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    repository = createPostgresCloseWorkflowRepository(app.db as DatabaseClient);
    return repository;
  };

  app.get("/workspaces/:workspaceId/close-templates", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceParams, request.params);
    const custom = await repo().listTemplates(workspaceId, request.auth.userId);
    if (!custom) throw new NotFoundError("Workspace not found or access denied.");
    return { data: { starterTemplates: BUILTIN_CLOSE_TEMPLATES, customTemplates: custom.custom } };
  });

  app.post("/workspaces/:workspaceId/close-templates", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceParams, request.params);
    const body = parseBody(createTemplateBody, request.body);
    const template = await repo().createTemplate({ workspaceId, userId: request.auth.userId, name: body.name, description: body.description ?? null, tasks: body.tasks as CloseTemplateTaskInput[] });
    return reply.status(201).send({ data: { template } });
  });

  app.patch("/workspaces/:workspaceId/close-templates/:templateId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(templateParams, request.params);
    const body = parseBody(updateTemplateBody, request.body);
    const template = await repo().updateTemplate({ ...params, userId: request.auth.userId, ...body, tasks: body.tasks as CloseTemplateTaskInput[] | undefined });
    if (!template) throw new NotFoundError("Template not found or access denied.");
    return { data: { template } };
  });

  app.get("/businesses/:businessId/close-periods/:period/tasks", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(businessPeriodParams, request.params);
    const tasks = await repo().listTasks({ ...params, userId: request.auth.userId });
    if (!tasks) throw new NotFoundError("Business not found or access denied.");
    return { data: { tasks } };
  });

  app.get("/businesses/:businessId/close-assignees", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const assignees = await repo().listAssignees(businessId, request.auth.userId);
    if (!assignees) throw new NotFoundError("Business not found or access denied.");
    return { data: { assignees } };
  });

  app.get("/workspaces/:workspaceId/close-assignees", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceParams, request.params);
    const assignees = await repo().listWorkspaceAssignees(workspaceId, request.auth.userId);
    if (!assignees) throw new NotFoundError("Workspace not found or access denied.");
    return { data: { assignees } };
  });

  app.post("/businesses/:businessId/close-periods/:period/generate", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(businessPeriodParams, request.params);
    const body = parseBody(generateBody, request.body);
    let template: import("./close-workflow.templates.js").BuiltinCloseTemplate | { id: string; name: string; tasks: Array<import("./close-workflow.templates.js").CloseTaskDefinition & { id: string }> } | undefined;
    let templateId: string | null = null;
    if (body.builtinTemplateId) {
      template = getBuiltinCloseTemplate(body.builtinTemplateId);
    } else if (body.templateId) {
      const data = await repo().listTemplatesForGeneration(body.templateId, request.auth.userId);
      if (data) { template = data; templateId = body.templateId; }
    }
    if (!template) throw new NotFoundError("Close template not found or inactive.");
    const result = await repo().generate({ ...params, userId: request.auth.userId, template, templateId });
    if (!result) throw new NotFoundError("Business not found or access denied.");
    return reply.status(201).send({ data: result });
  });

  app.post("/businesses/:businessId/close-periods/:period/tasks", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(businessPeriodParams, request.params);
    const body = parseBody(createTaskBody, request.body);
    const task = await repo().createTask({ ...params, userId: request.auth.userId, task: body });
    if (!task) throw new NotFoundError("Business not found or access denied.");
    return reply.status(201).send({ data: { task } });
  });

  app.patch("/businesses/:businessId/close-period-tasks/:taskId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(taskParams, request.params);
    const body = parseBody(updateTaskBody, request.body);
    const task = await repo().updateTask({ ...params, userId: request.auth.userId, changes: body });
    if (!task) throw new NotFoundError("Task not found or access denied.");
    return { data: { task } };
  });

  app.delete("/businesses/:businessId/close-period-tasks/:taskId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(taskParams, request.params);
    const deleted = await repo().deleteTask({ ...params, userId: request.auth.userId });
    if (!deleted) throw new NotFoundError("Task not found or access denied.");
    return { data: { deleted: true } };
  });

  app.get("/workspaces/:workspaceId/close-workload", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceParams, request.params);
    const query = parseQuery(periodQuery, request.query);
    const businesses = await repo().workload({ workspaceId, ...query, userId: request.auth.userId });
    if (!businesses) throw new NotFoundError("Workspace not found or access denied.");
    return { data: { period: query.period, businesses } };
  });

  app.post("/businesses/:businessId/close-periods/:period/actions", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(businessPeriodParams, request.params);
    const body = parseBody(actionBody, request.body);
    const workspaceId = await repo().workspaceIdForBusiness(params.businessId, request.auth.userId);
    if (!workspaceId) throw new NotFoundError("Business not found or access denied.");
    const result = await repo().transition({ ...params, userId: request.auth.userId, action: body.action as CloseAction, note: body.note ?? null });
    return { data: { close: result } };
  });
};

export default routes;
