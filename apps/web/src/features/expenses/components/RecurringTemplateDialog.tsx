import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Pencil, Plus } from "lucide-react";
import { parseMinorUnits } from "@ujumu/shared";
import { z } from "zod";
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
import type { ExpenseCategory, RecurringExpenseCadence, RecurringExpenseTemplate, TemplateInput } from "../hooks/use-expenses";
import { toDecimalInput, todayIso } from "../format";

const schema = z.object({
  description: z.string().trim().min(1, "Enter a description.").max(1_000),
  categoryId: z.string().min(1, "Choose a category."),
  supplier: z.string().trim().max(255),
  amount: z.string().trim().min(1, "Enter an amount.").superRefine((value, context) => {
    try {
      if (parseMinorUnits(value) <= 0n) {
        context.addIssue({ code: "custom", message: "Enter an amount greater than zero." });
      }
    } catch {
      context.addIssue({ code: "custom", message: "Enter a valid amount with up to two decimals." });
    }
  }),
  cadence: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"]),
  nextOccurrenceDate: z.string().min(1, "Choose the first occurrence date."),
  endDate: z.string(),
}).refine((value) => !value.endDate || value.endDate >= value.nextOccurrenceDate, {
  path: ["endDate"],
  message: "The end date cannot be before the next occurrence date.",
});
type FormValues = z.infer<typeof schema>;

interface Props {
  categories: ExpenseCategory[];
  template?: RecurringExpenseTemplate;
  onSave: (input: TemplateInput, isActive?: boolean) => Promise<void>;
}

export function RecurringTemplateDialog({ categories, template, onSave }: Props) {
  const [open, setOpen] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const active = categories.filter((category) => category.isActive);
  const defaults = React.useCallback(
    (): FormValues => ({
      description: template?.description ?? "",
      categoryId: template?.categoryId ?? active[0]?.id ?? "",
      supplier: template?.supplier ?? "",
      amount: toDecimalInput(template?.amountMinor),
      cadence: template?.cadence ?? "MONTHLY",
      nextOccurrenceDate: template?.nextOccurrenceDate ?? todayIso(),
      endDate: template?.endDate ?? "",
    }),
    [template, active]
  );
  const { register, handleSubmit, reset, setValue, watch, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(),
  });

  React.useEffect(() => {
    if (open) reset(defaults());
  }, [defaults, open, reset]);

  const categoryId = watch("categoryId");
  const cadence = watch("cadence");

  const submit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await onSave({
        categoryId: values.categoryId,
        supplier: values.supplier.trim() || null,
        description: values.description.trim(),
        amountMinor: parseMinorUnits(values.amount).toString(),
        cadence: values.cadence as RecurringExpenseCadence,
        nextOccurrenceDate: values.nextOccurrenceDate,
        endDate: values.endDate || null,
      }, template?.isActive);
      setOpen(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to save the recurring expense.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {template ? (
          <Button size="sm" variant="ghost"><Pencil className="h-3.5 w-3.5" />Edit</Button>
        ) : (
          <Button size="sm"><Plus className="h-4 w-4" />Add Recurring Expense</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{template ? "Edit Recurring Expense" : "Add Recurring Expense"}</DialogTitle>
          <DialogDescription>
            Recurring expenses create planned drafts only when you choose “Generate next draft”. Nothing is posted automatically.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="template-description">Description</Label>
            <Input id="template-description" aria-invalid={Boolean(errors.description)} {...register("description")} />
            {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="template-category">Category</Label>
              <Select value={categoryId} onValueChange={(value) => setValue("categoryId", value, { shouldValidate: true })}>
                <SelectTrigger id="template-category" aria-invalid={Boolean(errors.categoryId)}>
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {active.map((category) => (
                    <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.categoryId && <p className="text-xs text-destructive">{errors.categoryId.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-supplier">Supplier (Optional)</Label>
              <Input id="template-supplier" {...register("supplier")} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="template-amount">Amount (KES)</Label>
              <Input id="template-amount" inputMode="decimal" placeholder="0.00" aria-invalid={Boolean(errors.amount)} {...register("amount")} />
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-cadence">Cadence</Label>
              <Select value={cadence} onValueChange={(value) => setValue("cadence", value as FormValues["cadence"], { shouldValidate: true })}>
                <SelectTrigger id="template-cadence"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="WEEKLY">Weekly</SelectItem>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                  <SelectItem value="QUARTERLY">Quarterly</SelectItem>
                  <SelectItem value="ANNUAL">Annual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="template-next">Next Occurrence</Label>
              <Input id="template-next" type="date" aria-invalid={Boolean(errors.nextOccurrenceDate)} {...register("nextOccurrenceDate")} />
              {errors.nextOccurrenceDate && <p className="text-xs text-destructive">{errors.nextOccurrenceDate.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-end">End Date (Optional)</Label>
              <Input id="template-end" type="date" {...register("endDate")} />
              {errors.endDate && <p className="text-xs text-destructive">{errors.endDate.message}</p>}
            </div>
          </div>
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : template ? "Save Changes" : "Create Recurring Expense"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
