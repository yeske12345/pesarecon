import * as React from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/features/auth/auth-context";
import { AuthLoadingScreen } from "@/features/auth/components/AuthLoadingScreen";

const LoginPage = React.lazy(() => import("@/features/auth/pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const RegisterPage = React.lazy(() => import("@/features/auth/pages/RegisterPage").then((module) => ({ default: module.RegisterPage })));
const WorkspaceAddPage = React.lazy(() => import("@/features/workspaces/pages/WorkspaceAddPage").then((module) => ({ default: module.WorkspaceAddPage })));
const WorkspaceSetupPage = React.lazy(() => import("@/features/workspaces/pages/WorkspaceSetupPage").then((module) => ({ default: module.WorkspaceSetupPage })));
const BusinessesPage = React.lazy(() => import("@/features/businesses/pages/BusinessesPage").then((module) => ({ default: module.BusinessesPage })));
const CustomersPage = React.lazy(() => import("@/features/customers/pages/CustomersPage").then((module) => ({ default: module.CustomersPage })));
const DashboardPage = React.lazy(() => import("@/features/dashboard/pages/DashboardPage").then((module) => ({ default: module.DashboardPage })));
const ExceptionsPage = React.lazy(() => import("@/features/exceptions/pages/ExceptionsPage").then((module) => ({ default: module.ExceptionsPage })));
const InsightsPage = React.lazy(() => import("@/features/insights/pages/InsightsPage").then((module) => ({ default: module.InsightsPage })));
const ImportsPage = React.lazy(() => import("@/features/imports/pages/ImportsPage").then((module) => ({ default: module.ImportsPage })));
const InvoicesPage = React.lazy(() => import("@/features/invoices/pages/InvoicesPage").then((module) => ({ default: module.InvoicesPage })));
const ReconciliationPage = React.lazy(() => import("@/features/reconciliation/pages/ReconciliationPage").then((module) => ({ default: module.ReconciliationPage })));
const ReportsPage = React.lazy(() => import("@/features/reports/pages/ReportsPage").then((module) => ({ default: module.ReportsPage })));
const AccountantOperationsPage = React.lazy(() => import("@/features/accountant-operations/pages/AccountantOperationsPage").then((module) => ({ default: module.AccountantOperationsPage })));
const SettingsPage = React.lazy(() => import("@/features/settings/pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));
const PricingPage = React.lazy(() => import("@/features/pricing/pages/PricingPage").then((module) => ({ default: module.PricingPage })));
const TransactionsPage = React.lazy(() => import("@/features/transactions/pages/TransactionsPage").then((module) => ({ default: module.TransactionsPage })));

function PageLoadingFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 text-sm text-muted-foreground" role="status" aria-live="polite">
      Loading page...
    </main>
  );
}

function RequireAuth() {
  const { user, isLoading, error } = useAuth();
  if (isLoading) return <AuthLoadingScreen label="Checking your session" />;
  if (error) return <main className="flex min-h-screen items-center justify-center px-4"><p role="alert" className="text-sm text-destructive">{error.message}</p></main>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function PublicOnly() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <AuthLoadingScreen label="Checking your session" />;
  return user ? <Navigate to="/workspace/setup" replace /> : <Outlet />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <React.Suspense fallback={<PageLoadingFallback />}>
        <Routes>
          <Route element={<PublicOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route path="/workspace/add" element={<WorkspaceAddPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/workspace/setup" element={<WorkspaceSetupPage />} />
            <Route element={<AppLayout><Outlet /></AppLayout>}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/businesses" element={<BusinessesPage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/imports" element={<ImportsPage />} />
              <Route path="/accountant-operations" element={<AccountantOperationsPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/reconciliation" element={<ReconciliationPage />} />
              <Route path="/exceptions" element={<ExceptionsPage />} />
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </React.Suspense>
    </BrowserRouter>
  );
}
