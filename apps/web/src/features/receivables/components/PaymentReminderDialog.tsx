import * as React from "react";
import { Check, Copy, MessageCircle, X } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInvoiceReminder } from "../hooks/use-receivables";

export function PaymentReminderDialog({ businessId, invoiceId, open, onOpenChange }: {
  businessId: string;
  invoiceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useInvoiceReminder(businessId, invoiceId, open && Boolean(invoiceId));
  const [copied, setCopied] = React.useState(false);
  const [copyError, setCopyError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setCopied(false);
    setCopyError(null);
  }, [invoiceId, open]);

  if (!open) return null;
  const reminder = query.data;

  const copy = async () => {
    if (!reminder?.message) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(reminder.message);
      setCopied(true);
    } catch {
      setCopyError("The message could not be copied. Select the text and copy it manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ujumu-dialog max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Payment reminder{reminder ? ` for ${reminder.invoiceNumber}` : ""}</DialogTitle>
          <DialogDescription>
            Prepared from the invoice balance stored in Ujumu. Nothing is sent automatically: copy the message or open WhatsApp yourself.
          </DialogDescription>
        </DialogHeader>
        {query.isPending ? <p className="text-sm text-muted-foreground" role="status">Preparing the reminder...</p>
          : query.isError ? <p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "The reminder could not be prepared."}</p>
            : reminder ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Customer</p><p className="font-medium">{reminder.customerName ?? "Not linked"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Outstanding</p><p className="font-financial font-semibold">{formatMoneyMinorUnits(reminder.outstandingMinor, reminder.currency as "KES")}</p></div>
                  <div><p className="text-xs text-muted-foreground">Due date</p><p className="font-financial">{reminder.dueDate ?? "Not set"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Position</p><p>{reminder.isOverdue ? "Overdue" : reminder.dueDate ? "Not yet overdue" : "No due date recorded"}</p></div>
                </div>
                {!reminder.eligible ? (
                  <p role="status" className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">{reminder.ineligibleReason ?? "This invoice cannot be reminded."}</p>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">Message preview</p>
                      <pre aria-label="Reminder message" className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 font-sans text-sm">{reminder.message}</pre>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => void copy()} disabled={!reminder.message}>
                        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy message"}
                      </Button>
                      {reminder.whatsappUrl ? (
                        <Button asChild size="sm">
                          <a href={reminder.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" />Open WhatsApp</a>
                        </Button>
                      ) : (
                        <Button type="button" size="sm" disabled title={reminder.whatsappDisabledReason ?? undefined}><MessageCircle className="h-4 w-4" />WhatsApp unavailable</Button>
                      )}
                      <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}><X className="h-4 w-4" />Close</Button>
                    </div>
                    {!reminder.whatsappUrl && reminder.whatsappDisabledReason ? <p className="text-xs text-muted-foreground">{reminder.whatsappDisabledReason}</p> : null}
                    {reminder.whatsappPhone ? <p className="text-xs text-muted-foreground">WhatsApp number: {reminder.whatsappPhone.slice(0, 4)}...{reminder.whatsappPhone.slice(-3)}</p> : null}
                  </>
                )}
                {copyError ? <p role="alert" className="text-sm text-destructive">{copyError}</p> : null}
              </div>
            ) : null}
      </DialogContent>
    </Dialog>
  );
}
