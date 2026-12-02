import { ApiClientError } from "@/lib/api-client";

export type ReportType = "SUMMARY" | "OUTSTANDING_INVOICES" | "UNALLOCATED_PAYMENTS" | "AUDIT_ACTIVITY";
export type ReportFormat = "csv" | "xlsx" | "pdf";

export interface DownloadReportInput {
  businessId: string;
  reportType: ReportType;
  format: ReportFormat;
  from?: string;
  to?: string;
  preparedBy?: string;
}

export async function downloadBusinessReport(input: DownloadReportInput): Promise<string> {
  const query = new URLSearchParams({ format: input.format });
  if (input.from) query.set("from", input.from);
  if (input.to) query.set("to", input.to);
  if (input.preparedBy?.trim()) query.set("preparedBy", input.preparedBy.trim());
  const response = await fetch(
    `/api/v1/businesses/${encodeURIComponent(input.businessId)}/reports/${input.reportType}/export?${query.toString()}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) {
    let message = "The report could not be exported.";
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      message = payload.error?.message ?? message;
    } catch {
      // Keep the safe fallback when the server did not return a JSON error.
    }
    throw new ApiClientError(message, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]
    ?? `ujumu-${input.reportType.toLowerCase()}-${input.from && input.to ? `${input.from}-to-${input.to}` : "all-time"}.${input.format}`;
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1_000);
  return filename;
}
