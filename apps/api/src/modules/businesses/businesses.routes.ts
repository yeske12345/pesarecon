import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresBusinessesRepository } from "./businesses.repository.js";
import type { BusinessesService } from "./businesses.service.js";
import { createBusinessesService } from "./businesses.service.js";
import { businessParams, createBusinessBody, createBusinessWithPaymentAccountBody, createPaymentAccountBody, paymentAccountParams, updateBusinessBody, updatePaymentAccountBody, setBusinessMemberRoleBody, workspaceBusinessParams } from "./businesses.schemas.js";

export interface BusinessesRoutesOptions { authService?: AuthService; businessesService?: BusinessesService; }
const routes: FastifyPluginAsync<BusinessesRoutesOptions> = async (app, options = {}) => {
  let service = options.businessesService;
  const getService = (): BusinessesService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createBusinessesService(createPostgresBusinessesRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/workspaces/:workspaceId/businesses", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceBusinessParams, request.params);
    const businesses = await getService().listForWorkspace(workspaceId, request.auth.userId);
    return { data: { businesses: businesses.map((b) => ({ ...b, createdAt: b.createdAt.toISOString(), updatedAt: b.updatedAt.toISOString() })) } };
  });

  app.post("/workspaces/:workspaceId/businesses", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceBusinessParams, request.params);
    const body = parseBody(createBusinessBody, request.body);
    const business = await getService().createForWorkspace({ ...body, workspaceId, userId: request.auth.userId });
    if (!business) throw new NotFoundError("Workspace not found.");
    return reply.status(201).send({ data: { business: { ...business, createdAt: business.createdAt.toISOString(), updatedAt: business.updatedAt.toISOString() } } });
  });

  app.post("/workspaces/:workspaceId/businesses/setup", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(workspaceBusinessParams, request.params);
    const body = parseBody(createBusinessWithPaymentAccountBody, request.body);
    const setup = await getService().createForWorkspaceWithPaymentAccount({
      name: body.name, businessType: body.businessType, registrationNumber: body.registrationNumber,
      workspaceId, userId: request.auth.userId, paymentAccount: body.paymentAccount,
    });
    if (!setup) throw new NotFoundError("Workspace not found.");
    return reply.status(201).send({ data: {
      business: { ...setup.business, createdAt: setup.business.createdAt.toISOString(), updatedAt: setup.business.updatedAt.toISOString() },
      paymentAccount: { ...setup.paymentAccount, createdAt: setup.paymentAccount.createdAt.toISOString(), updatedAt: setup.paymentAccount.updatedAt.toISOString() },
    } });
  });

  app.get("/businesses/:businessId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const business = await getService().findForUser(businessId, request.auth.userId);
    if (!business) throw new NotFoundError("Business not found.");
    return { data: { business: { ...business, createdAt: business.createdAt.toISOString(), updatedAt: business.updatedAt.toISOString() } } };
  });

  app.patch("/businesses/:businessId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(updateBusinessBody, request.body);
    const business = await getService().updateForUser(businessId, request.auth.userId, body);
    if (!business) throw new NotFoundError("Business not found or you do not have permission to update it.");
    return { data: { business: { ...business, createdAt: business.createdAt.toISOString(), updatedAt: business.updatedAt.toISOString() } } };
  });

  app.post("/businesses/:businessId/archive", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const business = await getService().archiveForUser(businessId, request.auth.userId);
    if (!business) throw new NotFoundError("Business not found or already archived.");
    return { data: { business: { ...business, createdAt: business.createdAt.toISOString(), updatedAt: business.updatedAt.toISOString() } } };
  });

  app.post("/businesses/:businessId/restore", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const business = await getService().restoreForUser(businessId, request.auth.userId);
    if (!business) throw new NotFoundError("Archived business not found or you do not have permission to restore it.");
    return { data: { business: { ...business, createdAt: business.createdAt.toISOString(), updatedAt: business.updatedAt.toISOString() } } };
  });

  app.delete("/businesses/:businessId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const deleted = await getService().deleteEmptyForUser(businessId, request.auth.userId);
    if (!deleted) throw new NotFoundError("Archived business not found or you do not have permission to delete it.");
    return { data: { deleted: true } };
  });

  app.get("/businesses/:businessId/payment-accounts", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const accounts = await getService().listPaymentAccounts(businessId, request.auth.userId);
    if (!accounts) throw new NotFoundError("Business not found.");
    return { data: { paymentAccounts: accounts.map((a) => ({ ...a, createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString() })) } };
  });

  app.post("/businesses/:businessId/payment-accounts", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(createPaymentAccountBody, request.body);
    const paymentAccount = await getService().createPaymentAccount({ ...body, businessId, userId: request.auth.userId });
    if (!paymentAccount) throw new NotFoundError("Business not found or you do not have permission to manage its payment accounts.");
    return reply.status(201).send({ data: { paymentAccount: { ...paymentAccount, createdAt: paymentAccount.createdAt.toISOString(), updatedAt: paymentAccount.updatedAt.toISOString() } } });
  });

  app.patch("/businesses/:businessId/payment-accounts/:accountId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, accountId } = parseParams(paymentAccountParams, request.params);
    const changes = parseBody(updatePaymentAccountBody, request.body);
    const paymentAccount = await getService().updatePaymentAccount({ businessId, accountId, userId: request.auth.userId, changes });
    if (!paymentAccount) throw new NotFoundError("Payment account not found or access denied.");
    return { data: { paymentAccount: { ...paymentAccount, createdAt: paymentAccount.createdAt.toISOString(), updatedAt: paymentAccount.updatedAt.toISOString() } } };
  });

  app.get("/businesses/:businessId/members", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const members = await getService().listMembers(businessId, request.auth.userId);
    if (!members) throw new NotFoundError("Business not found or you do not have permission to manage membership.");
    return { data: { members } };
  });

  app.get("/businesses/:businessId/eligible-members", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const members = await getService().listWorkspaceMembersForBusiness(businessId, request.auth.userId);
    if (!members) throw new NotFoundError("Business not found or you do not have permission to manage membership.");
    return { data: { members } };
  });

  app.delete("/businesses/:businessId/members/:memberUserId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const { memberUserId } = parseParams(z.object({ memberUserId: z.string().uuid() }), request.params);
    const removed = await getService().removeMember({ businessId, actorUserId: request.auth.userId, memberUserId });
    if (!removed) throw new NotFoundError("Business member not found or you do not have permission to remove them.");
    return { data: { removed: true } };
  });

  app.put("/businesses/:businessId/members", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(businessParams, request.params);
    const body = parseBody(setBusinessMemberRoleBody, request.body);
    const updated = await getService().setMemberRole({ businessId, actorUserId: request.auth.userId, memberUserId: body.userId, role: body.role });
    if (!updated) throw new NotFoundError("Business or workspace member not found, or you do not have permission to manage membership.");
    return { data: { updated: true } };
  });
};
export default routes;
