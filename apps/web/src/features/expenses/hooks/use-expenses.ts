import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import type {
  ExpenseStatus,
  RecurringExpenseCadence,
} from "@ujumu/shared";

export type { ExpenseStatus, RecurringExpenseCadence };

export interface ExpenseAttachment {
  id: string;
  businessId: string;
  expenseId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  supplier: string | null;
  description: string;
  expenseDate: string;
  dueDate: string | null;
  amountMinor: string;
  currency: string;
  status: ExpenseStatus;
  recurringTemplateId: string | null;
  occurrenceDate: string | null;
  createdBy: string;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: ExpenseAttachment[];
}

export interface ExpenseCategory {
  id: string;
  businessId: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  categoryId: string;
  supplier?: string | null;
  description: string;
  expenseDate: string;
  dueDate?: string | null;
  amountMinor: string;
  status?: "PLANNED" | "RECORDED";
}

export interface BudgetLine {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  categoryIsActive: boolean;
  period: string;
  amountMinor: string;
  currency: string;
  actualMinor: string;
  remainingMinor: string;
  varianceMinor: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetPeriod {
  period: string;
  timezone: string;
  currency: string;
  budgets: BudgetLine[];
  totals: {
    budgetMinor: string;
    actualMinor: string;
    remainingMinor: string;
    varianceMinor: string;
  };
}

export interface RecurringExpenseTemplate {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  supplier: string | null;
  description: string;
  amountMinor: string;
  currency: string;
  cadence: RecurringExpenseCadence;
  nextOccurrenceDate: string;
  anchorDay: number;
  endDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateInput {
  categoryId: string;
  supplier?: string | null;
  description: string;
  amountMinor: string;
  cadence: RecurringExpenseCadence;
  nextOccurrenceDate: string;
  endDate?: string | null;
}

export interface CashFlowItem {
  id: string;
  kind: "EXPECTED_COLLECTION" | "EXPECTED_OUTFLOW";
  date: string | null;
  amountMinor: string;
  isOverdue: boolean;
  isUndated: boolean;
  label: string;
  reference: string;
  detail: string;
  status?: ExpenseStatus;
}

export interface CashFlowSection {
  totalMinor: string;
  count: number;
  overdueMinor: string;
  undatedMinor: string;
  items: CashFlowItem[];
}

export interface CashFlow {
  asOf: string;
  timezone: string;
  currency: string;
  expectedInflows: CashFlowSection;
  expectedOutflows: CashFlowSection;
  netExpectedMinor: string;
  disclaimer: string;
}

export interface ExpenseFilters {
  search?: string;
  status?: ExpenseStatus | "";
  categoryId?: string;
  page: number;
  pageSize: number;
}

export function useExpenseCategories(businessId: string, includeInactive = false) {
  return useQuery({
    queryKey: ["expense-categories", businessId, includeInactive],
    queryFn: () =>
      apiRequest<{ categories: ExpenseCategory[] }>(
        `/businesses/${businessId}/expense-categories?includeInactive=${includeInactive}`
      ),
    enabled: Boolean(businessId),
  });
}

export function useCreateExpenseCategory(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiRequest<{ category: ExpenseCategory }>(
        `/businesses/${businessId}/expense-categories`,
        { method: "POST", body: JSON.stringify({ name }) }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["expense-categories", businessId] }),
  });
}

export function useUpdateExpenseCategory(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      changes,
    }: {
      categoryId: string;
      changes: { name?: string; isActive?: boolean };
    }) =>
      apiRequest<{ category: ExpenseCategory }>(
        `/businesses/${businessId}/expense-categories/${categoryId}`,
        { method: "PATCH", body: JSON.stringify(changes) }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["expense-categories", businessId] }),
  });
}

export function useExpenses(businessId: string, filters: ExpenseFilters) {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.status) params.set("status", filters.status);
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  return useQuery({
    queryKey: ["expenses", businessId, filters],
    queryFn: () =>
      apiRequest<{
        expenses: ExpenseRecord[];
        pagination: { total: number; page: number; pageSize: number };
      }>(`/businesses/${businessId}/expenses?${params.toString()}`),
    enabled: Boolean(businessId),
  });
}

export function useCreateExpense(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ExpenseInput) =>
      apiRequest<{ expense: ExpenseRecord }>(`/businesses/${businessId}/expenses`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["budgets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["cash-flow", businessId] });
    },
  });
}

export function useUpdateExpense(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      expenseId,
      changes,
    }: {
      expenseId: string;
      changes: Partial<Omit<ExpenseInput, "status">>;
    }) =>
      apiRequest<{ expense: ExpenseRecord }>(
        `/businesses/${businessId}/expenses/${expenseId}`,
        { method: "PATCH", body: JSON.stringify(changes) }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["budgets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["cash-flow", businessId] });
    },
  });
}

export function useChangeExpenseStatus(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      expenseId,
      status,
      expectedStatus,
    }: {
      expenseId: string;
      status: ExpenseStatus;
      expectedStatus?: ExpenseStatus;
    }) =>
      apiRequest<{ expense: ExpenseRecord }>(
        `/businesses/${businessId}/expenses/${expenseId}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status, ...(expectedStatus ? { expectedStatus } : {}) }),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["budgets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["cash-flow", businessId] });
    },
  });
}

export function useUploadExpenseReceipt(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, file }: { expenseId: string; file: File }) => {
      const body = new FormData();
      body.set("file", file);
      return apiRequest<{ attachment: ExpenseAttachment }>(
        `/businesses/${businessId}/expenses/${expenseId}/attachments`,
        { method: "POST", body }
      );
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["expenses", businessId] }),
  });
}

export function useDeleteExpenseReceipt(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, attachmentId }: { expenseId: string; attachmentId: string }) =>
      apiRequest<{ removed: boolean }>(
        `/businesses/${businessId}/expenses/${expenseId}/attachments/${attachmentId}`,
        { method: "DELETE" }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["expenses", businessId] }),
  });
}

export function useBudgetPeriod(businessId: string, period: string) {
  return useQuery({
    queryKey: ["budgets", businessId, period],
    queryFn: () =>
      apiRequest<{ budget: BudgetPeriod }>(
        `/businesses/${businessId}/budgets?period=${encodeURIComponent(period)}`
      ),
    enabled: Boolean(businessId && period),
  });
}

export function useUpsertBudget(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { categoryId: string; period: string; amountMinor: string }) =>
      apiRequest<{ budget: BudgetLine }>(`/businesses/${businessId}/budgets`, {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["budgets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["expenses", businessId] });
    },
  });
}

export function useDeleteBudget(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (budgetId: string) =>
      apiRequest<{ removed: boolean }>(`/businesses/${businessId}/budgets/${budgetId}`, {
        method: "DELETE",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["budgets", businessId] }),
  });
}

export function useRecurringExpenseTemplates(businessId: string) {
  return useQuery({
    queryKey: ["recurring-expenses", businessId],
    queryFn: () =>
      apiRequest<{ templates: RecurringExpenseTemplate[] }>(
        `/businesses/${businessId}/recurring-expense-templates`
      ),
    enabled: Boolean(businessId),
  });
}

export function useCreateRecurringExpenseTemplate(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TemplateInput) =>
      apiRequest<{ template: RecurringExpenseTemplate }>(
        `/businesses/${businessId}/recurring-expense-templates`,
        { method: "POST", body: JSON.stringify(input) }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["recurring-expenses", businessId] }),
  });
}

export function useUpdateRecurringExpenseTemplate(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      templateId,
      changes,
    }: {
      templateId: string;
      changes: Partial<TemplateInput> & { isActive?: boolean };
    }) =>
      apiRequest<{ template: RecurringExpenseTemplate }>(
        `/businesses/${businessId}/recurring-expense-templates/${templateId}`,
        { method: "PATCH", body: JSON.stringify(changes) }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["recurring-expenses", businessId] }),
  });
}

export function useGenerateRecurringExpenseDraft(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, asOfDate }: { templateId: string; asOfDate?: string }) =>
      apiRequest<{
        generated: boolean;
        occurrenceDate: string;
        template: RecurringExpenseTemplate;
        expense: ExpenseRecord | null;
      }>(`/businesses/${businessId}/recurring-expense-templates/${templateId}/generate`, {
        method: "POST",
        body: JSON.stringify(asOfDate ? { asOfDate } : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recurring-expenses", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["expenses", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["cash-flow", businessId] });
    },
  });
}

export function useCashFlow(businessId: string, asOf?: string) {
  const query = asOf ? `?asOf=${encodeURIComponent(asOf)}` : "";
  return useQuery({
    queryKey: ["cash-flow", businessId, asOf ?? ""],
    queryFn: () =>
      apiRequest<{ cashFlow: CashFlow }>(`/businesses/${businessId}/expenses/cash-flow${query}`),
    enabled: Boolean(businessId),
  });
}
