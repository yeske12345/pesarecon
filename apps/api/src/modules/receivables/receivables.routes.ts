import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresReceivablesRepository } from "./receivables.repository.js";
import { ageingQuery, createPromiseBody, customerPromiseListQuery, promiseListQuery, receivablesBusinessParams, receivablesCustomerParams, receivablesInvoiceParams, receivablesPromiseParams, statementExportQuery, statementQuery, updatePromiseBody } from "./receivables.schemas.js";
import type { PaymentPromiseRecord, ReceivablesService } from "./receivables.service.js";
import { createReceivablesService } from "./receivables.service.js";

export interface ReceivablesRoutesOptions {
  authService?: AuthService;
  receivablesService?: ReceivablesService;
}

function promiseJson(promise: PaymentPromiseRecord) {
  return {
    ...promise,
    completedAt: promise.completedAt?.toISOString() ?? null,
    createdAt: promise.createdAt.toISOString(),
    updatedAt: promise.updatedAt.toISOString(),
  };
}

function attachment(reply: { header: (name: string, value: string) => unknown }, contentType: string, filename: string) {
  reply.header("content-type", contentType);
  reply.header("content-disposition", `attachment; filename="${filename}"`);
  reply.header("cache-control", "private, no-store");
  reply.header("x-content-type-options", "nosniff");
}

const routes: FastifyPluginAsync<ReceivablesRoutesOptions> = async (app, options = {}) => {
  let service = options.receivablesService;
  const getService = (): ReceivablesService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createReceivablesService(createPostgresReceivablesRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/invoices/:invoiceId/pdf", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(receivablesInvoiceParams, request.params);
    const rendered = await getService().invoicePdf(businessId, invoiceId, request.auth.userId);
    if (!rendered) throw new NotFoundError("Invoice not found.");
    attachment(reply, "application/pdf", rendered.filename);
    return reply.send(rendered.buffer);
  });

  app.get("/businesses/:businessId/invoices/:invoiceId/reminder", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, invoiceId } = parseParams(receivablesInvoiceParams, request.params);
    const reminder = await getService().reminder(businessId, invoiceId, request.auth.userId);
    if (!reminder) throw new NotFoundError("Invoice not found.");
    return { data: { reminder } };
  });

  app.get("/businesses/:businessId/customers/:customerId/statement", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(receivablesCustomerParams, request.params);
    const query = parseQuery(statementQuery, request.query);
    const statement = await getService().statement(businessId, customerId, request.auth.userId, { from: query.from ?? null, to: query.to ?? null });
    if (!statement) throw new NotFoundError("Customer not found.");
    return { data: { statement } };
  });

  app.get("/businesses/:businessId/customers/:customerId/statement/export", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(receivablesCustomerParams, request.params);
    const query = parseQuery(statementExportQuery, request.query);
    const range = { from: query.from ?? null, to: query.to ?? null };
    if (query.format === "csv") {
      const rendered = await getService().statementCsv(businessId, customerId, request.auth.userId, range);
      if (!rendered) throw new NotFoundError("Customer not found.");
      attachment(reply, "text/csv; charset=utf-8", rendered.filename);
      return reply.send(rendered.content);
    }
    const rendered = await getService().statementPdf(businessId, customerId, request.auth.userId, range);
    if (!rendered) throw new NotFoundError("Customer not found.");
    attachment(reply, "application/pdf", rendered.filename);
    return reply.send(rendered.buffer);
  });

  app.get("/businesses/:businessId/receivables/ageing", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(receivablesBusinessParams, request.params);
    const query = parseQuery(ageingQuery, request.query);
    const ageing = await getService().ageing(businessId, request.auth.userId, query.asOf);
    if (!ageing) throw new NotFoundError("Business not found.");
    return { data: { ageing } };
  });

  app.get("/businesses/:businessId/receivables/payment-promises", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(receivablesBusinessParams, request.params);
    const query = parseQuery(promiseListQuery, request.query);
    const promises = await getService().listPromises(businessId, request.auth.userId, {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      overdueOnly: query.overdueOnly,
    });
    if (!promises) throw new NotFoundError("Business not found.");
    return { data: { promises: promises.map(promiseJson) } };
  });

  app.get("/businesses/:businessId/customers/:customerId/payment-promises", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(receivablesCustomerParams, request.params);
    const query = parseQuery(customerPromiseListQuery, request.query);
    const promises = await getService().listCustomerPromises(businessId, customerId, request.auth.userId, query.status);
    if (!promises) throw new NotFoundError("Customer not found.");
    return { data: { promises: promises.map(promiseJson) } };
  });

  app.post("/businesses/:businessId/customers/:customerId/payment-promises", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(receivablesCustomerParams, request.params);
    const body = parseBody(createPromiseBody, request.body);
    const promise = await getService().createPromise({ businessId, customerId, userId: request.auth.userId, ...body });
    return reply.status(201).send({ data: { promise: promiseJson(promise) } });
  });

  app.patch("/businesses/:businessId/customers/:customerId/payment-promises/:promiseId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId, promiseId } = parseParams(receivablesPromiseParams, request.params);
    const body = parseBody(updatePromiseBody, request.body);
    const { expectedStatus, ...changes } = body;
    const promise = await getService().updatePromise({ businessId, customerId, promiseId, userId: request.auth.userId, ...(expectedStatus ? { expectedStatus } : {}), changes });
    return { data: { promise: promiseJson(promise) } };
  });
};

export default routes;
