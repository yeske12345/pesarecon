import { NotFoundError } from "@ujumu/shared";
import type { ExportEntity, ExportProfileId } from "./export-profiles.domain.js";
import {
  EXPORT_PROFILES,
  EXPORT_PROFILE_IDS,
  decimalAmount,
  renderExportCsv,
  reversalStatus,
} from "./export-profiles.domain.js";

export interface ExportFilters {
  from?: string;
  to?: string;
}

export interface ExportCounts {
  EXPENSES: number;
  INVOICES: number;
  PAYMENTS: number;
}

export interface ExportCountsResult {
  businessName: string;
  counts: ExportCounts;
}

export interface ExportRawRow {
  [key: string]: string | null;
}

export interface ExportRawDataset {
  businessName: string;
  currency: string;
  rows: ExportRawRow[];
}

export interface ExportPreview {
  profile: ExportProfileId;
  entity: ExportEntity;
  businessName: string;
  currency: string;
  totalRows: number;
  columns: Array<{ key: string; header: string; description: string }>;
  limitations: string[];
  sampleRows: Array<Record<string, string | null>>;
  filters: ExportFilters;
}

export interface ExportResult {
  csv: string;
  filename: string;
  rowCount: number;
  profile: ExportProfileId;
  entity: ExportEntity;
}

export interface ExportProfilesRepository {
  listCounts(businessId: string, userId: string, filters: ExportFilters): Promise<ExportCountsResult | null>;
  loadDataset(
    businessId: string,
    userId: string,
    entity: ExportEntity,
    filters: ExportFilters
  ): Promise<ExportRawDataset | null>;
  auditExport(input: {
    businessId: string;
    userId: string;
    profile: ExportProfileId;
    entity: ExportEntity;
    rowCount: number;
    filters: ExportFilters;
  }): Promise<void>;
}

export interface ExportProfilesService {
  listProfiles(businessId: string, userId: string, filters: ExportFilters): Promise<{
    businessName: string;
    counts: ExportCounts;
    profiles: Array<{
      id: ExportProfileId;
      label: string;
      description: string;
      limitations: string[];
      entities: ExportEntity[];
    }>;
  }>;
  preview(
    businessId: string,
    userId: string,
    profile: ExportProfileId,
    entity: ExportEntity,
    filters: ExportFilters
  ): Promise<ExportPreview>;
  export(
    businessId: string,
    userId: string,
    profile: ExportProfileId,
    entity: ExportEntity,
    filters: ExportFilters
  ): Promise<ExportResult>;
}

function emptyCounts(): ExportCounts {
  return { EXPENSES: 0, INVOICES: 0, PAYMENTS: 0 };
}

function mapRow(entity: ExportEntity, row: ExportRawRow): ExportRawRow {
  if (entity === "EXPENSES") {
    return {
      sourceId: row.sourceId ?? "",
      status: row.status ?? "",
      expenseDate: row.expenseDate ?? "",
      dueDate: row.dueDate ?? "",
      supplier: row.supplier ?? "",
      description: row.description ?? "",
      category: row.category ?? "",
      amount: decimalAmount(row.amountMinor ?? "0"),
      currency: row.currency ?? "KES",
    };
  }
  if (entity === "INVOICES") {
    return {
      sourceId: row.sourceId ?? "",
      invoiceNumber: row.invoiceNumber ?? "",
      customerName: row.customerName ?? "",
      issueDate: row.issueDate ?? "",
      dueDate: row.dueDate ?? "",
      description: row.description ?? "",
      amount: decimalAmount(row.amountMinor ?? "0"),
      currency: row.currency ?? "KES",
      status: row.status ?? "",
      paymentReference: row.paymentReference ?? "",
    };
  }
  const allocated = row.allocatedAmountMinor ?? "0";
  const reversed = row.reversedAmountMinor ?? "0";
  return {
    sourceId: row.sourceId ?? "",
    receiptCode: row.receiptCode ?? "",
    paymentDate: row.paymentDate ?? "",
    customerName: row.customerName ?? "",
    invoiceNumber: row.invoiceNumber ?? "",
    paymentAmount: decimalAmount(row.paymentAmountMinor ?? "0"),
    allocatedAmount: decimalAmount(allocated),
    reversedAmount: decimalAmount(reversed),
    netAllocatedAmount: decimalAmount((BigInt(allocated) - BigInt(reversed)).toString()),
    currency: row.currency ?? "KES",
    accountReference: row.accountReference ?? "",
    allocationType: row.allocationType ?? "",
    source: row.source ?? "",
    reversalStatus: row.reversalStatus ?? reversalStatus(reversed, allocated),
  };
}

export function createExportProfilesService(
  repository: ExportProfilesRepository
): ExportProfilesService {
  return {
    async listProfiles(businessId, userId, filters) {
      const result = await repository.listCounts(businessId, userId, filters);
      if (!result) throw new NotFoundError("Business not found or access denied.");
      return {
        businessName: result.businessName,
        counts: result.counts,
        profiles: EXPORT_PROFILE_IDS.map((id) => {
          const profile = EXPORT_PROFILES[id];
          return {
            id,
            label: profile.label,
            description: profile.description,
            limitations: profile.limitations,
            entities: ["EXPENSES", "INVOICES", "PAYMENTS"] as ExportEntity[],
          };
        }),
      };
    },

    async preview(businessId, userId, profile, entity, filters) {
      const dataset = await repository.loadDataset(businessId, userId, entity, filters);
      if (!dataset) throw new NotFoundError("Business not found or access denied.");
      const definition = EXPORT_PROFILES[profile];
      return {
        profile,
        entity,
        businessName: dataset.businessName,
        currency: dataset.currency,
        totalRows: dataset.rows.length,
        columns: definition.columns[entity],
        limitations: definition.limitations,
        sampleRows: dataset.rows.slice(0, 5).map((row) => mapRow(entity, row)),
        filters,
      };
    },

    async export(businessId, userId, profile, entity, filters) {
      const dataset = await repository.loadDataset(businessId, userId, entity, filters);
      if (!dataset) throw new NotFoundError("Business not found or access denied.");
      const rows = dataset.rows.map((row) => mapRow(entity, row));
      const csv = renderExportCsv(profile, entity, rows);
      await repository.auditExport({
        businessId,
        userId,
        profile,
        entity,
        rowCount: rows.length,
        filters,
      });
      const datePart = filters.from && filters.to ? `${filters.from}-to-${filters.to}` : filters.from ? `from-${filters.from}` : filters.to ? `through-${filters.to}` : "all-time";
      return {
        csv,
        filename: `ujumu-${profile.toLowerCase().replaceAll("_", "-")}-${entity.toLowerCase()}-${datePart}.csv`,
        rowCount: rows.length,
        profile,
        entity,
      };
    },
  };
}
