import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresReportBrandingRepository, type ReportBrandingService } from "./reports.branding.js";
import { renderReportExport } from "./reports.export.js";
import { createPostgresPracticeReportsRepository, createPracticeReportsService, practiceAnalyticsCsv, type PracticeReportsService } from "./reports.practice.js";
import { createPostgresReportsRepository } from "./reports.repository.js";
import { brandingWorkspaceParams, practiceActivityQuery, practiceAnalyticsQuery, practiceWorkspaceParams, reportParams, reportQuery, updateReportBrandingBody } from "./reports.schemas.js";
import type { ReportsService } from "./reports.service.js";
import { createReportsService } from "./reports.service.js";

export interface ReportsRoutesOptions { authService?: AuthService; reportsService?: ReportsService; brandingService?: ReportBrandingService; practiceService?: PracticeReportsService; }
const routes: FastifyPluginAsync<ReportsRoutesOptions> = async (app, options = {}) => {
  let service = options.reportsService;
  const getService = (): ReportsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createReportsService(createPostgresReportsRepository(app.db as DatabaseClient));
    return service;
  };
  let brandingService = options.brandingService;
  const getBrandingService = (): ReportBrandingService => {
    if (brandingService) return brandingService;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    brandingService = createPostgresReportBrandingRepository(app.db as DatabaseClient);
    return brandingService;
  };
  let practiceService = options.practiceService;
  const getPracticeService = (): PracticeReportsService => {
    if (practiceService) return practiceService;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    practiceService = createPracticeReportsService(createPostgresPracticeReportsRepository(app.db as DatabaseClient));
    return practiceService;
  };
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();

  app.get("/workspaces/:workspaceId/report-branding", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(brandingWorkspaceParams, request.params);
    const branding = await getBrandingService().get(workspaceId, request.auth.userId);
    if (!branding) throw new NotFoundError("Workspace not found or access denied.");
    return { data: { branding } };
  });

  app.put("/workspaces/:workspaceId/report-branding", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(brandingWorkspaceParams, request.params);
    const body = parseBody(updateReportBrandingBody, request.body);
    const branding = await getBrandingService().update({ workspaceId, userId: request.auth.userId, ...body, footerNote: body.footerNote ?? null });
    if (!branding) throw new NotFoundError("Workspace not found or you do not have permission to change its report branding.");
    return { data: { branding } };
  });

  app.get("/workspaces/:workspaceId/activity", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(practiceWorkspaceParams, request.params);
    const query = parseQuery(practiceActivityQuery, request.query);
    const activity = await getPracticeService().activity(workspaceId, request.auth.userId, {
      ...(query.businessId ? { businessId: query.businessId } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
      limit: query.limit,
      ...(query.cursor ? { cursor: query.cursor } : {}),
    });
    if (!activity) throw new NotFoundError("Workspace or client business not found, or access denied.");
    return { data: activity };
  });

  app.get("/workspaces/:workspaceId/analytics", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(practiceWorkspaceParams, request.params);
    const query = parseQuery(practiceAnalyticsQuery, request.query);
    const analytics = await getPracticeService().analytics(workspaceId, request.auth.userId, { from: query.from, to: query.to });
    if (!analytics) throw new NotFoundError("Workspace not found or access denied.");
    return { data: analytics };
  });

  app.get("/workspaces/:workspaceId/analytics/export", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(practiceWorkspaceParams, request.params);
    const query = parseQuery(practiceAnalyticsQuery, request.query);
    const analytics = await getPracticeService().analytics(workspaceId, request.auth.userId, { from: query.from, to: query.to });
    if (!analytics) throw new NotFoundError("Workspace not found or access denied.");
    const period = query.from && query.to ? `${query.from}-to-${query.to}` : query.from ? `from-${query.from}` : query.to ? `through-${query.to}` : "all-time";
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="ujumu-practice-analytics-${period}.csv"`)
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .send(practiceAnalyticsCsv(analytics));
  });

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
