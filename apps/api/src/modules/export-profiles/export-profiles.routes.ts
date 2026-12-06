import type { DatabaseClient } from "@ujumu/database";
import { ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresExportProfilesRepository } from "./export-profiles.repository.js";
import { exportBusinessParams, exportFiltersQuery, exportProfileParams } from "./export-profiles.schemas.js";
import {
  createExportProfilesService,
  type ExportProfilesService,
} from "./export-profiles.service.js";

export interface ExportProfilesRoutesOptions {
  authService?: AuthService;
  exportProfilesService?: ExportProfilesService;
}

const routes: FastifyPluginAsync<ExportProfilesRoutesOptions> = async (app, options = {}) => {
  let service = options.exportProfilesService;
  const getService = (): ExportProfilesService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createExportProfilesService(createPostgresExportProfilesRepository(app.db as DatabaseClient));
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  app.get("/businesses/:businessId/export-profiles", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(exportBusinessParams, request.params);
    const filters = parseQuery(exportFiltersQuery, request.query);
    const result = await getService().listProfiles(businessId, request.auth.userId, filters);
    return { data: result };
  });

  app.get("/businesses/:businessId/export-profiles/:profile/:entity/preview", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, profile, entity } = parseParams(exportProfileParams, request.params);
    const filters = parseQuery(exportFiltersQuery, request.query);
    const preview = await getService().preview(businessId, request.auth.userId, profile, entity, filters);
    return { data: { preview } };
  });

  app.get("/businesses/:businessId/export-profiles/:profile/:entity/export", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, profile, entity } = parseParams(exportProfileParams, request.params);
    const filters = parseQuery(exportFiltersQuery, request.query);
    const result = await getService().export(businessId, request.auth.userId, profile, entity, filters);
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="${result.filename}"`)
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .header("x-ujumu-export-profile", result.profile)
      .header("x-ujumu-export-rows", String(result.rowCount))
      .send(result.csv);
  });
};

export default routes;
