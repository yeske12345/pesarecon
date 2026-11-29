import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddBusinessDialog } from "./AddBusinessDialog";

describe("AddBusinessDialog", () => {
  it("exposes validation errors and does not submit invalid business details", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<AddBusinessDialog onCreate={onCreate} />);

    await user.click(screen.getByRole("button", { name: "Add Client Business" }));
    expect(screen.getByRole("dialog", { name: "Add Client Business" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Business" }));

    expect(await screen.findByText("Business name must be at least 2 characters.")).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("lets the user create a business and add its M-Pesa account later", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<AddBusinessDialog onCreate={onCreate} />);

    await user.click(screen.getByRole("button", { name: "Add Client Business" }));
    await user.type(screen.getByRole("textbox", { name: "Business Name" }), "New Client Without Account");
    await user.click(screen.getByRole("checkbox", { name: "Add an M-Pesa account now" }));
    expect(screen.queryByRole("textbox", { name: "Shortcode / Identifier" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Business" }));

    await waitFor(() => expect(onCreate).toHaveBeenCalledWith({ name: "New Client Without Account", registrationNumber: "" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("submits valid business and initial payment-account details to the API callback", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<AddBusinessDialog onCreate={onCreate} />);

    await user.click(screen.getByRole("button", { name: "Add Client Business" }));
    await user.type(screen.getByRole("textbox", { name: "Business Name" }), "Nakuru Fresh Produce");
    await user.type(screen.getByRole("textbox", { name: "Shortcode / Identifier" }), "522533");
    await user.type(screen.getByRole("textbox", { name: "Payment Account Label" }), "Main Paybill");
    await user.click(screen.getByRole("button", { name: "Create Business" }));

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
      name: "Nakuru Fresh Produce",
      primaryAccountType: "PAYBILL",
      primaryAccountIdentifier: "522533",
      primaryAccountLabel: "Main Paybill",
    }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
