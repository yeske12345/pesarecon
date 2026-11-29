import type {
  CreateWorkspaceInput,
  WorkspaceRecord,
  WorkspaceRepository,
  WorkspaceMemberRecord,
} from "./workspaces.repository.js";

export interface WorkspaceService {
  createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceRecord>;
  listWorkspaces(userId: string): Promise<WorkspaceRecord[]>;
  getWorkspace(workspaceId: string, userId: string): Promise<WorkspaceRecord | null>;
  listMembers(workspaceId: string, actorUserId: string): Promise<WorkspaceMemberRecord[] | null>;
}

export function createWorkspaceService(repository: WorkspaceRepository): WorkspaceService {
  return {
    createWorkspace(input) {
      return repository.createForUser({
        userId: input.userId,
        name: input.name.trim(),
      });
    },
    listWorkspaces(userId) {
      return repository.listForUser(userId);
    },
    getWorkspace(workspaceId, userId) {
      return repository.findForUserById(workspaceId, userId);
    },
    listMembers(workspaceId, actorUserId) {
      return repository.listMembers(workspaceId, actorUserId);
    },
  };
}
