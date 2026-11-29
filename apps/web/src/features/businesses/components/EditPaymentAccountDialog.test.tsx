import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EditPaymentAccountDialog } from "./EditPaymentAccountDialog";

describe("EditPaymentAccountDialog", () => {
  it("allows correcting the account type and label while keeping the linked identifier visible", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditPaymentAccountDialog account={{ id: "account-1", businessId: "business-1", label: "Main Till", type: "TILL", identifier: "123456", isActive: true }} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByText("123456")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Account type" }));
    await user.click(screen.getByRole("option", { name: "M-Pesa Paybill" }));
    const input = screen.getByRole("textbox", { name: "Account label" });
    await user.clear(input);
    await user.type(input, "Westlands Paybill");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSave).toHaveBeenCalledWith({ accountType: "PAYBILL", displayName: "Westlands Paybill" });
  });
});
