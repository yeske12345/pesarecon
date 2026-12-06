import type { ReconciliationService } from "./reconciliation.service.js";
import type { ReconciliationSchedulesRepository } from "./reconciliation.schedules.js";

export interface ScheduleRunContext {
  runId: string;
  scheduleId: string;
  scheduledFor: string;
  businessId: string;
  actorUserId: string | null;
}
export interface ScheduleRunDependencies {
  reconciliationService: ReconciliationService;
  schedulesRepository: ReconciliationSchedulesRepository;
}
export interface ScheduleRunOutcome {
  runId: string;
  status: "COMPLETED" | "FAILED";
  reconciliationRunId?: string;
  errorMessage?: string;
}

/**
 * Executes one already-claimed schedule run. The schedule-run row is the
 * durable lock: it is inserted once per due occurrence, so two API processes
 * cannot execute the same scheduled run. A manual run uses a fresh row.
 */
export async function executeScheduleRun(dependencies: ScheduleRunDependencies, context: ScheduleRunContext): Promise<ScheduleRunOutcome> {
  if (!context.actorUserId) {
    const errorMessage = "The schedule has no owner to attribute the reconciliation run to.";
    await dependencies.schedulesRepository.failRun({ runId: context.runId, errorMessage });
    return { runId: context.runId, status: "FAILED", errorMessage };
  }
  try {
    const detail = await dependencies.reconciliationService.createRun({
      businessId: context.businessId,
      userId: context.actorUserId,
      idempotencyKey: `schedule-${context.runId}`,
    });
    if (!detail) {
      const errorMessage = "The schedule owner no longer has permission to reconcile this business.";
      await dependencies.schedulesRepository.failRun({ runId: context.runId, errorMessage });
      return { runId: context.runId, status: "FAILED", errorMessage };
    }
    await dependencies.schedulesRepository.completeRun({
      runId: context.runId,
      scheduleId: context.scheduleId,
      scheduledFor: context.scheduledFor,
      reconciliationRunId: detail.run.id,
    });
    return { runId: context.runId, status: "COMPLETED", reconciliationRunId: detail.run.id };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "The scheduled reconciliation failed.";
    await dependencies.schedulesRepository.failRun({ runId: context.runId, errorMessage });
    return { runId: context.runId, status: "FAILED", errorMessage };
  }
}
