import { formatMoneyMinorUnits, minorUnitsFromJson } from "@pesarecon/shared";
import { Download } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDashboardSummary } from "@/features/dashboard/hooks/use-dashboard-summary";
import { useBusinessContext } from "@/hooks/use-business-context";

export function ReportsPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const { data, isPending, isError, refetch } = useDashboardSummary(selectedBusinessId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reconciliation Reports"
        description={`Business-scoped financial summaries and export preparation for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">M7 Exports Pending</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" disabled title="Available in Milestone M7">
              <Download className="h-4 w-4" />
              Export CSV (M7)
            </Button>
            <Button variant="outline" size="sm" disabled title="Available in Milestone M7">
              <Download className="h-4 w-4" />
              Export XLSX (M7)
            </Button>
          </>
        }
      />

      <DemoNotice
        compact
        description="Summary values below reflect synthetic demonstration fixtures. Server-generated CSV and XLSX exports with audit history are scheduled for Milestone M7."
      />

      {isPending ? (
        <LoadingState label="Loading demonstration report summary..." />
      ) : isError || !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <StatCard
            label="Total Imported Volume"
            value={formatMoneyMinorUnits(data.summary.totalImportedMinor)}
            helper="Synthetic period aggregate"
            tag="DEMO"
          />
          <StatCard
            label="Matched Volume"
            value={formatMoneyMinorUnits(data.summary.matchedMinor)}
            helper="Settled via confirmed allocations"
            tone="success"
            tag="DEMO"
          />
          <StatCard
            label="Unallocated & Overpayments"
            value={formatMoneyMinorUnits(
              minorUnitsFromJson(data.summary.unmatchedMinor) +
                minorUnitsFromJson(data.summary.overpaymentsMinor)
            )}
            helper="Preserved in ledger until resolved"
            tone="warning"
            tag="DEMO"
          />
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Available Report Schedules (Planned for M7)</CardTitle>
          <CardDescription>
            All exports respect strict per-business isolation and server-side authorization
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {[
            {
              name: "Reconciliation Summary Report",
              detail: "Period totals, completion percentage, and exception counts.",
            },
            {
              name: "Outstanding Invoices Ledger",
              detail: "Unpaid and partially paid invoices with allocation provenance.",
            },
            {
              name: "Unallocated Payments Register",
              detail: "Unmatched receipts and preserved customer overpayments.",
            },
            {
              name: "Audit Activity Trail",
              detail: "Append-only record of imports, runs, manual allocations, and reversals.",
            },
          ].map((report) => (
            <div
              key={report.name}
              className="rounded-lg border border-border/80 bg-muted/30 p-4 space-y-1"
            >
              <p className="text-sm font-semibold text-foreground">{report.name}</p>
              <p className="text-xs text-muted-foreground">{report.detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
