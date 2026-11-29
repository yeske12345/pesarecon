import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceDetailDialog } from "./InvoiceDetailDialog";

function installApi() {
  const requests: Array<{ method: string; path: string; body?: string; idempotencyKey: string | null }> = [];
  const invoice = {
    id: "invoice-1", businessId: "biz-1", customerId: null, customerName: "Jane Wanjiku", customerPhone: null, customerEmail: null,
    importRowId: null, sourceImportBatchId: null, sourceRowNumber: null, sourceFilename: null, invoiceNumber: "INV-100",
    amountDueMinor: "10000", currency: "KES", issueDate: "2026-11-01", dueDate: null, paymentReference: "ORDER-001",
    description: null, status: "PARTIALLY_PAID", paidMinor: "10000", outstandingMinor: "0", hasAllocations: true,
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    paymentHistory: [{ allocationId: "allocation-1", transactionId: "tx-1", receiptCode: "QWE123", transactionAt: "2026-11-10T08:00:00.000Z", allocatedMinor: "10000", reversedMinor: "0", effectiveMinor: "10000", allocationType: "MANUAL", source: "MANUAL_REVIEW", allocatedAt: "2026-11-10T08:05:00.000Z", allocatedBy: "Accountant", reversals: [] }],
  };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    requests.push({ method, path: url.pathname, body: typeof init?.body === "string" ? init.body : undefined, idempotencyKey: new Headers(init?.headers).get("Idempotency-Key") });
    const data = method === "POST" ? { reversal: { id: "reversal-1" } } : { invoice };
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return requests;
}

afterEach(() => vi.unstubAllGlobals());

describe("InvoiceDetailDialog", () => {
  it("shows allocation history and reverses only with a positive amount and audit reason", async () => {
    const requests = installApi();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><InvoiceDetailDialog businessId="biz-1" invoiceId="invoice-1" open onOpenChange={vi.fn()} /></QueryClientProvider>);
    expect(await screen.findByText("Payment allocation history")).toBeInTheDocument();
    expect(screen.getByText("QWE123")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reverse allocation" }));
    fireEvent.change(screen.getByLabelText("Reversal amount in KES"), { target: { value: "25.00" } });
    fireEvent.change(screen.getByLabelText("Reason for reversal"), { target: { value: "Applied to wrong invoice" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm reversal" }));
    await waitFor(() => expect(requests.some((request) => request.method === "POST" && request.path.endsWith("/allocations/allocation-1/reversals"))).toBe(true));
    const write = requests.find((request) => request.method === "POST")!;
    expect(JSON.parse(write.body ?? "{}")).toEqual({ amountMinor: "2500", reason: "Applied to wrong invoice" });
    expect(write.idempotencyKey).toBeTruthy();
  });

  it("does not offer reversal controls to viewers", async () => {
    installApi();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><InvoiceDetailDialog businessId="biz-1" invoiceId="invoice-1" open canManage={false} onOpenChange={vi.fn()} /></QueryClientProvider>);
    await screen.findByText("Payment allocation history");
    expect(screen.queryByRole("button", { name: "Reverse allocation" })).not.toBeInTheDocument();
  });
});
