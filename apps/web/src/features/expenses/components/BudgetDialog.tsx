import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Plus } from "lucide-react";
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
import type { BudgetLine, ExpenseCategory } from "../hooks/use-expenses";
import { toDecimalInput } from "../format";

const schema = z.object({
  categoryId: z.string().min(1, "Choose a category."),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a valid month."),
  amount: z.string().trim().min(1, "Enter a budget amount.").superRefine((value, context) => {
    try {
      if (parseMinorUnits(value) <= 0n) {
        context.addIssue({ code: "custom", message: "Enter an amount greater than zero." });
      }
    } catch {
      context.addIssue({ code: "custom", message: "Enter a valid amount with up to two decimals." });
    }
  }),
});
type FormValues = z.infer<typeof schema>;

interface Props {
  categories: ExpenseCategory[];
  period: string;
  budget?: BudgetLine;
  onSave: (input: { categoryId: string; period: string; amountMinor: string }) => Promise<void>;
}

export function BudgetDialog({ categories, period, budget, onSave }: Props) {
  const [open, setOpen] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const active = categories.filter((category) => category.isActive);
  const defaults = React.useCallback(
    (): FormValues => ({
      categoryId: budget?.categoryId ?? active[0]?.id ?? "",
      period: budget?.period ?? period,
      amount: toDecimalInput(budget?.amountMinor),
    }),
    [budget, period, active]
  );
  const { register, handleSubmit, reset, setValue, watch, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(),
  });

  React.useEffect(() => {
    if (open) reset(defaults());
  }, [defaults, open, reset]);

  const categoryId = watch("categoryId");
  const submit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await onSave({
        categoryId: values.categoryId,
        period: values.period,
        amountMinor: parseMinorUnits(values.amount).toString(),
      });
      setOpen(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to save the budget.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {budget ? (
          <Button size="sm" variant="ghost">Edit</Button>
        ) : (
          <Button size="sm"><Plus className="h-4 w-4" />Set Budget</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{budget ? "Edit Budget" : "Set Monthly Budget"}</DialogTitle>
          <DialogDescription>
            Actual spend includes recorded and paid expenses dated within the selected month. Negative remaining means overspent.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="budget-category">Category</Label>
            <Select value={categoryId} onValueChange={(value) => setValue("categoryId", value, { shouldValidate: true })} disabled={Boolean(budget)}>
              <SelectTrigger id="budget-category" aria-invalid={Boolean(errors.categoryId)}>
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="budget-period">Month</Label>
              <Input id="budget-period" type="month" disabled={Boolean(budget)} aria-invalid={Boolean(errors.period)} {...register("period")} />
              {errors.period && <p className="text-xs text-destructive">{errors.period.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="budget-amount">Budget (KES)</Label>
              <Input id="budget-amount" inputMode="decimal" placeholder="0.00" aria-invalid={Boolean(errors.amount)} {...register("amount")} />
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>
          </div>
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : "Save Budget"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
