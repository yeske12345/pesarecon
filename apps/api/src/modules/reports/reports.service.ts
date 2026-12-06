export const REPORT_TYPES = ["SUMMARY", "OUTSTANDING_INVOICES", "UNALLOCATED_PAYMENTS", "AUDIT_ACTIVITY"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export type ReportFormat = "csv" | "xlsx" | "pdf";

export interface ReportFilters { from?: string; to?: string; }
export interface ReportColumn { key: string; header: string; }
export interface ReportBranding {
  practiceName: string;
  accentColor: string;
  footerNote: string | null;
}
export interface ReportDataset {
  businessId: string;
  businessName: string;
  currency: string;
  reportType: ReportType;
  periodLabel: string;
  columns: ReportColumn[];
  rows: Array<Record<string, string | null>>;
  branding?: ReportBranding;
}
export interface ReportsRepository {
  exportReport(businessId: string, userId: string, reportType: ReportType, filters: ReportFilters): Promise<ReportDataset | null>;
}
export interface ReportsService extends ReportsRepository {}
export function createReportsService(repository: ReportsRepository): ReportsService {
  return { exportReport: (businessId, userId, reportType, filters) => repository.exportReport(businessId, userId, reportType, filters) };
}
