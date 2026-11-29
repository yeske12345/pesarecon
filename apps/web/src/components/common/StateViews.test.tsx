import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "./StateViews";

describe("shared data states", () => {
  it("announces loading content politely", () => {
    render(<LoadingState label="Loading imported payments..." />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading imported payments...");
  });

  it("renders a useful empty state and accessible action", () => {
    render(
      <EmptyState
        title="No invoices found"
        description="Import invoices to begin reconciliation."
        action={<button type="button">Import invoices</button>}
      />
    );

    expect(screen.getByRole("heading", { name: "No invoices found" })).toBeInTheDocument();
    expect(screen.getByText("Import invoices to begin reconciliation.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import invoices" })).toBeEnabled();
  });

  it("directs users without a client business to the business directory", () => {
    render(<MemoryRouter><BusinessRequiredState title="Add a client business" description="Create a client to continue." /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Add a client business" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Client Businesses" })).toHaveAttribute("href", "/businesses");
  });

  it("announces an error and invokes retry through its accessible button", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load view data");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
