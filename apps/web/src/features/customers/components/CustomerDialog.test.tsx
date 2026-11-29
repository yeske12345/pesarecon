import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CustomerDialog } from "./CustomerDialog";

describe("CustomerDialog", () => {
  it("creates a customer and normalizes optional fields", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CustomerDialog onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Add Customer" }));
    await user.type(screen.getByRole("textbox", { name: "Customer Name" }), " Jane Wanjiku ");
    await user.type(screen.getByRole("textbox", { name: "Phone Number" }), "0712345678");
    await user.type(screen.getByRole("textbox", { name: "Email (Optional)" }), "JANE@EXAMPLE.TEST");
    await user.click(screen.getByRole("button", { name: "Create Customer" }));
    expect(onSave).toHaveBeenCalledWith({ name: "Jane Wanjiku", phone: "0712345678", email: "jane@example.test", externalReference: null });
  });

  it("shows validation errors before submitting an invalid email", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<CustomerDialog onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Add Customer" }));
    await user.type(screen.getByRole("textbox", { name: "Customer Name" }), "Jane");
    await user.type(screen.getByRole("textbox", { name: "Email (Optional)" }), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Create Customer" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});
