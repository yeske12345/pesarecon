import * as React from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CustomerInput, CustomerSummary } from "../hooks/use-customers";

const formSchema = z.object({
  name: z.string().trim().min(1, "Enter a customer name.").max(255),
  phone: z.string().trim().max(50),
  email: z.string().trim().email("Enter a valid email address.").or(z.literal("")),
  externalReference: z.string().trim().max(100),
});
type FormValues = z.infer<typeof formSchema>;

interface Props { customer?: CustomerSummary; onSave: (input: CustomerInput) => Promise<void>; open?: boolean; onOpenChange?: (open: boolean) => void; }
export function CustomerDialog({ customer, onSave, open: controlledOpen, onOpenChange }: Props) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: customer?.name ?? "", phone: customer?.phone ?? "", email: customer?.email ?? "", externalReference: customer?.externalReference ?? "" },
  });
  React.useEffect(() => {
    if (open) reset({ name: customer?.name ?? "", phone: customer?.phone ?? "", email: customer?.email ?? "", externalReference: customer?.externalReference ?? "" });
  }, [customer, open, reset]);
  const submit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await onSave({ name: values.name.trim(), phone: values.phone.trim() || null, email: values.email.trim().toLowerCase() || null, externalReference: values.externalReference.trim() || null });
      setOpen(false);
    } catch (error) { setSubmitError(error instanceof Error ? error.message : "Unable to save this customer."); }
  };
  return <Dialog open={open} onOpenChange={setOpen}>
    {controlledOpen === undefined && <DialogTrigger asChild>{customer ? <Button size="sm" variant="outline"><Pencil className="h-3.5 w-3.5" />Edit</Button> : <Button size="sm"><Plus className="h-4 w-4" />Add Customer</Button>}</DialogTrigger>}
    <DialogContent className="ujumu-dialog">
      <DialogHeader><DialogTitle>{customer ? "Edit Customer" : "Add Customer"}</DialogTitle><DialogDescription>Customer details are stored only within the selected client business.</DialogDescription></DialogHeader>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        <div className="space-y-1.5"><Label htmlFor="customer-name">Customer Name</Label><Input id="customer-name" aria-invalid={Boolean(errors.name)} {...register("name")} />{errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="customer-phone">Phone Number</Label><Input id="customer-phone" placeholder="0712 345 678" {...register("phone")} />{errors.phone && <p className="text-xs text-destructive">{errors.phone.message}</p>}</div>
          <div className="space-y-1.5"><Label htmlFor="customer-email">Email (Optional)</Label><Input id="customer-email" type="email" {...register("email")} />{errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}</div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="customer-reference">Customer Reference (Optional)</Label><Input id="customer-reference" placeholder="Customer code / external ID" {...register("externalReference")} /></div>
        {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : customer ? "Save Changes" : "Create Customer"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
