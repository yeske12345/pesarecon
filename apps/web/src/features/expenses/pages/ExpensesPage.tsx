import * as React from "react";
import { Banknote } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useExpenseCategories } from "../hooks/use-expenses";
import { CashFlowPanel } from "../components/CashFlowPanel";
import { ExpenseBudgetsPanel } from "../components/ExpenseBudgetsPanel";
import { ExpenseCategoriesDialog } from "../components/ExpenseCategoriesDialog";
import { ExpenseRegisterPanel } from "../components/ExpenseRegisterPanel";
import { RecurringExpensesPanel } from "../components/RecurringExpensesPanel";

export function ExpensesPage() {
  const {
    selectedBusiness,
    selectedBusinessId,
    isLoading: isBusinessLoading,
    isUnavailable,
    retryBusinessDirectory,
  } = useBusinessContext();
  const [tab, setTab] = React.useState("register");
  const [showCategories, setShowCategories] = React.useState(false);
  const categoriesQuery = useExpenseCategories(selectedBusinessId);
  const categories = categoriesQuery.data?.categories ?? [];
  const canManage = selectedBusiness.accessRole !== "VIEWER";

  if (isBusinessLoading) return <LoadingState label="Loading client businesses..." />;
  if (isUnavailable) return <BusinessRequiredState title="Client businesses are unavailable" description="The business directory could not be retrieved. Retry or return to Businesses." />;
  if (!selectedBusinessId) return <BusinessRequiredState title="Add a client business to track expenses" description="Expenses, budgets and recurring bills belong to a specific client business." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description={`Expense register, monthly budgets, recurring bills and expected cash flow for ${selectedBusiness.name}. All figures are in Kenyan shillings.`}
        badge={<Badge variant="success"><Banknote className="h-3 w-3" />Live workspace data</Badge>}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="register">Register</TabsTrigger>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="recurring">Recurring expenses</TabsTrigger>
          <TabsTrigger value="cash-flow">Cash-flow calendar</TabsTrigger>
        </TabsList>

        <TabsContent value="register">
          <ExpenseRegisterPanel
            businessId={selectedBusinessId}
            canManage={canManage}
            categories={categories}
            categoriesLoading={categoriesQuery.isPending}
          />
        </TabsContent>
        <TabsContent value="budgets">
          <ExpenseBudgetsPanel
            businessId={selectedBusinessId}
            canManage={canManage}
            categories={categories}
            onManageCategories={() => setShowCategories(true)}
          />
        </TabsContent>
        <TabsContent value="recurring">
          <RecurringExpensesPanel
            businessId={selectedBusinessId}
            canManage={canManage}
            categories={categories}
          />
        </TabsContent>
        <TabsContent value="cash-flow">
          <CashFlowPanel businessId={selectedBusinessId} />
        </TabsContent>
      </Tabs>

      <ExpenseCategoriesDialog
        businessId={selectedBusinessId}
        open={showCategories}
        onClose={() => setShowCategories(false)}
      />
    </div>
  );
}
