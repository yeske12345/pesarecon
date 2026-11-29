import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import { createAuthService, type AuthService } from "../auth/auth.service.js";
import { createPostgresAuthRepository } from "../auth/auth.repository.js";
import {
  createPostgresWorkspaceRepository,
  type WorkspaceRepository,
} from "./workspaces.repository.js";
import { createWorkspaceBodySchema, updateWorkspaceBodySchema, createWorkspaceInvitationBodySchema, acceptWorkspaceInvitationBodySchema } from "./workspaces.schemas.js";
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
  const getAuthService = () => {
    if (options.authService) return options.authService;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    return createAuthService(createPostgresAuthRepository(app.db));
  };
  const authenticate = createAuthenticateHook(getAuthService);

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

  app.patch("/:workspaceId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(z.object({ workspaceId: z.string().uuid() }), request.params);
    const body = parseBody(updateWorkspaceBodySchema, request.body);
    const workspace = await getService().renameWorkspace(workspaceId, body.name, request.auth.userId);
    if (!workspace) throw new NotFoundError("Workspace not found or only the owner can rename it.");
    return { data: { workspace: { ...workspace, createdAt: workspace.createdAt.toISOString() } } };
  });

  app.post("/:workspaceId/invitations", { preHandler: [authenticate] }, async (request, reply) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(z.object({ workspaceId: z.string().uuid() }), request.params);
    const body = parseBody(createWorkspaceInvitationBodySchema, request.body);
    const workspaceRole = body.role === "ADMIN" ? "ADMIN" : "MEMBER";
    const invitation = await getService().createInvitation({ workspaceId, actorUserId: request.auth.userId, email: body.email, workspaceRole, businessRole: body.role === "ADMIN" ? null : body.role === "CLIENT_ADMIN" ? "BUSINESS_ADMIN" : body.role === "VIEWER" ? "VIEWER" : "ACCOUNTANT", businessIds: body.role === "ADMIN" ? [] : body.businessIds });
    if (!invitation) throw new NotFoundError("Workspace not found or you do not have permission to invite this role.");
    return reply.status(201).send({ data: { invitation: { ...invitation.invitation, expiresAt: invitation.invitation.expiresAt.toISOString(), createdAt: invitation.invitation.createdAt.toISOString() }, token: invitation.token } });
  });

  app.get("/:workspaceId/invitations", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { workspaceId } = parseParams(z.object({ workspaceId: z.string().uuid() }), request.params);
    const invitations = await getService().listInvitations(workspaceId, request.auth.userId);
    if (!invitations) throw new NotFoundError("Workspace not found or you do not have permission to manage invitations.");
    return { data: { invitations: invitations.map((item) => ({ ...item, expiresAt: item.expiresAt.toISOString(), createdAt: item.createdAt.toISOString() })) } };
  });

  app.delete("/:workspaceId/invitations/:invitationId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(z.object({ workspaceId: z.string().uuid(), invitationId: z.string().uuid() }), request.params);
    const revoked = await getService().revokeInvitation(params.workspaceId, params.invitationId, request.auth.userId);
    if (!revoked) throw new NotFoundError("Invitation not found or already revoked.");
    return { data: { revoked: true } };
  });

  app.post("/invitations/accept", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const body = parseBody(acceptWorkspaceInvitationBodySchema, request.body);
    const user = await getAuthService().getCurrentUser(request.auth.userId);
    if (!user) throw new ServiceUnavailableError("Unable to verify the signed-in account.");
    const accepted = await getService().acceptInvitation(body.token, request.auth.userId, user.email);
    if (!accepted) throw new NotFoundError("This invitation is invalid, expired, revoked, or belongs to another email address.");
    return { data: { accepted: true, workspace: accepted } };
  });

  app.put("/:workspaceId/members/:memberUserId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(z.object({ workspaceId: z.string().uuid(), memberUserId: z.string().uuid() }), request.params);
    const body = parseBody(z.object({ role: z.enum(["ADMIN", "MEMBER"]) }), request.body);
    const updated = await getService().setMemberRole(params.workspaceId, params.memberUserId, body.role, request.auth.userId);
    if (!updated) throw new NotFoundError("Member not found or you do not have permission to change this role.");
    return { data: { updated: true } };
  });

  app.delete("/:workspaceId/members/:memberUserId", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const params = parseParams(z.object({ workspaceId: z.string().uuid(), memberUserId: z.string().uuid() }), request.params);
    const removed = await getService().removeMember(params.workspaceId, params.memberUserId, request.auth.userId);
    if (!removed) throw new NotFoundError("Member not found or you do not have permission to remove this member.");
    return { data: { removed: true } };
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
