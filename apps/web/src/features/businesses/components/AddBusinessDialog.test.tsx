import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddBusinessDialog } from "./AddBusinessDialog";

describe("AddBusinessDialog", () => {
  it("exposes validation errors and blocks an invalid business", async () => {
    const user = userEvent.setup();
    const onAddDemoBusiness = vi.fn();
    render(<AddBusinessDialog onAddDemoBusiness={onAddDemoBusiness} />);

    await user.click(screen.getByRole("button", { name: "Add Client Business" }));
    expect(
      screen.getByRole("dialog", { name: "Add Client Business (Demo Preview)" })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Demo Business" }));

    expect(await screen.findByText("Business name must be at least 2 characters.")).toBeInTheDocument();
    expect(screen.getByText("Payment account label is required.")).toBeInTheDocument();
    expect(screen.getByText("Paybill, Till, or Pochi identifier is required.")).toBeInTheDocument();
    const nameField = screen.getByRole("textbox", { name: "Business Name" });
    expect(nameField).toHaveAttribute("aria-invalid", "true");
    expect(nameField).toHaveAttribute("aria-describedby", "biz-name-error");
    expect(onAddDemoBusiness).not.toHaveBeenCalled();
  });

  it("creates a synthetic business from valid fields and closes the dialog", async () => {
    const user = userEvent.setup();
    const onAddDemoBusiness = vi.fn();
    render(<AddBusinessDialog onAddDemoBusiness={onAddDemoBusiness} />);

    await user.click(screen.getByRole("button", { name: "Add Client Business" }));
    await user.type(screen.getByRole("textbox", { name: "Business Name" }), "Nakuru Fresh Produce");
    await user.type(
      screen.getByRole("textbox", { name: "Registration / Reference Code (Optional)" }),
      "SYN-204"
    );
    await user.type(screen.getByRole("textbox", { name: "Shortcode / Identifier" }), "522533");
    await user.type(screen.getByRole("textbox", { name: "Payment Account Label" }), "Demo Paybill");

    const accountType = screen.getByRole("combobox", { name: "Primary Payment Account Type" });
    await user.click(accountType);
    await user.click(screen.getByRole("option", { name: "M-Pesa Till" }));
    await user.click(screen.getByRole("button", { name: "Create Demo Business" }));

    await waitFor(() => expect(onAddDemoBusiness).toHaveBeenCalledOnce());
    const [business, account] = onAddDemoBusiness.mock.calls[0] ?? [];
    expect(business).toMatchObject({
      name: "Nakuru Fresh Produce",
      registrationNumber: "SYN-204",
      currency: "KES",
    });
    expect(account).toMatchObject({
      businessId: business.id,
      label: "Demo Paybill",
      identifier: "522533",
      type: "TILL",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
