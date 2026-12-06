import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ReconciliationSchedulesRepository } from "./reconciliation.schedules.js";
import type { ReconciliationSettingsService } from "./reconciliation.settings.service.js";
import type { ReconciliationService } from "./reconciliation.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const scheduleId = "22222222-2222-4222-8222-222222222222";
const runId = "33333333-3333-4333-8333-333333333333";

const scheduleView = {
  id: scheduleId, businessId, name: "Monday run", cadence: "WEEKLY" as const, timeOfDay: "07:00",
  dayOfWeek: 1, dayOfMonth: null, isActive: true, nextRunAt: "2026-12-07T04:00:00.000Z", lastRunAt: null,
  createdAt: "2026-11-28T10:00:00.000Z", updatedAt: "2026-11-28T10:00:00.000Z", timezone: "Africa/Nairobi", lastRunStatus: null,
};

async function setup() {
  const settingsService: ReconciliationSettingsService = {
    get: vi.fn(async () => ({
      businessId, aliasEvidenceEnabled: true, referenceNormalisationEnabled: false, historicalPayerEvidenceEnabled: true,
      groupedSettlementsEnabled: true, probabilisticAssignmentEnabled: true, minimumProbabilisticScore: 0.65, isDefault: true, updatedAt: null,
    })),
    update: vi.fn(async (input) => ({
      businessId, aliasEvidenceEnabled: input.aliasEvidenceEnabled, referenceNormalisationEnabled: input.referenceNormalisationEnabled,
      historicalPayerEvidenceEnabled: input.historicalPayerEvidenceEnabled, groupedSettlementsEnabled: input.groupedSettlementsEnabled,
      probabilisticAssignmentEnabled: input.probabilisticAssignmentEnabled, minimumProbabilisticScore: input.minimumProbabilisticScore, isDefault: false, updatedAt: "2026-11-28T11:00:00.000Z",
    })),
  };
  const schedulesRepository: ReconciliationSchedulesRepository = {
    list: vi.fn(async () => [scheduleView]),
    create: vi.fn(async (input) => ({ ...scheduleView, name: input.name, cadence: input.cadence, timeOfDay: input.timeOfDay, dayOfWeek: input.dayOfWeek ?? null, dayOfMonth: input.dayOfMonth ?? null })),
    update: vi.fn(async () => scheduleView),
    archive: vi.fn(async () => true),
    listRuns: vi.fn(async () => [{
      id: runId, scheduleId, businessId, scheduledFor: "2026-11-28T10:00:00.000Z", trigger: "MANUAL" as const, status: "COMPLETED" as const,
      reconciliationRunId: "44444444-4444-4444-8444-444444444444", startedAt: "2026-11-28T10:00:00.000Z", completedAt: "2026-11-28T10:01:00.000Z", errorMessage: null, createdAt: "2026-11-28T10:00:00.000Z",
    }]),
    createManualRun: vi.fn(async () => ({
      id: runId, scheduleId, businessId, scheduledFor: "2026-11-28T10:00:00.000Z", trigger: "MANUAL" as const, status: "RUNNING" as const,
      reconciliationRunId: null, startedAt: "2026-11-28T10:00:00.000Z", completedAt: null, errorMessage: null, createdAt: "2026-11-28T10:00:00.000Z",
    })),
    claimDueSchedules: vi.fn(async () => []),
    completeRun: vi.fn(async () => undefined),
    failRun: vi.fn(async () => undefined),
    recoverStaleRuns: vi.fn(async () => 0),
  };
  const reconciliationService: ReconciliationService = {
    createRun: vi.fn(async () => ({
      run: {
        id: "44444444-4444-4444-8444-444444444444", businessId, initiatedBy: "owner", status: "COMPLETED" as const,
        idempotencyKey: `schedule-${runId}`, rulesVersion: "v2", periodStart: null, periodEnd: null,
        transactionCount: 0, invoiceCount: 0, matchedCount: 0, suggestedCount: 0, unmatchedCount: 0,
        startedAt: "2026-11-28T10:00:00.000Z", completedAt: "2026-11-28T10:01:00.000Z", settingsSnapshot: null,
      },
      proposals: [], results: [],
    })),
    listRuns: vi.fn(async () => ({ runs: [], total: 0 })),
    findRun: vi.fn(async () => null),
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (token === "owner") return { userId: "owner", sessionId: "session-owner" }; throw new Error("Invalid session"); },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const app = await buildApp({ env, logger: false, authService, reconciliationSettingsService: settingsService, schedulesRepository, reconciliationService });
  return { app, settingsService, schedulesRepository, reconciliationService };
}

describe("Band 1 reconciliation settings and schedule routes", () => {
  it("serves per-business settings and rejects unsafe thresholds", async () => {
    const { app } = await setup();
    try {
      const headers = { cookie: `${SESSION_COOKIE_NAME}=owner` };
      const read = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-settings`, headers });
      expect(read.statusCode).toBe(200);
      expect(read.json().data.settings.isDefault).toBe(true);
      const valid = { aliasEvidenceEnabled: true, referenceNormalisationEnabled: true, historicalPayerEvidenceEnabled: false, groupedSettlementsEnabled: true, probabilisticAssignmentEnabled: true, minimumProbabilisticScore: 0.8 };
      const updated = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/reconciliation-settings`, headers, payload: valid });
      expect(updated.statusCode).toBe(200);
      const unsafe = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/reconciliation-settings`, headers, payload: { ...valid, minimumProbabilisticScore: 0.4 } });
      expect(unsafe.statusCode).toBe(400);
      const extra = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/reconciliation-settings`, headers, payload: { ...valid, autoAccept: true } });
      expect(extra.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("lists schedules as planned-only and runs one explicitly", async () => {
    const { app, schedulesRepository, reconciliationService } = await setup();
    try {
      const headers = { cookie: `${SESSION_COOKIE_NAME}=owner` };
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-schedules`, headers });
      expect(list.statusCode).toBe(200);
      expect(list.json().data.automaticExecutionEnabled).toBe(false);
      expect(list.json().data.schedules[0].name).toBe("Monday run");
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-schedules`, headers, payload: { name: "Daily sweep", cadence: "DAILY", timeOfDay: "06:00" } });
      expect(created.statusCode).toBe(201);
      const invalidCadence = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-schedules`, headers, payload: { name: "Broken", cadence: "WEEKLY", timeOfDay: "06:00" } });
      expect(invalidCadence.statusCode).toBe(400);
      const runNow = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-schedules/${scheduleId}/run-now`, headers });
      expect(runNow.statusCode).toBe(200);
      expect(runNow.json().data.outcome.status).toBe("COMPLETED");
      expect(schedulesRepository.completeRun).toHaveBeenCalled();
      expect(reconciliationService.createRun).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: `schedule-${runId}` }));
    } finally { await app.close(); }
  });
});
