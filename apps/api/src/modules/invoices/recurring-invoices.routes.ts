import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import { RECURRING_INVOICE_CADENCES } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresRecurringInvoicesRepository, type RecurringInvoicesRepository } from "./recurring-invoices.repository.js";

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const amountMinor = z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n);
const businessParams = z.object({ businessId: uuid });
const templateParams = z.object({ businessId: uuid, templateId: uuid });
const invoiceParams = z.object({ businessId: uuid, invoiceId: uuid });
const createBody = z.object({
  customerId: uuid,
  description: z.string().trim().min(1).max(1_000),
  amountMinor,
  cadence: z.enum(RECURRING_INVOICE_CADENCES),
  nextOccurrenceDate: dateOnly,
  dueDays: z.number().int().min(0).max(365).default(0),
  invoiceNumberPrefix: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/).default("INV"),
  paymentReference: z.string().trim().max(240).nullable().optional(),
  endDate: dateOnly.nullable().optional(),
}).strict().refine((value) => !value.endDate || value.endDate >= value.nextOccurrenceDate, {
  message: "End date cannot be before the next occurrence date.",
  path: ["endDate"],
});
const updateBody = z.object({
  customerId: uuid.optional(),
  description: z.string().trim().min(1).max(1_000).optional(),
  amountMinor: amountMinor.optional(),
  cadence: z.enum(RECURRING_INVOICE_CADENCES).optional(),
  nextOccurrenceDate: dateOnly.optional(),
  dueDays: z.number().int().min(0).max(365).optional(),
  invoiceNumberPrefix: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/).optional(),
  paymentReference: z.string().trim().max(240).nullable().optional(),
  endDate: dateOnly.nullable().optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Supply at least one template change.");
const generateBody = z.object({ occurrenceDate: dateOnly }).strict();

export interface RecurringInvoiceRoutesOptions {
  authService?: AuthService;
  repository?: RecurringInvoicesRepository;
}

const routes: FastifyPluginAsync<RecurringInvoiceRoutesOptions> = async (app, options = {}) => {
  let repository: ReturnType<typeof createPostgresRecurringInvoicesRepository> | undefined;
  const getRepository = () => {
    if (repository) return repository;
    if (options.repository) { repository = options.repository; return repository; }
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    repository = createPostgresRecurringInvoicesRepository(app.db as DatabaseClient);
    return repository;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  app.get("/businesses/:businessId/recurring-invoice-templates", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const templates = await getRepository().listForBusiness(businessId, request.auth.userId);
    if (!templates) throw new NotFoundError("Business not found.");
    return { data: { templates } };
  });

  app.post("/businesses/:businessId/recurring-invoice-templates", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(createBody, request.body);
    const template = await getRepository().createTemplate({ ...body, businessId, userId: request.auth.userId });
    if (!template) throw new NotFoundError("Business or active customer not found, or you do not have permission to manage invoice templates.");
    return reply.status(201).send({ data: { template } });
  });

  app.patch("/businesses/:businessId/recurring-invoice-templates/:templateId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, templateId } = parseParams(templateParams, request.params);
    const changes = parseBody(updateBody, request.body);
    const template = await getRepository().updateTemplate({ businessId, templateId, userId: request.auth.userId, changes });
    if (!template) throw new NotFoundError("Template or active customer not found, or you do not have permission to update it.");
    return { data: { template } };
  });

  app.post("/businesses/:businessId/recurring-invoice-templates/:templateId/generate", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, templateId } = parseParams(templateParams, request.params);
    const body = parseBody(generateBody, request.body);
    const result = await getRepository().generateDraft({ ...body, businessId, templateId, userId: request.auth.userId });
    if (!result) throw new NotFoundError("Template not found or you do not have permission to generate a draft.");
    return reply.status(result.generated ? 201 : 200).send({ data: result });
  });

  app.post("/businesses/:businessId/invoices/:invoiceId/issue", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(invoiceParams, request.params);
    const invoice = await getRepository().issueDraft({ businessId, invoiceId, userId: request.auth.userId });
    if (!invoice) throw new NotFoundError("Recurring invoice draft not found, already issued, or you do not have permission to issue it.");
    return { data: { invoice } };
  });
};

export default routes;
