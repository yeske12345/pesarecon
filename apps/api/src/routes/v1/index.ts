import type { FastifyPluginAsync } from "fastify";
import type { AuthService } from "../../modules/auth/auth.service.js";
import type { WorkspaceService } from "../../modules/workspaces/workspaces.service.js";
import authRoutes from "../../modules/auth/auth.routes.js";
import healthRoutes from "../../modules/health/health.routes.js";
import workspaceRoutes from "../../modules/workspaces/workspaces.routes.js";
import businessesRoutes from "../../modules/businesses/businesses.routes.js";
import type { BusinessesService } from "../../modules/businesses/businesses.service.js";
import type { ImportsService } from "../../modules/imports/imports.service.js";
import importsRoutes from "../../modules/imports/imports.routes.js";
import type { CustomersService } from "../../modules/invoices/customers.service.js";
import customersRoutes from "../../modules/invoices/customers.routes.js";
import type { CustomerImportsService } from "../../modules/invoices/customer-imports.service.js";
import customerImportsRoutes from "../../modules/invoices/customer-imports.routes.js";
import type { InvoicesService } from "../../modules/invoices/invoices.service.js";
import invoicesRoutes from "../../modules/invoices/invoices.routes.js";
import type { InvoiceImportsService } from "../../modules/invoices/invoice-imports.service.js";
import invoiceImportsRoutes from "../../modules/invoices/invoice-imports.routes.js";
import type { ReconciliationService } from "../../modules/reconciliation/reconciliation.service.js";
import reconciliationRoutes from "../../modules/reconciliation/reconciliation.routes.js";
import type { FinancialOperationsService } from "../../modules/financial-operations/financial-operations.service.js";
import financialOperationsRoutes from "../../modules/financial-operations/financial-operations.routes.js";
import type { ExceptionsService } from "../../modules/exceptions/exceptions.service.js";
import type { LedgerService } from "../../modules/ledger/ledger.service.js";
import ledgerRoutes from "../../modules/ledger/ledger.routes.js";
import exceptionsRoutes from "../../modules/exceptions/exceptions.routes.js";
import type { ReportsService } from "../../modules/reports/reports.service.js";
import reportsRoutes from "../../modules/reports/reports.routes.js";
import type { AccountantOperationsService } from "../../modules/accountant-operations/accountant-operations.service.js";
import accountantOperationsRoutes from "../../modules/accountant-operations/accountant-operations.routes.js";

export interface V1RoutesOptions {
  authService?: AuthService;
  workspaceService?: WorkspaceService;
  businessesService?: BusinessesService;
  importsService?: ImportsService;
  customersService?: CustomersService;
  customerImportsService?: CustomerImportsService;
  invoicesService?: InvoicesService;
  invoiceImportsService?: InvoiceImportsService;
  reconciliationService?: ReconciliationService;
  financialOperationsService?: FinancialOperationsService;
  exceptionsService?: ExceptionsService;
  ledgerService?: LedgerService;
  reportsService?: ReportsService;
  accountantOperationsService?: AccountantOperationsService;
}

/**
 * Version 1 API route tree. Future modules register their own route plugins
 * here. Business logic belongs in module services, not in these handlers.
 */
const v1Routes: FastifyPluginAsync<V1RoutesOptions> = async (app, options) => {
  await app.register(healthRoutes, { prefix: "/health" });
  await app.register(authRoutes, { prefix: "/auth", authService: options.authService });
  await app.register(workspaceRoutes, {
    prefix: "/workspaces",
    authService: options.authService,
    workspaceService: options.workspaceService,
  });
  await app.register(businessesRoutes, { authService: options.authService, businessesService: options.businessesService });
  await app.register(importsRoutes, { authService: options.authService, importsService: options.importsService });
  await app.register(customersRoutes, { authService: options.authService, customersService: options.customersService });
  await app.register(customerImportsRoutes, { authService: options.authService, customerImportsService: options.customerImportsService });
  await app.register(invoicesRoutes, { authService: options.authService, invoicesService: options.invoicesService });
  await app.register(invoiceImportsRoutes, { authService: options.authService, invoiceImportsService: options.invoiceImportsService });
  await app.register(reconciliationRoutes, { authService: options.authService, reconciliationService: options.reconciliationService });
  await app.register(financialOperationsRoutes, { authService: options.authService, financialOperationsService: options.financialOperationsService });
  await app.register(exceptionsRoutes, { authService: options.authService, exceptionsService: options.exceptionsService });
  await app.register(ledgerRoutes, { authService: options.authService, ledgerService: options.ledgerService });
  await app.register(reportsRoutes, { authService: options.authService, reportsService: options.reportsService });
  await app.register(accountantOperationsRoutes, { authService: options.authService, accountantOperationsService: options.accountantOperationsService });
};

export default v1Routes;
