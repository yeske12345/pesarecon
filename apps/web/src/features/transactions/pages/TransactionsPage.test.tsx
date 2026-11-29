import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { TransactionsPage } from "./TransactionsPage";

function installApi() {
  const requests: Array<{ method: string; path: string; body?: string; idempotencyKey: string | null }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    requests.push({ method, path: url.pathname, body: typeof init?.body === "string" ? init.body : undefined, idempotencyKey: new Headers(init?.headers).get("Idempotency-Key") });
    let data: unknown;
    if (url.pathname === "/api/v1/workspaces") data = { workspaces: [{ id: "workspace-1", name: "Test Workspace", role: "OWNER", createdAt: "2026-11-01T00:00:00.000Z" }] };
    else if (url.pathname === "/api/v1/workspaces/workspace-1/businesses") data = { businesses: [{ id: "biz-1", workspaceId: "workspace-1", name: "Live Client", registrationNumber: null, currency: "KES", isActive: true, role: "WORKSPACE_OWNER" }] };
    else if (url.pathname === "/api/v1/businesses/biz-1/transactions") data = { items: [
      { id: "tx-1", businessId: "biz-1", paymentAccountId: "account-1", receiptCode: "QWE123", transactionType: "PAYMENT", direction: "CREDIT", occurredAt: "2026-11-10T08:00:00.000Z", payerName: "Jane Wanjiku", payerPhoneMasked: "••••5678", reference: "INV-100", accountLabel: "Main Paybill", amountMinor: "10000", allocatedMinor: "6000", reversedMinor: "0", unallocatedMinor: "4000", status: "PARTIALLY_ALLOCATED", currency: "KES", sourceImportBatchId: "batch-1", sourceRowNumber: 4, sourceFilename: "november.csv" },
      { id: "tx-reversal", businessId: "biz-1", paymentAccountId: "account-1", receiptCode: "REV123", transactionType: "REVERSAL", direction: "DEBIT", occurredAt: "2026-11-11T08:00:00.000Z", payerName: "Safaricom", payerPhoneMasked: null, reference: "INV-100", accountLabel: "Main Paybill", amountMinor: "1000", allocatedMinor: "0", reversedMinor: "0", unallocatedMinor: "0", status: "REVERSAL_REVIEW", currency: "KES", sourceImportBatchId: "batch-1", sourceRowNumber: 5, sourceFilename: "november.csv" },
      { id: "tx-withdrawal", businessId: "biz-1", paymentAccountId: "account-1", receiptCode: "WD123", transactionType: "OTHER", direction: "DEBIT", occurredAt: "2026-11-11T09:00:00.000Z", payerName: "Business Owner", payerPhoneMasked: "", reference: null, accountLabel: "Main Paybill", amountMinor: "500", allocatedMinor: "0", reversedMinor: "0", unallocatedMinor: "0", status: "OUTGOING", currency: "KES", sourceImportBatchId: "batch-1", sourceRowNumber: 6, sourceFilename: "november.csv" },
    ], page: Number(url.searchParams.get("page") ?? 1), pageSize: Number(url.searchParams.get("pageSize") ?? 25), total: 2 };
    else if (url.pathname === "/api/v1/businesses/biz-1/invoices") data = { invoices: [{ id: "invoice-1", invoiceNumber: "INV-100", customerName: "Jane Wanjiku", amountDueMinor: "10000", outstandingMinor: "4000", paidMinor: "6000", status: "PARTIALLY_PAID" }] };
    else if (url.pathname === "/api/v1/businesses/biz-1/transactions/tx-1/allocations" && method === "POST") data = { allocation: { id: "allocation-1" } };
    else if (url.pathname === "/api/v1/businesses/biz-1/transactions/tx-reversal/link-reversal" && method === "POST") data = { reversalLink: { id: "link-1" } };
    else return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return requests;
}

afterEach(() => vi.unstubAllGlobals());

describe("TransactionsPage", () => {
  it("loads live transactions and source provenance", async () => {
    const requests = installApi();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><MemoryRouter><BusinessContextProvider><TransactionsPage /></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText("QWE123")).toBeInTheDocument();
    expect(screen.getByText("Jane Wanjiku")).toBeInTheDocument();
    expect(screen.getByText("november.csv · row 4")).toBeInTheDocument();
    expect(screen.getByText("10 Nov 2026, 11:00 EAT")).toBeInTheDocument();
    expect(screen.getByText("Customer payment")).toBeInTheDocument();
    expect(screen.getByText("KES 100.00")).toBeInTheDocument();
    expect(screen.getByText("KES 40.00")).toBeInTheDocument();
    expect(screen.getByText("Reversal")).toBeInTheDocument();
    expect(screen.getByText("Needs linking")).toBeInTheDocument();
    expect(screen.getByText("Withdrawal / debit")).toBeInTheDocument();
    expect(screen.getByText("Outgoing")).toBeInTheDocument();
    expect(screen.getByText("-KES 5.00")).toBeInTheDocument();
    await waitFor(() => expect(requests.some((request) => request.path === "/api/v1/businesses/biz-1/transactions")).toBe(true));
    expect(screen.queryByText("Demo Ledger")).not.toBeInTheDocument();
  });

  it("links an imported reversal to the suggested original payment", async () => {
    const requests = installApi();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><MemoryRouter><BusinessContextProvider><TransactionsPage /></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Link payment" }));
    expect(await screen.findByRole("heading", { name: "Link Imported Reversal" })).toBeInTheDocument();
    expect(screen.getByText(/Suggested from the matching account reference/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Link reversal" }));
    await waitFor(() => expect(requests.some((request) => request.method === "POST" && request.path.endsWith("/transactions/tx-reversal/link-reversal"))).toBe(true));
    const write = requests.find((request) => request.method === "POST")!;
    expect(JSON.parse(write.body ?? "{}")).toEqual({ originalTransactionId: "tx-1" });
  });

  it("creates a manual allocation only within the payment and invoice balances", async () => {
    const requests = installApi();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><MemoryRouter><BusinessContextProvider><TransactionsPage /></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Allocate" }));
    expect(await screen.findByRole("heading", { name: "Allocate M-Pesa Payment" })).toBeInTheDocument();
    const amount = await screen.findByLabelText("Allocation amount in KES");
    fireEvent.change(amount, { target: { value: "50.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Allocate payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("payment's unallocated balance");
    expect(requests.some((request) => request.method === "POST")).toBe(false);

    fireEvent.change(amount, { target: { value: "25.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Allocate payment" }));
    await waitFor(() => expect(requests.some((request) => request.method === "POST" && request.path.endsWith("/transactions/tx-1/allocations"))).toBe(true));
    const write = requests.find((request) => request.method === "POST")!;
    expect(JSON.parse(write.body ?? "{}")).toEqual({ invoiceId: "invoice-1", amountMinor: "2550" });
    expect(write.idempotencyKey).toBeTruthy();
  });
});
