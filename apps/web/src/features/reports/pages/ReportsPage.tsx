import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatMoneyMinorUnits, minorUnitsFromJson } from "@ujumu/shared";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDashboardSummary } from "@/features/dashboard/hooks/use-dashboard-summary";
import { useBusinessContext } from "@/hooks/use-business-context";
import { downloadBusinessReport, type ReportFormat, type ReportType } from "../api/reports.api";
import { ReportBrandingPanel } from "../components/ReportBrandingPanel";
import { ExportProfilesPanel } from "@/features/export-profiles/components/ExportProfilesPanel";

const reports: Array<{ type: ReportType; name: string; detail: string }> = [
  { type: "SUMMARY", name: "Reconciliation Summary Report", detail: "Server-calculated payment volume, allocations, outstanding balances and exception counts." },
  { type: "OUTSTANDING_INVOICES", name: "Outstanding Invoices Ledger", detail: "Unpaid and partially paid invoices with current reversal-aware balances and import provenance." },
  { type: "UNALLOCATED_PAYMENTS", name: "Unallocated Payments Register", detail: "Unallocated receipts, masked payer details, effective allocations and matching outcomes." },
  { type: "AUDIT_ACTIVITY", name: "Audit Activity Trail", detail: "Append-only activity metadata for imports, runs, allocations, reversals and exception decisions." },
];

export function ReportsPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const { data, isPending, isError, refetch } = useDashboardSummary(selectedBusinessId);
  const [reportType, setReportType] = useState<ReportType>("SUMMARY");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [preparedBy, setPreparedBy] = useState("");
  const exportMutation = useMutation({
    mutationFn: (format: ReportFormat) => downloadBusinessReport({ businessId: selectedBusinessId, reportType, format, from: from || undefined, to: to || undefined, preparedBy: format === "pdf" ? preparedBy : undefined }),
  });
  const invalidRange = Boolean(from && to && from > to);
  const exportDisabled = !selectedBusinessId || exportMutation.isPending || invalidRange;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reconciliation Reports"
        description={`Business-scoped financial summaries and exports for ${selectedBusiness.name}`}
        badge={<Badge variant="neutral">Live Summary</Badge>}
      />

      {isBusinessLoading ? (
        <LoadingState label="Loading client businesses..." />
      ) : isUnavailable ? (
        <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory} />
      ) : !selectedBusinessId ? (
        <BusinessRequiredState title="Add a client business to view reports" description="Financial reports and audit activity are calculated from a selected client business. Add one before generating reports." />
      ) : isPending ? (
        <LoadingState label="Loading report summary..." />
      ) : isError || !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Gross Imported Volume" value={formatMoneyMinorUnits(data.summary.totalImportedMinor)} helper={`Before linked reversals · ${data.summary.periodLabel}`} />
          <StatCard label="Reversed Volume" value={formatMoneyMinorUnits(data.summary.reversedMinor)} helper="Linked M-Pesa reversals and refunds" />
          <StatCard label="Matched Volume" value={formatMoneyMinorUnits(data.summary.matchedMinor)} helper="Settled via confirmed allocations" tone="success" />
          <StatCard label="Unallocated & Overpayments" value={formatMoneyMinorUnits(minorUnitsFromJson(data.summary.unmatchedMinor) + minorUnitsFromJson(data.summary.overpaymentsMinor))} helper="Preserved in the ledger until resolved" tone="warning" />
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Export a report</CardTitle>
          <CardDescription>Choose a business report and optional inclusive date range. PDF exports include a client-ready header and optional preparer name. The summary above remains the live all-time snapshot.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="grid gap-1.5 text-xs font-medium">Report
              <Select value={reportType} onValueChange={(value) => { exportMutation.reset(); setReportType(value as ReportType); }}>
                <SelectTrigger aria-label="Select report"><SelectValue placeholder="Choose report" /></SelectTrigger>
                <SelectContent>{reports.map((report) => <SelectItem key={report.type} value={report.type}>{report.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-xs font-medium">From date<Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); exportMutation.reset(); }} /></label>
            <label className="grid gap-1.5 text-xs font-medium">To date<Input type="date" value={to} onChange={(event) => { setTo(event.target.value); exportMutation.reset(); }} /></label>
            <label className="grid gap-1.5 text-xs font-medium">Prepared by (PDF)<Input value={preparedBy} maxLength={90} placeholder="Accounting practice name" onChange={(event) => { setPreparedBy(event.target.value); exportMutation.reset(); }} /></label>
            <div className="flex flex-wrap items-end gap-2">
              <Button variant="outline" className="flex-1" disabled={exportDisabled} onClick={() => exportMutation.mutate("csv")}><Download className="h-4 w-4" />CSV</Button>
              <Button variant="outline" className="flex-1" disabled={exportDisabled} onClick={() => exportMutation.mutate("xlsx")}><Download className="h-4 w-4" />XLSX</Button>
              <Button className="flex-1" disabled={exportDisabled} onClick={() => exportMutation.mutate("pdf")}><Download className="h-4 w-4" />PDF</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{reports.find((report) => report.type === reportType)?.detail} Exports are limited to 50,000 rows. Use a narrower date range for larger datasets.</p>
          {invalidRange ? <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p> : null}
          {exportMutation.isError ? <p role="alert" className="text-sm text-destructive">{exportMutation.error.message}</p> : null}
          {exportMutation.isSuccess ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Downloaded {exportMutation.data}.</p> : null}
        </CardContent>
      </Card>

      <ReportBrandingPanel />

      <ExportProfilesPanel />

      <Card>
        <CardHeader>
          <CardTitle>Report catalogue</CardTitle>
          <CardDescription>Each export is generated from the selected business's server-side records. Phone numbers are masked and audit payloads are not exposed.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {reports.map((report) => (
            <button key={report.type} type="button" onClick={() => { setReportType(report.type); exportMutation.reset(); }} className={`rounded-xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#9dceb0] dark:hover:border-[#456b53] hover:bg-accent/60 ${reportType === report.type ? "border-[#00A859]/55 bg-accent/70 shadow-[inset_0_0_0_1px_rgba(0,168,89,0.10)]" : "border-border/80 bg-card"}`} aria-pressed={reportType === report.type}>
              <span className="text-sm font-semibold text-foreground">{report.name}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{report.detail}</span>
            </button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
