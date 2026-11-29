import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import {
  createPostgresWorkspaceRepository,
  type WorkspaceRepository,
} from "./workspaces.repository.js";
import { createWorkspaceBodySchema } from "./workspaces.schemas.js";
import { z } from "zod";
import { createWorkspaceService, type WorkspaceService } from "./workspaces.service.js";

export interface WorkspaceRoutesOptions {
  authService?: AuthService;
  workspaceService?: WorkspaceService;
  repository?: WorkspaceRepository;
}

function resolveService(
  database: DatabaseClient | null,
  options: WorkspaceRoutesOptions
): WorkspaceService {
  if (options.workspaceService) return options.workspaceService;
  if (options.repository) return createWorkspaceService(options.repository);
  if (!database) {
    throw new ServiceUnavailableError("Database connection is not configured.");
  }
  return createWorkspaceService(createPostgresWorkspaceRepository(database));
}

const workspaceRoutes: FastifyPluginAsync<WorkspaceRoutesOptions> = async (
  app,
  options = {}
) => {
  let service: WorkspaceService | undefined;
  const getService = () => {
    service ??= resolveService(app.db, options);
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  app.get("/:workspaceId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(
      z.object({ workspaceId: z.string().uuid() }),
      request.params
    );
    const workspace = await getService().getWorkspace(workspaceId, request.auth.userId);
    if (!workspace) throw new NotFoundError("Workspace not found.");
    return {
      data: {
        workspace: {
          ...workspace,
          createdAt: workspace.createdAt.toISOString(),
        },
      },
    };
  });

  app.get("/:workspaceId/members", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(z.object({ workspaceId: z.string().uuid() }), request.params);
    const members = await getService().listMembers(workspaceId, request.auth.userId);
    if (!members) throw new NotFoundError("Workspace not found or you do not have permission to manage members.");
    return { data: { members } };
  });

  app.get("/", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const workspaces = await getService().listWorkspaces(request.auth.userId);
    return {
      data: {
        workspaces: workspaces.map((workspace) => ({
          ...workspace,
          createdAt: workspace.createdAt.toISOString(),
        })),
      },
    };
  });

  app.post("/", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const body = parseBody(createWorkspaceBodySchema, request.body);
    const workspace = await getService().createWorkspace({
      userId: request.auth.userId,
      name: body.name,
    });

    return reply.status(201).send({
      data: {
        workspace: {
          ...workspace,
          createdAt: workspace.createdAt.toISOString(),
        },
      },
    });
  });
};

export default workspaceRoutes;
