import * as React from "react";
import { AlertTriangle, CalendarClock, HandCoins } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAgeing, type AgeingBucketKey } from "../hooks/use-receivables";
import { PaymentPromisesPanel } from "./PaymentPromisesPanel";
import type { CustomerRef } from "./CustomerStatementPanel";

function todayLocal(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function ReceivablesAgeingPanel({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const [asOf, setAsOf] = React.useState(todayLocal);
  const [customerFilter, setCustomerFilter] = React.useState("all");
  const [bucketFilter, setBucketFilter] = React.useState<AgeingBucketKey | "all">("all");
  const [promiseCustomer, setPromiseCustomer] = React.useState<CustomerRef | null>(null);
  const query = useAgeing(businessId, asOf);
  const ageing = query.data;

  const invoices = (ageing?.customers ?? []).flatMap((customer) => customer.invoices);
  const visibleInvoices = invoices.filter((invoice) =>
    (customerFilter === "all" || invoice.customerId === customerFilter) &&
    (bucketFilter === "all" || invoice.bucket === bucketFilter)
  );
  const visibleCustomers = (ageing?.customers ?? []).filter((customer) => customerFilter === "all" || customer.customerId === customerFilter);
  const overduePromises = (ageing?.promises ?? []).filter((promise) => promise.isOverdue);

  if (query.isPending) return <p className="text-sm text-muted-foreground" role="status">Loading the ageing read model...</p>;
  if (query.isError) return <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Ageing could not be loaded."}</p><Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>;
  if (!ageing) return null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Payment ageing & credit control</CardTitle>
          <CardDescription>Server-calculated outstanding balances after allocation reversals, grouped using {ageing.timezone} dates. Invoices without a due date are kept separate and are never treated as overdue. Void and settled invoices are excluded.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="grid gap-1 text-xs font-medium">As of date<Input type="date" aria-label="Ageing as of date" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="w-full sm:w-44" /></label>
            <label className="grid gap-1 text-xs font-medium">Customer
              <Select value={customerFilter} onValueChange={setCustomerFilter}>
                <SelectTrigger aria-label="Filter ageing by customer" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All customers</SelectItem>{ageing.customers.filter((customer) => customer.customerId).map((customer) => <SelectItem key={customer.customerId!} value={customer.customerId!}>{customer.customerName}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <div className="flex flex-wrap gap-2 text-xs sm:ml-auto">
              <Badge variant="neutral">{ageing.totals.invoiceCount} invoices</Badge>
              <Badge variant="neutral">{ageing.totals.customerCount} customers</Badge>
              <Badge variant={overduePromises.length ? "warning" : "success"}>{overduePromises.length} overdue promises</Badge>
            </div>
          </div>
          <div className="rounded-md border border-border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Total outstanding</p>
            <p className="font-financial text-2xl font-semibold">{formatMoneyMinorUnits(ageing.totals.outstandingMinor, ageing.currency as "KES")}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {ageing.buckets.map((bucket) => (
              <button
                key={bucket.key}
                type="button"
                aria-pressed={bucketFilter === bucket.key}
                onClick={() => setBucketFilter((current) => current === bucket.key ? "all" : bucket.key)}
                className={`rounded-md border p-3 text-left transition-colors ${bucketFilter === bucket.key ? "border-[#008F4C] bg-[#008F4C]/5" : "border-border bg-card hover:bg-muted/40"}`}
              >
                <p className="text-[11px] font-medium text-muted-foreground">{bucket.label}</p>
                <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(bucket.outstandingMinor, ageing.currency as "KES")}</p>
                <p className="text-[11px] text-muted-foreground">{bucket.invoiceCount} invoice{bucket.invoiceCount === 1 ? "" : "s"}</p>
              </button>
            ))}
          </div>
          {bucketFilter !== "all" ? <Button size="sm" variant="ghost" onClick={() => setBucketFilter("all")}>Clear bucket filter</Button> : null}
        </CardContent>
      </Card>

      {overduePromises.length ? (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-amber-600" />Overdue open promises</CardTitle><CardDescription>Promises recorded manually. They do not change any invoice balance.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {overduePromises.map((promise) => {
              return <div key={promise.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/60 bg-amber-50/40 p-2 text-sm dark:bg-amber-950/20">
                <span className="font-medium">{promise.customerName}{promise.invoiceNumber ? ` · ${promise.invoiceNumber}` : ""}</span>
                <span className="font-financial text-xs">{formatMoneyMinorUnits(promise.promisedAmountMinor, ageing.currency as "KES")} promised for {promise.promisedDate}</span>
              </div>;
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><HandCoins className="h-4 w-4 text-[#008F4C]" />Customer exposure</CardTitle><CardDescription>Outstanding balance and open promises per customer. Open a customer to record or update promises.</CardDescription></CardHeader>
        <CardContent className="p-0">
          {visibleCustomers.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No outstanding customer balance matches the current filter.</p> : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead>Open promises</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
                <TableBody>
                  {visibleCustomers.map((customer) => {
                    const promises = ageing.promises.filter((promise) => promise.customerId === customer.customerId);
                    return <TableRow key={customer.customerId ?? "unlinked"}>
                      <TableCell className="font-medium">{customer.customerName}</TableCell>
                      <TableCell className="text-right font-financial text-xs font-semibold">{formatMoneyMinorUnits(customer.outstandingMinor, ageing.currency as "KES")}</TableCell>
                      <TableCell className="text-xs">{promises.length === 0 ? "None" : promises.map((promise) => <div key={promise.id} className={promise.isOverdue ? "text-amber-700 dark:text-amber-400" : ""}>{formatMoneyMinorUnits(promise.promisedAmountMinor, ageing.currency as "KES")} by {promise.promisedDate}{promise.isOverdue ? " (overdue)" : ""}</div>)}</TableCell>
                      <TableCell className="text-right">{customer.customerId ? <Button size="sm" variant="outline" onClick={() => setPromiseCustomer({ id: customer.customerId!, name: customer.customerName })}>Manage promises</Button> : <span className="text-xs text-muted-foreground">Unlinked</span>}</TableCell>
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {promiseCustomer ? <PaymentPromisesPanel businessId={businessId} customer={promiseCustomer} canManage={canManage} onClose={() => setPromiseCustomer(null)} /> : null}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4 text-[#008F4C]" />Invoice ageing detail</CardTitle><CardDescription>Every unpaid or partially paid invoice with its server-derived bucket and days overdue.</CardDescription></CardHeader>
        <CardContent className="p-0">
          {visibleInvoices.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No outstanding invoice matches the current filters.</p> : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Customer</TableHead><TableHead>Issue date</TableHead><TableHead>Due date</TableHead><TableHead>Bucket</TableHead><TableHead className="text-right">Days overdue</TableHead><TableHead className="text-right">Outstanding</TableHead></TableRow></TableHeader>
                <TableBody>
                  {visibleInvoices.map((invoice) => (
                    <TableRow key={invoice.invoiceId}>
                      <TableCell className="font-financial text-xs font-semibold">{invoice.invoiceNumber}</TableCell>
                      <TableCell className="text-sm">{invoice.customerName ?? "Unlinked customer"}</TableCell>
                      <TableCell className="font-financial text-xs">{invoice.issueDate}</TableCell>
                      <TableCell className="font-financial text-xs">{invoice.dueDate ?? "Not set"}</TableCell>
                      <TableCell><Badge variant={invoice.bucket === "CURRENT" ? "success" : invoice.bucket === "NO_DUE_DATE" ? "neutral" : "warning"}>{ageing.buckets.find((bucket) => bucket.key === invoice.bucket)?.label ?? invoice.bucket}</Badge></TableCell>
                      <TableCell className="text-right font-financial text-xs">{invoice.daysOverdue === null ? "No due date" : invoice.daysOverdue === 0 ? "Not due" : invoice.daysOverdue}</TableCell>
                      <TableCell className="text-right font-financial text-xs font-semibold">{formatMoneyMinorUnits(invoice.outstandingMinor, ageing.currency as "KES")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
