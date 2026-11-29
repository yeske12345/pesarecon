import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PaymentAccountSummary } from "@ujumu/shared";

interface AddPaymentAccountDialogProps {
  onCreate: (input: { accountType: PaymentAccountSummary["type"]; accountIdentifier: string; displayName: string }) => Promise<void>;
}

export function AddPaymentAccountDialog({ onCreate }: AddPaymentAccountDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [accountType, setAccountType] = React.useState<PaymentAccountSummary["type"]>("PAYBILL");
  const [accountIdentifier, setAccountIdentifier] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accountIdentifier.trim() || !displayName.trim()) { setError("Enter an account identifier and label."); return; }
    setSaving(true); setError(null);
    try {
      await onCreate({ accountType, accountIdentifier: accountIdentifier.trim(), displayName: displayName.trim() });
      setAccountIdentifier(""); setDisplayName(""); setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add this payment account.");
    } finally { setSaving(false); }
  };
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="h-4 w-4" />Add Payment Account</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>Add Payment Account</DialogTitle><DialogDescription>Register another M-Pesa channel for this client business.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5"><Label htmlFor="new-pa-type">Account Type</Label><Select value={accountType} onValueChange={(value) => setAccountType(value as PaymentAccountSummary["type"])}><SelectTrigger id="new-pa-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PAYBILL">M-Pesa Paybill</SelectItem><SelectItem value="TILL">M-Pesa Till</SelectItem><SelectItem value="POCHI">M-Pesa Pochi</SelectItem><SelectItem value="OTHER">Other</SelectItem></SelectContent></Select></div>
        <div className="space-y-1.5"><Label htmlFor="new-pa-identifier">Shortcode / Identifier</Label><Input id="new-pa-identifier" value={accountIdentifier} onChange={(event) => setAccountIdentifier(event.target.value)} required maxLength={100} /></div>
        <div className="space-y-1.5"><Label htmlFor="new-pa-label">Account Label</Label><Input id="new-pa-label" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={255} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Account"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
