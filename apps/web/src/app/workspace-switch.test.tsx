import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => vi.unstubAllGlobals());

describe("practice account switching", () => {
  it("switches the active practice without signing out", async () => {
    localStorage.removeItem("ujumu_active_workspace");
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      let data: unknown = {};
      if (url.endsWith("/auth/me")) data = { user: { id: "switch-user", email: "switch@example.test", fullName: "Switch User", isActive: true, createdAt: "2026-11-28T10:00:00.000Z" } };
      else if (url.endsWith("/workspaces")) data = { workspaces: [
        { id: "workspace-one", name: "First Practice", role: "OWNER", createdAt: "2026-11-28T10:00:00.000Z" },
        { id: "workspace-two", name: "Second Practice", role: "MEMBER", createdAt: "2026-11-29T10:00:00.000Z" },
      ] };
      else if (url.includes("/businesses")) data = { businesses: [] };
      else if (url.includes("/members")) data = { members: [] };
      else if (url.includes("/invitations")) data = { invitations: [] };
      return { ok: true, status: 200, json: async () => ({ data }) } as Response;
    }));
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/dashboard");
    render(<App />);
    await screen.findByRole("button", { name: "Open account menu" });
    await user.click(screen.getByRole("button", { name: "Open account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /Second Practice/ }));
    await waitFor(() => expect(calls.some((url) => url.includes("/workspaces/workspace-two/businesses"))).toBe(true));
    expect(localStorage.getItem("ujumu_active_workspace")).toBe("workspace-two");
    await user.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Second Practice/ })).toBeInTheDocument();
  });
});
