import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { renderReportExport } from "./reports.export.js";
import { createPostgresReportsRepository } from "./reports.repository.js";
import { reportParams, reportQuery } from "./reports.schemas.js";
import type { ReportsService } from "./reports.service.js";
import { createReportsService } from "./reports.service.js";

export interface ReportsRoutesOptions { authService?: AuthService; reportsService?: ReportsService; }
const routes: FastifyPluginAsync<ReportsRoutesOptions> = async (app, options = {}) => {
  let service = options.reportsService;
  const getService = (): ReportsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createReportsService(createPostgresReportsRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/businesses/:businessId/reports/:reportType/export", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(reportParams, request.params);
    const query = parseQuery(reportQuery, request.query);
    const dataset = await getService().exportReport(params.businessId, request.auth.userId, params.reportType, { from: query.from, to: query.to });
    if (!dataset) throw new NotFoundError("Business not found or access denied.");
    const rendered = await renderReportExport(dataset, query.format, { preparedBy: query.preparedBy });
    const datePart = query.from && query.to ? `${query.from}-to-${query.to}` : query.from ? `from-${query.from}` : query.to ? `through-${query.to}` : "all-time";
    const filename = `ujumu-${params.reportType.toLowerCase().replaceAll("_", "-")}-${datePart}.${rendered.extension}`;
    return reply
      .header("content-type", rendered.contentType)
      .header("content-disposition", `attachment; filename="${filename}"`)
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .send(rendered.buffer);
  });
};

export default routes;
