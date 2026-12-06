import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { createPostgresReconciliationRepository } from "./reconciliation.repository.js";
import type { ReconciliationService } from "./reconciliation.service.js";
import { createReconciliationService } from "./reconciliation.service.js";
import { executeScheduleRun } from "./reconciliation.schedule-runner.js";
import { createPostgresReconciliationSchedulesRepository, type ReconciliationSchedulesRepository } from "./reconciliation.schedules.js";
import { createPostgresReconciliationSettingsRepository } from "./reconciliation.settings.repository.js";
import type { ReconciliationSettingsService } from "./reconciliation.settings.service.js";
import { createReconciliationSettingsService } from "./reconciliation.settings.service.js";
import { createScheduleBody, idempotencyKeyHeader, reconciliationBusinessParams, reconciliationPeriodBody, reconciliationRunListQuery, reconciliationRunParams, reconciliationSettingsBody, scheduleParams, updateScheduleBody } from "./reconciliation.schemas.js";

export interface ReconciliationRoutesOptions { authService?: AuthService; reconciliationService?: ReconciliationService; reconciliationSettingsService?: ReconciliationSettingsService; schedulesRepository?: ReconciliationSchedulesRepository; notificationsService?: NotificationsService; webhookPublisher?: WebhookPublisher; }

const routes: FastifyPluginAsync<ReconciliationRoutesOptions> = async (app, options = {}) => {
  let service = options.reconciliationService;
  const getService = (): ReconciliationService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createReconciliationService(createPostgresReconciliationRepository(app.db as DatabaseClient));
    return service;
  };
  let settingsService = options.reconciliationSettingsService;
  const getSettingsService = (): ReconciliationSettingsService => {
    if (settingsService) return settingsService;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    settingsService = createReconciliationSettingsService(createPostgresReconciliationSettingsRepository(app.db as DatabaseClient));
    return settingsService;
  };
  let schedulesRepository = options.schedulesRepository;
  const getSchedulesRepository = (): ReconciliationSchedulesRepository => {
    if (schedulesRepository) return schedulesRepository;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    schedulesRepository = createPostgresReconciliationSchedulesRepository(app.db as DatabaseClient);
    return schedulesRepository;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/reconciliation-settings", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const settings = await getSettingsService().get(businessId, request.auth.userId);
    if (!settings) throw new NotFoundError("Business not found or access denied.");
    return { data: { settings } };
  });

  app.put("/businesses/:businessId/reconciliation-settings", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const body = parseBody(reconciliationSettingsBody, request.body);
    const settings = await getSettingsService().update({ businessId, userId: request.auth.userId, ...body });
    if (!settings) throw new NotFoundError("Business not found or you do not have permission to change its reconciliation settings.");
    return { data: { settings } };
  });

  app.post("/businesses/:businessId/reconciliation-runs", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const body = parseBody(reconciliationPeriodBody, request.body ?? {});
    const rawKey = request.headers["idempotency-key"];
    const key = idempotencyKeyHeader.safeParse(rawKey);
    if (!key.success) throw new ValidationError("A valid Idempotency-Key header is required.");
    const detail = await getService().createRun({ businessId, userId: request.auth.userId, idempotencyKey: key.data, period: body.period });
    if (!detail) throw new NotFoundError("Business not found or you do not have permission to reconcile it.");
    if (detail.run.status === "COMPLETED") {
      void options.notificationsService?.dispatch({
        businessId, eventType: "RECONCILIATION_COMPLETED", actorUserId: request.auth.userId,
        payloadSummary: { reconciliationRunId: detail.run.id, matchedCount: detail.run.matchedCount, unmatchedCount: detail.run.unmatchedCount },
        parameters: [detail.run.id, String(detail.run.matchedCount), String(detail.run.unmatchedCount)],
      }).catch((error) => app.log.warn({ businessId, eventType: "RECONCILIATION_COMPLETED", error: error instanceof Error ? error.name : "unknown" }, "Notification dispatch failed."));
      await options.webhookPublisher?.publish({
        businessId, eventType: "reconciliation.completed",
        dedupeKey: ["reconciliation.completed", detail.run.id].join(":"),
        payload: { reconciliationRunId: detail.run.id, matchedCount: detail.run.matchedCount, unmatchedCount: detail.run.unmatchedCount },
      }).catch((error) => app.log.warn({ businessId, eventType: "reconciliation.completed", error: error instanceof Error ? error.name : "unknown" }, "Webhook outbox publish failed."));
      if (detail.run.unmatchedCount > 0) {
        void options.notificationsService?.dispatch({
          businessId, eventType: "EXCEPTION_CREATED", actorUserId: request.auth.userId,
          payloadSummary: { reconciliationRunId: detail.run.id, unmatchedCount: detail.run.unmatchedCount },
          parameters: [String(detail.run.unmatchedCount), detail.run.id],
        }).catch((error) => app.log.warn({ businessId, eventType: "EXCEPTION_CREATED", error: error instanceof Error ? error.name : "unknown" }, "Notification dispatch failed."));
        await options.webhookPublisher?.publish({
          businessId, eventType: "exception.created",
          dedupeKey: ["exception.created", "reconciliation", detail.run.id].join(":"),
          payload: { reconciliationRunId: detail.run.id, unmatchedCount: detail.run.unmatchedCount },
        }).catch((error) => app.log.warn({ businessId, eventType: "exception.created", error: error instanceof Error ? error.name : "unknown" }, "Webhook outbox publish failed."));
      }
    }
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

  app.get("/businesses/:businessId/reconciliation-schedules", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const schedules = await getSchedulesRepository().list(businessId, request.auth.userId);
    if (!schedules) throw new NotFoundError("Business not found or access denied.");
    return { data: { schedules, automaticExecutionEnabled: false } };
  });

  app.post("/businesses/:businessId/reconciliation-schedules", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(reconciliationBusinessParams, request.params);
    const body = parseBody(createScheduleBody, request.body);
    let schedule;
    try {
      schedule = await getSchedulesRepository().create({ businessId, userId: request.auth.userId, name: body.name, cadence: body.cadence, timeOfDay: body.timeOfDay, dayOfWeek: body.dayOfWeek ?? null, dayOfMonth: body.dayOfMonth ?? null, isActive: body.isActive });
    } catch (error) {
      if (error instanceof RangeError) throw new ValidationError(error.message);
      throw error;
    }
    if (!schedule) throw new NotFoundError("Business not found or you do not have permission to manage its schedules.");
    return reply.status(201).send({ data: { schedule } });
  });

  app.patch("/businesses/:businessId/reconciliation-schedules/:scheduleId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, scheduleId } = parseParams(scheduleParams, request.params);
    const body = parseBody(updateScheduleBody, request.body);
    let schedule;
    try {
      schedule = await getSchedulesRepository().update({ businessId, scheduleId, userId: request.auth.userId, changes: body });
    } catch (error) {
      if (error instanceof RangeError) throw new ValidationError(error.message);
      throw error;
    }
    if (!schedule) throw new NotFoundError("Schedule not found or you do not have permission to manage it.");
    return { data: { schedule } };
  });

  app.post("/businesses/:businessId/reconciliation-schedules/:scheduleId/archive", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, scheduleId } = parseParams(scheduleParams, request.params);
    const archived = await getSchedulesRepository().archive({ businessId, scheduleId, userId: request.auth.userId });
    if (archived === null) throw new NotFoundError("Business not found or you do not have permission to manage its schedules.");
    if (!archived) throw new NotFoundError("Schedule not found or already archived.");
    return { data: { archived: true } };
  });

  app.get("/businesses/:businessId/reconciliation-schedules/:scheduleId/runs", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, scheduleId } = parseParams(scheduleParams, request.params);
    const runs = await getSchedulesRepository().listRuns(businessId, scheduleId, request.auth.userId);
    if (!runs) throw new NotFoundError("Schedule not found or access denied.");
    return { data: { runs } };
  });

  app.post("/businesses/:businessId/reconciliation-schedules/:scheduleId/run-now", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, scheduleId } = parseParams(scheduleParams, request.params);
    // Stale RUNNING rows from an interrupted request must not block a retry.
    await getSchedulesRepository().recoverStaleRuns(5).catch(() => undefined);
    const run = await getSchedulesRepository().createManualRun({ businessId, scheduleId, userId: request.auth.userId });
    if (!run) throw new NotFoundError("Schedule not found or you do not have permission to run it.");
    const outcome = await executeScheduleRun(
      { reconciliationService: getService(), schedulesRepository: getSchedulesRepository() },
      { runId: run.id, scheduleId, scheduledFor: run.scheduledFor, businessId, actorUserId: request.auth.userId }
    );
    const refreshed = await getSchedulesRepository().listRuns(businessId, scheduleId, request.auth.userId);
    const updated = refreshed?.find((item) => item.id === run.id) ?? run;
    return { data: { run: updated, outcome } };
  });
};

export default routes;
