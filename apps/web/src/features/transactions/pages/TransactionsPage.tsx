import * as React from "react";
import {
  formatMoneyMinorUnits,
  minorUnitsFromJson,
  TRANSACTION_RECONCILIATION_STATUSES,
  type TransactionReconciliationStatus,
} from "@pesarecon/shared";
import { Search } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { TransactionStatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useTransactions } from "../hooks/use-transactions";

export function TransactionsPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] =
    React.useState<TransactionReconciliationStatus | "ALL">("ALL");

  const { data: transactions, isPending, isError, refetch } = useTransactions(
    selectedBusinessId,
    search,
    statusFilter
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="M-Pesa Transactions"
        description={`Normalized payment records for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">Demo Ledger</Badge>}
      />

      <DemoNotice
        compact
        description="Imported transactions below are synthetic preview records. Original source rows and duplicate fingerprints will be stored in PostgreSQL in Milestones M1 and M4."
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search transactions by receipt, payer, or reference"
              placeholder="Search receipt code, payer, or reference..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="w-full sm:w-52">
            <Select
              value={statusFilter}
              onValueChange={(value) =>
                setStatusFilter(value as TransactionReconciliationStatus | "ALL")
              }
            >
              <SelectTrigger aria-label="Filter by match status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {TRANSACTION_RECONCILIATION_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status.replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {isPending ? (
        <LoadingState label="Loading demonstration transactions..." />
      ) : isError || !transactions ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : transactions.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="Adjust your search query or status filter, or switch client businesses to inspect other demonstration records."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt & Time</TableHead>
                  <TableHead>Payment Account</TableHead>
                  <TableHead>Payer</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Unallocated</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell>
                      <div className="font-financial text-xs font-medium text-foreground">
                        {tx.receiptCode}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {tx.occurredAt}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {tx.accountLabel}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-medium text-foreground">{tx.payerName}</div>
                      <div className="font-financial text-[11px] text-muted-foreground">
                        {tx.payerPhoneMasked}
                      </div>
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {tx.reference ?? "—"}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold">
                      {formatMoneyMinorUnits(
                        tx.direction === "DEBIT"
                          ? -minorUnitsFromJson(tx.amountMinor)
                          : tx.amountMinor
                      )}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs text-muted-foreground">
                      {formatMoneyMinorUnits(tx.unallocatedMinor)}
                    </TableCell>
                    <TableCell>
                      <TransactionStatusBadge status={tx.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
