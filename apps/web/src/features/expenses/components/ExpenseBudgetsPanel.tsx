import * as React from "react";
import { PieChart, Settings2, Trash2 } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { UjumuEmpty, UjumuMetric, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuToolbar } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExpenseCategory } from "../hooks/use-expenses";
import { useBudgetPeriod, useDeleteBudget, useUpsertBudget } from "../hooks/use-expenses";
import { BudgetDialog } from "./BudgetDialog";
import { currentMonth } from "../format";

interface Props {
  businessId: string;
  canManage: boolean;
  categories: ExpenseCategory[];
  onManageCategories: () => void;
}

function money(value: string, currency: string) {
  return formatMoneyMinorUnits(value, currency as "KES");
}

export function ExpenseBudgetsPanel({ businessId, canManage, categories, onManageCategories }: Props) {
  const [period, setPeriod] = React.useState(currentMonth());
  const query = useBudgetPeriod(businessId, period);
  const upsert = useUpsertBudget(businessId);
  const remove = useDeleteBudget(businessId);
  const [error, setError] = React.useState<string | null>(null);

  const budget = query.data?.budget;
  const lines = budget?.budgets ?? [];

  const deleteBudget = async (budgetId: string) => {
    if (!window.confirm("Remove this budget for the selected month?")) return;
    setError(null);
    try {
      await remove.mutateAsync(budgetId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove the budget.");
    }
  };

  return (
    <div className="space-y-4">
      <UjumuToolbar className="sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="budget-month" className="text-[11px] font-medium text-muted-foreground">Budget month</label>
          <Input id="budget-month" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="w-44" />
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" onClick={onManageCategories}>
            <Settings2 className="h-4 w-4" />
            Manage Categories
          </Button>
          {canManage && (
            <BudgetDialog
              categories={categories}
              period={period}
              onSave={(input) => upsert.mutateAsync(input).then(() => undefined)}
            />
          )}
        </div>
      </UjumuToolbar>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {query.isPending ? (
        <LoadingState label="Loading budgets..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (
        <>
          {budget && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <UjumuMetric label="Budget" value={money(budget.totals.budgetMinor, budget.currency)} tone="info" />
              <UjumuMetric label="Actual spend" value={money(budget.totals.actualMinor, budget.currency)} tone="success" />
              <UjumuMetric label="Remaining" value={<span className={BigInt(budget.totals.remainingMinor) < 0n ? "text-destructive" : undefined}>{money(budget.totals.remainingMinor, budget.currency)}</span>} tone="neutral" />
              <UjumuMetric label="Variance" value={<span className={BigInt(budget.totals.varianceMinor) > 0n ? "text-destructive" : undefined}>{money(budget.totals.varianceMinor, budget.currency)}</span>} tone="review" />
            </div>
          )}

          {lines.length === 0 ? (
            <UjumuEmpty
              icon={<PieChart className="h-5 w-5" />}
              title="No budgets for this month"
              description="Set a monthly budget per category to compare planned spend against recorded and paid expenses."
            />
          ) : (
            <UjumuPanel flush>
              <UjumuPanelHeader icon={<PieChart />} title={`Category budgets · ${budget?.period ?? period}`} />
              <div className="mt-4 border-t border-border/60">
                <div className="uj-table-wrap">
                  <Table scrollable={false} className="uj-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Budget</TableHead>
                        <TableHead className="text-right">Actual</TableHead>
                        <TableHead className="text-right">Remaining</TableHead>
                        <TableHead className="text-right">Variance</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell>
                            <span className="font-medium text-foreground">{line.categoryName}</span>
                            {!line.categoryIsActive && <UjumuPill tone="neutral" className="ml-2">Inactive</UjumuPill>}
                          </TableCell>
                          <TableCell className="uj-amount text-xs">{money(line.amountMinor, line.currency)}</TableCell>
                          <TableCell className="uj-amount text-xs">{money(line.actualMinor, line.currency)}</TableCell>
                          <TableCell className={`uj-amount text-xs font-semibold ${BigInt(line.remainingMinor) < 0n ? "text-destructive" : ""}`}>{money(line.remainingMinor, line.currency)}</TableCell>
                          <TableCell className={`uj-amount text-xs ${BigInt(line.varianceMinor) > 0n ? "text-destructive" : "text-muted-foreground"}`}>{money(line.varianceMinor, line.currency)}</TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              {canManage && (
                                <>
                                  <BudgetDialog
                                    categories={categories}
                                    period={period}
                                    budget={line}
                                    onSave={(input) => upsert.mutateAsync(input).then(() => undefined)}
                                  />
                                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void deleteBudget(line.id)} disabled={remove.isPending}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Remove
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </UjumuPanel>
          )}
        </>
      )}
    </div>
  );
}
