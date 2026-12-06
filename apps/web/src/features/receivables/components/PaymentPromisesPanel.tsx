import * as React from "react";
import { HandCoins, X } from "lucide-react";
import { formatMoneyMinorUnits, parseMinorUnits } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useInvoices } from "@/features/invoices/hooks/use-invoices";
import { useCreatePaymentPromise, useCustomerPromises, useUpdatePaymentPromise } from "../hooks/use-receivables";
import type { CustomerRef } from "./CustomerStatementPanel";

export function PaymentPromisesPanel({ businessId, customer, canManage, onClose }: {
  businessId: string;
  customer: CustomerRef | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const customerId = customer?.id ?? "";
  const promisesQuery = useCustomerPromises(businessId, customerId, Boolean(customer));
  const invoicesQuery = useInvoices(businessId, "", "ALL");
  const createPromise = useCreatePaymentPromise(businessId, customerId);
  const updatePromise = useUpdatePaymentPromise(businessId, customerId);
  const [amount, setAmount] = React.useState("");
  const [promisedDate, setPromisedDate] = React.useState("");
  const [invoiceId, setInvoiceId] = React.useState("none");
  const [note, setNote] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);

  if (!customer) return null;
  const promises = promisesQuery.data ?? [];
  const customerInvoices = (invoicesQuery.data ?? []).filter((invoice) => invoice.customerId === customer.id && invoice.status !== "VOID");
  const errorMessage = formError ?? (promisesQuery.isError ? promisesQuery.error.message : null) ?? createPromise.error?.message ?? updatePromise.error?.message ?? null;
  const openPromises = promises.filter((promise) => promise.status === "OPEN");
  const overdueOpen = openPromises.filter((promise) => promise.isOverdue);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    let amountMinor: bigint;
    try {
      amountMinor = parseMinorUnits(amount);
    } catch {
      setFormError("Enter a positive amount in KES with at most two decimal places.");
      return;
    }
    if (amountMinor <= 0n) {
      setFormError("The promised amount must be greater than zero.");
      return;
    }
    if (!promisedDate) {
      setFormError("Choose the date the customer promised to pay.");
      return;
    }
    createPromise.mutate(
      { promisedAmountMinor: amountMinor.toString(), promisedDate, note: note.trim() || null, invoiceId: invoiceId === "none" ? null : invoiceId },
      { onSuccess: () => { setAmount(""); setPromisedDate(""); setInvoiceId("none"); setNote(""); } }
    );
  };

  const transition = (promiseId: string, status: "KEPT" | "BROKEN" | "CANCELLED", currentStatus: string, label: string) => {
    if (!window.confirm(`${label}? This records a manual credit-control decision and does not change any invoice balance.`)) return;
    updatePromise.mutate({ promiseId, expectedStatus: currentStatus as "OPEN", changes: { status } });
  };

  return (
    <Card aria-label={`Payment promises for ${customer.name}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><HandCoins className="h-4 w-4 text-[#008F4C]" />Payment promises for {customer.name}</CardTitle>
            <CardDescription>Manual promises to pay. A promise is a credit-control note: it never allocates a payment, never changes an invoice balance and is never marked kept or broken automatically.</CardDescription>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close promises panel"><X className="h-4 w-4" /></Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="neutral">{openPromises.length} open</Badge>
          <Badge variant={overdueOpen.length ? "warning" : "success"}>{overdueOpen.length} overdue open</Badge>
        </div>
        {promisesQuery.isPending ? <p className="text-sm text-muted-foreground" role="status">Loading promises...</p>
          : promises.length === 0 ? <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">No payment promise has been recorded for this customer.</p>
            : <div className="space-y-2">
              {promises.map((promise) => (
                <div key={promise.id} className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(promise.promisedAmountMinor, promise.currency as "KES")} by {promise.promisedDate}</p>
                      <p className="text-xs text-muted-foreground">{promise.invoiceNumber ? `Invoice ${promise.invoiceNumber}` : "No invoice linked"} · Recorded by {promise.createdByName ?? "a team member"}</p>
                      {promise.note ? <p className="mt-1 text-xs">{promise.note}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {promise.isOverdue && promise.status === "OPEN" ? <Badge variant="warning">Overdue</Badge> : null}
                      <Badge variant={promise.status === "OPEN" ? "neutral" : promise.status === "KEPT" ? "success" : promise.status === "BROKEN" ? "warning" : "neutral"}>{promise.status}</Badge>
                    </div>
                  </div>
                  {promise.status === "OPEN" && canManage ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" disabled={updatePromise.isPending} onClick={() => transition(promise.id, "KEPT", promise.status, "Mark this promise as kept")}>Mark kept</Button>
                      <Button size="sm" variant="outline" disabled={updatePromise.isPending} onClick={() => transition(promise.id, "BROKEN", promise.status, "Mark this promise as broken")}>Mark broken</Button>
                      <Button size="sm" variant="ghost" className="text-destructive" disabled={updatePromise.isPending} onClick={() => transition(promise.id, "CANCELLED", promise.status, "Cancel this promise")}>Cancel</Button>
                    </div>
                  ) : null}
                  {promise.status !== "OPEN" && promise.completedAt ? <p className="text-[11px] text-muted-foreground">{promise.status} by {promise.completedByName ?? "a team member"} on {new Date(promise.completedAt).toLocaleDateString()}</p> : null}
                </div>
              ))}
            </div>}
        {canManage ? (
          <form className="space-y-3 rounded-md border border-border p-3" onSubmit={submit}>
            <p className="text-sm font-semibold">Record a promise</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium">Promised amount (KES)<Input aria-label="Promised amount in KES" inputMode="decimal" placeholder="e.g. 5000.00" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
              <label className="grid gap-1 text-xs font-medium">Promised date<Input type="date" aria-label="Promised date" value={promisedDate} onChange={(event) => setPromisedDate(event.target.value)} /></label>
              <label className="grid gap-1 text-xs font-medium">Linked invoice (optional)
                <Select value={invoiceId} onValueChange={setInvoiceId}>
                  <SelectTrigger aria-label="Linked invoice"><SelectValue placeholder="No invoice" /></SelectTrigger>
                  <SelectContent><SelectItem value="none">No invoice</SelectItem>{customerInvoices.map((invoice) => <SelectItem key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {formatMoneyMinorUnits(invoice.outstandingMinor)} outstanding</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="grid gap-1 text-xs font-medium">Note (optional)<Input aria-label="Promise note" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What the customer said" /></label>
            </div>
            <Button type="submit" size="sm" disabled={createPromise.isPending}>{createPromise.isPending ? "Recording..." : "Record promise"}</Button>
          </form>
        ) : <p className="text-xs text-muted-foreground">Only owners, admins and accountants for this client can record or change promises.</p>}
        {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
      </CardContent>
    </Card>
  );
}
