import type { FastifyPluginAsync } from "fastify";
import { buildLiveness, buildReadiness } from "./health.service.js";

const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", async () => {
    return {
      data: buildLiveness(app.config),
    };
  });

  app.get("/ready", async (request, reply) => {
    const data = await buildReadiness(app.config, app.db, (error) => {
      request.log.error({ err: error }, "Database readiness check failed");
    });

    return reply.status(data.status === "ok" ? 200 : 503).send({ data });
  });
};

export default healthRoutes;
