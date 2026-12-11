import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoicesPage } from "./InvoicesPage";

vi.mock("@/hooks/use-business-context", () => ({ useBusinessContext: () => ({ selectedBusinessId: "business-1", selectedBusiness: { id: "business-1", name: "Demo Client Ltd", accessRole: "BUSINESS_ADMIN" } }) }));

afterEach(() => vi.unstubAllGlobals());
function renderPage(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><InvoicesPage /></QueryClientProvider>);
}

describe("InvoicesPage", () => {
  it("loads invoice and import records from the API instead of showing demo ledger data", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes("/customers?") ? { data: { customers: [] } } : url.includes("/invoice-imports") ? { data: { imports: [] } } : url.includes("/recurring-invoice-templates") ? { data: { templates: [] } } : { data: { invoices: [] } } }));
    renderPage(fetchMock);
    expect(await screen.findByText("No matching invoices")).toBeInTheDocument();
    expect(await screen.findByText("No invoice imports yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download a synthetic sample invoice CSV" })).toHaveAttribute("href", "/sample-invoices.csv");
    expect(screen.getByText("Live API")).toBeInTheDocument();
    expect(screen.queryByText("Demo Ledger")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/businesses/business-1/invoices"), expect.objectContaining({ credentials: "include" }));
    await userEvent.click(screen.getByRole("tab", { name: "Recurring invoices" }));
    expect(await screen.findByText("No recurring invoice templates")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is automatically issued, emailed, allocated or posted/)).toBeInTheDocument();
  });

  it("creates an invoice using exact integer minor units", async () => {
    const user = userEvent.setup();
    const created = { id: "invoice-1", businessId: "business-1", customerId: null, customerName: "Jane", customerPhone: null, customerEmail: null, importRowId: null, sourceImportBatchId: null, sourceRowNumber: null, sourceFilename: null, invoiceNumber: "INV-001", amountDueMinor: "125050", currency: "KES", issueDate: "2026-11-28", dueDate: null, paymentReference: null, description: null, status: "OPEN", paidMinor: "0", outstandingMinor: "125050", hasAllocations: false, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z" };
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/invoices") && init?.method === "POST") return { ok: true, json: async () => ({ data: { invoice: created } }) };
      if (url.includes("/customers?")) return { ok: true, json: async () => ({ data: { customers: [] } }) };
      if (url.includes("/invoice-imports")) return { ok: true, json: async () => ({ data: { imports: [] } }) };
      return { ok: true, json: async () => ({ data: { invoices: [created] } }) };
    });
    renderPage(fetchMock);
    await user.click(await screen.findByRole("button", { name: "Create Invoice" }));
    await user.type(screen.getByLabelText("Invoice Number"), "INV-001");
    await user.type(screen.getByLabelText("Customer Name on Invoice (Optional)"), "Jane");
    await user.type(screen.getByLabelText("Invoice Total (KES)"), "1250.50");
    await user.click(screen.getByRole("button", { name: "Create Invoice" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/businesses/business-1/invoices"), expect.objectContaining({ method: "POST", body: expect.stringContaining('"amountDueMinor":"125050"') })));
    expect(await screen.findByText("INV-001")).toBeInTheDocument();
  }, 15_000);

  it("shows recurring invoice drafts separately and issues them only after an explicit action", async () => {
    const user = userEvent.setup();
    const draft = {
      id: "draft-invoice-1", businessId: "business-1", customerId: "customer-1",
      customerName: "Jane Wanjiku", customerPhone: null, customerEmail: null,
      importRowId: null, sourceImportBatchId: null, sourceRowNumber: null, sourceFilename: null,
      invoiceNumber: "BOOK-123-20270131", amountDueMinor: "125000", currency: "KES",
      issueDate: "2027-01-31", dueDate: "2027-02-15", paymentReference: null,
      description: "Monthly bookkeeping", status: "DRAFT", paidMinor: "0",
      outstandingMinor: "125000", hasAllocations: false,
      createdAt: "2027-01-31T00:00:00.000Z", updatedAt: "2027-01-31T00:00:00.000Z",
    };
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/recurring-invoice-templates")) return { ok: true, json: async () => ({ data: { templates: [] } }) };
      if (url.includes("/customers?")) return { ok: true, json: async () => ({ data: { customers: [] } }) };
      if (url.includes("/invoice-imports")) return { ok: true, json: async () => ({ data: { imports: [] } }) };
      if (url.endsWith("/draft-invoice-1/issue") && init?.method === "POST") {
        return { ok: true, json: async () => ({ data: { invoice: { id: draft.id, invoiceNumber: draft.invoiceNumber, status: "OPEN" } } }) };
      }
      return { ok: true, json: async () => ({ data: { invoices: [draft] } }) };
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
    renderPage(fetchMock);
    expect(await screen.findByText("BOOK-123-20270131")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Outstanding", { selector: "p" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Issue draft" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/businesses/business-1/invoices/draft-invoice-1/issue"),
      expect.objectContaining({ method: "POST" })
    ));
  }, 15_000);

});
