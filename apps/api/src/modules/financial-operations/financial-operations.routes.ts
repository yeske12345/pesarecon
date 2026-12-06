import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseWithSchema } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresFinancialOperationsRepository } from "./financial-operations.repository.js";
import type { FinancialOperationsService } from "./financial-operations.service.js";
import { createFinancialOperationsService } from "./financial-operations.service.js";
import {
  businessAllocationParams,
  businessProposalParams,
  acceptProposalBody,
  bulkAcceptProposalsBody,
  bulkRunParams,
  rejectProposalBody,
  businessTransactionParams,
  idempotencyKeyHeader,
  linkTransactionReversalBody,
  manualAllocationBody,
  reverseAllocationBody,
} from "./financial-operations.schemas.js";

export interface FinancialOperationsRoutesOptions {
  authService?: AuthService;
  financialOperationsService?: FinancialOperationsService;
}

const routes: FastifyPluginAsync<FinancialOperationsRoutesOptions> = async (app, options = {}) => {
  let service = options.financialOperationsService;
  const getService = (): FinancialOperationsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createFinancialOperationsService(createPostgresFinancialOperationsRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  app.post("/businesses/:businessId/transactions/:transactionId/allocations", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, transactionId } = parseParams(businessTransactionParams, request.params);
    const body = parseBody(manualAllocationBody, request.body);
    const idempotencyKey = parseWithSchema(idempotencyKeyHeader, request.headers["idempotency-key"], "Idempotency-Key header");
    const result = await getService().createManualAllocation({
      businessId, transactionId, userId: request.auth.userId, invoiceId: body.invoiceId,
      amountMinor: body.amountMinor, idempotencyKey,
    });
    if (!result) throw new NotFoundError("Business, transaction or invoice not found, or access denied.");
    return reply.status(201).send({ data: result });
  });

  app.post("/businesses/:businessId/reconciliation-runs/:runId/proposals/:proposalId/accept", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, runId, proposalId } = parseParams(businessProposalParams, request.params);
    const body = parseBody(acceptProposalBody, request.body ?? {});
    const idempotencyKey = parseWithSchema(idempotencyKeyHeader, request.headers["idempotency-key"], "Idempotency-Key header");
    const result = await getService().acceptProposal({ businessId, runId, proposalId, userId: request.auth.userId, amountMinor: body.amountMinor, idempotencyKey });
    if (!result) throw new NotFoundError("Proposal not found or access denied.");
    return reply.status(201).send({ data: result });
  });

  app.post("/businesses/:businessId/reconciliation-runs/:runId/proposals/bulk-accept", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, runId } = parseParams(bulkRunParams, request.params);
    const body = parseBody(bulkAcceptProposalsBody, request.body);
    const idempotencyKey = parseWithSchema(idempotencyKeyHeader, request.headers["idempotency-key"], "Idempotency-Key header");
    const result = await getService().acceptProposalsBulk({ businessId, runId, proposalIds: body.proposalIds, userId: request.auth.userId, idempotencyKey });
    if (!result) throw new NotFoundError("Reconciliation run not found or access denied.");
    return reply.status(result.replayed ? 200 : 201).send({ data: { result } });
  });

  app.post("/businesses/:businessId/reconciliation-runs/:runId/proposals/:proposalId/reject", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, runId, proposalId } = parseParams(businessProposalParams, request.params);
    const body = parseBody(rejectProposalBody, request.body);
    const result = await getService().rejectProposal({ businessId, runId, proposalId, userId: request.auth.userId, reason: body.reason });
    if (!result) throw new NotFoundError("Proposal not found or access denied.");
    return reply.status(200).send({ data: result });
  });

  app.post("/businesses/:businessId/transactions/:transactionId/link-reversal", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, transactionId } = parseParams(businessTransactionParams, request.params);
    const body = parseBody(linkTransactionReversalBody, request.body);
    const result = await getService().linkTransactionReversal({ businessId, transactionId, originalTransactionId: body.originalTransactionId, userId: request.auth.userId });
    if (!result) throw new NotFoundError("Transaction not found or access denied.");
    return reply.status(200).send({ data: result });
  });

  app.post("/businesses/:businessId/allocations/:allocationId/reversals", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, allocationId } = parseParams(businessAllocationParams, request.params);
    const body = parseBody(reverseAllocationBody, request.body);
    const idempotencyKey = parseWithSchema(idempotencyKeyHeader, request.headers["idempotency-key"], "Idempotency-Key header");
    const result = await getService().reverseAllocation({
      businessId, allocationId, userId: request.auth.userId, amountMinor: body.amountMinor,
      reason: body.reason, idempotencyKey,
    });
    if (!result) throw new NotFoundError("Allocation not found or access denied.");
    return reply.status(201).send({ data: result });
  });
};

export default routes;
