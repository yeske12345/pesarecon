import * as React from "react";
import { formatMoneyMinorUnits, parseMinorUnits } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateManualAllocation } from "@/features/financial-operations/hooks/use-financial-operations";
import type { InvoiceRecord } from "@/features/invoices/hooks/use-invoices";
import type { TransactionRecord } from "../hooks/use-transactions";

interface ManualAllocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessId: string;
  transaction: TransactionRecord | null;
  invoices: InvoiceRecord[];
  invoicesLoading: boolean;
}

function fromMinorUnits(value: string | bigint) {
  const minor = typeof value === "bigint" ? value : BigInt(value);
  return `${minor / 100n}.${(minor % 100n).toString().padStart(2, "0")}`;
}

export function ManualAllocationDialog({ open, onOpenChange, businessId, transaction, invoices, invoicesLoading }: ManualAllocationDialogProps) {
  const allocation = useCreateManualAllocation(businessId);
  const eligibleInvoices = invoices.filter((invoice) => invoice.status !== "VOID" && BigInt(invoice.outstandingMinor) > 0n);
  const [invoiceId, setInvoiceId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const selectedInvoice = eligibleInvoices.find((invoice) => invoice.id === invoiceId) ?? null;
  const availableMinor = transaction ? BigInt(transaction.unallocatedMinor) : 0n;

  React.useEffect(() => {
    const firstInvoice = eligibleInvoices[0];
    setInvoiceId(firstInvoice?.id ?? "");
    if (transaction && firstInvoice) {
      const invoiceOutstanding = BigInt(firstInvoice.outstandingMinor);
      setAmount(fromMinorUnits(availableMinor < invoiceOutstanding ? availableMinor : invoiceOutstanding));
    } else {
      setAmount("");
    }
    setError(null);
  }, [open, transaction?.id, invoices]);

  const selectInvoice = (nextId: string) => {
    setInvoiceId(nextId);
    const nextInvoice = eligibleInvoices.find((invoice) => invoice.id === nextId);
    if (!nextInvoice) return;
    const outstanding = BigInt(nextInvoice.outstandingMinor);
    setAmount(fromMinorUnits(availableMinor < outstanding ? availableMinor : outstanding));
    setError(null);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!transaction || !selectedInvoice) return;
    let amountMinor: bigint;
    try {
      amountMinor = parseMinorUnits(amount);
    } catch {
      setError("Enter a positive amount with no more than two decimal places.");
      return;
    }
    if (amountMinor <= 0n) {
      setError("Allocation amount must be greater than zero.");
      return;
    }
    if (amountMinor > availableMinor) {
      setError("Allocation cannot exceed the payment's unallocated balance.");
      return;
    }
    if (amountMinor > BigInt(selectedInvoice.outstandingMinor)) {
      setError("Allocation cannot exceed the invoice's outstanding balance.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await allocation.mutateAsync({ transactionId: transaction.id, invoiceId: selectedInvoice.id, amountMinor: amountMinor.toString() });
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The payment could not be allocated.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Allocate M-Pesa Payment</DialogTitle>
          <DialogDescription>Record how much of this payment settles an invoice. The original transaction remains unchanged.</DialogDescription>
        </DialogHeader>
        {transaction && <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-sm">
          <div><p className="text-xs text-muted-foreground">Receipt</p><p className="font-medium">{transaction.receiptCode}</p></div>
          <div><p className="text-xs text-muted-foreground">Payment amount</p><p className="font-financial font-semibold">{formatMoneyMinorUnits(transaction.amountMinor)}</p></div>
          <div className="col-span-2"><p className="text-xs text-muted-foreground">Available to allocate</p><p className="font-financial font-semibold">{formatMoneyMinorUnits(transaction.unallocatedMinor)}</p></div>
        </div>}
        {invoicesLoading ? <p className="text-sm text-muted-foreground">Loading outstanding invoices...</p> : eligibleInvoices.length === 0 ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">There are no outstanding invoices for this business. Import or create an invoice first.</p> : <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="allocation-invoice">Invoice</Label><Select value={invoiceId} onValueChange={selectInvoice}><SelectTrigger id="allocation-invoice" aria-label="Invoice to allocate payment to"><SelectValue placeholder="Choose an outstanding invoice" /></SelectTrigger><SelectContent>{eligibleInvoices.map((invoice) => <SelectItem key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {invoice.customerName ?? "Customer not linked"} · {formatMoneyMinorUnits(invoice.outstandingMinor)} due</SelectItem>)}</SelectContent></Select></div>
          {selectedInvoice && <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">Outstanding on {selectedInvoice.invoiceNumber}: <strong className="font-financial text-foreground">{formatMoneyMinorUnits(selectedInvoice.outstandingMinor)}</strong></div>}
          <div className="space-y-1.5"><Label htmlFor="allocation-amount">Amount to allocate (KES)</Label><Input id="allocation-amount" aria-label="Allocation amount in KES" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={saving || !selectedInvoice || !amount.trim()}>{saving ? "Allocating..." : "Allocate payment"}</Button></DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  );
}
