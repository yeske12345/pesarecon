import type { ReconciliationSettings } from "../types/index.js";

/**
 * Conservative defaults. They reproduce the matching behaviour that existed
 * before per-business settings: aliases are only considered when supplied,
 * basic reference normalisation is used, and every review pass stays enabled.
 */
export const DEFAULT_RECONCILIATION_SETTINGS: ReconciliationSettings = Object.freeze({
  aliasEvidenceEnabled: true,
  referenceNormalisationEnabled: false,
  historicalPayerEvidenceEnabled: true,
  groupedSettlementsEnabled: true,
  probabilisticAssignmentEnabled: true,
  minimumProbabilisticScore: 0.65,
});

const MINIMUM_SCORE_FLOOR = 0.65;
const MINIMUM_SCORE_CEILING = 0.95;

/**
 * Resolves and validates matching settings. The engine refuses values that
 * would weaken the existing identity requirements instead of silently
 * clamping them.
 */
export function resolveReconciliationSettings(
  input: Partial<ReconciliationSettings> | undefined
): ReconciliationSettings {
  const settings: ReconciliationSettings = { ...DEFAULT_RECONCILIATION_SETTINGS, ...input };
  const score = settings.minimumProbabilisticScore;
  if (!Number.isFinite(score) || score < MINIMUM_SCORE_FLOOR || score > MINIMUM_SCORE_CEILING) {
    throw new RangeError(
      `Minimum probabilistic score must be between ${MINIMUM_SCORE_FLOOR} and ${MINIMUM_SCORE_CEILING}.`
    );
  }
  for (const [key, value] of Object.entries(settings)) {
    if (key !== "minimumProbabilisticScore" && typeof value !== "boolean") {
      throw new TypeError(`Reconciliation setting ${key} must be a boolean.`);
    }
  }
  return Object.freeze(settings);
}
