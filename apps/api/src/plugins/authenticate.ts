import { ServiceUnavailableError } from "@pesarecon/shared";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import { UnauthorizedError } from "../modules/auth/auth.errors.js";
import { createPostgresAuthRepository } from "../modules/auth/auth.repository.js";
import { createAuthService, type AuthService } from "../modules/auth/auth.service.js";
import { getSessionTokenFromCookies } from "../modules/auth/cookies.js";
import "../types/auth.js";

function resolveDefaultAuthService(request: FastifyRequest): AuthService {
  const database = request.server.db;
  if (!database) {
    throw new ServiceUnavailableError("Database connection is not configured.");
  }

  return createAuthService(createPostgresAuthRepository(database));
}

export function createAuthenticateHook(
  resolveService: (request: FastifyRequest) => AuthService = resolveDefaultAuthService
): preHandlerHookHandler {
  return async function authenticateHook(request) {
    const token = getSessionTokenFromCookies(request.headers.cookie);
    if (!token) {
      throw new UnauthorizedError("Authentication required.");
    }

    const authService = resolveService(request);
    request.auth = await authService.authenticateSession(token);
  };
}

/**
 * Default authentication preHandler for protected Fastify routes.
 * Populates `request.auth` with `{ userId, sessionId }` after verifying the
 * hashed session token against PostgreSQL.
 */
export const authenticate: preHandlerHookHandler = createAuthenticateHook();

export function registerAuthenticate(
  app: FastifyInstance,
  authService?: AuthService
): preHandlerHookHandler {
  const hook = authService ? createAuthenticateHook(() => authService) : authenticate;
  if (!app.hasDecorator("authenticate")) {
    app.decorate("authenticate", hook);
  }
  return hook;
}
