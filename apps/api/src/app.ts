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
import type { InvoiceImportsService } from "./modules/invoices/invoice-imports.service.js";
import type { ReconciliationService } from "./modules/reconciliation/reconciliation.service.js";
import type { FinancialOperationsService } from "./modules/financial-operations/financial-operations.service.js";
import type { ExceptionsService } from "./modules/exceptions/exceptions.service.js";
import type { LedgerService } from "./modules/ledger/ledger.service.js";
import type { ReportsService } from "./modules/reports/reports.service.js";
import type { AccountantOperationsService } from "./modules/accountant-operations/accountant-operations.service.js";
import { API_PREFIX } from "./config/app-info.js";
import type { Env } from "./config/env.js";
import { createLoggerOptions } from "./config/logger.js";
import { resolveRequestId } from "./lib/request-id.js";
import { enforceSameOrigin } from "./modules/auth/auth.security.js";
import { registerDatabase } from "./plugins/database.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import v1Routes from "./routes/v1/index.js";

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
  reconciliationService?: ReconciliationService;
  financialOperationsService?: FinancialOperationsService;
  exceptionsService?: ExceptionsService;
  ledgerService?: LedgerService;
  reportsService?: ReportsService;
  accountantOperationsService?: AccountantOperationsService;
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
    reconciliationService: options.reconciliationService,
    financialOperationsService: options.financialOperationsService,
    exceptionsService: options.exceptionsService,
    ledgerService: options.ledgerService,
    reportsService: options.reportsService,
    accountantOperationsService: options.accountantOperationsService,
  });

  return app;
}
