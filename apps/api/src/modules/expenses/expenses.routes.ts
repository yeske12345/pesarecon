import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import {
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  ValidationError,
} from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresExpensesRepository } from "./expenses.repository.js";
import {
  budgetPeriodQuery,
  cashFlowQuery,
  categoryListQuery,
  changeExpenseStatusBody,
  createCategoryBody,
  createExpenseBody,
  createTemplateBody,
  expenseAttachmentParams,
  expenseBudgetParams,
  expenseCategoryParams,
  expenseListQuery,
  expenseParams,
  expensesBusinessParams,
  expenseTemplateParams,
  generateDraftBody,
  updateCategoryBody,
  updateExpenseBody,
  updateTemplateBody,
  upsertBudgetBody,
} from "./expenses.schemas.js";
import {
  createExpensesService,
  type ExpenseAttachmentSummary,
  type ExpenseCategoryRecord,
  type ExpenseRecord,
  type ExpensesService,
  type RecurringExpenseTemplateRecord,
} from "./expenses.service.js";

export interface ExpensesRoutesOptions {
  authService?: AuthService;
  expensesService?: ExpensesService;
}

function iso(value: Date): string {
  return value.toISOString();
}

function expenseJson(record: ExpenseRecord) {
  return {
    ...record,
    createdAt: iso(record.createdAt),
    updatedAt: iso(record.updatedAt),
    attachments: record.attachments.map(attachmentJson),
  };
}

function attachmentJson(record: ExpenseAttachmentSummary) {
  return { ...record, createdAt: iso(record.createdAt) };
}

function categoryJson(record: ExpenseCategoryRecord) {
  return {
    ...record,
    createdAt: iso(record.createdAt),
    updatedAt: iso(record.updatedAt),
  };
}

function templateJson(record: RecurringExpenseTemplateRecord) {
  return {
    ...record,
    createdAt: iso(record.createdAt),
    updatedAt: iso(record.updatedAt),
  };
}

function budgetJson<T extends { createdAt: Date; updatedAt: Date }>(record: T) {
  return {
    ...record,
    createdAt: iso(record.createdAt),
    updatedAt: iso(record.updatedAt),
  };
}

function safeAsciiFilename(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return fallback || "receipt";
}

function receipt(reply: { header: (name: string, value: string) => unknown }, contentType: string, filename: string) {
  const ascii = safeAsciiFilename(filename);
  reply.header("content-type", contentType);
  reply.header(
    "content-disposition",
    `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
  );
  reply.header("cache-control", "private, no-store");
  reply.header("x-content-type-options", "nosniff");
}

const MAX_RECEIPT_BYTES = 10 * 1_024 * 1_024;

const routes: FastifyPluginAsync<ExpensesRoutesOptions> = async (app, options = {}) => {
  await app.register(multipart, {
    limits: {
      fileSize: Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, MAX_RECEIPT_BYTES),
      files: 1,
      fields: 0,
      parts: 1,
    },
  });

  let service = options.expensesService;
  const getService = (): ExpensesService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createExpensesService(createPostgresExpensesRepository(app.db as DatabaseClient), {
      uploadDirectory: app.config.IMPORT_UPLOAD_DIRECTORY,
      maxFileSizeBytes: Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES, MAX_RECEIPT_BYTES),
    });
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  // Categories
  app.get("/businesses/:businessId/expense-categories", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const query = parseQuery(categoryListQuery, request.query);
    const categories = await getService().listCategories(businessId, request.auth.userId, query.includeInactive);
    return { data: { categories: categories.map(categoryJson) } };
  });

  app.post("/businesses/:businessId/expense-categories", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const body = parseBody(createCategoryBody, request.body);
    const category = await getService().createCategory({ businessId, userId: request.auth.userId, name: body.name });
    return reply.status(201).send({ data: { category: categoryJson(category) } });
  });

  app.patch("/businesses/:businessId/expense-categories/:categoryId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, categoryId } = parseParams(expenseCategoryParams, request.params);
    const body = parseBody(updateCategoryBody, request.body);
    const category = await getService().updateCategory({
      businessId,
      categoryId,
      userId: request.auth.userId,
      changes: body,
    });
    return { data: { category: categoryJson(category) } };
  });

  // Expense register
  app.get("/businesses/:businessId/expenses", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const query = parseQuery(expenseListQuery, request.query);
    const result = await getService().listExpenses(businessId, request.auth.userId, {
      ...(query.search ? { search: query.search } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
      page: query.page,
      pageSize: query.pageSize,
    });
    return {
      data: {
        expenses: result.items.map(expenseJson),
        pagination: { total: result.total, page: result.page, pageSize: result.pageSize },
      },
    };
  });

  app.get("/businesses/:businessId/expenses/:expenseId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId } = parseParams(expenseParams, request.params);
    const expense = await getService().findExpense(businessId, expenseId, request.auth.userId);
    return { data: { expense: expenseJson(expense) } };
  });

  app.post("/businesses/:businessId/expenses", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const body = parseBody(createExpenseBody, request.body);
    const expense = await getService().createExpense({
      businessId,
      userId: request.auth.userId,
      categoryId: body.categoryId,
      supplier: body.supplier ?? null,
      description: body.description,
      expenseDate: body.expenseDate,
      dueDate: body.dueDate ?? null,
      amountMinor: body.amountMinor,
      status: body.status,
    });
    return reply.status(201).send({ data: { expense: expenseJson(expense) } });
  });

  app.patch("/businesses/:businessId/expenses/:expenseId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId } = parseParams(expenseParams, request.params);
    const body = parseBody(updateExpenseBody, request.body);
    const expense = await getService().updateExpense({
      businessId,
      expenseId,
      userId: request.auth.userId,
      changes: body,
    });
    return { data: { expense: expenseJson(expense) } };
  });

  app.post("/businesses/:businessId/expenses/:expenseId/status", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId } = parseParams(expenseParams, request.params);
    const body = parseBody(changeExpenseStatusBody, request.body);
    const expense = await getService().changeExpenseStatus({
      businessId,
      expenseId,
      userId: request.auth.userId,
      status: body.status,
      ...(body.expectedStatus ? { expectedStatus: body.expectedStatus } : {}),
    });
    return { data: { expense: expenseJson(expense) } };
  });

  // Receipts
  app.post("/businesses/:businessId/expenses/:expenseId/attachments", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId } = parseParams(expenseParams, request.params);
    let uploaded: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type !== "file" || part.fieldname !== "file" || uploaded) {
          if (part.type === "file") part.file.resume();
          throw new ValidationError("Upload exactly one receipt using the file field.");
        }
        const buffer = await part.toBuffer();
        if (part.file.truncated) throw new PayloadTooLargeError();
        uploaded = { filename: part.filename, mimetype: part.mimetype, buffer };
      }
    } catch (error) {
      if (error instanceof Error && ["RequestFileTooLargeError", "FilesLimitError", "FieldsLimitError", "PartsLimitError"].includes(error.name)) {
        throw error.name === "RequestFileTooLargeError" ? new PayloadTooLargeError() : new ValidationError("Upload exactly one receipt.");
      }
      throw error;
    }
    if (!uploaded) throw new ValidationError("Attach a PDF or image receipt.");
    const attachment = await getService().uploadAttachment({
      businessId,
      expenseId,
      userId: request.auth.userId,
      filename: uploaded.filename,
      mimetype: uploaded.mimetype,
      buffer: uploaded.buffer,
    });
    return reply.status(201).send({ data: { attachment: attachmentJson(attachment) } });
  });

  app.get("/businesses/:businessId/expenses/:expenseId/attachments/:attachmentId", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId, attachmentId } = parseParams(expenseAttachmentParams, request.params);
    const file = await getService().getAttachmentFile(businessId, expenseId, attachmentId, request.auth.userId);
    if (!file) throw new NotFoundError("Receipt not found.");
    receipt(reply, file.contentType, file.fileName);
    return reply.send(file.buffer);
  });

  app.delete("/businesses/:businessId/expenses/:expenseId/attachments/:attachmentId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, expenseId, attachmentId } = parseParams(expenseAttachmentParams, request.params);
    const result = await getService().deleteAttachment(businessId, expenseId, attachmentId, request.auth.userId);
    return { data: result };
  });

  // Budgets
  app.get("/businesses/:businessId/budgets", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const query = parseQuery(budgetPeriodQuery, request.query);
    const budget = await getService().getBudgetPeriod(businessId, request.auth.userId, query.period);
    return {
      data: {
        budget: {
          ...budget,
          budgets: budget.budgets.map((line) => budgetJson(line)),
        },
      },
    };
  });

  app.put("/businesses/:businessId/budgets", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const body = parseBody(upsertBudgetBody, request.body);
    const budget = await getService().upsertBudget({
      businessId,
      userId: request.auth.userId,
      categoryId: body.categoryId,
      period: body.period,
      amountMinor: body.amountMinor,
    });
    return reply.status(200).send({ data: { budget: budgetJson(budget) } });
  });

  app.delete("/businesses/:businessId/budgets/:budgetId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, budgetId } = parseParams(expenseBudgetParams, request.params);
    const result = await getService().deleteBudget({ businessId, budgetId, userId: request.auth.userId });
    return { data: result };
  });

  // Recurring templates
  app.get("/businesses/:businessId/recurring-expense-templates", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const templates = await getService().listTemplates(businessId, request.auth.userId);
    return { data: { templates: templates.map(templateJson) } };
  });

  app.post("/businesses/:businessId/recurring-expense-templates", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const body = parseBody(createTemplateBody, request.body);
    const template = await getService().createTemplate({
      businessId,
      userId: request.auth.userId,
      categoryId: body.categoryId,
      supplier: body.supplier ?? null,
      description: body.description,
      amountMinor: body.amountMinor,
      cadence: body.cadence,
      nextOccurrenceDate: body.nextOccurrenceDate,
      endDate: body.endDate ?? null,
    });
    return reply.status(201).send({ data: { template: templateJson(template) } });
  });

  app.patch("/businesses/:businessId/recurring-expense-templates/:templateId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, templateId } = parseParams(expenseTemplateParams, request.params);
    const body = parseBody(updateTemplateBody, request.body);
    const template = await getService().updateTemplate({
      businessId,
      templateId,
      userId: request.auth.userId,
      changes: body,
    });
    return { data: { template: templateJson(template) } };
  });

  app.post("/businesses/:businessId/recurring-expense-templates/:templateId/generate", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, templateId } = parseParams(expenseTemplateParams, request.params);
    const body = parseBody(generateDraftBody, request.body ?? {});
    const result = await getService().generateDraft({
      businessId,
      templateId,
      userId: request.auth.userId,
      ...(body.asOfDate ? { asOfDate: body.asOfDate } : {}),
    });
    return reply.status(201).send({
      data: {
        generated: result.generated,
        occurrenceDate: result.occurrenceDate,
        template: templateJson(result.template),
        expense: result.expense ? expenseJson(result.expense) : null,
      },
    });
  });

  // Cash flow
  app.get("/businesses/:businessId/expenses/cash-flow", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(expensesBusinessParams, request.params);
    const query = parseQuery(cashFlowQuery, request.query);
    const cashFlow = await getService().getCashFlow(businessId, request.auth.userId, query.asOf);
    return { data: { cashFlow } };
  });
};

export default routes;
