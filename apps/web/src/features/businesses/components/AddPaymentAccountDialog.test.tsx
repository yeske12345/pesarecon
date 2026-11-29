import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddPaymentAccountDialog } from "./AddPaymentAccountDialog";

describe("AddPaymentAccountDialog", () => {
  it("submits another payment account to the API callback", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<AddPaymentAccountDialog onCreate={onCreate} />);
    await user.click(screen.getByRole("button", { name: "Add Payment Account" }));
    await user.type(screen.getByRole("textbox", { name: "Shortcode / Identifier" }), "908877");
    await user.type(screen.getByRole("textbox", { name: "Account Label" }), "Secondary Till");
    await user.click(screen.getByRole("button", { name: "Save Account" }));
    expect(onCreate).toHaveBeenCalledWith({ accountType: "PAYBILL", accountIdentifier: "908877", displayName: "Secondary Till" });
  });
});
