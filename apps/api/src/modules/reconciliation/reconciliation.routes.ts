import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresReconciliationRepository } from "./reconciliation.repository.js";
import type { ReconciliationService } from "./reconciliation.service.js";
import { createReconciliationService } from "./reconciliation.service.js";
import { idempotencyKeyHeader, reconciliationBusinessParams, reconciliationPeriodBody, reconciliationRunListQuery, reconciliationRunParams } from "./reconciliation.schemas.js";

export interface ReconciliationRoutesOptions { authService?: AuthService; reconciliationService?: ReconciliationService; }

const routes: FastifyPluginAsync<ReconciliationRoutesOptions> = async (app, options = {}) => {
  let service = options.reconciliationService;
  const getService = (): ReconciliationService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createReconciliationService(createPostgresReconciliationRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.post("/businesses/:businessId/reconciliation-runs", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const body = parseBody(reconciliationPeriodBody, request.body ?? {});
    const rawKey = request.headers["idempotency-key"];
    const key = idempotencyKeyHeader.safeParse(rawKey);
    if (!key.success) throw new ValidationError("A valid Idempotency-Key header is required.");
    const detail = await getService().createRun({ businessId, userId: request.auth.userId, idempotencyKey: key.data, period: body.period });
    if (!detail) throw new NotFoundError("Business not found or you do not have permission to reconcile it.");
    return reply.status(201).send({ data: detail });
  });

  app.get("/businesses/:businessId/reconciliation-runs", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const filters = reconciliationRunListQuery.parse(request.query);
    const result = await getService().listRuns(businessId, request.auth.userId, filters);
    if (!result) throw new NotFoundError("Business not found or access denied.");
    return { data: result };
  });

  app.get("/businesses/:businessId/reconciliation-runs/:runId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, runId } = parseParams(reconciliationRunParams, request.params);
    const detail = await getService().findRun(businessId, runId, request.auth.userId);
    if (!detail) throw new NotFoundError("Reconciliation run not found or access denied.");
    return { data: detail };
  });
};

export default routes;
