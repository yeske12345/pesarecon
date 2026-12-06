import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentReminderDialog } from "./PaymentReminderDialog";
import type { InvoiceReminder } from "../hooks/use-receivables";

function reminder(overrides: Partial<InvoiceReminder> = {}): InvoiceReminder {
  return {
    invoiceId: "invoice-1", invoiceNumber: "INV-100", customerName: "Jane Wanjiku", businessName: "Acme Traders",
    outstandingMinor: "75000", currency: "KES", dueDate: "2026-11-30", asOf: "2026-12-05", isOverdue: true,
    eligible: true, ineligibleReason: null,
    message: "Hello Jane, this is a payment reminder from Acme Traders.\n\nInvoice INV-100 has an outstanding balance of KES 750.00.\nIt was due on 2026-11-30 and is now overdue.",
    whatsappPhone: "254712345678", whatsappUrl: "https://wa.me/254712345678?text=hello", whatsappDisabledReason: null,
    ...overrides,
  };
}

function installApi(payload: InvoiceReminder) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { reminder: payload } }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PaymentReminderDialog businessId="business-1" invoiceId="invoice-1" open onOpenChange={vi.fn()} /></QueryClientProvider>);
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("PaymentReminderDialog", () => {
  it("shows the server-generated outstanding and overdue message with a WhatsApp link", async () => {
    installApi(reminder());
    renderDialog();
    expect(await screen.findByText(/Invoice INV-100 has an outstanding balance/)).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Open WhatsApp" });
    expect(link).toHaveAttribute("href", "https://wa.me/254712345678?text=hello");
  });

  it("does not offer a reminder for a paid or void invoice", async () => {
    installApi(reminder({ eligible: false, ineligibleReason: "This invoice has no outstanding balance.", message: null, whatsappUrl: null, isOverdue: false }));
    renderDialog();
    expect(await screen.findByText("This invoice has no outstanding balance.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Reminder message")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy message" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open WhatsApp" })).not.toBeInTheDocument();
  });

  it("keeps copy available but disables WhatsApp when the customer has no phone", async () => {
    installApi(reminder({ whatsappPhone: null, whatsappUrl: null, whatsappDisabledReason: "The customer has no valid phone number for WhatsApp. You can still copy the message." }));
    renderDialog();
    expect(await screen.findByRole("button", { name: "Copy message" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "WhatsApp unavailable" })).toBeDisabled();
    expect(screen.getByText(/no valid phone number/)).toBeInTheDocument();
  });

  it("does not claim an invoice is late when no due date is recorded", async () => {
    installApi(reminder({ dueDate: null, isOverdue: false, message: "Invoice INV-100 has an outstanding balance of KES 750.00.\nNo due date is recorded for this invoice." }));
    renderDialog();
    expect(await screen.findByText("No due date recorded")).toBeInTheDocument();
    expect(screen.queryByText("Overdue")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Reminder message")).not.toHaveTextContent("overdue");
  });

  it("copies the exact message to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    installApi(reminder());
    renderDialog();
    fireEvent.click(await screen.findByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Invoice INV-100")));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});
