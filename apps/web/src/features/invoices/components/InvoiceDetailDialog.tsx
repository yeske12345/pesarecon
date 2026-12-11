import * as React from "react";
import { formatMoneyMinorUnits, parseMinorUnits } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InvoiceStatusBadge } from "@/components/common/StatusBadge";
import { useReverseAllocation } from "@/features/financial-operations/hooks/use-financial-operations";
import { useInvoice } from "../hooks/use-invoices";

interface InvoiceDetailDialogProps {
  businessId: string;
  invoiceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage?: boolean;
}

function fromMinorUnits(value: string) {
  const minor = BigInt(value);
  return `${minor / 100n}.${(minor % 100n).toString().padStart(2, "0")}`;
}

export function InvoiceDetailDialog({ businessId, invoiceId, open, onOpenChange, canManage = true }: InvoiceDetailDialogProps) {
  const query = useInvoice(businessId, invoiceId);
  const reverseAllocation = useReverseAllocation(businessId);
  const invoice = query.data;
  const [selectedAllocationId, setSelectedAllocationId] = React.useState("");
  const [reverseAmount, setReverseAmount] = React.useState("");
  const [reverseReason, setReverseReason] = React.useState("");
  const [reverseError, setReverseError] = React.useState<string | null>(null);
  const [savingReversal, setSavingReversal] = React.useState(false);
  const selectedAllocation = invoice?.paymentHistory?.find((item) => item.allocationId === selectedAllocationId) ?? null;

  React.useEffect(() => {
    setSelectedAllocationId("");
    setReverseAmount("");
    setReverseReason("");
    setReverseError(null);
  }, [invoiceId, open]);

  if (!open) return null;
  if (query.isPending) return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Loading invoice...</DialogTitle></DialogHeader></DialogContent></Dialog>;
  if (query.isError || !invoice) return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Invoice unavailable</DialogTitle><DialogDescription>{query.error instanceof Error ? query.error.message : "Invoice details could not be loaded."}</DialogDescription></DialogHeader></DialogContent></Dialog>;

  const fields = [
    ["Invoice Number", invoice.invoiceNumber], ["Customer", invoice.customerName ?? "Not linked"], ["Customer Phone", invoice.customerPhone ?? "Not set"], ["Customer Email", invoice.customerEmail ?? "Not set"],
    ["Issue Date", invoice.issueDate], ["Due Date", invoice.dueDate ?? "Not set"],
    ["Payment Reference", invoice.paymentReference ?? "Not set"], ["Description", invoice.description ?? "Not set"], ["Source File", invoice.sourceFilename ?? "Manually created"], ["Source Row", invoice.sourceRowNumber === null ? "Not applicable" : String(invoice.sourceRowNumber)],
  ];

  const beginReversal = (allocation: NonNullable<typeof invoice.paymentHistory>[number]) => {
    setSelectedAllocationId(allocation.allocationId);
    setReverseAmount(fromMinorUnits(allocation.effectiveMinor));
    setReverseReason("");
    setReverseError(null);
  };

  const submitReversal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedAllocation) return;
    let amountMinor: bigint;
    try {
      amountMinor = parseMinorUnits(reverseAmount);
    } catch {
      setReverseError("Enter a positive amount with no more than two decimal places.");
      return;
    }
    if (amountMinor <= 0n) {
      setReverseError("Reversal amount must be greater than zero.");
      return;
    }
    if (amountMinor > BigInt(selectedAllocation.effectiveMinor)) {
      setReverseError("Reversal cannot exceed the allocation's remaining effective amount.");
      return;
    }
    if (reverseReason.trim().length < 3) {
      setReverseError("Add a reason of at least three characters for the audit trail.");
      return;
    }
    setSavingReversal(true);
    setReverseError(null);
    try {
      await reverseAllocation.mutateAsync({ allocationId: selectedAllocation.allocationId, amountMinor: amountMinor.toString(), reason: reverseReason.trim() });
      setSelectedAllocationId("");
      setReverseAmount("");
      setReverseReason("");
    } catch (reason) {
      setReverseError(reason instanceof Error ? reason.message : "The allocation could not be reversed.");
    } finally {
      setSavingReversal(false);
    }
  };

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="ujumu-dialog max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Invoice {invoice.invoiceNumber}</DialogTitle><DialogDescription>Invoice record and allocation-derived payment position. Reversals are appended to the history; the original allocation is retained.</DialogDescription></DialogHeader>
    <div className="grid grid-cols-2 gap-3">{fields.map(([label, value]) => <div key={label} className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="break-words text-sm font-medium">{value}</p></div>)}</div>
    <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3"><div><p className="text-xs text-muted-foreground">Invoice Total</p><p className="font-financial text-lg font-semibold">{formatMoneyMinorUnits(invoice.amountDueMinor)}</p></div><div><p className="text-xs text-muted-foreground">Paid / Allocated</p><p className="font-financial text-lg font-semibold">{formatMoneyMinorUnits(invoice.paidMinor)}</p></div><div><p className="text-xs text-muted-foreground">Outstanding</p><p className="font-financial text-lg font-semibold">{formatMoneyMinorUnits(invoice.outstandingMinor)}</p></div><div className="flex flex-col items-start gap-1"><p className="text-xs text-muted-foreground">Status</p><InvoiceStatusBadge status={invoice.status} /></div></div>
    <section className="space-y-3"><div><h3 className="text-sm font-semibold">Payment allocation history</h3><p className="text-xs text-muted-foreground">Every allocation and reversal remains visible for audit.</p></div>
      {!invoice.paymentHistory?.length ? <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No payments have been allocated to this invoice yet.</p> : invoice.paymentHistory.map((item) => <div key={item.allocationId} className="space-y-2 rounded-md border border-border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{item.receiptCode ?? "Payment"}</p><p className="text-xs text-muted-foreground">{item.allocationType.replaceAll("_", " ")} · {item.source.replaceAll("_", " ")} · {item.allocatedBy}</p></div><div className="text-right"><p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(item.effectiveMinor)} effective</p><p className="text-xs text-muted-foreground">{formatMoneyMinorUnits(item.allocatedMinor)} allocated</p></div></div>
        {item.reversals.map((reversal) => <div key={reversal.id} className="rounded bg-muted/50 px-3 py-2 text-xs"><p className="font-medium">Reversed {formatMoneyMinorUnits(reversal.amountMinor)} · {reversal.reversedBy}</p><p className="text-muted-foreground">{reversal.reason}</p></div>)}
        {canManage && BigInt(item.effectiveMinor) > 0n && <Button type="button" size="sm" variant="outline" onClick={() => beginReversal(item)}>Reverse allocation</Button>}
        {selectedAllocationId === item.allocationId && <form onSubmit={submitReversal} className="space-y-3 rounded-md bg-muted/30 p-3">
          <div className="space-y-1.5"><Label htmlFor="allocation-reversal-amount">Reversal amount (KES)</Label><Input id="allocation-reversal-amount" aria-label="Reversal amount in KES" inputMode="decimal" value={reverseAmount} onChange={(event) => setReverseAmount(event.target.value)} required /></div>
          <div className="space-y-1.5"><Label htmlFor="allocation-reversal-reason">Reason for reversal</Label><textarea id="allocation-reversal-reason" aria-label="Reason for reversal" value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} rows={2} maxLength={500} required className="flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="e.g. Payment was applied to the wrong invoice" /></div>
          {reverseError && <p role="alert" className="text-sm text-destructive">{reverseError}</p>}
          <DialogFooter><Button type="button" variant="outline" size="sm" onClick={() => setSelectedAllocationId("")}>Cancel</Button><Button type="submit" size="sm" disabled={savingReversal || !reverseAmount.trim() || reverseReason.trim().length < 3}>{savingReversal ? "Reversing..." : "Confirm reversal"}</Button></DialogFooter>
        </form>}
      </div>)}
    </section>
  </DialogContent></Dialog>;
}
