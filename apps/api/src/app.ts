import type { DatabaseClient } from "@ujumu/database";
import Fastify, {
  LogController,
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import type { AuthService } from "./modules/auth/auth.service.js";
import type { WorkspaceService } from "./modules/workspaces/workspaces.service.js";
import type { BusinessesService } from "./modules/businesses/businesses.service.js";
import type { ImportsService } from "./modules/imports/imports.service.js";
import type { CustomersService } from "./modules/invoices/customers.service.js";
import type { CustomerImportsService } from "./modules/invoices/customer-imports.service.js";
import type { InvoicesService } from "./modules/invoices/invoices.service.js";
import type { RecurringInvoicesRepository } from "./modules/invoices/recurring-invoices.repository.js";
import type { InvoiceImportsService } from "./modules/invoices/invoice-imports.service.js";
import type { ReceivablesService } from "./modules/receivables/receivables.service.js";
import type { ReconciliationService } from "./modules/reconciliation/reconciliation.service.js";
import type { FinancialOperationsService } from "./modules/financial-operations/financial-operations.service.js";
import type { ExceptionsService } from "./modules/exceptions/exceptions.service.js";
import type { ExceptionEvidenceService } from "./modules/exceptions/exception-evidence.service.js";
import type { PostgresRateLimiter } from "./lib/rate-limit.js";
import type { LedgerService } from "./modules/ledger/ledger.service.js";
import type { ReportsService } from "./modules/reports/reports.service.js";
import type { ReportBrandingService } from "./modules/reports/reports.branding.js";
import type { PracticeReportsService } from "./modules/reports/reports.practice.js";
import type { ReconciliationSettingsService } from "./modules/reconciliation/reconciliation.settings.service.js";
import type { ReconciliationSchedulesRepository } from "./modules/reconciliation/reconciliation.schedules.js";
import type { BulkExceptionsRepository } from "./modules/exceptions/exceptions.bulk.js";
import type { AccountantOperationsService } from "./modules/accountant-operations/accountant-operations.service.js";
import type { ExpensesService } from "./modules/expenses/expenses.service.js";
import type { DocumentRequestsService } from "./modules/document-requests/document-requests.service.js";
import type { DocumentRequestsRateLimiters } from "./modules/document-requests/document-requests.routes.js";
import type { ExportProfilesService } from "./modules/export-profiles/export-profiles.service.js";
import type { NotificationsService } from "./modules/notifications/notifications.service.js";
import type { CloseWorkflowRepository } from "./modules/close-workflow/close-workflow.repository.js";
import { API_PREFIX } from "./config/app-info.js";
import type { Env } from "./config/env.js";
import { createLoggerOptions } from "./config/logger.js";
import { resolveRequestId } from "./lib/request-id.js";
import { enforceSameOrigin } from "./modules/auth/auth.security.js";
import { registerDatabase } from "./plugins/database.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import v1Routes from "./routes/v1/index.js";
import { publicApiRoutes } from "./modules/api-access/api-access.routes.js";

export interface BuildAppOptions {
  env: Env;
  database?: DatabaseClient | null;
  /** Override authentication service in tests; production resolves it from PostgreSQL. */
  authService?: AuthService;
  /** Override workspace service in tests; production resolves it from PostgreSQL. */
  workspaceService?: WorkspaceService;
  /** Override business and payment-account services in tests. */
  businessesService?: BusinessesService;
  importsService?: ImportsService;
  customersService?: CustomersService;
  customerImportsService?: CustomerImportsService;
  invoicesService?: InvoicesService;
  invoiceImportsService?: InvoiceImportsService;
  receivablesService?: ReceivablesService;
  reconciliationService?: ReconciliationService;
  financialOperationsService?: FinancialOperationsService;
  exceptionsService?: ExceptionsService;
  exceptionEvidenceService?: ExceptionEvidenceService;
  exceptionEvidenceUploadLimiter?: Pick<PostgresRateLimiter, "check">;
  ledgerService?: LedgerService;
  reportsService?: ReportsService;
  brandingService?: ReportBrandingService;
  practiceService?: PracticeReportsService;
  reconciliationSettingsService?: ReconciliationSettingsService;
  schedulesRepository?: ReconciliationSchedulesRepository;
  bulkExceptionsService?: BulkExceptionsRepository;
  accountantOperationsService?: AccountantOperationsService;
  expensesService?: ExpensesService;
  documentRequestsService?: DocumentRequestsService;
  documentRequestsRateLimiters?: DocumentRequestsRateLimiters;
  recurringInvoicesRepository?: RecurringInvoicesRepository;
  exportProfilesService?: ExportProfilesService;
  notificationsService?: NotificationsService;
  closeWorkflowRepository?: CloseWorkflowRepository;
  /** Pass false in tests to keep output quiet. */
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? createLoggerOptions(options.env),
    bodyLimit: options.env.REQUEST_BODY_LIMIT_BYTES,
    trustProxy: options.env.TRUST_PROXY,
    genReqId: (request) => resolveRequestId(request.headers["x-request-id"]),
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: "requestId" }),
  });

  app.decorate("config", options.env);
  registerDatabase(app, options.database ?? null);
  registerErrorHandler(app);
  // Cookie-authenticated state-changing routes must be same-origin, not only
  // login/logout. Requests without Origin remain available to non-browser API clients.
  app.addHook("onRequest", enforceSameOrigin);

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("x-request-id", request.id);
    return payload;
  });

  await app.register(v1Routes, {
    prefix: API_PREFIX,
    authService: options.authService,
    workspaceService: options.workspaceService,
    businessesService: options.businessesService,
    importsService: options.importsService,
    customersService: options.customersService,
    customerImportsService: options.customerImportsService,
    invoicesService: options.invoicesService,
    invoiceImportsService: options.invoiceImportsService,
    receivablesService: options.receivablesService,
    reconciliationService: options.reconciliationService,
    financialOperationsService: options.financialOperationsService,
    exceptionsService: options.exceptionsService,
    exceptionEvidenceService: options.exceptionEvidenceService,
    exceptionEvidenceUploadLimiter: options.exceptionEvidenceUploadLimiter,
    ledgerService: options.ledgerService,
    reportsService: options.reportsService,
    brandingService: options.brandingService,
    practiceService: options.practiceService,
    reconciliationSettingsService: options.reconciliationSettingsService,
    schedulesRepository: options.schedulesRepository,
    bulkExceptionsService: options.bulkExceptionsService,
    accountantOperationsService: options.accountantOperationsService,
    expensesService: options.expensesService,
    documentRequestsService: options.documentRequestsService,
    documentRequestsRateLimiters: options.documentRequestsRateLimiters,
    recurringInvoicesRepository: options.recurringInvoicesRepository,
    exportProfilesService: options.exportProfilesService,
    notificationsService: options.notificationsService,
    closeWorkflowRepository: options.closeWorkflowRepository,
  });

  // Public API uses Bearer API keys only and is deliberately outside the
  // cookie-authenticated /api/v1 route tree.
  await app.register(publicApiRoutes, { prefix: "/public/v1" });

  return app;
}
