import * as React from "react";
import {
  formatMoneyMinorUnits,
  INVOICE_STATUSES,
  type InvoiceStatus,
} from "@pesarecon/shared";
import { Search } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { InvoiceStatusBadge } from "@/components/common/StatusBadge";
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
import { useInvoices } from "../hooks/use-invoices";

export function InvoicesPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<InvoiceStatus | "ALL">("ALL");

  const { data: invoices, isPending, isError, refetch } = useInvoices(
    selectedBusinessId,
    search,
    statusFilter
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices & Expected Payments"
        description={`Customer invoices and server-derived balances for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">Demo Ledger</Badge>}
      />

      <DemoNotice
        compact
        description="Invoice balances shown here are pre-aggregated demonstration snapshots. Authoritative balance derivation from payment allocations is implemented server-side in Milestones M5–M6."
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search invoices by number or customer"
              placeholder="Search invoice number or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="w-full sm:w-52">
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as InvoiceStatus | "ALL")}
            >
              <SelectTrigger aria-label="Filter invoices by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {INVOICE_STATUSES.map((status) => (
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
        <LoadingState label="Loading demonstration invoices..." />
      ) : isError || !invoices ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No matching invoices"
          description="Try clearing your search or status filter, or switch to another client business."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Total Due</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-financial text-xs font-semibold text-foreground">
                      {inv.invoiceNumber}
                    </TableCell>
                    <TableCell className="text-sm font-medium text-foreground">
                      {inv.customerName}
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {inv.dueDate}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-medium">
                      {formatMoneyMinorUnits(inv.totalMinor)}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold">
                      {formatMoneyMinorUnits(inv.outstandingMinor)}
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={inv.status} />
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
