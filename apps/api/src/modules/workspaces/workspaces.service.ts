import type {
  CreateWorkspaceInput,
  CreateWorkspaceInvitationInput,
  WorkspaceRecord,
  WorkspaceRepository,
  WorkspaceMemberRecord,
  WorkspaceInvitationRecord,
} from "./workspaces.repository.js";

export interface WorkspaceService {
  createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceRecord>;
  listWorkspaces(userId: string): Promise<WorkspaceRecord[]>;
  getWorkspace(workspaceId: string, userId: string): Promise<WorkspaceRecord | null>;
  listMembers(workspaceId: string, actorUserId: string): Promise<WorkspaceMemberRecord[] | null>;
  createInvitation(input: CreateWorkspaceInvitationInput): Promise<{ invitation: WorkspaceInvitationRecord; token: string } | null>;
  listInvitations(workspaceId: string, actorUserId: string): Promise<WorkspaceInvitationRecord[] | null>;
  revokeInvitation(workspaceId: string, invitationId: string, actorUserId: string): Promise<boolean>;
  acceptInvitation(token: string, userId: string, email: string): Promise<{ workspaceId: string; workspaceName: string } | null>;
  removeMember(workspaceId: string, memberUserId: string, actorUserId: string): Promise<boolean>;
  setMemberRole(workspaceId: string, memberUserId: string, role: "ADMIN" | "MEMBER", actorUserId: string): Promise<boolean>;
  renameWorkspace(workspaceId: string, name: string, actorUserId: string): Promise<WorkspaceRecord | null>;
}

export function createWorkspaceService(repository: WorkspaceRepository): WorkspaceService {
  return {
    createWorkspace(input) { return repository.createForUser({ userId: input.userId, name: input.name.trim() }); },
    listWorkspaces(userId) { return repository.listForUser(userId); },
    getWorkspace(workspaceId, userId) { return repository.findForUserById(workspaceId, userId); },
    listMembers(workspaceId, actorUserId) { return repository.listMembers(workspaceId, actorUserId); },
    createInvitation(input) { return repository.createInvitation({ ...input, email: input.email.trim().toLowerCase() }); },
    listInvitations(workspaceId, actorUserId) { return repository.listInvitations(workspaceId, actorUserId); },
    revokeInvitation(workspaceId, invitationId, actorUserId) { return repository.revokeInvitation(workspaceId, invitationId, actorUserId); },
    acceptInvitation(token, userId, email) { return repository.acceptInvitation(token, userId, email); },
    removeMember(workspaceId, memberUserId, actorUserId) { return repository.removeMember(workspaceId, memberUserId, actorUserId); },
    setMemberRole(workspaceId, memberUserId, role, actorUserId) { return repository.setMemberRole(workspaceId, memberUserId, role, actorUserId); },
    renameWorkspace(workspaceId, name, actorUserId) { return repository.renameWorkspace(workspaceId, name.trim(), actorUserId); },
  };
}
