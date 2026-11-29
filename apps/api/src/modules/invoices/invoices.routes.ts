import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresInvoicesRepository } from "./invoices.repository.js";
import type { InvoicesService } from "./invoices.service.js";
import { createInvoicesService } from "./invoices.service.js";
import { createInvoiceBody, invoiceListQuery, invoiceParams, invoiceRecordParams, updateInvoiceBody } from "./invoices.schemas.js";

export interface InvoicesRoutesOptions { authService?: AuthService; invoicesService?: InvoicesService; }
const routes: FastifyPluginAsync<InvoicesRoutesOptions> = async (app, options = {}) => {
  let service = options.invoicesService;
  const getService = (): InvoicesService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createInvoicesService(createPostgresInvoicesRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/invoices", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(invoiceParams, request.params);
    const filters = parseBody(invoiceListQuery, request.query);
    const invoices = await getService().listForBusiness(businessId, request.auth.userId, filters);
    if (!invoices) throw new NotFoundError("Business not found.");
    return { data: { invoices: invoices.map((invoice) => ({ ...invoice, createdAt: invoice.createdAt.toISOString(), updatedAt: invoice.updatedAt.toISOString() })) } };
  });

  app.get("/businesses/:businessId/invoices/:invoiceId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(invoiceRecordParams, request.params);
    const invoice = await getService().findForBusiness(businessId, invoiceId, request.auth.userId);
    if (!invoice) throw new NotFoundError("Invoice not found.");
    return { data: { invoice: { ...invoice, createdAt: invoice.createdAt.toISOString(), updatedAt: invoice.updatedAt.toISOString() } } };
  });

  app.post("/businesses/:businessId/invoices", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(invoiceParams, request.params);
    const body = parseBody(createInvoiceBody, request.body);
    const invoice = await getService().createForBusiness({ ...body, businessId, userId: request.auth.userId });
    if (!invoice) throw new NotFoundError("Business or customer not found, or you do not have permission to create invoices.");
    return reply.status(201).send({ data: { invoice: { ...invoice, createdAt: invoice.createdAt.toISOString(), updatedAt: invoice.updatedAt.toISOString() } } });
  });

  app.patch("/businesses/:businessId/invoices/:invoiceId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(invoiceRecordParams, request.params);
    const changes = parseBody(updateInvoiceBody, request.body);
    const invoice = await getService().updateForBusiness({ businessId, invoiceId, userId: request.auth.userId, changes });
    if (!invoice) throw new NotFoundError("Invoice not found or you do not have permission to update it.");
    return { data: { invoice: { ...invoice, createdAt: invoice.createdAt.toISOString(), updatedAt: invoice.updatedAt.toISOString() } } };
  });

  app.post("/businesses/:businessId/invoices/:invoiceId/void", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(invoiceRecordParams, request.params);
    const invoice = await getService().voidForBusiness({ businessId, invoiceId, userId: request.auth.userId });
    if (!invoice) throw new NotFoundError("Invoice not found, already void, or has effective payment allocations.");
    return { data: { invoice: { ...invoice, createdAt: invoice.createdAt.toISOString(), updatedAt: invoice.updatedAt.toISOString() } } };
  });
};
export default routes;
