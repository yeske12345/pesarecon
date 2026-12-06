import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const userRecord = {
  id: "user-1",
  email: "accountant@example.test",
  fullName: "Jane Accountant",
  isActive: true,
  createdAt: "2026-11-28T10:00:00.000Z",
};

function response(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authenticated beta entry flow", () => {
  it("signs in, creates a workspace, and enters the protected application", async () => {
    const user = userEvent.setup();
    let createdWorkspace: { id: string; name: string; role: "OWNER"; createdAt: string } | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/me")) return response(401, { error: { code: "UNAUTHORIZED" } });
      if (url.endsWith("/auth/login")) {
        return response(200, { data: { user: userRecord, session: { id: "session-1" } } });
      }
      if (url.endsWith("/auth/logout")) return response(200, { data: { loggedOut: true } });
      if (url.endsWith("/workspaces") && method === "GET") {
        return response(200, { data: { workspaces: createdWorkspace ? [createdWorkspace] : [] } });
      }
      if (url.endsWith("/workspaces") && method === "POST") {
        createdWorkspace = { id: "workspace-1", name: "Jane's Practice", role: "OWNER", createdAt: "2026-11-28T10:00:00.000Z" };
        return response(201, { data: { workspace: createdWorkspace } });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    window.history.replaceState({}, "", "/login");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Sign in to Ujumu" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email"), "accountant@example.test");
    await user.type(screen.getByLabelText("Password"), "Password!123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Set up your workspace" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Workspace name"), "Jane's Practice");
    await user.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(await screen.findByRole("heading", { name: "Reconciliation Dashboard" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("accountant@example.test")).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/workspaces",
        expect.objectContaining({ method: "POST" })
      );
    });
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in to Ujumu" })).toBeInTheDocument();
  }, 15_000);

  it("carries an invitation code from the invite link into account registration", async () => {
    const user = userEvent.setup();
    const invitationToken = "valid-invitation-token-12345678901234567890";
    let submittedRegistration: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/me")) return response(401, { error: { code: "UNAUTHORIZED" } });
      if (url.endsWith("/auth/register")) {
        submittedRegistration = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return response(201, { data: { user: userRecord, session: { id: "session-2" } } });
      }
      if (url.endsWith("/workspaces") && method === "GET") return response(200, { data: { workspaces: [] } });
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    const returnTo = `/workspace/add?token=${invitationToken}`;
    window.history.replaceState({}, "", `/register?returnTo=${encodeURIComponent(returnTo)}`);
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Invitation code")).toHaveValue(invitationToken);
    await user.type(screen.getByLabelText("Full name"), "Jane Accountant");
    await user.type(screen.getByLabelText("Email"), "accountant@example.test");
    await user.type(screen.getByLabelText("Password"), "Password!123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Add an account" })).toBeInTheDocument();
    expect(submittedRegistration).toMatchObject({
      email: "accountant@example.test",
      invitationToken,
    });
  }, 15_000);
});
