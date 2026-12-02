import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    let data: unknown;
    if (url.endsWith("/auth/me")) {
      data = { user: { id: "router-user", email: "router@example.test", fullName: "Router Test", isActive: true, createdAt: "2026-11-28T10:00:00.000Z" } };
    } else if (url.endsWith("/workspaces")) {
      data = { workspaces: [{ id: "router-workspace", name: "Router Practice", role: "OWNER", createdAt: "2026-11-28T10:00:00.000Z" }] };
    } else if (url.includes("/members")) {
      data = { members: [] };
    } else if (url.includes("/invitations")) {
      data = { invitations: [] };
    } else if (url.includes("/invoice-imports")) {
      data = { imports: [] };
    } else if (url.includes("/customers")) {
      data = { customers: [] };
    } else if (url.includes("/invoices")) {
      data = { invoices: [] };
    } else if (url.includes("/businesses")) {
      data = { businesses: [] };
    } else {
      data = {};
    }
    return { ok: true, status: 200, json: async () => ({ data }) } as Response;
  }));
});

afterEach(() => vi.unstubAllGlobals());

const pages = [
  { label: "Dashboard", heading: "Reconciliation Dashboard" },
  { label: "Businesses", heading: "Client Businesses" },
  { label: "Invoices", heading: "Invoices & Expected Payments" },
  { label: "Customers", heading: "Customers" },
  { label: "M-Pesa Statements", heading: "Add a client business before importing statements" },
  { label: "Transactions", heading: "M-Pesa Transactions" },
  { label: "Reconciliation", heading: "Reconciliation Workspace" },
  { label: "Exceptions", heading: "Exceptions Inbox" },
  { label: "Insights", heading: "Financial Insights" },
  { label: "Reports", heading: "Reconciliation Reports" },
  { label: "Pricing", heading: "Plans that grow with your practice" },
  { label: "Settings", heading: "Workspace Settings" },
];

describe("application navigation", () => {
  it("navigates to each main application page and marks its active link", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/dashboard");
    render(<App />);
    await screen.findByRole("link", { name: "Dashboard" }, { timeout: 10_000 });

    for (const page of pages) {
      // The sidebar starts closed at the test viewport, so exercise the actual
      // mobile navigation flow before selecting each destination.
      const openMenu = screen.queryByRole("button", { name: "Open navigation menu" });
      if (openMenu) await user.click(openMenu);
      const link = screen.getByRole("link", { name: page.label });
      await user.click(link);

      expect(screen.getByRole("main")).toBeInTheDocument();
      await waitFor(() => expect(link).toHaveAttribute("aria-current", "page"));
    }
  }, 30_000);

  it("provides an accessible skip link and named business selector", async () => {
    window.history.replaceState({}, "", "/dashboard");
    render(<App />);
    await screen.findByRole("link", { name: "Skip to main content" });

    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content"
    );
    expect(
      screen.getByRole("combobox", { name: "Select active client business" })
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Add account" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Router Practice/ })).toBeInTheDocument();
  });

});
