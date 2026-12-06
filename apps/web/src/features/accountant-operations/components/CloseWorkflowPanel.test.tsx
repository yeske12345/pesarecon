import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CloseWorkflowPanel, localDateInTimeZone } from "./CloseWorkflowPanel";
import type { ClosePeriodTask } from "../api/close-workflow.api";

const mocks = vi.hoisted(() => ({
  useCloseAction: vi.fn(),
  useCloseAssignees: vi.fn(),
  useCloseTasks: vi.fn(),
  useCloseTemplates: vi.fn(),
  useCreateCloseTask: vi.fn(),
  useCreateCloseTemplate: vi.fn(),
  useDeleteCloseTask: vi.fn(),
  useGenerateCloseTasks: vi.fn(),
  useUpdateCloseTask: vi.fn(),
  useUpdateCloseTemplate: vi.fn(),
  transition: vi.fn(),
  createTask: vi.fn(),
  generateTasks: vi.fn(),
}));

vi.mock("../hooks/use-close-workflow", () => ({
  useCloseAction: mocks.useCloseAction,
  useCloseAssignees: mocks.useCloseAssignees,
  useCloseTasks: mocks.useCloseTasks,
  useCloseTemplates: mocks.useCloseTemplates,
  useCreateCloseTask: mocks.useCreateCloseTask,
  useCreateCloseTemplate: mocks.useCreateCloseTemplate,
  useDeleteCloseTask: mocks.useDeleteCloseTask,
  useGenerateCloseTasks: mocks.useGenerateCloseTasks,
  useUpdateCloseTask: mocks.useUpdateCloseTask,
  useUpdateCloseTemplate: mocks.useUpdateCloseTemplate,
}));

const task = (overrides: Partial<ClosePeriodTask> = {}): ClosePeriodTask => ({
  id: "task-1",
  businessId: "business-1",
  period: "2026-12",
  sourceKey: "builtin:VAT_REGISTERED_SME:1",
  templateId: null,
  title: "Reconcile M-Pesa receipts",
  instructions: "Review statement rows.",
  category: "MPESA",
  priority: "HIGH",
  isRequired: true,
  status: "TODO",
  dueDate: "2026-12-10",
  assignedTo: null,
  assigneeName: null,
  notes: null,
  completedBy: null,
  completedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

const starterTemplate = {
  id: "VAT_REGISTERED_SME",
  name: "VAT-registered SME",
  description: "Synthetic starter list",
  tasks: [{
    key: "mpesa",
    title: "Reconcile M-Pesa",
    instructions: null,
    category: "MPESA" as const,
    priority: "NORMAL" as const,
    isRequired: true,
    dueDay: 10,
  }],
};

function renderPanel(options: {
  tasks?: ClosePeriodTask[];
  status?: "NOT_STARTED" | "IN_REVIEW" | "READY_FOR_FILING" | "CHANGES_REQUESTED" | "APPROVED" | "CLOSED";
  canManage?: boolean;
  canReview?: boolean;
  canLock?: boolean;
  readiness?: { ready: boolean; blockers: Array<{ code: string; label: string; count?: number }> };
  businessTimezone?: string;
} = {}) {
  return render(
    <CloseWorkflowPanel
      businessId="business-1"
      period="2026-12"
      workspaceId="workspace-1"
      businessTimezone={options.businessTimezone ?? "Africa/Nairobi"}
      status={options.status ?? "IN_REVIEW"}
      canManage={options.canManage ?? true}
      canReview={options.canReview ?? false}
      canLock={options.canLock ?? false}
      readiness={options.readiness ?? { ready: true, blockers: [] }}
    />,
  );
}

beforeEach(() => {
  mocks.transition.mockReset().mockResolvedValue({ close: { status: "APPROVED" } });
  mocks.createTask.mockReset().mockResolvedValue(task());
  mocks.generateTasks.mockReset().mockResolvedValue({ inserted: 1, existing: 0 });
  mocks.useCloseAction.mockReturnValue({ mutateAsync: mocks.transition, isPending: false });
  mocks.useCloseAssignees.mockReturnValue({ data: [], isPending: false, isError: false });
  mocks.useCloseTasks.mockReturnValue({ data: [], isPending: false, isError: false });
  mocks.useCloseTemplates.mockReturnValue({ data: { starterTemplates: [starterTemplate], customTemplates: [] }, isPending: false, isError: false });
  mocks.useCreateCloseTask.mockReturnValue({ mutateAsync: mocks.createTask, isPending: false });
  mocks.useCreateCloseTemplate.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  mocks.useDeleteCloseTask.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  mocks.useGenerateCloseTasks.mockReturnValue({ mutateAsync: mocks.generateTasks, isPending: false });
  mocks.useUpdateCloseTask.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  mocks.useUpdateCloseTemplate.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CloseWorkflowPanel", () => {
  it("generates the selected starter checklist and reports its result", async () => {
    const user = userEvent.setup();
    renderPanel({ status: "NOT_STARTED" });

    await user.selectOptions(screen.getByRole("combobox", { name: "Close checklist template" }), "builtin:VAT_REGISTERED_SME");
    await user.click(screen.getByRole("button", { name: "Generate tasks" }));

    await waitFor(() => expect(mocks.generateTasks).toHaveBeenCalledWith({ builtinTemplateId: "VAT_REGISTERED_SME" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1 task(s) added. 0 already existed.");
  });

  it("creates a required task with the selected category and priority", async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.type(screen.getByLabelText("Task name"), "Review supplier statements");
    const form = screen.getByText("Add a close task").closest("form");
    expect(form).not.toBeNull();
    const formSelects = form!.querySelectorAll("select");
    await user.selectOptions(formSelects[0]!, "BANK");
    await user.selectOptions(formSelects[1]!, "HIGH");
    await user.click(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({
      title: "Review supplier statements",
      category: "BANK",
      priority: "HIGH",
      isRequired: true,
      dueDate: null,
      assignedTo: null,
    })));
  });

  it("prevents submission while a required task is incomplete", async () => {
    const incomplete = task({ status: "IN_PROGRESS" });
    mocks.useCloseTasks.mockReturnValue({ data: [incomplete], isPending: false, isError: false });
    const user = userEvent.setup();
    renderPanel({ status: "IN_REVIEW" });

    const submit = screen.getByRole("button", { name: "Submit for review" });
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(mocks.transition).not.toHaveBeenCalled();
  });

  it("submits only after every required task is complete", async () => {
    mocks.useCloseTasks.mockReturnValue({ data: [task({ status: "COMPLETED" })], isPending: false, isError: false });
    const user = userEvent.setup();
    renderPanel({ status: "IN_REVIEW" });

    await user.click(screen.getByRole("button", { name: "Submit for review" }));
    await waitFor(() => expect(mocks.transition).toHaveBeenCalledWith({ action: "SUBMIT", note: null }));
  });

  it("requires a review reason before requesting changes", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("Attach the missing bank statement.");
    const user = userEvent.setup();
    renderPanel({ status: "READY_FOR_FILING", canReview: true });

    await user.click(screen.getByRole("button", { name: "Request changes" }));
    await waitFor(() => expect(mocks.transition).toHaveBeenCalledWith({
      action: "REQUEST_CHANGES",
      note: "Attach the missing bank statement.",
    }));
  });

  it("locks an approved period only after recording the owner's reason", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("Monthly close reviewed and approved.");
    const user = userEvent.setup();
    renderPanel({ status: "APPROVED", canLock: true });

    await user.click(screen.getByRole("button", { name: "Lock accounting period" }));
    await waitFor(() => expect(mocks.transition).toHaveBeenCalledWith({
      action: "LOCK",
      note: "Monthly close reviewed and approved.",
    }));
  });

  it("keeps task creation and status editing unavailable to a read-only member", () => {
    mocks.useCloseTasks.mockReturnValue({ data: [task()], isPending: false, isError: false });
    renderPanel({ status: "IN_REVIEW", canManage: false });

    expect(screen.queryByText("Add a close task")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Status for Reconcile M-Pesa receipts" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  });

  it("uses the client's calendar date, not UTC, when marking overdue tasks", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T22:00:00.000Z"));
    expect(localDateInTimeZone("Africa/Nairobi")).toBe("2026-12-06");
    mocks.useCloseTasks.mockReturnValue({
      data: [task({ dueDate: "2026-12-05" })],
      isPending: false,
      isError: false,
    });

    renderPanel({ businessTimezone: "Africa/Nairobi" });

    expect(screen.getAllByText("Overdue")).toHaveLength(2);
  });
});
