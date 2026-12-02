import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomersPage } from "./CustomersPage";

const mocks = vi.hoisted(() => ({ useCustomers: vi.fn(), useCreateCustomer: vi.fn(), useUpdateCustomer: vi.fn(), useArchiveCustomer: vi.fn(), useRestoreCustomer: vi.fn(), useBusinessContext: vi.fn() }));
vi.mock("../hooks/use-customers", () => ({ useCustomers: mocks.useCustomers, useCreateCustomer: mocks.useCreateCustomer, useUpdateCustomer: mocks.useUpdateCustomer, useArchiveCustomer: mocks.useArchiveCustomer, useRestoreCustomer: mocks.useRestoreCustomer }));
vi.mock("@/hooks/use-business-context", () => ({ useBusinessContext: mocks.useBusinessContext }));

const customer = { id: "customer-1", businessId: "business-1", name: "Jane Wanjiku", phone: "254712345678", email: "jane@example.test", externalReference: "C-001", archivedAt: null, createdAt: "2026-11-28T10:00:00Z", updatedAt: "2026-11-28T10:00:00Z" };

beforeEach(() => {
  mocks.useBusinessContext.mockReturnValue({ selectedBusiness: { id: "business-1", name: "Client One", accessRole: "WORKSPACE_OWNER" }, selectedBusinessId: "business-1" });
  mocks.useCustomers.mockReturnValue({ data: { customers: [customer] }, isPending: false, isError: false, refetch: vi.fn() });
  mocks.useCreateCustomer.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ customer }), isPending: false });
  mocks.useUpdateCustomer.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ customer }), isPending: false });
  mocks.useArchiveCustomer.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ customer: { ...customer, archivedAt: "2026-11-28T12:00:00Z" } }), isPending: false });
  mocks.useRestoreCustomer.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ customer }), isPending: false });
});

describe("CustomersPage", () => {
  it("shows live customer records and supports searching", async () => {
    const user = userEvent.setup();
    render(<CustomersPage />);
    expect(screen.getByText("Jane Wanjiku")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import Customers" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Search customers" }), "Jane");
    expect(mocks.useCustomers).toHaveBeenLastCalledWith("business-1", "Jane", false);
  });

  it("archives an active customer after confirmation", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CustomersPage />);
    await user.click(screen.getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(mocks.useArchiveCustomer().mutateAsync).toHaveBeenCalledWith("customer-1"));
  });

  it("hides management actions for viewers", () => {
    mocks.useBusinessContext.mockReturnValue({ selectedBusiness: { id: "business-1", name: "Client One", accessRole: "VIEWER" }, selectedBusinessId: "business-1" });
    render(<CustomersPage />);
    expect(screen.queryByRole("button", { name: "Add Customer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import Customers" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
  });
});
