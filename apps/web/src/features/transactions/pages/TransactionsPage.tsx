import * as React from "react";
import {
  formatMoneyMinorUnits,
  minorUnitsFromJson,
  TRANSACTION_RECONCILIATION_STATUSES,
  type TransactionReconciliationStatus,
} from "@ujumu/shared";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { TransactionStatusBadge } from "@/components/common/StatusBadge";
import { UjumuPanel, UjumuPill, UjumuToolbar } from "@/components/design/ujumu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { useTransactions, type TransactionRecord } from "../hooks/use-transactions";
import { useInvoices } from "@/features/invoices/hooks/use-invoices";
import { ManualAllocationDialog } from "../components/ManualAllocationDialog";
import { LinkReversalDialog } from "../components/LinkReversalDialog";


function formatKenyanDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-KE", {
    timeZone: "Africa/Nairobi", day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
}

function transactionTypeLabel(type: TransactionRecord["transactionType"], direction: TransactionRecord["direction"]): string {
  if (type === "REVERSAL") return "Reversal";
  if (type === "REFUND") return "Refund";
  if (type === "PAYMENT") return direction === "DEBIT" ? "Payment debit" : "Customer payment";
  return direction === "DEBIT" ? "Withdrawal / debit" : "Other credit";
}

const transactionStatusLabels: Record<TransactionReconciliationStatus, string> = {
  MATCHED: "Matched",
  PARTIALLY_ALLOCATED: "Partially allocated",
  SUGGESTED: "Suggested match",
  UNMATCHED: "Unmatched",
  REVERSED: "Reversed",
  PARTIALLY_REVERSED: "Partly reversed",
  REVERSAL_REVIEW: "Needs linking",
  OUTGOING: "Outgoing",
  NOT_ALLOCATABLE: "Not allocatable",
  LINKED_REVERSAL: "Linked reversal",
};

export function TransactionsPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] =
    React.useState<TransactionReconciliationStatus | "ALL">("ALL");
  const [page, setPage] = React.useState(1);
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [minAmount, setMinAmount] = React.useState("");
  const [maxAmount, setMaxAmount] = React.useState("");
  const [allocationTransaction, setAllocationTransaction] = React.useState<TransactionRecord | null>(null);
  const [reversalTransaction, setReversalTransaction] = React.useState<TransactionRecord | null>(null);
  const pageSize = 25;
  const toMinorUnits = (value: string): string | undefined | null => {
    if (!value.trim()) return undefined;
    if (!/^(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(value.trim())) return null;
    const [whole, fraction = ""] = value.trim().split(".");
    return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
  };
  const minAmountMinor = toMinorUnits(minAmount);
  const maxAmountMinor = toMinorUnits(maxAmount);
  const amountRangeInvalid = minAmountMinor === null || maxAmountMinor === null || (typeof minAmountMinor === "string" && typeof maxAmountMinor === "string" && BigInt(minAmountMinor) > BigInt(maxAmountMinor));
  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);
  const filtersValid = !amountRangeInvalid && !dateRangeInvalid;
  const transactionFilters = {
    from: filtersValid ? fromDate || undefined : undefined,
    to: filtersValid ? toDate || undefined : undefined,
    minAmountMinor: filtersValid && typeof minAmountMinor === "string" ? minAmountMinor : undefined,
    maxAmountMinor: filtersValid && typeof maxAmountMinor === "string" ? maxAmountMinor : undefined,
    enabled: filtersValid,
  };
  const { data: transactions, isPending, isError, refetch } = useTransactions(selectedBusinessId, search, statusFilter, page, pageSize, transactionFilters);
  const invoicesQuery = useInvoices(selectedBusinessId, "", "ALL");
  const originalTransactionsQuery = useTransactions(selectedBusinessId, "", "ALL", 1, 100);
  const canManage = selectedBusiness.accessRole !== "VIEWER";

  return (
    <div className="ujumu-redesign space-y-6">
      <PageHeader
        title="M-Pesa Transactions"
        description={`Incoming payments, withdrawals and reversals for ${selectedBusiness.name}`}
        badge={<Badge variant="neutral">Live Ledger</Badge>}
      />

      <UjumuToolbar className="items-end">
        <div className="relative min-w-0 flex-[2_1_20rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search transactions by receipt, payer, or reference"
            placeholder="Search receipt code, payer, or reference..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>

        <div className="min-w-0 flex-[1_1_10rem]">
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setStatusFilter(value as TransactionReconciliationStatus | "ALL");
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="Filter by match status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              {TRANSACTION_RECONCILIATION_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {transactionStatusLabels[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="grid min-w-0 flex-[1_1_9rem] gap-1 text-[11px] font-medium text-muted-foreground">From date
          <Input type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} />
        </label>
        <label className="grid min-w-0 flex-[1_1_9rem] gap-1 text-[11px] font-medium text-muted-foreground">To date
          <Input type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(1); }} />
        </label>
        <label className="grid min-w-0 flex-[1_1_8rem] gap-1 text-[11px] font-medium text-muted-foreground">Minimum (KES)
          <Input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={minAmount} onChange={(event) => { setMinAmount(event.target.value); setPage(1); }} />
        </label>
        <label className="grid min-w-0 flex-[1_1_8rem] gap-1 text-[11px] font-medium text-muted-foreground">Maximum (KES)
          <Input type="number" min="0" step="0.01" inputMode="decimal" placeholder="No limit" value={maxAmount} onChange={(event) => { setMaxAmount(event.target.value); setPage(1); }} />
        </label>
      </UjumuToolbar>
      {(amountRangeInvalid || dateRangeInvalid) && <p role="alert" className="text-sm text-destructive">{dateRangeInvalid ? "The end date must be on or after the start date." : "Enter valid KES amounts with up to two decimal places, and ensure the maximum is not below the minimum."}</p>}

      {isBusinessLoading ? (
        <LoadingState label="Loading client businesses..." />
      ) : isUnavailable ? (
        <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory} />
      ) : !selectedBusinessId ? (
        <BusinessRequiredState title="Add a client business to view transaction history" description="Transactions are recorded against a client business. Add a client business and import its M-Pesa statement to populate this ledger." />
      ) : isPending ? (
        <LoadingState label="Loading transactions..." />
      ) : isError || !transactions ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : transactions.items.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="Adjust your search, status, date or amount filters, or import a statement for this business."
        />
      ) : (
        <UjumuPanel flush>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
            <div>
              <p className="uj-eyebrow">Transaction ledger</p>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">Receipts, withdrawals and reversals</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <UjumuPill tone="info">{transactions.total.toLocaleString()} transactions</UjumuPill>
              <UjumuPill tone="neutral">Page {transactions.page} of {Math.max(1, Math.ceil(transactions.total / transactions.pageSize))}</UjumuPill>
            </div>
          </div>
          <div className="uj-table-wrap">
            <Table scrollable={false} className="uj-table">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14 text-right">No.</TableHead>
                  <TableHead>Receipt & Time</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Payment Account</TableHead>
                  <TableHead>Payer</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Unallocated</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.items.map((tx, index) => (
                  <TableRow key={tx.id}>
                    <TableCell className="w-14 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{((transactions.page - 1) * transactions.pageSize) + index + 1}</TableCell>
                    <TableCell className="uj-nowrap">
                      <div className="font-financial text-xs font-semibold text-foreground">
                        {tx.receiptCode}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatKenyanDateTime(tx.occurredAt)} EAT
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="neutral">{transactionTypeLabel(tx.transactionType, tx.direction)}</Badge>
                    </TableCell>
                    <TableCell className="uj-nowrap text-xs text-muted-foreground">
                      {tx.accountLabel}
                    </TableCell>
                    <TableCell className="uj-nowrap">
                      <div className="text-sm font-medium text-foreground">{tx.payerName}</div>
                      <div className="font-financial text-[11px] text-muted-foreground">
                        {tx.payerPhoneMasked}
                      </div>
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {tx.reference ?? "—"}
                    </TableCell>
                    <TableCell className="uj-amount text-xs font-semibold">
                      {formatMoneyMinorUnits(
                        tx.direction === "DEBIT"
                          ? -minorUnitsFromJson(tx.amountMinor)
                          : tx.amountMinor
                      )}
                    </TableCell>
                    <TableCell className="uj-amount text-xs text-muted-foreground">
                      {formatMoneyMinorUnits(tx.unallocatedMinor)}
                    </TableCell>
                    <TableCell>
                      <TransactionStatusBadge status={tx.status} />
                    </TableCell>
                    <TableCell className="max-w-40 truncate text-xs text-muted-foreground" title={tx.sourceFilename ?? "Manual or unknown source"}>
                      {tx.sourceFilename ? `${tx.sourceFilename}${tx.sourceRowNumber ? ` · row ${tx.sourceRowNumber}` : ""}` : "Not imported"}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage && tx.transactionType === "PAYMENT" && tx.direction === "CREDIT" && BigInt(tx.unallocatedMinor) > 0n ? (
                        <Button size="sm" variant="outline" onClick={() => setAllocationTransaction(tx)}>Allocate</Button>
                      ) : (tx.transactionType === "REVERSAL" || tx.transactionType === "REFUND") && tx.direction === "DEBIT" && tx.reversalOfTransactionId ? (
                        <Badge variant="neutral">Linked</Badge>
                      ) : canManage && (tx.transactionType === "REVERSAL" || tx.transactionType === "REFUND") && tx.direction === "DEBIT" ? (
                        <Button size="sm" variant="outline" onClick={() => setReversalTransaction(tx)}>Link payment</Button>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-col gap-3 border-t border-border/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">{transactions.total.toLocaleString()} transactions · Page {transactions.page} of {Math.max(1, Math.ceil(transactions.total / transactions.pageSize))}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= Math.ceil(transactions.total / transactions.pageSize)} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </div>
          </div>
        </UjumuPanel>
      )}
      <ManualAllocationDialog
        open={Boolean(allocationTransaction)}
        onOpenChange={(open) => { if (!open) setAllocationTransaction(null); }}
        businessId={selectedBusinessId}
        transaction={allocationTransaction}
        invoices={invoicesQuery.data ?? []}
        invoicesLoading={invoicesQuery.isPending}
      />
      <LinkReversalDialog
        open={Boolean(reversalTransaction)}
        onOpenChange={(open) => { if (!open) setReversalTransaction(null); }}
        businessId={selectedBusinessId}
        reversalTransaction={reversalTransaction}
        originalTransactions={originalTransactionsQuery.data?.items ?? []}
        transactionsLoading={originalTransactionsQuery.isPending}
      />
    </div>
  );
}
