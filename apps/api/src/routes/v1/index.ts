import type { FastifyPluginAsync } from "fastify";
import healthRoutes from "../../modules/health/health.routes.js";

/**
 * Version 1 API route tree. Future modules register their own route plugins
 * here. Business logic belongs in module services, not in these handlers.
 */
const v1Routes: FastifyPluginAsync = async (app) => {
  await app.register(healthRoutes, { prefix: "/health" });
};

export default v1Routes;
