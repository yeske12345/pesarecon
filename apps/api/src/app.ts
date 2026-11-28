import type { DatabaseClient } from "@pesarecon/database";
import Fastify, {
  LogController,
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import { API_PREFIX } from "./config/app-info.js";
import type { Env } from "./config/env.js";
import { createLoggerOptions } from "./config/logger.js";
import { resolveRequestId } from "./lib/request-id.js";
import { registerDatabase } from "./plugins/database.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import v1Routes from "./routes/v1/index.js";

export interface BuildAppOptions {
  env: Env;
  database?: DatabaseClient | null;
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

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("x-request-id", request.id);
    return payload;
  });

  await app.register(v1Routes, { prefix: API_PREFIX });

  return app;
}
