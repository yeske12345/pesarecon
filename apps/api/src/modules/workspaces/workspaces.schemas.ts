import { z } from "zod";

export const createWorkspaceBodySchema = z.object({
  name: z.string().trim().min(2, "Workspace name must be at least 2 characters.").max(255),
});
export const updateWorkspaceBodySchema = createWorkspaceBodySchema;
export const createWorkspaceInvitationBodySchema = z.object({
  email: z.string().trim().email().max(255),
  role: z.enum(["ADMIN", "CLIENT_ADMIN", "ACCOUNTANT", "VIEWER"]),
  businessIds: z.array(z.string().uuid()).max(200).default([]),
});
export const acceptWorkspaceInvitationBodySchema = z.object({ token: z.string().min(32).max(256) });
export type CreateWorkspaceBody = z.infer<typeof createWorkspaceBodySchema>;
