import { useQuery } from "@tanstack/react-query";
import type { ImportFileFormat } from "@pesarecon/shared";

export interface DemoImportBatch {
  id: string;
  businessId: string;
  kind: "MPESA_STATEMENT" | "INVOICES";
  format: ImportFileFormat;
  filename: string;
  importedRows: number;
  rejectedRows: number;
  duplicateRows: number;
  status: "COMPLETED" | "REQUIRES_REVIEW";
  createdAt: string;
}

const DEMO_BATCHES: DemoImportBatch[] = [
  {
    id: "batch-demo-01",
    businessId: "biz-savannah",
    kind: "MPESA_STATEMENT",
    format: "CSV",
    filename: "savannah-paybill-nov-2026-sample.csv",
    importedRows: 48,
    rejectedRows: 2,
    duplicateRows: 1,
    status: "REQUIRES_REVIEW",
    createdAt: "2026-11-28 08:30 EAT",
  },
  {
    id: "batch-demo-02",
    businessId: "biz-savannah",
    kind: "INVOICES",
    format: "XLSX",
    filename: "savannah-invoices-nov-2026-sample.xlsx",
    importedRows: 34,
    rejectedRows: 0,
    duplicateRows: 0,
    status: "COMPLETED",
    createdAt: "2026-11-27 17:15 EAT",
  },
  {
    id: "batch-demo-03",
    businessId: "biz-kileleshwa",
    kind: "MPESA_STATEMENT",
    format: "CSV",
    filename: "kileleshwa-till-nov-sample.csv",
    importedRows: 29,
    rejectedRows: 0,
    duplicateRows: 0,
    status: "COMPLETED",
    createdAt: "2026-11-27 10:12 EAT",
  },
];

export function useImportBatches(businessId: string) {
  return useQuery({
    queryKey: ["import-batches", businessId],
    queryFn: async () => DEMO_BATCHES.filter((batch) => batch.businessId === businessId),
    enabled: Boolean(businessId),
  });
}
