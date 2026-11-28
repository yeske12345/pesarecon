import { Link } from "react-router-dom";
import { formatMoneyMinorUnits, minorUnitsFromJson } from "@pesarecon/shared";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  GitCompareArrows,
  Wallet,
} from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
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
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const { data, isPending, isError, refetch } = useDashboardSummary(selectedBusinessId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reconciliation Dashboard"
        description={`Operational summary for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">Demo Preview</Badge>}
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

      <DemoNotice />

      {isPending ? (
        <LoadingState label="Loading demonstration dashboard..." />
      ) : isError || !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <section aria-label="Key Financial Metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Imported Payments"
              value={formatMoneyMinorUnits(data.summary.totalImportedMinor)}
              helper={`Period: ${data.summary.periodLabel}`}
              icon={<Wallet className="h-4 w-4" />}
              tag="DEMO"
            />
            <StatCard
              label="Matched Payments"
              value={formatMoneyMinorUnits(data.summary.matchedMinor)}
              helper={`Completion rate: ${formatBasisPointsPercent(data.summary.completionBasisPoints)}`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="success"
              tag="DEMO"
            />
            <StatCard
              label="Unmatched Payments"
              value={formatMoneyMinorUnits(data.summary.unmatchedMinor)}
              helper={`${data.summary.openExceptionsCount} open exceptions awaiting review`}
              icon={<AlertTriangle className="h-4 w-4" />}
              tone="warning"
              tag="DEMO"
            />
            <StatCard
              label="Outstanding Invoices"
              value={formatMoneyMinorUnits(data.summary.outstandingInvoicesMinor)}
              helper={`${data.summary.partialInvoicesCount} partially paid · ${formatMoneyMinorUnits(data.summary.overpaymentsMinor)} overpayments`}
              icon={<Clock className="h-4 w-4" />}
              tone="danger"
              tag="DEMO"
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-border/70 pb-4">
                <div>
                  <CardTitle>Recent M-Pesa Transactions</CardTitle>
                  <CardDescription>
                    Synthetic transaction preview for {selectedBusiness.name}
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
                      title="No demonstration transactions for this business"
                      description="Select another client business or import M-Pesa statements once Milestone M4 is implemented."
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
                    description="No synthetic exceptions are queued for this client business."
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
