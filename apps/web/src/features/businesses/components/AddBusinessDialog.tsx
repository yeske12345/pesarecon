import { zodResolver } from "@hookform/resolvers/zod";
import {
  createClientBusinessSchema,
  type ClientBusinessSummary,
  type CreateClientBusinessInput,
  type PaymentAccountSummary,
} from "@pesarecon/shared";
import * as React from "react";
import { useForm } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface AddBusinessDialogProps {
  onAddDemoBusiness: (
    business: ClientBusinessSummary,
    account: PaymentAccountSummary
  ) => void;
}

export function AddBusinessDialog({ onAddDemoBusiness }: AddBusinessDialogProps) {
  const [open, setOpen] = React.useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateClientBusinessInput>({
    resolver: zodResolver(createClientBusinessSchema),
    defaultValues: {
      name: "",
      registrationNumber: "",
      primaryAccountType: "PAYBILL",
      primaryAccountLabel: "",
      primaryAccountIdentifier: "",
    },
  });

  const accountType = watch("primaryAccountType");

  const onSubmit = (values: CreateClientBusinessInput) => {
    const id = `biz-demo-${Date.now()}`;
    const newBusiness: ClientBusinessSummary = {
      id,
      name: values.name,
      registrationNumber: values.registrationNumber || undefined,
      currency: "KES",
      paymentAccountsCount: 1,
      unreconciledCount: 0,
      openExceptionsCount: 0,
      isActive: true,
    };
    const newAccount: PaymentAccountSummary = {
      id: `pa-demo-${Date.now()}`,
      businessId: id,
      label: values.primaryAccountLabel,
      type: values.primaryAccountType,
      identifier: values.primaryAccountIdentifier,
      isActive: true,
    };

    onAddDemoBusiness(newBusiness, newAccount);
    reset();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-4 w-4" />
          Add Client Business
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Client Business (Demo Preview)</DialogTitle>
          <DialogDescription>
            Creates a temporary client business in local browser state for UI preview.
            Persistent business creation will be wired to the API in Milestone M3.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="biz-name">Business Name</Label>
            <Input
              id="biz-name"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "biz-name-error" : undefined}
              placeholder="e.g. Rift Valley Agrovet Ltd"
              {...register("name")}
            />
            {errors.name ? (
              <p id="biz-name-error" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="biz-reg">Registration / Reference Code (Optional)</Label>
            <Input
              id="biz-reg"
              aria-invalid={Boolean(errors.registrationNumber)}
              aria-describedby={
                errors.registrationNumber ? "biz-reg-error" : undefined
              }
              placeholder="e.g. PVT-2026-009"
              {...register("registrationNumber")}
            />
            {errors.registrationNumber ? (
              <p id="biz-reg-error" className="text-xs text-destructive">
                {errors.registrationNumber.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pa-type">Primary Payment Account Type</Label>
              <Select
                value={accountType}
                onValueChange={(value) =>
                  setValue(
                    "primaryAccountType",
                    value as CreateClientBusinessInput["primaryAccountType"],
                    { shouldValidate: true }
                  )
                }
              >
                <SelectTrigger id="pa-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PAYBILL">M-Pesa Paybill</SelectItem>
                  <SelectItem value="TILL">M-Pesa Till</SelectItem>
                  <SelectItem value="POCHI">M-Pesa Pochi</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pa-identifier">Shortcode / Identifier</Label>
              <Input
                id="pa-identifier"
                aria-invalid={Boolean(errors.primaryAccountIdentifier)}
                aria-describedby={
                  errors.primaryAccountIdentifier ? "pa-identifier-error" : undefined
                }
                placeholder="e.g. 522533 / ACC-01"
                {...register("primaryAccountIdentifier")}
              />
              {errors.primaryAccountIdentifier ? (
                <p id="pa-identifier-error" className="text-xs text-destructive">
                  {errors.primaryAccountIdentifier.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pa-label">Payment Account Label</Label>
            <Input
              id="pa-label"
              aria-invalid={Boolean(errors.primaryAccountLabel)}
              aria-describedby={
                errors.primaryAccountLabel ? "pa-label-error" : undefined
              }
              placeholder="e.g. Main Operations Paybill"
              {...register("primaryAccountLabel")}
            />
            {errors.primaryAccountLabel ? (
              <p id="pa-label-error" className="text-xs text-destructive">
                {errors.primaryAccountLabel.message}
              </p>
            ) : null}
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Create Demo Business
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
