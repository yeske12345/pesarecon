import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { BusinessesPage } from "@/features/businesses/pages/BusinessesPage";
import { DashboardPage } from "@/features/dashboard/pages/DashboardPage";
import { ExceptionsPage } from "@/features/exceptions/pages/ExceptionsPage";
import { ImportsPage } from "@/features/imports/pages/ImportsPage";
import { InvoicesPage } from "@/features/invoices/pages/InvoicesPage";
import { ReconciliationPage } from "@/features/reconciliation/pages/ReconciliationPage";
import { ReportsPage } from "@/features/reports/pages/ReportsPage";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";
import { TransactionsPage } from "@/features/transactions/pages/TransactionsPage";

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/businesses" element={<BusinessesPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/imports" element={<ImportsPage />} />
          <Route path="/invoices" element={<InvoicesPage />} />
          <Route path="/reconciliation" element={<ReconciliationPage />} />
          <Route path="/exceptions" element={<ExceptionsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AppLayout>
    </BrowserRouter>
  );
}
