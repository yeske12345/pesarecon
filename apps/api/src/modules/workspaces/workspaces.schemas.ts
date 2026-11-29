import { z } from "zod";

export const createWorkspaceBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters.")
    .max(255, "Workspace name must be 255 characters or fewer."),
});

export type CreateWorkspaceBody = z.infer<typeof createWorkspaceBodySchema>;
