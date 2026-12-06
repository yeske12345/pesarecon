import { ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { parseBody } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { ForbiddenError, UnauthorizedError } from "./auth.errors.js";
import { createAuthRateLimitHook } from "./auth.rate-limit.js";
import { enforceSameOrigin } from "./auth.security.js";
import { createPostgresAuthRepository, type AuthRepository } from "./auth.repository.js";
import { loginBodySchema, registerBodySchema } from "./auth.schemas.js";
import { createAuthService, type AuthService } from "./auth.service.js";
import { buildClearSessionCookie, buildSessionCookie } from "./cookies.js";

export interface AuthRoutesOptions {
  authService?: AuthService;
  repository?: AuthRepository;
}

function resolveService(app: FastifyInstance, options: AuthRoutesOptions): AuthService {
  if (options.authService) {
    return options.authService;
  }

  if (options.repository) {
    return createAuthService(options.repository);
  }

  if (!app.db) {
    throw new ServiceUnavailableError("Database connection is not configured.");
  }

  return createAuthService(createPostgresAuthRepository(app.db));
}

const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (app, options = {}) => {
  const getService = () => resolveService(app, options);
  const authenticateHook = createAuthenticateHook(() => getService());
  const rateLimitHook = createAuthRateLimitHook();
  const mutationGuards = [enforceSameOrigin, rateLimitHook] as const;

  app.post("/register", { preHandler: [...mutationGuards] }, async (request, reply) => {
    const body = parseBody(registerBodySchema, request.body);
    if (app.config.NODE_ENV === "production") {
      const authService = getService();
      const validInvitation = body.invitationToken && authService.validateRegistrationInvitation
        ? await authService.validateRegistrationInvitation(body.email, body.invitationToken)
        : false;
      if (!validInvitation) {
        throw new ForbiddenError("A valid, unexpired invitation for this email address is required to create a pilot account.");
      }
    }
    const result = await getService().register(body);
    const isProduction = app.config.NODE_ENV === "production";

    reply.header(
      "set-cookie",
      buildSessionCookie(result.rawToken, {
        secure: isProduction,
        maxAgeSeconds: result.maxAgeSeconds,
      })
    );

    return reply.status(201).send({
      data: {
        user: result.user,
        session: result.session,
      },
    });
  });

  app.post("/login", { preHandler: [...mutationGuards] }, async (request, reply) => {
    const body = parseBody(loginBodySchema, request.body);
    const result = await getService().login(body);
    const isProduction = app.config.NODE_ENV === "production";

    reply.header(
      "set-cookie",
      buildSessionCookie(result.rawToken, {
        secure: isProduction,
        maxAgeSeconds: result.maxAgeSeconds,
      })
    );

    return reply.status(200).send({
      data: {
        user: result.user,
        session: result.session,
      },
    });
  });

  app.post("/logout", { preHandler: [...mutationGuards, authenticateHook] }, async (request, reply) => {
    if (!request.auth) {
      throw new UnauthorizedError("Authentication required.");
    }

    await getService().logout(request.auth.sessionId);
    const isProduction = app.config.NODE_ENV === "production";

    reply.header("set-cookie", buildClearSessionCookie({ secure: isProduction }));

    return reply.status(200).send({
      data: {
        loggedOut: true,
      },
    });
  });

  app.get("/me", { preHandler: [authenticateHook] }, async (request) => {
    if (!request.auth) {
      throw new UnauthorizedError("Authentication required.");
    }

    const user = await getService().getCurrentUser(request.auth.userId);
    return {
      data: {
        user,
      },
    };
  });
};

export default authRoutes;
