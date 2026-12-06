import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentPromisesPanel } from "./PaymentPromisesPanel";
import type { PaymentPromise } from "../hooks/use-receivables";

const promise: PaymentPromise = {
  id: "p1", businessId: "business-1", customerId: "customer-1", customerName: "Jane Wanjiku",
  invoiceId: "invoice-1", invoiceNumber: "INV-100", promisedAmountMinor: "5000", currency: "KES",
  promisedDate: "2026-12-01", note: "Customer will pay", status: "OPEN", createdBy: "user-1",
  createdByName: "Owner", updatedBy: null, completedAt: null, completedBy: null, completedByName: null,
  isOverdue: true, createdAt: "2026-11-28T10:00:00.000Z", updatedAt: "2026-11-28T10:00:00.000Z",
};

const invoice = {
  id: "invoice-1", businessId: "business-1", customerId: "customer-1", customerName: "Jane Wanjiku",
  customerPhone: null, customerEmail: null, importRowId: null, sourceImportBatchId: null, sourceRowNumber: null,
  sourceFilename: null, invoiceNumber: "INV-100", amountDueMinor: "10000", currency: "KES", issueDate: "2026-11-01",
  dueDate: "2026-11-30", paymentReference: null, description: null, status: "OPEN", paidMinor: "0",
  outstandingMinor: "10000", hasAllocations: false, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
};

function setup(canManage = true) {
  const requests: Array<{ method: string; path: string; body?: string }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    requests.push({ method, path: url.pathname, body: typeof init?.body === "string" ? init.body : undefined });
    if (url.pathname.endsWith("/invoices")) return new Response(JSON.stringify({ data: { invoices: [invoice] } }), { status: 200 });
    if (url.pathname.endsWith("/payment-promises") && method === "POST") return new Response(JSON.stringify({ data: { promise: { ...promise, id: "p2", promisedAmountMinor: "3000" } } }), { status: 201 });
    if (url.pathname.endsWith("/payment-promises/p1") && method === "PATCH") return new Response(JSON.stringify({ data: { promise: { ...promise, status: "KEPT", completedAt: "2026-12-05T10:00:00.000Z", completedByName: "Owner" } } }), { status: 200 });
    return new Response(JSON.stringify({ data: { promises: [promise] } }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><PaymentPromisesPanel businessId="business-1" customer={{ id: "customer-1", name: "Jane Wanjiku" }} canManage={canManage} onClose={vi.fn()} /></QueryClientProvider>);
  return requests;
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("PaymentPromisesPanel", () => {
  it("shows promises with overdue status and records a new promise in minor units", async () => {
    const user = userEvent.setup();
    const requests = setup();
    expect(await screen.findByText(/KES 50.00 by 2026-12-01/)).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Promised amount in KES"), "30.00");
    await user.type(screen.getByLabelText("Promised date"), "2026-12-20");
    await user.type(screen.getByLabelText("Promise note"), "Will pay after payday");
    await user.click(screen.getByRole("button", { name: "Record promise" }));
    await waitFor(() => expect(requests.some((request) => request.method === "POST")).toBe(true));
    const write = requests.find((request) => request.method === "POST")!;
    expect(JSON.parse(write.body ?? "{}")).toEqual({ promisedAmountMinor: "3000", promisedDate: "2026-12-20", note: "Will pay after payday", invoiceId: null });
  });

  it("transitions an open promise to kept after confirmation, sending the expected status", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const requests = setup();
    await screen.findByText(/KES 50.00 by 2026-12-01/);
    await user.click(screen.getByRole("button", { name: "Mark kept" }));
    await waitFor(() => expect(requests.some((request) => request.method === "PATCH")).toBe(true));
    const patch = requests.find((request) => request.method === "PATCH")!;
    expect(JSON.parse(patch.body ?? "{}")).toEqual({ expectedStatus: "OPEN", status: "KEPT" });
  });

  it("rejects an invalid amount before calling the API", async () => {
    const user = userEvent.setup();
    const requests = setup();
    await screen.findByText(/KES 50.00 by 2026-12-01/);
    await user.type(screen.getByLabelText("Promised amount in KES"), "10.505");
    await user.type(screen.getByLabelText("Promised date"), "2026-12-20");
    await user.click(screen.getByRole("button", { name: "Record promise" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at most two decimal places");
    expect(requests.some((request) => request.method === "POST")).toBe(false);
  });

  it("hides write controls from viewers", async () => {
    setup(false);
    await screen.findByText(/KES 50.00 by 2026-12-01/);
    expect(screen.queryByRole("button", { name: "Record promise" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark kept" })).not.toBeInTheDocument();
    expect(screen.getByText(/Only owners, admins and accountants/)).toBeInTheDocument();
  });
});
