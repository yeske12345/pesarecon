import { Link } from "react-router-dom";
import { formatMoneyMinorUnits, minorUnitsFromJson } from "@ujumu/shared";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  GitCompareArrows,
  Wallet,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { ExceptionTypeBadge, TransactionStatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useDashboardSummary } from "../hooks/use-dashboard-summary";

function formatBasisPointsPercent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const decimal = (bps % 100).toString().padStart(2, "0");
  return `${whole}.${decimal}%`;
}

export function DashboardPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const { data, isPending, isError, refetch } = useDashboardSummary(selectedBusinessId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reconciliation Dashboard"
        description={`Operational summary for ${selectedBusiness.name}`}
        badge={<Badge variant="neutral">Live Data</Badge>}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/imports">
                <FileSpreadsheet className="h-4 w-4" />
                Import Statements
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/reconciliation">
                <GitCompareArrows className="h-4 w-4" />
                Reconciliation Workspace
              </Link>
            </Button>
          </>
        }
      />

      {isBusinessLoading ? (
        <LoadingState label="Loading client businesses..." />
      ) : isUnavailable ? (
        <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory} />
      ) : !selectedBusinessId ? (
        <BusinessRequiredState title="Create your first client business" description="Add a client business and its M-Pesa payment account to unlock imports, reconciliation, transaction history and reports." />
      ) : isPending ? (
        <LoadingState label="Loading dashboard..." />
      ) : isError || !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <section className="relative overflow-hidden rounded-2xl border border-[#244c39] bg-[linear-gradient(118deg,#102a22_0%,#153a2b_58%,#10263b_100%)] p-6 text-white shadow-[0_12px_32px_rgba(16,42,34,0.16)] sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-[#00A859]/20 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute bottom-0 left-0 top-0 w-[3px] bg-gradient-to-b from-[#00A859] via-[#00A859]/60 to-transparent" aria-hidden="true" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#65D69A]">Workspace overview</p>
                <h2 className="text-xl font-semibold tracking-[-0.025em] sm:text-[23px]">A clear view of the work ahead.</h2>
                <p className="text-sm leading-relaxed text-slate-300">Keep payments, outstanding invoices and items needing attention in one considered view.</p>
              </div>
              <div className="flex min-w-0 items-center gap-3 rounded-lg border border-white/10 bg-white/[0.06] px-4 py-3 sm:min-w-[220px]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#00A859]/20 text-[#79E0A8]">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Active client</p>
                  <p className="truncate text-sm font-semibold text-white">{selectedBusiness.name}</p>
                </div>
              </div>
            </div>
          </section>

          <section aria-label="Key Financial Metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Gross Imported Payments"
              value={formatMoneyMinorUnits(data.summary.totalImportedMinor)}
              helper={`Period: ${data.summary.periodLabel}`}
              icon={<Wallet className="h-4 w-4" />}
            />
            <StatCard
              label="Reversed Payments"
              value={formatMoneyMinorUnits(data.summary.reversedMinor)}
              helper="Linked M-Pesa reversals and refunds"
              icon={<Wallet className="h-4 w-4" />}
            />
            <StatCard
              label="Matched Payments"
              value={formatMoneyMinorUnits(data.summary.matchedMinor)}
              helper={`Completion rate: ${formatBasisPointsPercent(data.summary.completionBasisPoints)}`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="success"
            />
            <StatCard
              label="Unmatched Payments"
              value={formatMoneyMinorUnits(data.summary.unmatchedMinor)}
              helper={`${data.summary.openExceptionsCount} open exceptions awaiting review`}
              icon={<AlertTriangle className="h-4 w-4" />}
              tone="warning"
            />
            <StatCard
              label="Outstanding Invoices"
              value={formatMoneyMinorUnits(data.summary.outstandingInvoicesMinor)}
              helper={`${data.summary.partialInvoicesCount} partially paid · ${formatMoneyMinorUnits(data.summary.overpaymentsMinor)} overpayments`}
              icon={<Clock className="h-4 w-4" />}
              tone="danger"
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-border/70 pb-4">
                <div>
                  <CardTitle>Recent M-Pesa Transactions</CardTitle>
                  <CardDescription>
                    Latest imported payments for {selectedBusiness.name}
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/transactions">
                    View all
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {data.recentTransactions.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No imported transactions yet"
                      description="Import an M-Pesa statement to populate this business ledger."
                    />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Receipt</TableHead>
                        <TableHead>Payer</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recentTransactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell>
                            <div className="font-financial text-xs font-medium text-foreground">
                              {tx.receiptCode}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {tx.occurredAt}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium text-foreground">
                              {tx.payerName}
                            </div>
                            <div className="font-financial text-[11px] text-muted-foreground">
                              {tx.payerPhoneMasked}
                            </div>
                          </TableCell>
                          <TableCell className="font-financial text-xs text-muted-foreground">
                            {tx.reference ?? "—"}
                          </TableCell>
                          <TableCell className="text-right font-financial text-xs font-semibold text-foreground">
                            {formatMoneyMinorUnits(
                              tx.direction === "DEBIT"
                                ? -minorUnitsFromJson(tx.amountMinor)
                                : tx.amountMinor
                            )}
                          </TableCell>
                          <TableCell>
                            <TransactionStatusBadge status={tx.status} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/70 pb-4">
                <div>
                  <CardTitle>Exceptions Queue</CardTitle>
                  <CardDescription>Items requiring accountant review</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/exceptions">
                    Inbox
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                {data.openExceptions.length === 0 ? (
                  <EmptyState
                    title="No open exceptions"
                    description="No open exceptions currently need review for this business."
                  />
                ) : (
                  data.openExceptions.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <ExceptionTypeBadge type={item.type} />
                        <span className="font-financial text-xs font-semibold text-foreground">
                          {formatMoneyMinorUnits(item.amountMinor)}
                        </span>
                      </div>
                      <p className="text-xs font-medium leading-relaxed text-foreground">
                        {item.title}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="font-financial">{item.referenceCode}</span>
                        <span>{item.detectedAt}</span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
