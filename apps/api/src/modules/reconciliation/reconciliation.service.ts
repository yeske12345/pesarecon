import { reconcileTransactions, type ReconciliationInput } from "@ujumu/reconciliation";
import type {
  ReconciliationCreateRunInput,
  ReconciliationDataset,
  ReconciliationRunDetail,
  ReconciliationRunSummary,
} from "./reconciliation.repository.js";

export interface CreateReconciliationRunInput {
  businessId: string;
  userId: string;
  idempotencyKey: string;
  period?: ReconciliationInput["period"];
}

export interface ReconciliationRepository {
  loadInput(input: { businessId: string; userId: string; period?: ReconciliationInput["period"] }): Promise<ReconciliationDataset | null>;
  findRunByIdempotencyKey(input: CreateReconciliationRunInput): Promise<ReconciliationRunDetail | null>;
  createRunWithResults(input: ReconciliationCreateRunInput): Promise<ReconciliationRunDetail | null>;
  listRuns(businessId: string, userId: string, filters: { page: number; pageSize: number; startDate?: string; endDate?: string }): Promise<{ runs: ReconciliationRunSummary[]; total: number } | null>;
  findRun(businessId: string, runId: string, userId: string): Promise<ReconciliationRunDetail | null>;
}

export interface ReconciliationService {
  createRun(input: CreateReconciliationRunInput): Promise<ReconciliationRunDetail | null>;
  listRuns(businessId: string, userId: string, filters: { page: number; pageSize: number; startDate?: string; endDate?: string }): Promise<{ runs: ReconciliationRunSummary[]; total: number } | null>;
  findRun(businessId: string, runId: string, userId: string): Promise<ReconciliationRunDetail | null>;
}

export function createReconciliationService(repository: ReconciliationRepository): ReconciliationService {
  return {
    async createRun(input) {
      const existing = await repository.findRunByIdempotencyKey(input);
      if (existing) return existing;

      const dataset = await repository.loadInput({ businessId: input.businessId, userId: input.userId, period: input.period });
      if (!dataset) return null;

      const result = reconcileTransactions({
        businessId: input.businessId,
        transactions: dataset.transactions,
        invoices: dataset.invoices,
        ...(dataset.historicalPayerEvidence ? { historicalPayerEvidence: dataset.historicalPayerEvidence } : {}),
        ...(dataset.settings ? { settings: dataset.settings } : {}),
        ...(input.period ? { period: input.period } : {}),
      });

      return repository.createRunWithResults({ ...input, dataset, result });
    },
    listRuns: (businessId, userId, filters) => repository.listRuns(businessId, userId, filters),
    findRun: (businessId, runId, userId) => repository.findRun(businessId, runId, userId),
  };
}
