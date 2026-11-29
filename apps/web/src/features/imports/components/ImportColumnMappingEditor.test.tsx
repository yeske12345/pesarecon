import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ImportColumnMappingEditor } from "./ImportColumnMappingEditor";

describe("ImportColumnMappingEditor", () => {
  it("suggests common Safaricom columns and submits the selected mapping", async () => {
    const user = userEvent.setup();
    const onValidate = vi.fn().mockResolvedValue(undefined);
    render(<ImportColumnMappingEditor batchId="batch-1" headers={["Receipt No.", "Completion Time", "Paid In", "Withdrawn"]} initialMapping={{ receiptCode: 0, transactionAt: 1, paidIn: 2, withdrawn: 3 }} onValidate={onValidate} />);
    expect(screen.getByRole("combobox", { name: "M-Pesa Receipt Code" })).toHaveTextContent("1. Receipt No.");
    await user.click(screen.getByRole("button", { name: "Validate Rows" }));
    expect(onValidate).toHaveBeenCalledWith({ receiptCode: 0, transactionAt: 1, paidIn: 2, withdrawn: 3 });
    expect(await screen.findByRole("status")).toHaveTextContent(/Rows validated/i);
  });

  it("allows a user to change a suggested column", async () => {
    const user = userEvent.setup();
    const onValidate = vi.fn().mockResolvedValue(undefined);
    render(<ImportColumnMappingEditor batchId="batch-2" headers={["Receipt", "Amount", "Direction"]} initialMapping={{ receiptCode: 0, amount: 1, direction: 2 }} onValidate={onValidate} />);
    await user.click(screen.getByRole("combobox", { name: "M-Pesa Receipt Code" }));
    await user.click(await screen.findByRole("option", { name: "2. Amount" }));
    await user.click(screen.getByRole("button", { name: "Validate Rows" }));
    expect(onValidate).toHaveBeenCalledWith({ receiptCode: 1, amount: 1, direction: 2 });
  });
});
