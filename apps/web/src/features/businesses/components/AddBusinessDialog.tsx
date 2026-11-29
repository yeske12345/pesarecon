import { zodResolver } from "@hookform/resolvers/zod";
import { createClientBusinessSchema, type CreateClientBusinessInput } from "@ujumu/shared";
import * as React from "react";
import { useForm } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface AddBusinessDialogProps {
  onCreate: (values: CreateClientBusinessInput) => Promise<void>;
}

export function AddBusinessDialog({ onCreate }: AddBusinessDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [addPaymentAccount, setAddPaymentAccount] = React.useState(true);
  const { register, handleSubmit, setValue, watch, reset, formState: { errors, isSubmitting } } = useForm<CreateClientBusinessInput>({
    resolver: zodResolver(createClientBusinessSchema),
    defaultValues: { name: "", registrationNumber: "", primaryAccountType: "PAYBILL", primaryAccountLabel: "", primaryAccountIdentifier: "" },
  });
  const accountType = watch("primaryAccountType");
  const submit = async (values: CreateClientBusinessInput) => {
    setSubmitError(null);
    if (addPaymentAccount && (!values.primaryAccountType || !values.primaryAccountLabel?.trim() || !values.primaryAccountIdentifier?.trim())) {
      setSubmitError("Complete the payment account details, or uncheck “Add an M-Pesa account now” to add it later.");
      return;
    }
    try {
      await onCreate(addPaymentAccount ? values : { name: values.name, registrationNumber: values.registrationNumber });
      reset();
      setAddPaymentAccount(true);
      setOpen(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to create this business.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4" />Add Client Business</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Client Business</DialogTitle>
          <DialogDescription>Create a client business now. You can register its M-Pesa payment account now or add it later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <div className="space-y-1.5"><Label htmlFor="biz-name">Business Name</Label><Input id="biz-name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "biz-name-error" : undefined} placeholder="e.g. Rift Valley Agrovet Ltd" {...register("name")} />{errors.name && <p id="biz-name-error" className="text-xs text-destructive">{errors.name.message}</p>}</div>
          <div className="space-y-1.5"><Label htmlFor="biz-reg">Registration / Reference Code (Optional)</Label><Input id="biz-reg" aria-invalid={Boolean(errors.registrationNumber)} placeholder="e.g. PVT-2026-009" {...register("registrationNumber")} />{errors.registrationNumber && <p className="text-xs text-destructive">{errors.registrationNumber.message}</p>}</div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={addPaymentAccount} onChange={(event) => { const addNow = event.target.checked; setAddPaymentAccount(addNow); if (!addNow) { setValue("primaryAccountType", undefined); setValue("primaryAccountLabel", ""); setValue("primaryAccountIdentifier", ""); } else { setValue("primaryAccountType", "PAYBILL"); } }} className="h-4 w-4 rounded border-input accent-primary" />Add an M-Pesa account now</label>
          {addPaymentAccount && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="pa-type">Primary Payment Account Type</Label><Select value={accountType} onValueChange={(value) => setValue("primaryAccountType", value as NonNullable<CreateClientBusinessInput["primaryAccountType"]>, { shouldValidate: true })}><SelectTrigger id="pa-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PAYBILL">M-Pesa Paybill</SelectItem><SelectItem value="TILL">M-Pesa Till</SelectItem><SelectItem value="POCHI">M-Pesa Pochi</SelectItem><SelectItem value="OTHER">Other</SelectItem></SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="pa-identifier">Shortcode / Identifier</Label><Input id="pa-identifier" aria-invalid={Boolean(errors.primaryAccountIdentifier)} placeholder="e.g. 522533 / ACC-01" {...register("primaryAccountIdentifier")} />{errors.primaryAccountIdentifier && <p className="text-xs text-destructive">{errors.primaryAccountIdentifier.message}</p>}</div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="pa-label">Payment Account Label</Label><Input id="pa-label" aria-invalid={Boolean(errors.primaryAccountLabel)} placeholder="e.g. Main Operations Paybill" {...register("primaryAccountLabel")} />{errors.primaryAccountLabel && <p className="text-xs text-destructive">{errors.primaryAccountLabel.message}</p>}</div>
          </>}
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
          <DialogFooter className="pt-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : "Create Business"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
