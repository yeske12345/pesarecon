import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { InvoiceDialog } from "./InvoiceDialog";

const customers = [{ id: "customer-1", businessId: "business-1", name: "Jane Wanjiku", phone: null, email: null, externalReference: null, archivedAt: null, createdAt: "2026-11-28", updatedAt: "2026-11-28" }];

describe("InvoiceDialog", () => {
  it("converts KES decimal input to exact minor units", async () => {
    const user = userEvent.setup(); const onSave = vi.fn().mockResolvedValue(undefined);
    render(<InvoiceDialog open customers={customers} onOpenChange={vi.fn()} onSave={onSave} />);
    await waitFor(() => expect(screen.getByLabelText("Invoice Number")).toHaveValue(""));
    await user.type(screen.getByLabelText("Invoice Number"), "INV-001");
    await user.click(screen.getByRole("combobox", { name: "Customer Record" }));
    await user.click(screen.getByRole("option", { name: "Jane Wanjiku" }));
    await user.type(screen.getByLabelText("Invoice Total (KES)"), "1,250.50");
    await user.click(screen.getByRole("button", { name: "Create Invoice" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: "INV-001", customerId: "customer-1", customerName: "Jane Wanjiku", amountDueMinor: "125050", currency: "KES" }));
  }, 15000);

  it("does not submit amount or customer changes after an invoice has payment allocations", async () => {
    const user = userEvent.setup(); const onSave = vi.fn().mockResolvedValue(undefined);
    const invoice = { id: "invoice-1", businessId: "business-1", customerId: "customer-1", customerName: "Jane Wanjiku", customerPhone: null, customerEmail: null, importRowId: null, sourceImportBatchId: null, sourceRowNumber: null, sourceFilename: null, invoiceNumber: "INV-001", amountDueMinor: "10000", currency: "KES", issueDate: "2026-11-01", dueDate: "2026-11-30", paymentReference: null, description: null, status: "PARTIALLY_PAID" as const, paidMinor: "5000", outstandingMinor: "5000", hasAllocations: true, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
    render(<InvoiceDialog open invoice={invoice} customers={customers} onOpenChange={vi.fn()} onSave={onSave} />);
    await waitFor(() => expect(screen.getByLabelText("Invoice Number")).toHaveValue("INV-001"));
    await user.type(screen.getByLabelText("Description (Optional)"), "Revised service description");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ description: "Revised service description" }));
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty("amountDueMinor");
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty("customerId");
  }, 15000);
});
