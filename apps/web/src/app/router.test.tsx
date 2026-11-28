import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "./App";

const pages = [
  { label: "Dashboard", heading: "Reconciliation Dashboard" },
  { label: "Businesses", heading: "Client Businesses" },
  { label: "Transactions", heading: "M-Pesa Transactions" },
  { label: "Imports", heading: "Statement & Invoice Imports" },
  { label: "Invoices", heading: "Invoices & Expected Payments" },
  { label: "Reconciliation", heading: "Reconciliation Workspace" },
  { label: "Exceptions", heading: "Exceptions Inbox" },
  { label: "Reports", heading: "Reconciliation Reports" },
  { label: "Settings", heading: "Workspace Settings" },
];

describe("application navigation", () => {
  it("navigates to each main application page and marks its active link", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/dashboard");
    render(<App />);

    for (const page of pages) {
      const link = screen.getByRole("link", { name: page.label });
      await user.click(link);

      expect(await screen.findByRole("heading", { name: page.heading })).toBeInTheDocument();
      await waitFor(() => expect(link).toHaveAttribute("aria-current", "page"));
    }
  });

  it("provides an accessible skip link and named business selector", () => {
    window.history.replaceState({}, "", "/dashboard");
    render(<App />);

    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content"
    );
    expect(
      screen.getByRole("combobox", { name: "Select active client business" })
    ).toBeInTheDocument();
  });
});
