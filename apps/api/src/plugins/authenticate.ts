import { ServiceUnavailableError } from "@ujumu/shared";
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
    // Explicit local-only bypass for the developer's own seeded account.
    // Env validation prevents this path from ever running outside development.
    if (request.server.config.DEV_AUTH_BYPASS) {
      const email = request.server.config.DEV_AUTH_USER_EMAIL;
      const database = request.server.db;
      if (!email || !database || request.server.config.NODE_ENV !== "development") {
        throw new ServiceUnavailableError("Development authentication is not configured safely.");
      }
      const user = await createPostgresAuthRepository(database).findUserByEmail(email);
      if (!user || !user.isActive) {
        throw new UnauthorizedError("The configured development account is unavailable.");
      }
      request.auth = { userId: user.id, sessionId: "development-bypass" };
      return;
    }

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
