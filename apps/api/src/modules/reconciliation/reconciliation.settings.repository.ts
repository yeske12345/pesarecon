import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { DEFAULT_RECONCILIATION_SETTINGS } from "@ujumu/reconciliation";

export interface BusinessReconciliationSettingsView {
  businessId: string;
  aliasEvidenceEnabled: boolean;
  referenceNormalisationEnabled: boolean;
  historicalPayerEvidenceEnabled: boolean;
  groupedSettlementsEnabled: boolean;
  probabilisticAssignmentEnabled: boolean;
  /** Fraction between 0.65 and 0.95, derived from integer basis points. */
  minimumProbabilisticScore: number;
  isDefault: boolean;
  updatedAt: string | null;
}

export interface UpdateReconciliationSettingsInput {
  businessId: string;
  userId: string;
  aliasEvidenceEnabled: boolean;
  referenceNormalisationEnabled: boolean;
  historicalPayerEvidenceEnabled: boolean;
  groupedSettlementsEnabled: boolean;
  probabilisticAssignmentEnabled: boolean;
  minimumProbabilisticScore: number;
}

export interface ReconciliationSettingsRepository {
  get(businessId: string, userId: string): Promise<BusinessReconciliationSettingsView | null>;
  update(input: UpdateReconciliationSettingsInput): Promise<BusinessReconciliationSettingsView | null>;
}

interface SettingsRow {
  businessId: string; aliasEvidenceEnabled: boolean; referenceNormalisationEnabled: boolean;
  historicalPayerEvidenceEnabled: boolean; groupedSettlementsEnabled: boolean; probabilisticAssignmentEnabled: boolean;
  minimumScoreBasisPoints: number; updatedAt: Date | string | null;
}

function defaults(businessId: string): BusinessReconciliationSettingsView {
  return { businessId, ...DEFAULT_RECONCILIATION_SETTINGS, isDefault: true, updatedAt: null };
}

function map(row: SettingsRow): BusinessReconciliationSettingsView {
  return {
    businessId: row.businessId,
    aliasEvidenceEnabled: row.aliasEvidenceEnabled,
    referenceNormalisationEnabled: row.referenceNormalisationEnabled,
    historicalPayerEvidenceEnabled: row.historicalPayerEvidenceEnabled,
    groupedSettlementsEnabled: row.groupedSettlementsEnabled,
    probabilisticAssignmentEnabled: row.probabilisticAssignmentEnabled,
    minimumProbabilisticScore: row.minimumScoreBasisPoints / 10_000,
    isDefault: false,
    updatedAt: row.updatedAt === null ? null : new Date(row.updatedAt).toISOString(),
  };
}

const select = `s.business_id AS "businessId", s.alias_evidence_enabled AS "aliasEvidenceEnabled",
  s.reference_normalisation_enabled AS "referenceNormalisationEnabled", s.historical_payer_evidence_enabled AS "historicalPayerEvidenceEnabled",
  s.grouped_settlements_enabled AS "groupedSettlementsEnabled", s.probabilistic_assignment_enabled AS "probabilisticAssignmentEnabled",
  s.minimum_score_basis_points AS "minimumScoreBasisPoints", s.updated_at AS "updatedAt"`;

export function createPostgresReconciliationSettingsRepository(database: DatabaseClient): ReconciliationSettingsRepository {
  const { sql } = database;

  async function canRead(executor: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await executor`SELECT 1 FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1`;
    return rows.length > 0;
  }

  async function canManage(executor: SqlExecutor, businessId: string, userId: string): Promise<boolean> {
    const rows = await executor`SELECT 1 FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`;
    return rows.length > 0;
  }

  return {
    async get(businessId, userId) {
      if (!(await canRead(sql, businessId, userId))) return null;
      const rows = await sql.unsafe<SettingsRow[]>(`SELECT ${select} FROM business_reconciliation_settings s WHERE s.business_id = $1 LIMIT 1`, [businessId]);
      return rows[0] ? map(rows[0]) : defaults(businessId);
    },

    async update(input) {
      const basisPoints = Math.round(input.minimumProbabilisticScore * 10_000);
      return sql.begin(async (tx) => {
        if (!(await canManage(tx, input.businessId, input.userId))) return null;
        const existing = await tx<Array<{ settings: unknown }>>`SELECT to_jsonb(s) AS settings FROM business_reconciliation_settings s WHERE s.business_id = ${input.businessId} FOR UPDATE`;
        const [row] = await tx<SettingsRow[]>`
          INSERT INTO business_reconciliation_settings (
            business_id, alias_evidence_enabled, reference_normalisation_enabled, historical_payer_evidence_enabled,
            grouped_settlements_enabled, probabilistic_assignment_enabled, minimum_score_basis_points, updated_by
          ) VALUES (
            ${input.businessId}, ${input.aliasEvidenceEnabled}, ${input.referenceNormalisationEnabled}, ${input.historicalPayerEvidenceEnabled},
            ${input.groupedSettlementsEnabled}, ${input.probabilisticAssignmentEnabled}, ${basisPoints}, ${input.userId}
          )
          ON CONFLICT (business_id) DO UPDATE SET
            alias_evidence_enabled = EXCLUDED.alias_evidence_enabled,
            reference_normalisation_enabled = EXCLUDED.reference_normalisation_enabled,
            historical_payer_evidence_enabled = EXCLUDED.historical_payer_evidence_enabled,
            grouped_settlements_enabled = EXCLUDED.grouped_settlements_enabled,
            probabilistic_assignment_enabled = EXCLUDED.probabilistic_assignment_enabled,
            minimum_score_basis_points = EXCLUDED.minimum_score_basis_points,
            updated_by = EXCLUDED.updated_by, updated_at = now()
          RETURNING business_id AS "businessId", alias_evidence_enabled AS "aliasEvidenceEnabled",
            reference_normalisation_enabled AS "referenceNormalisationEnabled", historical_payer_evidence_enabled AS "historicalPayerEvidenceEnabled",
            grouped_settlements_enabled AS "groupedSettlementsEnabled", probabilistic_assignment_enabled AS "probabilisticAssignmentEnabled",
            minimum_score_basis_points AS "minimumScoreBasisPoints", updated_at AS "updatedAt"
        `;
        if (!row) return null;
        const mapped = map(row);
        await tx`INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECONCILIATION_SETTINGS_UPDATED', 'BUSINESS', ${input.businessId},
            ${existing[0]?.settings ? JSON.stringify(existing[0].settings) : null}::jsonb, ${JSON.stringify(mapped)}::jsonb)`;
        return mapped;
      });
    },
  };
}
