import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExpensesPage } from "./ExpensesPage";

const mocks = vi.hoisted(() => ({
  useBusinessContext: vi.fn(),
  useExpenseCategories: vi.fn(),
  useExpenses: vi.fn(),
  useCreateExpense: vi.fn(),
  useUpdateExpense: vi.fn(),
  useChangeExpenseStatus: vi.fn(),
  useUploadExpenseReceipt: vi.fn(),
  useDeleteExpenseReceipt: vi.fn(),
  useBudgetPeriod: vi.fn(),
  useUpsertBudget: vi.fn(),
  useDeleteBudget: vi.fn(),
  useRecurringExpenseTemplates: vi.fn(),
  useCreateRecurringExpenseTemplate: vi.fn(),
  useUpdateRecurringExpenseTemplate: vi.fn(),
  useGenerateRecurringExpenseDraft: vi.fn(),
  useCashFlow: vi.fn(),
  useCreateExpenseCategory: vi.fn(),
  useUpdateExpenseCategory: vi.fn(),
}));

vi.mock("@/hooks/use-business-context", () => ({ useBusinessContext: mocks.useBusinessContext }));
vi.mock("../hooks/use-expenses", () => ({
  useExpenseCategories: mocks.useExpenseCategories,
  useExpenses: mocks.useExpenses,
  useCreateExpense: mocks.useCreateExpense,
  useUpdateExpense: mocks.useUpdateExpense,
  useChangeExpenseStatus: mocks.useChangeExpenseStatus,
  useUploadExpenseReceipt: mocks.useUploadExpenseReceipt,
  useDeleteExpenseReceipt: mocks.useDeleteExpenseReceipt,
  useBudgetPeriod: mocks.useBudgetPeriod,
  useUpsertBudget: mocks.useUpsertBudget,
  useDeleteBudget: mocks.useDeleteBudget,
  useRecurringExpenseTemplates: mocks.useRecurringExpenseTemplates,
  useCreateRecurringExpenseTemplate: mocks.useCreateRecurringExpenseTemplate,
  useUpdateRecurringExpenseTemplate: mocks.useUpdateRecurringExpenseTemplate,
  useGenerateRecurringExpenseDraft: mocks.useGenerateRecurringExpenseDraft,
  useCashFlow: mocks.useCashFlow,
  useCreateExpenseCategory: mocks.useCreateExpenseCategory,
  useUpdateExpenseCategory: mocks.useUpdateExpenseCategory,
}));

const category = {
  id: "category-1",
  businessId: "business-1",
  name: "Utilities",
  isDefault: true,
  isActive: true,
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
};

const expense = {
  id: "expense-1",
  businessId: "business-1",
  categoryId: "category-1",
  categoryName: "Utilities",
  supplier: "KPLC",
  description: "November electricity",
  expenseDate: "2026-11-15",
  dueDate: "2026-11-25",
  amountMinor: "125000",
  currency: "KES",
  status: "RECORDED" as const,
  recurringTemplateId: null,
  occurrenceDate: null,
  createdBy: "owner",
  updatedBy: null,
  createdAt: "2026-11-15T10:00:00Z",
  updatedAt: "2026-11-15T10:00:00Z",
  attachments: [],
};

const mutation = () => ({ mutateAsync: vi.fn().mockResolvedValue(undefined), isPending: false });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useBusinessContext.mockReturnValue({
    selectedBusiness: { id: "business-1", name: "Acme Traders", accessRole: "ACCOUNTANT", currency: "KES" },
    selectedBusinessId: "business-1",
    isLoading: false,
    isUnavailable: false,
    retryBusinessDirectory: vi.fn(),
  });
  mocks.useExpenseCategories.mockReturnValue({ isPending: false, isError: false, data: { categories: [category] } });
  mocks.useExpenses.mockReturnValue({
    isPending: false,
    isError: false,
    data: { expenses: [expense], pagination: { total: 1, page: 1, pageSize: 25 } },
  });
  mocks.useCreateExpense.mockReturnValue(mutation());
  mocks.useUpdateExpense.mockReturnValue(mutation());
  mocks.useChangeExpenseStatus.mockReturnValue(mutation());
  mocks.useUploadExpenseReceipt.mockReturnValue(mutation());
  mocks.useDeleteExpenseReceipt.mockReturnValue(mutation());
  mocks.useBudgetPeriod.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      budget: {
        period: "2026-11",
        timezone: "Africa/Nairobi",
        currency: "KES",
        budgets: [
          {
            id: "budget-1",
            businessId: "business-1",
            categoryId: "category-1",
            categoryName: "Utilities",
            categoryIsActive: true,
            period: "2026-11",
            amountMinor: "200000",
            currency: "KES",
            actualMinor: "125000",
            remainingMinor: "75000",
            varianceMinor: "-75000",
            createdAt: "2026-11-01T10:00:00Z",
            updatedAt: "2026-11-01T10:00:00Z",
          },
        ],
        totals: { budgetMinor: "200000", actualMinor: "125000", remainingMinor: "75000", varianceMinor: "-75000" },
      },
    },
  });
  mocks.useUpsertBudget.mockReturnValue(mutation());
  mocks.useDeleteBudget.mockReturnValue(mutation());
  mocks.useRecurringExpenseTemplates.mockReturnValue({ isPending: false, isError: false, data: { templates: [] } });
  mocks.useCreateRecurringExpenseTemplate.mockReturnValue(mutation());
  mocks.useUpdateRecurringExpenseTemplate.mockReturnValue(mutation());
  mocks.useGenerateRecurringExpenseDraft.mockReturnValue(mutation());
  mocks.useCashFlow.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      cashFlow: {
        asOf: "2026-12-05",
        timezone: "Africa/Nairobi",
        currency: "KES",
        expectedInflows: { totalMinor: "75000", count: 1, overdueMinor: "75000", undatedMinor: "0", items: [] },
        expectedOutflows: { totalMinor: "125000", count: 1, overdueMinor: "125000", undatedMinor: "0", items: [] },
        netExpectedMinor: "-50000",
        disclaimer: "Expected amounts are based on invoice due dates and recorded bills. This is not a bank balance or a guaranteed forecast.",
      },
    },
  });
  mocks.useCreateExpenseCategory.mockReturnValue(mutation());
  mocks.useUpdateExpenseCategory.mockReturnValue(mutation());
});

describe("ExpensesPage", () => {
  it("renders the register with real expense data", () => {
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Expenses" })).toBeInTheDocument();
    expect(screen.getByText("November electricity")).toBeInTheDocument();
    expect(screen.getByText("KES 1,250.00")).toBeInTheDocument();
    expect(screen.getByText("Utilities")).toBeInTheDocument();
  });

  it("opens the record-expense dialog with required fields", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: /record expense/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Description")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Amount (KES)")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Expense Date")).toBeInTheDocument();
  });

  it("shows budget totals and actual spend", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>);
    await user.click(screen.getByRole("tab", { name: "Budgets" }));
    expect(await screen.findByText("Actual spend")).toBeInTheDocument();
    expect(screen.getAllByText("KES 1,250.00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("KES 2,000.00").length).toBeGreaterThan(0);
  });

  it("labels the cash-flow view as expected rather than guaranteed", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>);
    await user.click(screen.getByRole("tab", { name: "Cash-flow calendar" }));
    expect(await screen.findByText(/not a bank balance or a guaranteed forecast/i)).toBeInTheDocument();
    expect(screen.getAllByText("Expected collections").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Expected outflows").length).toBeGreaterThan(0);
  });

  it("requires a client business", () => {
    mocks.useBusinessContext.mockReturnValue({
      selectedBusiness: { id: "none", name: "No Business Selected", accessRole: "ACCOUNTANT", currency: "KES" },
      selectedBusinessId: "",
      isLoading: false,
      isUnavailable: false,
      retryBusinessDirectory: vi.fn(),
    });
    render(<MemoryRouter><ExpensesPage /></MemoryRouter>);
    expect(screen.getByText(/add a client business to track expenses/i)).toBeInTheDocument();
  });
});
