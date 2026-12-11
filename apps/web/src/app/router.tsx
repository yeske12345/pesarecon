import * as React from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/features/auth/auth-context";
import { AuthLoadingScreen } from "@/features/auth/components/AuthLoadingScreen";

const LoginPage = React.lazy(() => import("@/features/auth/pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const RegisterPage = React.lazy(() => import("@/features/auth/pages/RegisterPage").then((module) => ({ default: module.RegisterPage })));
const ForgotPasswordPage = React.lazy(() => import("@/features/auth/pages/ForgotPasswordPage").then((module) => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = React.lazy(() => import("@/features/auth/pages/ResetPasswordPage").then((module) => ({ default: module.ResetPasswordPage })));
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
const PracticePage = React.lazy(() => import("@/features/practice/pages/PracticePage").then((module) => ({ default: module.PracticePage })));
const TransactionsPage = React.lazy(() => import("@/features/transactions/pages/TransactionsPage").then((module) => ({ default: module.TransactionsPage })));
const ExpensesPage = React.lazy(() => import("@/features/expenses/pages/ExpensesPage").then((module) => ({ default: module.ExpensesPage })));
const DocumentsPage = React.lazy(() => import("@/features/document-requests/pages/DocumentsPage").then((module) => ({ default: module.DocumentsPage })));
const DocumentPortalPage = React.lazy(() => import("@/features/document-requests/pages/DocumentPortalPage").then((module) => ({ default: module.DocumentPortalPage })));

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

function safeReturnTo(value: string | null): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/workspace/setup";
  try {
    const pathname = new URL(value, "https://ujumu.invalid").pathname;
    return pathname === "/login" || pathname === "/register" ? "/workspace/setup" : value;
  } catch {
    return "/workspace/setup";
  }
}

function PublicOnly() {
  const { user, isLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  if (isLoading) return <AuthLoadingScreen label="Checking your session" />;
  return user ? <Navigate to={returnTo} replace /> : <Outlet />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <React.Suspense fallback={<PageLoadingFallback />}>
        <Routes>
          {import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === "true" ? (
            <Route path="/login" element={<Navigate to="/dashboard" replace />} />
          ) : null}
          <Route element={<PublicOnly />}>
            {!(import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === "true") ? (
              <Route path="/login" element={<LoginPage />} />
            ) : null}
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/workspace/add" element={<WorkspaceAddPage />} />
          <Route path="/portal/:token" element={<DocumentPortalPage />} />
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
              <Route path="/expenses" element={<ExpensesPage />} />
              <Route path="/documents" element={<DocumentsPage />} />
              <Route path="/reconciliation" element={<ReconciliationPage />} />
              <Route path="/exceptions" element={<ExceptionsPage />} />
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/practice" element={<PracticePage />} />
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
