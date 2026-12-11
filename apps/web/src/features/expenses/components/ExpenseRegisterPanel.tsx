import * as React from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Paperclip, Search, Wallet } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { UjumuEmpty, UjumuPanel, UjumuPill, UjumuToolbar } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExpenseCategory, ExpenseRecord, ExpenseStatus } from "../hooks/use-expenses";
import {
  useChangeExpenseStatus,
  useCreateExpense,
  useExpenses,
  useUpdateExpense,
} from "../hooks/use-expenses";
import { ExpenseDialog } from "./ExpenseDialog";
import { ExpenseReceiptsDialog } from "./ExpenseReceiptsDialog";

interface Props {
  businessId: string;
  canManage: boolean;
  categories: ExpenseCategory[];
  categoriesLoading: boolean;
}

const PAGE_SIZE = 25;

function statusTone(status: ExpenseStatus): "success" | "review" | "neutral" | "info" {
  switch (status) {
    case "PAID":
      return "success";
    case "RECORDED":
      return "info";
    case "PLANNED":
      return "review";
    case "VOID":
      return "neutral";
  }
}

export function ExpenseRegisterPanel({ businessId, canManage, categories, categoriesLoading }: Props) {
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<ExpenseStatus | "">("");
  const [categoryId, setCategoryId] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [receiptsFor, setReceiptsFor] = React.useState<ExpenseRecord | null>(null);

  const query = useExpenses(businessId, {
    search,
    status,
    ...(categoryId ? { categoryId } : {}),
    page,
    pageSize: PAGE_SIZE,
  });
  const createExpense = useCreateExpense(businessId);
  const updateExpense = useUpdateExpense(businessId);
  const changeStatus = useChangeExpenseStatus(businessId);

  const expenses = query.data?.expenses ?? [];
  const total = query.data?.pagination.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  React.useEffect(() => {
    setPage(1);
  }, [search, status, categoryId]);

  const setStatusSafely = async (expense: ExpenseRecord, next: ExpenseStatus) => {
    setActionError(null);
    try {
      await changeStatus.mutateAsync({ expenseId: expense.id, status: next, expectedStatus: expense.status });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Unable to update the expense.");
    }
  };

  const voidExpense = async (expense: ExpenseRecord) => {
    if (!window.confirm(`Void "${expense.description}"? Void expenses are retained for audit but excluded from spend and cash flow.`)) return;
    await setStatusSafely(expense, "VOID");
  };

  if (categoriesLoading) return <LoadingState label="Loading expense categories..." />;

  return (
    <div className="space-y-4">
      <UjumuToolbar className="lg:items-end">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Search expenses" placeholder="Search description or supplier..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
        </div>
        <Select value={status || "ALL"} onValueChange={(value) => setStatus(value === "ALL" ? "" : (value as ExpenseStatus))}>
          <SelectTrigger aria-label="Filter by status" className="sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            <SelectItem value="PLANNED">Planned</SelectItem>
            <SelectItem value="RECORDED">Recorded</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
            <SelectItem value="VOID">Void</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryId || "ALL"} onValueChange={(value) => setCategoryId(value === "ALL" ? "" : value)}>
          <SelectTrigger aria-label="Filter by category" className="sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All categories</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canManage && (
          <div className="lg:ml-auto">
            <ExpenseDialog
              categories={categories}
              onSave={(input) => createExpense.mutateAsync(input).then(() => undefined)}
            />
          </div>
        )}
      </UjumuToolbar>

      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}

      {query.isPending ? (
        <LoadingState label="Loading expenses..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : expenses.length === 0 ? (
        <UjumuEmpty
          icon={<Wallet className="h-5 w-5" />}
          title={search || status || categoryId ? "No matching expenses" : "No expenses recorded"}
          description={search || status || categoryId ? "Try a different search, status or category." : "Record a bill or planned expense to start tracking spend and cash flow."}
        />
      ) : (
        <UjumuPanel flush>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
            <div>
              <p className="uj-eyebrow">Expense register</p>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">Recorded, planned and paid spend</h2>
            </div>
            <UjumuPill tone="neutral">{total} expense{total === 1 ? "" : "s"}</UjumuPill>
          </div>
          <div className="uj-table-wrap">
            <Table scrollable={false} className="uj-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Expense</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((expense) => (
                  <TableRow key={expense.id} className={expense.status === "VOID" ? "opacity-60" : undefined}>
                    <TableCell className="uj-nowrap font-financial text-xs">{expense.expenseDate}</TableCell>
                    <TableCell className="max-w-[280px]">
                      <p className="truncate font-medium text-foreground">{expense.description}</p>
                      <p className="text-xs text-muted-foreground">{expense.supplier ?? "No supplier"}{expense.recurringTemplateId ? " · recurring draft" : ""}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{expense.categoryName}</TableCell>
                    <TableCell className="uj-amount text-xs font-semibold">
                      {formatMoneyMinorUnits(expense.amountMinor, expense.currency as "KES")}
                    </TableCell>
                    <TableCell className="uj-nowrap text-xs text-muted-foreground">{expense.dueDate ?? "-"}</TableCell>
                    <TableCell><UjumuPill tone={statusTone(expense.status)}>{expense.status}</UjumuPill></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setReceiptsFor(expense)}>
                          <Paperclip className="h-3.5 w-3.5" />
                          Receipts{expense.attachments.length ? ` (${expense.attachments.length})` : ""}
                        </Button>
                        {canManage && expense.status !== "VOID" && (
                          <>
                            <ExpenseDialog
                              categories={categories}
                              expense={expense}
                              onSave={(input) =>
                                updateExpense.mutateAsync({
                                  expenseId: expense.id,
                                  changes: {
                                    categoryId: input.categoryId,
                                    supplier: input.supplier,
                                    description: input.description,
                                    expenseDate: input.expenseDate,
                                    dueDate: input.dueDate,
                                    amountMinor: input.amountMinor,
                                  },
                                }).then(() => undefined)
                              }
                            />
                            {expense.status === "PLANNED" && (
                              <Button size="sm" variant="outline" onClick={() => void setStatusSafely(expense, "RECORDED")} disabled={changeStatus.isPending}>
                                Mark recorded
                              </Button>
                            )}
                            {expense.status === "RECORDED" && (
                              <Button size="sm" variant="outline" onClick={() => void setStatusSafely(expense, "PAID")} disabled={changeStatus.isPending}>
                                Mark paid
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void voidExpense(expense)} disabled={changeStatus.isPending}>
                              Void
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
        </UjumuPanel>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p>
            <AlertCircle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
            {total} expense{total === 1 ? "" : "s"} · page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={page >= totalPages}>
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      <ExpenseReceiptsDialog
        businessId={businessId}
        expense={receiptsFor}
        canManage={canManage}
        onClose={() => setReceiptsFor(null)}
      />
    </div>
  );
}
