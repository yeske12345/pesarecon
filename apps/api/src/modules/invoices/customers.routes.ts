import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresCustomersRepository } from "./customers.repository.js";
import type { CustomersService } from "./customers.service.js";
import { createCustomersService } from "./customers.service.js";
import { createCustomerBody, customerListQuery, customerParams, customerRecordParams, updateCustomerBody } from "./customers.schemas.js";

export interface CustomersRoutesOptions { authService?: AuthService; customersService?: CustomersService; }
const routes: FastifyPluginAsync<CustomersRoutesOptions> = async (app, options = {}) => {
  let service = options.customersService;
  const getService = (): CustomersService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createCustomersService(createPostgresCustomersRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/customers", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    const query = parseBody(customerListQuery, request.query);
    const customers = await getService().listForBusiness(businessId, request.auth.userId, query.search, query.includeArchived);
    if (!customers) throw new NotFoundError("Business not found.");
    return { data: { customers: customers.map((customer) => ({ ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null })) } };
  });

  app.post("/businesses/:businessId/customers", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(customerParams, request.params);
    const body = parseBody(createCustomerBody, request.body);
    const customer = await getService().createForBusiness({ ...body, businessId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Business not found or you do not have permission to manage customers.");
    return reply.status(201).send({ data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } });
  });

  app.post("/businesses/:businessId/customers/:customerId/archive", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const customer = await getService().archiveForBusiness({ businessId, customerId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Customer not found or you do not have permission to archive it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });

  app.post("/businesses/:businessId/customers/:customerId/restore", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const customer = await getService().restoreForBusiness({ businessId, customerId, userId: request.auth.userId });
    if (!customer) throw new NotFoundError("Archived customer not found or you do not have permission to restore it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });

  app.patch("/businesses/:businessId/customers/:customerId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, customerId } = parseParams(customerRecordParams, request.params);
    const changes = parseBody(updateCustomerBody, request.body);
    const customer = await getService().updateForBusiness({ businessId, customerId, userId: request.auth.userId, changes });
    if (!customer) throw new NotFoundError("Customer not found or you do not have permission to update it.");
    return { data: { customer: { ...customer, createdAt: customer.createdAt.toISOString(), updatedAt: customer.updatedAt.toISOString(), archivedAt: customer.archivedAt?.toISOString() ?? null } } };
  });
};
export default routes;
