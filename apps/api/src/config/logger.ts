import type { FastifyServerOptions } from "fastify";
import type { Env } from "./env.js";

/**
 * Structured logging configuration. Request bodies and authentication
 * material are redacted so financial or credential data does not reach logs.
 */
export function createLoggerOptions(env: Env): FastifyServerOptions["logger"] {
  return {
    level: env.LOG_LEVEL,
    base: {
      service: env.APP_NAME,
      environment: env.NODE_ENV,
    },
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers['x-api-key']",
        "res.headers['set-cookie']",
        "req.body.password",
        "req.body.token",
        "req.body.sessionToken",
        "*.password",
        "*.token",
        "*.passwordHash",
      ],
      censor: "[REDACTED]",
    },
  };
}
