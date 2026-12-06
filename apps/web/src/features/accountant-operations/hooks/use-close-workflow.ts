import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCloseTask, createCloseTemplate, deleteCloseTask, generateCloseTasks, getCloseAssignees,
  getCloseTasks, getCloseTemplates, getCloseWorkload, getWorkspaceCloseAssignees, transitionClose, updateCloseTask, updateCloseTemplate,
  type CloseTaskPatch, type CloseTemplateKey, type CloseTaskStatus,
} from "../api/close-workflow.api";

export function useCloseTemplates(workspaceId: string) {
  return useQuery({ queryKey: ["close-templates", workspaceId], queryFn: () => getCloseTemplates(workspaceId), enabled: Boolean(workspaceId), retry: false });
}
export function useCloseTasks(businessId: string, period: string) {
  return useQuery({ queryKey: ["close-tasks", businessId, period], queryFn: () => getCloseTasks(businessId, period), enabled: Boolean(businessId && period), retry: false });
}
export function useCloseAssignees(businessId: string) {
  return useQuery({ queryKey: ["close-assignees", businessId], queryFn: () => getCloseAssignees(businessId), enabled: Boolean(businessId), retry: false });
}
export function useWorkspaceCloseAssignees(workspaceId: string) {
  return useQuery({ queryKey: ["close-workspace-assignees", workspaceId], queryFn: () => getWorkspaceCloseAssignees(workspaceId), enabled: Boolean(workspaceId), retry: false });
}
export function useCloseWorkload(workspaceId: string, period: string, filters: { assigneeId?: string; status?: CloseTaskStatus }) {
  return useQuery({ queryKey: ["close-workload", workspaceId, period, filters], queryFn: () => getCloseWorkload(workspaceId, period, filters), enabled: Boolean(workspaceId && period), retry: false });
}
function useInvalidateClose(businessId?: string, period?: string, workspaceId?: string) {
  const client = useQueryClient();
  return () => Promise.all([
    businessId && period ? client.invalidateQueries({ queryKey: ["close-tasks", businessId, period] }) : Promise.resolve(),
    businessId ? client.invalidateQueries({ queryKey: ["close-assignees", businessId] }) : Promise.resolve(),
    workspaceId ? client.invalidateQueries({ queryKey: ["close-templates", workspaceId] }) : Promise.resolve(),
    workspaceId ? client.invalidateQueries({ queryKey: ["close-workload", workspaceId] }) : Promise.resolve(),
    workspaceId ? client.invalidateQueries({ queryKey: ["month-end-closes", workspaceId] }) : client.invalidateQueries({ queryKey: ["month-end-closes"] }),
  ]);
}
export function useGenerateCloseTasks(businessId: string, period: string, workspaceId: string) {
  const invalidate = useInvalidateClose(businessId, period, workspaceId);
  return useMutation({ mutationFn: (input: { builtinTemplateId?: CloseTemplateKey; templateId?: string }) => generateCloseTasks(businessId, period, input), onSuccess: invalidate });
}
export function useCreateCloseTask(businessId: string, period: string, workspaceId: string) {
  const invalidate = useInvalidateClose(businessId, period, workspaceId);
  return useMutation({ mutationFn: (input: Parameters<typeof createCloseTask>[2]) => createCloseTask(businessId, period, input), onSuccess: invalidate });
}
export function useUpdateCloseTask(businessId: string, period: string, workspaceId: string) {
  const invalidate = useInvalidateClose(businessId, period, workspaceId);
  return useMutation({ mutationFn: (input: { taskId: string; changes: CloseTaskPatch }) => updateCloseTask(businessId, input.taskId, input.changes), onSuccess: invalidate });
}
export function useDeleteCloseTask(businessId: string, period: string, workspaceId: string) {
  const invalidate = useInvalidateClose(businessId, period, workspaceId);
  return useMutation({ mutationFn: (taskId: string) => deleteCloseTask(businessId, taskId), onSuccess: invalidate });
}
export function useCreateCloseTemplate(workspaceId: string) {
  const invalidate = useInvalidateClose(undefined, undefined, workspaceId);
  return useMutation({ mutationFn: (input: Parameters<typeof createCloseTemplate>[1]) => createCloseTemplate(workspaceId, input), onSuccess: invalidate });
}
export function useUpdateCloseTemplate(workspaceId: string) {
  const invalidate = useInvalidateClose(undefined, undefined, workspaceId);
  return useMutation({ mutationFn: (input: { templateId: string; changes: Parameters<typeof updateCloseTemplate>[2] }) => updateCloseTemplate(workspaceId, input.templateId, input.changes), onSuccess: invalidate });
}
export function useCloseAction(businessId: string, period: string, workspaceId: string) {
  const invalidate = useInvalidateClose(businessId, period, workspaceId);
  return useMutation({ mutationFn: (input: Parameters<typeof transitionClose>[2]) => transitionClose(businessId, period, input), onSuccess: invalidate });
}
