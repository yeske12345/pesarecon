import { describe, expect, it, vi } from "vitest";
import type { ReconciliationService } from "./reconciliation.service.js";
import type { ClaimedScheduleRun, ReconciliationSchedulesRepository } from "./reconciliation.schedules.js";
import { createReconciliationScheduleWorker } from "./reconciliation.schedule-worker.js";

const runContext = (overrides: Partial<ClaimedScheduleRun> = {}): ClaimedScheduleRun => ({
  run: {
    id: "11111111-1111-4111-8111-111111111111",
    scheduleId: "22222222-2222-4222-8222-222222222222",
    businessId: "33333333-3333-4333-8333-333333333333",
    scheduledFor: "2026-12-06T07:00:00.000Z",
    trigger: "SCHEDULED",
    status: "RUNNING",
    reconciliationRunId: null,
    startedAt: "2026-12-06T07:00:00.000Z",
    completedAt: null,
    errorMessage: null,
    createdAt: "2026-12-06T07:00:00.000Z",
  },
  schedule: {
    id: "22222222-2222-4222-8222-222222222222",
    businessId: "33333333-3333-4333-8333-333333333333",
    name: "Daily close",
    cadence: "DAILY",
    timeOfDay: "07:00",
    dayOfWeek: null,
    dayOfMonth: null,
    isActive: true,
    nextRunAt: "2026-12-07T07:00:00.000Z",
    lastRunAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-06T07:00:00.000Z",
    timezone: "Africa/Nairobi",
    lastRunStatus: null,
  },
  actorUserId: "44444444-4444-4444-8444-444444444444",
  ...overrides,
});

function repository(claimed: ClaimedScheduleRun[] = [], recovered = 0) {
  const completeRun = vi.fn().mockResolvedValue(undefined);
  const failRun = vi.fn().mockResolvedValue(undefined);
  const recoverStaleRuns = vi.fn().mockResolvedValue(recovered);
  const claimDueSchedules = vi.fn().mockResolvedValue(claimed);
  return {
    completeRun,
    failRun,
    recoverStaleRuns,
    claimDueSchedules,
  };
}

describe("reconciliation schedule worker", () => {
  it("recovers stale leases then claims and completes due schedules", async () => {
    const schedules = repository([runContext()], 2);
    const reconciliationService = {
      async createRun() {
        return {
          run: { id: "55555555-5555-4555-8555-555555555555" },
        };
      },
    } as unknown as ReconciliationService;
    const worker = createReconciliationScheduleWorker(
      schedules as unknown as ReconciliationSchedulesRepository,
      reconciliationService,
      { batchSize: 7, staleRunMinutes: 45, now: () => new Date("2026-12-06T07:05:00.000Z") }
    );

    await expect(worker.runBatch()).resolves.toMatchObject({
      recovered: 2,
      claimed: 1,
      completed: 1,
      failed: 0,
    });
    expect(schedules.recoverStaleRuns).toHaveBeenCalledWith(45);
    expect(schedules.claimDueSchedules).toHaveBeenCalledWith(7, new Date("2026-12-06T07:05:00.000Z"));
    expect(schedules.completeRun).toHaveBeenCalledWith({
      runId: "11111111-1111-4111-8111-111111111111",
      scheduleId: "22222222-2222-4222-8222-222222222222",
      scheduledFor: "2026-12-06T07:00:00.000Z",
      reconciliationRunId: "55555555-5555-4555-8555-555555555555",
    });
  });

  it("persists a failed outcome when the schedule has lost its owner", async () => {
    const schedules = repository([runContext({ actorUserId: null })]);
    const reconciliationService = { createRun: vi.fn() } as unknown as ReconciliationService;
    const worker = createReconciliationScheduleWorker(
      schedules as unknown as ReconciliationSchedulesRepository,
      reconciliationService
    );

    await expect(worker.runBatch()).resolves.toMatchObject({
      claimed: 1,
      completed: 0,
      failed: 1,
    });
    expect(schedules.failRun).toHaveBeenCalledWith({
      runId: "11111111-1111-4111-8111-111111111111",
      errorMessage: "The schedule has no owner to attribute the reconciliation run to.",
    });
    expect(reconciliationService.createRun).not.toHaveBeenCalled();
  });

  it("caps the claim batch and processes each claimed occurrence once", async () => {
    const schedules = repository([runContext(), runContext({
      run: { ...runContext().run, id: "66666666-6666-4666-8666-666666666666" },
    })]);
    const reconciliationService = {
      async createRun() { return null; },
    } as unknown as ReconciliationService;
    const worker = createReconciliationScheduleWorker(
      schedules as unknown as ReconciliationSchedulesRepository,
      reconciliationService,
      { batchSize: 500 }
    );

    await expect(worker.runBatch()).resolves.toMatchObject({ claimed: 2, failed: 2 });
    expect(schedules.claimDueSchedules).toHaveBeenCalledWith(100, expect.any(Date));
    expect(schedules.failRun).toHaveBeenCalledTimes(2);
  });
});
