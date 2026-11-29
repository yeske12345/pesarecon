import * as React from "react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLinkTransactionReversal } from "@/features/financial-operations/hooks/use-financial-operations";
import type { TransactionRecord } from "../hooks/use-transactions";

interface LinkReversalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessId: string;
  reversalTransaction: TransactionRecord | null;
  originalTransactions: TransactionRecord[];
  transactionsLoading: boolean;
}

export function LinkReversalDialog({ open, onOpenChange, businessId, reversalTransaction, originalTransactions, transactionsLoading }: LinkReversalDialogProps) {
  const linkReversal = useLinkTransactionReversal(businessId);
  const eligiblePayments = originalTransactions.filter((item) => item.id !== reversalTransaction?.id && item.transactionType === "PAYMENT" && item.direction === "CREDIT" && item.status !== "REVERSED");
  const suggestedPayment = eligiblePayments.find((item) => item.reference && item.reference === reversalTransaction?.reference);
  const [originalTransactionId, setOriginalTransactionId] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setOriginalTransactionId(suggestedPayment?.id ?? "");
    setError(null);
  }, [open, reversalTransaction?.id, originalTransactions]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reversalTransaction || !originalTransactionId) return;
    setSaving(true);
    setError(null);
    try {
      await linkReversal.mutateAsync({ transactionId: reversalTransaction.id, originalTransactionId });
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The reversal could not be linked.");
    } finally {
      setSaving(false);
    }
  };

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Link Imported Reversal</DialogTitle><DialogDescription>Connect this M-Pesa reversal/refund debit to the original incoming payment. This does not reverse invoice allocations automatically.</DialogDescription></DialogHeader>
    {reversalTransaction && <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-sm"><div><p className="text-xs text-muted-foreground">Reversal receipt</p><p className="font-medium">{reversalTransaction.receiptCode}</p></div><div><p className="text-xs text-muted-foreground">Debit amount</p><p className="font-financial font-semibold">{formatMoneyMinorUnits(reversalTransaction.amountMinor)}</p></div><div className="col-span-2"><p className="text-xs text-muted-foreground">Reference</p><p>{reversalTransaction.reference ?? "No reference supplied"}</p></div></div>}
    {transactionsLoading ? <p className="text-sm text-muted-foreground">Loading original payments...</p> : eligiblePayments.length === 0 ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No incoming payment records are available to link in this business.</p> : <form onSubmit={submit} className="space-y-4"><div className="space-y-1.5"><Label htmlFor="reversal-original-payment">Original incoming payment</Label><Select value={originalTransactionId} onValueChange={setOriginalTransactionId}><SelectTrigger id="reversal-original-payment" aria-label="Original incoming payment"><SelectValue placeholder="Choose the original payment" /></SelectTrigger><SelectContent>{eligiblePayments.map((payment) => <SelectItem key={payment.id} value={payment.id}>{payment.receiptCode} · {payment.reference ?? "No reference"} · {formatMoneyMinorUnits(payment.amountMinor)}</SelectItem>)}</SelectContent></Select></div>
      {suggestedPayment && <p className="text-xs text-muted-foreground">Suggested from the matching account reference. Confirm that this is the correct original payment.</p>}
      <p className="text-xs text-muted-foreground">The server verifies transaction direction, business ownership and aggregate reversal limits before saving.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={saving || !originalTransactionId}>{saving ? "Linking..." : "Link reversal"}</Button></DialogFooter>
    </form>}
  </DialogContent></Dialog>;
}
