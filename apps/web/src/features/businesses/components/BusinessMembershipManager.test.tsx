import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BusinessMembershipManager } from "./BusinessMembershipManager";

const workspaceMembers = [
  { userId: "user-1", email: "owner@example.test", fullName: "Workspace Owner", role: "OWNER" as const },
  { userId: "user-2", email: "accountant@example.test", fullName: "Jane Accountant", role: "MEMBER" as const },
];

describe("BusinessMembershipManager", () => {
  it("assigns an unassigned workspace member with the selected business role", async () => {
    const user = userEvent.setup();
    const onAssign = vi.fn().mockResolvedValue(undefined);
    render(<BusinessMembershipManager members={[{ ...workspaceMembers[0]!, role: "BUSINESS_ADMIN" }]} workspaceMembers={workspaceMembers} onAssign={onAssign} onChangeRole={vi.fn().mockResolvedValue(undefined)} onRemove={vi.fn().mockResolvedValue(undefined)} />);
    await user.click(screen.getByRole("combobox", { name: "Workspace member to add" }));
    await user.click(await screen.findByRole("option", { name: /Jane Accountant/ }));
    await user.click(screen.getByRole("button", { name: "Add member" }));
    expect(onAssign).toHaveBeenCalledWith("user-2", "ACCOUNTANT");
  });

  it("explains when there are no unassigned workspace members", () => {
    render(<BusinessMembershipManager members={workspaceMembers.map((member) => ({ ...member, role: "ACCOUNTANT" as const }))} workspaceMembers={workspaceMembers} onAssign={vi.fn().mockResolvedValue(undefined)} onChangeRole={vi.fn().mockResolvedValue(undefined)} onRemove={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.getByRole("combobox", { name: "Workspace member to add" })).toBeDisabled();
    expect(screen.getByText("All workspace members are already assigned to this business.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add member" })).toBeDisabled();
  });

  it("removes a member from this business after confirmation", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<BusinessMembershipManager members={[{ ...workspaceMembers[1]!, role: "ACCOUNTANT" }]} workspaceMembers={workspaceMembers} onAssign={vi.fn().mockResolvedValue(undefined)} onChangeRole={vi.fn().mockResolvedValue(undefined)} onRemove={onRemove} />);
    await user.click(screen.getByRole("button", { name: "Remove Jane Accountant" }));
    expect(onRemove).toHaveBeenCalledWith("user-2");
    vi.restoreAllMocks();
  });

  it("lets an administrator change an assigned member's role", async () => {
    const user = userEvent.setup();
    const onChangeRole = vi.fn().mockResolvedValue(undefined);
    render(<BusinessMembershipManager members={[{ ...workspaceMembers[1]!, role: "VIEWER" }]} workspaceMembers={workspaceMembers} onAssign={vi.fn().mockResolvedValue(undefined)} onChangeRole={onChangeRole} onRemove={vi.fn().mockResolvedValue(undefined)} />);
    await user.click(screen.getByRole("combobox", { name: "Role for Jane Accountant" }));
    await user.click(await screen.findByRole("option", { name: "Accountant" }));
    expect(onChangeRole).toHaveBeenCalledWith("user-2", "ACCOUNTANT");
  });
});
