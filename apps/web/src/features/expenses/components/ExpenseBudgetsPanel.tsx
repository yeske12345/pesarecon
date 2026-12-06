import * as React from "react";
import { PieChart, Settings2, Trash2 } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <label htmlFor="budget-month" className="text-xs font-medium text-foreground">Budget month</label>
            <Input id="budget-month" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="w-44" />
          </div>
          <div className="flex flex-wrap gap-2">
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
        </CardContent>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {query.isPending ? (
        <LoadingState label="Loading budgets..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (
        <>
          {budget && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Budget</p><p className="mt-1 font-financial text-lg font-semibold">{money(budget.totals.budgetMinor, budget.currency)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Actual spend</p><p className="mt-1 font-financial text-lg font-semibold">{money(budget.totals.actualMinor, budget.currency)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Remaining</p><p className={`mt-1 font-financial text-lg font-semibold ${BigInt(budget.totals.remainingMinor) < 0n ? "text-destructive" : ""}`}>{money(budget.totals.remainingMinor, budget.currency)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Variance</p><p className={`mt-1 font-financial text-lg font-semibold ${BigInt(budget.totals.varianceMinor) > 0n ? "text-destructive" : ""}`}>{money(budget.totals.varianceMinor, budget.currency)}</p></CardContent></Card>
            </div>
          )}

          {lines.length === 0 ? (
            <EmptyState
              icon={<PieChart className="h-5 w-5" />}
              title="No budgets for this month"
              description="Set a monthly budget per category to compare planned spend against recorded and paid expenses."
            />
          ) : (
            <Card>
              <CardHeader><CardTitle className="text-base">Category budgets · {budget?.period}</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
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
                          {!line.categoryIsActive && <Badge variant="neutral" className="ml-2">Inactive</Badge>}
                        </TableCell>
                        <TableCell className="text-right font-financial text-xs">{money(line.amountMinor, line.currency)}</TableCell>
                        <TableCell className="text-right font-financial text-xs">{money(line.actualMinor, line.currency)}</TableCell>
                        <TableCell className={`text-right font-financial text-xs font-semibold ${BigInt(line.remainingMinor) < 0n ? "text-destructive" : ""}`}>{money(line.remainingMinor, line.currency)}</TableCell>
                        <TableCell className={`text-right font-financial text-xs ${BigInt(line.varianceMinor) > 0n ? "text-destructive" : "text-muted-foreground"}`}>{money(line.varianceMinor, line.currency)}</TableCell>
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
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
