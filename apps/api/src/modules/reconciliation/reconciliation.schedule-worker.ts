import type { ReconciliationService } from "./reconciliation.service.js";
import type { ClaimedScheduleRun, ReconciliationSchedulesRepository } from "./reconciliation.schedules.js";
import { executeScheduleRun, type ScheduleRunOutcome } from "./reconciliation.schedule-runner.js";

export interface ReconciliationScheduleWorkerOptions {
  batchSize?: number;
  staleRunMinutes?: number;
  now?: () => Date;
  logger?: {
    info?: (context: Record<string, unknown>, message: string) => void;
    warn?: (context: Record<string, unknown>, message: string) => void;
  };
}

export interface ReconciliationScheduleBatchResult {
  recovered: number;
  claimed: number;
  completed: number;
  failed: number;
  outcomes: ScheduleRunOutcome[];
}

/**
 * Claims and executes durable due schedules. The repository owns the
 * PostgreSQL advisory lock/row leases and unique scheduled-occurrence identity;
 * this worker owns recovery and executing those claimed rows.
 */
export function createReconciliationScheduleWorker(
  schedulesRepository: ReconciliationSchedulesRepository,
  reconciliationService: ReconciliationService,
  options: ReconciliationScheduleWorkerOptions = {}
) {
  const batchSize = Math.max(1, Math.min(100, Math.floor(options.batchSize ?? 10)));
  const staleRunMinutes = Math.max(1, Math.floor(options.staleRunMinutes ?? 30));
  const now = options.now ?? (() => new Date());

  return {
    async runBatch(): Promise<ReconciliationScheduleBatchResult> {
      const recovered = await schedulesRepository.recoverStaleRuns(staleRunMinutes);
      const claimedRuns = await schedulesRepository.claimDueSchedules(batchSize, now());
      const outcomes: ScheduleRunOutcome[] = [];

      for (const claimed of claimedRuns) {
        const outcome = await executeScheduleRun(
          { reconciliationService, schedulesRepository },
          toRunContext(claimed)
        );
        outcomes.push(outcome);
        if (outcome.status === "FAILED") {
          options.logger?.warn?.({
            scheduleId: claimed.schedule.id,
            runId: claimed.run.id,
            errorMessage: outcome.errorMessage,
          }, "Scheduled reconciliation failed.");
        } else {
          options.logger?.info?.({
            scheduleId: claimed.schedule.id,
            runId: claimed.run.id,
            reconciliationRunId: outcome.reconciliationRunId,
          }, "Scheduled reconciliation completed.");
        }
      }

      return {
        recovered,
        claimed: claimedRuns.length,
        completed: outcomes.filter((outcome) => outcome.status === "COMPLETED").length,
        failed: outcomes.filter((outcome) => outcome.status === "FAILED").length,
        outcomes,
      };
    },
  };
}

function toRunContext(claimed: ClaimedScheduleRun) {
  return {
    runId: claimed.run.id,
    scheduleId: claimed.schedule.id,
    scheduledFor: claimed.run.scheduledFor,
    businessId: claimed.schedule.businessId,
    actorUserId: claimed.actorUserId,
  };
}
