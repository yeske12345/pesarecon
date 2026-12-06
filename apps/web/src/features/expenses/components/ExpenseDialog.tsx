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
import type { ExpenseCategory, ExpenseInput, ExpenseRecord } from "../hooks/use-expenses";
import { toDecimalInput, todayIso } from "../format";

const amountField = z
  .string()
  .trim()
  .min(1, "Enter an amount.")
  .superRefine((value, context) => {
    try {
      const minor = parseMinorUnits(value);
      if (minor <= 0n) {
        context.addIssue({ code: "custom", message: "Enter an amount greater than zero." });
      } else if (minor > 9_223_372_036_854_775_807n) {
        context.addIssue({ code: "custom", message: "The amount is too large." });
      }
    } catch {
      context.addIssue({ code: "custom", message: "Enter a valid amount with up to two decimals." });
    }
  });

const formSchema = z
  .object({
    description: z.string().trim().min(1, "Enter a description.").max(1_000),
    categoryId: z.string().min(1, "Choose a category."),
    supplier: z.string().trim().max(255),
    amount: amountField,
    expenseDate: z.string().min(1, "Choose the expense date."),
    dueDate: z.string(),
    status: z.enum(["PLANNED", "RECORDED"]),
  })
  .refine((value) => !value.dueDate || value.dueDate >= value.expenseDate, {
    path: ["dueDate"],
    message: "The due date cannot be before the expense date.",
  });

type FormValues = z.infer<typeof formSchema>;

interface Props {
  categories: ExpenseCategory[];
  expense?: ExpenseRecord;
  onSave: (input: ExpenseInput) => Promise<void>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ExpenseDialog({ categories, expense, onSave, open: controlledOpen, onOpenChange }: Props) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const activeCategories = React.useMemo(
    () => categories.filter((category) => category.isActive),
    [categories]
  );
  const defaults = React.useCallback(
    (): FormValues => ({
      description: expense?.description ?? "",
      categoryId: expense?.categoryId ?? activeCategories[0]?.id ?? "",
      supplier: expense?.supplier ?? "",
      amount: toDecimalInput(expense?.amountMinor),
      expenseDate: expense?.expenseDate ?? todayIso(),
      dueDate: expense?.dueDate ?? "",
      status: "RECORDED",
    }),
    [expense, activeCategories]
  );
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: defaults() });

  React.useEffect(() => {
    if (open) reset(defaults());
  }, [defaults, open, reset]);

  const categoryId = watch("categoryId");

  const submit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await onSave({
        categoryId: values.categoryId,
        supplier: values.supplier.trim() || null,
        description: values.description.trim(),
        expenseDate: values.expenseDate,
        dueDate: values.dueDate || null,
        amountMinor: parseMinorUnits(values.amount).toString(),
        ...(expense ? {} : { status: values.status }),
      });
      setOpen(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to save this expense.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && (
        <DialogTrigger asChild>
          {expense ? (
            <Button size="sm" variant="ghost">
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
          ) : (
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Record Expense
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{expense ? "Edit Expense" : "Record Expense"}</DialogTitle>
          <DialogDescription>
            Amounts are in Kenyan shillings. Planned expenses are expected bills and do not count as actual spend.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="expense-description">Description</Label>
            <Input id="expense-description" aria-invalid={Boolean(errors.description)} {...register("description")} />
            {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-category">Category</Label>
              <Select value={categoryId} onValueChange={(value) => setValue("categoryId", value, { shouldValidate: true })}>
                <SelectTrigger id="expense-category" aria-invalid={Boolean(errors.categoryId)}>
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {activeCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.categoryId && <p className="text-xs text-destructive">{errors.categoryId.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-supplier">Supplier (Optional)</Label>
              <Input id="expense-supplier" {...register("supplier")} />
              {errors.supplier && <p className="text-xs text-destructive">{errors.supplier.message}</p>}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">Amount (KES)</Label>
              <Input id="expense-amount" inputMode="decimal" placeholder="0.00" aria-invalid={Boolean(errors.amount)} {...register("amount")} />
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-date">Expense Date</Label>
              <Input id="expense-date" type="date" aria-invalid={Boolean(errors.expenseDate)} {...register("expenseDate")} />
              {errors.expenseDate && <p className="text-xs text-destructive">{errors.expenseDate.message}</p>}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-due-date">Due Date (Optional)</Label>
              <Input id="expense-due-date" type="date" {...register("dueDate")} />
              {errors.dueDate && <p className="text-xs text-destructive">{errors.dueDate.message}</p>}
            </div>
            {!expense && (
              <div className="space-y-1.5">
                <Label htmlFor="expense-status">Initial Status</Label>
                <Select value={watch("status")} onValueChange={(value) => setValue("status", value as FormValues["status"])}>
                  <SelectTrigger id="expense-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="RECORDED">Recorded (incurred)</SelectItem>
                    <SelectItem value="PLANNED">Planned (expected bill)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : expense ? "Save Changes" : "Record Expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
