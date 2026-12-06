import type { ReconciliationSettingsRepository } from "./reconciliation.settings.repository.js";

export type ReconciliationSettingsService = ReconciliationSettingsRepository;

export function createReconciliationSettingsService(repository: ReconciliationSettingsRepository): ReconciliationSettingsService {
  return {
    get: (businessId, userId) => repository.get(businessId, userId),
    update: (input) => repository.update(input),
  };
}
