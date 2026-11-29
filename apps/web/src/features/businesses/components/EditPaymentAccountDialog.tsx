import * as React from "react";
import { Pencil } from "lucide-react";
import type { PaymentAccountSummary } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type AccountType = PaymentAccountSummary["type"];
interface Props {
  account: PaymentAccountSummary;
  onSave: (changes: { accountType: AccountType; displayName: string }) => Promise<void>;
}

const accountTypeLabels: Record<AccountType, string> = {
  PAYBILL: "M-Pesa Paybill",
  TILL: "M-Pesa Till",
  POCHI: "M-Pesa Pochi",
  OTHER: "Other",
};

export function EditPaymentAccountDialog({ account, onSave }: Props) {
  const [open, setOpen] = React.useState(false);
  const [accountType, setAccountType] = React.useState<AccountType>(account.type);
  const [displayName, setDisplayName] = React.useState(account.label);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setAccountType(account.type);
      setDisplayName(account.label);
      setError(null);
    }
  }, [open, account.type, account.label]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!displayName.trim()) {
      setError("Enter a label for this payment account.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ accountType, displayName: displayName.trim() });
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update this payment account.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline"><Pencil className="h-3.5 w-3.5" />Edit</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit payment account</DialogTitle>
          <DialogDescription>Correct the account type or label. The identifier and account link stay unchanged, so existing imported records remain attached. Make sure the selected type matches the actual M-Pesa channel.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="payment-account-type">Account type</Label>
            <Select value={accountType} onValueChange={(value) => setAccountType(value as AccountType)}>
              <SelectTrigger id="payment-account-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PAYBILL">{accountTypeLabels.PAYBILL}</SelectItem>
                <SelectItem value="TILL">{accountTypeLabels.TILL}</SelectItem>
                <SelectItem value="POCHI">{accountTypeLabels.POCHI}</SelectItem>
                <SelectItem value="OTHER">{accountTypeLabels.OTHER}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Shortcode / Identifier</Label>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 font-financial text-sm">{account.identifier}</p>
            <p className="text-xs text-muted-foreground">This cannot be changed because historical records refer to this account.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payment-account-label">Account label</Label>
            <Input id="payment-account-label" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={255} required />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || !displayName.trim()}>{saving ? "Saving..." : "Save changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
