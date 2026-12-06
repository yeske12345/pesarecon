import { apiRequest } from "@/lib/api-client";

export type CloseTaskCategory = "MPESA" | "BANK" | "ETIMS" | "RECEIVABLES" | "EXPENSES" | "DOCUMENTS" | "TAX" | "REVIEW" | "GENERAL";
export type CloseTaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type CloseTaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "COMPLETED";
export type CloseTemplateKey = "VAT_REGISTERED_SME" | "NON_VAT_SME" | "PAYROLL_ONLY";
export type CloseWorkflowStatus = "NOT_STARTED" | "IN_REVIEW" | "READY_FOR_FILING" | "CHANGES_REQUESTED" | "APPROVED" | "CLOSED";
export interface CloseTaskDefinition {
  id?: string;
  key?: string;
  title: string;
  instructions?: string | null;
  category: CloseTaskCategory;
  priority: CloseTaskPriority;
  isRequired: boolean;
  dueDay: number | null;
}
export interface BuiltinCloseTemplate {
  id: CloseTemplateKey;
  name: string;
  description: string;
  tasks: CloseTaskDefinition[];
}
export interface CustomCloseTemplate {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  tasks: Array<CloseTaskDefinition & { id: string; isActive?: boolean; sortOrder?: number }>;
}
export interface CloseTemplatesResponse {
  starterTemplates: BuiltinCloseTemplate[];
  customTemplates: CustomCloseTemplate[];
}
export interface ClosePeriodTask {
  id: string;
  businessId: string;
  period: string;
  sourceKey: string;
  templateId: string | null;
  title: string;
  instructions: string | null;
  category: CloseTaskCategory;
  priority: CloseTaskPriority;
  isRequired: boolean;
  status: CloseTaskStatus;
  dueDate: string | null;
  assignedTo: string | null;
  assigneeName: string | null;
  notes: string | null;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CloseAssignee { id: string; fullName: string; email: string; }
export interface CloseWorkloadBusiness {
  businessId: string;
  businessName: string;
  status: CloseWorkflowStatus;
  taskCount: number;
  completedCount: number;
  blockedCount: number;
  unassignedCount: number;
  overdueCount: number;
  nextDueDate: string | null;
}
export interface CloseTaskPatch {
  title?: string;
  instructions?: string | null;
  category?: CloseTaskCategory;
  priority?: CloseTaskPriority;
  isRequired?: boolean;
  status?: CloseTaskStatus;
  dueDate?: string | null;
  assignedTo?: string | null;
  notes?: string | null;
}
export type CloseAction = "START" | "SUBMIT" | "REQUEST_CHANGES" | "APPROVE" | "LOCK" | "REOPEN";

export const getCloseTemplates = (workspaceId: string) =>
  apiRequest<CloseTemplatesResponse>("/workspaces/" + workspaceId + "/close-templates");
export const getCloseTasks = (businessId: string, period: string) =>
  apiRequest<{ tasks: ClosePeriodTask[] }>("/businesses/" + businessId + "/close-periods/" + period + "/tasks").then((result) => result.tasks);
export const getCloseAssignees = (businessId: string) =>
  apiRequest<{ assignees: CloseAssignee[] }>("/businesses/" + businessId + "/close-assignees").then((result) => result.assignees);
export const getWorkspaceCloseAssignees = (workspaceId: string) =>
  apiRequest<{ assignees: CloseAssignee[] }>("/workspaces/" + workspaceId + "/close-assignees").then((result) => result.assignees);
export const getCloseWorkload = (workspaceId: string, period: string, filters: { assigneeId?: string; status?: CloseTaskStatus } = {}) => {
  const query = new URLSearchParams({ period });
  if (filters.assigneeId) query.set("assigneeId", filters.assigneeId);
  if (filters.status) query.set("status", filters.status);
  return apiRequest<{ period: string; businesses: CloseWorkloadBusiness[] }>("/workspaces/" + workspaceId + "/close-workload?" + query.toString()).then((result) => result.businesses);
};
export const generateCloseTasks = (businessId: string, period: string, input: { builtinTemplateId?: CloseTemplateKey; templateId?: string }) =>
  apiRequest<{ inserted: number; existing: number }>("/businesses/" + businessId + "/close-periods/" + period + "/generate", { method: "POST", body: JSON.stringify(input) });
export const createCloseTask = (businessId: string, period: string, input: {
  title: string; instructions?: string | null; category?: CloseTaskCategory; priority?: CloseTaskPriority;
  isRequired?: boolean; dueDate?: string | null; assignedTo?: string | null; notes?: string | null;
}) => apiRequest<{ task: ClosePeriodTask }>("/businesses/" + businessId + "/close-periods/" + period + "/tasks", { method: "POST", body: JSON.stringify(input) }).then((result) => result.task);
export const updateCloseTask = (businessId: string, taskId: string, changes: CloseTaskPatch) =>
  apiRequest<{ task: ClosePeriodTask }>("/businesses/" + businessId + "/close-period-tasks/" + taskId, { method: "PATCH", body: JSON.stringify(changes) }).then((result) => result.task);
export const deleteCloseTask = (businessId: string, taskId: string) =>
  apiRequest<{ deleted: boolean }>("/businesses/" + businessId + "/close-period-tasks/" + taskId, { method: "DELETE" });
export const createCloseTemplate = (workspaceId: string, input: { name: string; description?: string | null; tasks: CloseTaskDefinition[] }) =>
  apiRequest<{ template: CustomCloseTemplate }>("/workspaces/" + workspaceId + "/close-templates", { method: "POST", body: JSON.stringify(input) }).then((result) => result.template);
export const updateCloseTemplate = (workspaceId: string, templateId: string, changes: { name?: string; description?: string | null; isActive?: boolean; tasks?: CloseTaskDefinition[] }) =>
  apiRequest<{ template: CustomCloseTemplate }>("/workspaces/" + workspaceId + "/close-templates/" + templateId, { method: "PATCH", body: JSON.stringify(changes) }).then((result) => result.template);
export const transitionClose = (businessId: string, period: string, input: { action: CloseAction; note?: string | null }) =>
  apiRequest<{ close: { businessId: string; period: string; previousStatus: CloseWorkflowStatus; status: CloseWorkflowStatus } }>("/businesses/" + businessId + "/close-periods/" + period + "/actions", { method: "POST", body: JSON.stringify(input) });
