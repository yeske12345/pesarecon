import type { FastifyPluginAsync } from "fastify";
import { apiKeyManagementRoutes } from "../../modules/api-access/api-access.routes.js";
import { webhookEndpointRoutes } from "../../modules/api-access/webhook-endpoint.routes.js";
import { createWebhookPublisher } from "../../modules/api-access/webhook-delivery.js";
import { accountingIntegrationsRoutes } from "../../modules/api-access/accounting-integrations.routes.js";
import type { DatabaseClient } from "@ujumu/database";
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
import type { ReceivablesService } from "../../modules/receivables/receivables.service.js";
import receivablesRoutes from "../../modules/receivables/receivables.routes.js";
import type { InvoiceImportsService } from "../../modules/invoices/invoice-imports.service.js";
import invoiceImportsRoutes from "../../modules/invoices/invoice-imports.routes.js";
import recurringInvoiceRoutes from "../../modules/invoices/recurring-invoices.routes.js";
import type { RecurringInvoicesRepository } from "../../modules/invoices/recurring-invoices.repository.js";
import type { ReconciliationService } from "../../modules/reconciliation/reconciliation.service.js";
import reconciliationRoutes from "../../modules/reconciliation/reconciliation.routes.js";
import type { FinancialOperationsService } from "../../modules/financial-operations/financial-operations.service.js";
import financialOperationsRoutes from "../../modules/financial-operations/financial-operations.routes.js";
import type { ExceptionsService } from "../../modules/exceptions/exceptions.service.js";
import type { ExceptionEvidenceService } from "../../modules/exceptions/exception-evidence.service.js";
import type { PostgresRateLimiter } from "../../lib/rate-limit.js";
import type { LedgerService } from "../../modules/ledger/ledger.service.js";
import ledgerRoutes from "../../modules/ledger/ledger.routes.js";
import exceptionsRoutes from "../../modules/exceptions/exceptions.routes.js";
import type { ReportsService } from "../../modules/reports/reports.service.js";
import type { ReportBrandingService } from "../../modules/reports/reports.branding.js";
import type { PracticeReportsService } from "../../modules/reports/reports.practice.js";
import type { ReconciliationSettingsService } from "../../modules/reconciliation/reconciliation.settings.service.js";
import type { ReconciliationSchedulesRepository } from "../../modules/reconciliation/reconciliation.schedules.js";
import type { BulkExceptionsRepository } from "../../modules/exceptions/exceptions.bulk.js";
import reportsRoutes from "../../modules/reports/reports.routes.js";
import type { AccountantOperationsService } from "../../modules/accountant-operations/accountant-operations.service.js";
import accountantOperationsRoutes from "../../modules/accountant-operations/accountant-operations.routes.js";
import type { ExpensesService } from "../../modules/expenses/expenses.service.js";
import expensesRoutes from "../../modules/expenses/expenses.routes.js";
import type { DocumentRequestsService } from "../../modules/document-requests/document-requests.service.js";
import documentRequestsRoutes, { type DocumentRequestsRateLimiters } from "../../modules/document-requests/document-requests.routes.js";
import type { ExportProfilesService } from "../../modules/export-profiles/export-profiles.service.js";
import exportProfilesRoutes from "../../modules/export-profiles/export-profiles.routes.js";
import type { NotificationsService } from "../../modules/notifications/notifications.service.js";
import closeWorkflowRoutes from "../../modules/close-workflow/close-workflow.routes.js";
import type { CloseWorkflowRepository } from "../../modules/close-workflow/close-workflow.repository.js";
import notificationsRoutes from "../../modules/notifications/notifications.routes.js";
import notificationsWebhookRoutes from "../../modules/notifications/notifications.webhook.routes.js";
import { createPostgresNotificationsRepository } from "../../modules/notifications/notifications.repository.js";
import { createNotificationsService } from "../../modules/notifications/notifications.service.js";
import { createWhatsappCloudTransport } from "../../modules/notifications/notifications.whatsapp.js";
import { createResendPasswordResetEmailSender } from "../../modules/auth/password-reset-email.js";

export interface V1RoutesOptions {
  authService?: AuthService;
  workspaceService?: WorkspaceService;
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
}

/**
 * Version 1 API route tree. Future modules register their own route plugins
 * here. Business logic belongs in module services, not in these handlers.
 */
const v1Routes: FastifyPluginAsync<V1RoutesOptions> = async (app, options) => {
  const webhookPublisher = app.db ? createWebhookPublisher(app.db as DatabaseClient) : undefined;
  const notificationService = options.notificationsService ?? (app.db
    ? createNotificationsService(createPostgresNotificationsRepository(app.db as DatabaseClient), {
        whatsapp: {
          enabled: app.config.WHATSAPP_CLOUD_ENABLED,
          dryRun: app.config.WHATSAPP_DRY_RUN,
          accessToken: app.config.WHATSAPP_ACCESS_TOKEN,
          phoneNumberId: app.config.WHATSAPP_PHONE_NUMBER_ID,
          graphApiVersion: app.config.WHATSAPP_GRAPH_API_VERSION,
        },
        transport: app.config.WHATSAPP_CLOUD_ENABLED && !app.config.WHATSAPP_DRY_RUN &&
          app.config.WHATSAPP_ACCESS_TOKEN && app.config.WHATSAPP_PHONE_NUMBER_ID
            ? createWhatsappCloudTransport()
            : null,
        logger: app.log,
      })
    : undefined);
  await app.register(healthRoutes, { prefix: "/health" });
  const passwordResetEmailSender = app.config.RESEND_API_KEY && app.config.PASSWORD_RESET_FROM_EMAIL
    ? createResendPasswordResetEmailSender({
        apiKey: app.config.RESEND_API_KEY,
        from: app.config.PASSWORD_RESET_FROM_EMAIL,
        appPublicUrl: app.config.APP_PUBLIC_URL,
      })
    : undefined;
  await app.register(authRoutes, {
    prefix: "/auth",
    authService: options.authService,
    passwordResetEmailSender,
  });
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
  await app.register(recurringInvoiceRoutes, { authService: options.authService, repository: options.recurringInvoicesRepository });
  await app.register(invoiceImportsRoutes, { authService: options.authService, invoiceImportsService: options.invoiceImportsService });
  await app.register(receivablesRoutes, { authService: options.authService, receivablesService: options.receivablesService });
  await app.register(reconciliationRoutes, { authService: options.authService, reconciliationService: options.reconciliationService, reconciliationSettingsService: options.reconciliationSettingsService, schedulesRepository: options.schedulesRepository, notificationsService: notificationService, webhookPublisher });
  await app.register(financialOperationsRoutes, { authService: options.authService, financialOperationsService: options.financialOperationsService });
  await app.register(exceptionsRoutes, { authService: options.authService, exceptionsService: options.exceptionsService, bulkExceptionsService: options.bulkExceptionsService, notificationsService: notificationService, webhookPublisher, evidenceService: options.exceptionEvidenceService, evidenceUploadLimiter: options.exceptionEvidenceUploadLimiter });
  await app.register(ledgerRoutes, { authService: options.authService, ledgerService: options.ledgerService });
  await app.register(reportsRoutes, { authService: options.authService, reportsService: options.reportsService, brandingService: options.brandingService, practiceService: options.practiceService });
  await app.register(accountantOperationsRoutes, { authService: options.authService, accountantOperationsService: options.accountantOperationsService });
  await app.register(closeWorkflowRoutes, { authService: options.authService, closeWorkflowRepository: options.closeWorkflowRepository });
  await app.register(expensesRoutes, { authService: options.authService, expensesService: options.expensesService });
  await app.register(documentRequestsRoutes, {
    authService: options.authService,
    documentRequestsService: options.documentRequestsService,
    rateLimiters: options.documentRequestsRateLimiters,
    notificationsService: notificationService,
    webhookPublisher,
  });
  await app.register(exportProfilesRoutes, {
    authService: options.authService,
    exportProfilesService: options.exportProfilesService,
  });
  await app.register(notificationsRoutes, {
    authService: options.authService,
    notificationsService: notificationService,
  });
  await app.register(notificationsWebhookRoutes, {
    notificationsService: notificationService,
  });
  await app.register(apiKeyManagementRoutes, { authService: options.authService });
  await app.register(webhookEndpointRoutes, { authService: options.authService });
  await app.register(accountingIntegrationsRoutes, { authService: options.authService });
};

export default v1Routes;
