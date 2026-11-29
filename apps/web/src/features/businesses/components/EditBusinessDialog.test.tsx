import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EditBusinessDialog } from "./EditBusinessDialog";

describe("EditBusinessDialog", () => {
  it("submits the revised business name and registration number", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditBusinessDialog business={{ id: "b1", name: "Old Name", registrationNumber: "REG-1" }} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const name = screen.getByRole("textbox", { name: "Business Name" });
    await user.clear(name);
    await user.type(name, "New Client Name");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(onSave).toHaveBeenCalledWith({ name: "New Client Name", registrationNumber: "REG-1" });
  });
});
