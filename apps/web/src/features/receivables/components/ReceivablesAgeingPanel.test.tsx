import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReceivablesAgeingPanel } from "./ReceivablesAgeingPanel";
import type { AgeingResponse } from "../hooks/use-receivables";

function ageing(overrides: Partial<AgeingResponse> = {}): AgeingResponse {
  return {
    asOf: "2026-12-05", timezone: "Africa/Nairobi", currency: "KES",
    totals: { outstandingMinor: "9500", invoiceCount: 2, customerCount: 1 },
    buckets: [
      { key: "CURRENT", label: "Current / not due", invoiceCount: 0, outstandingMinor: "0" },
      { key: "DAYS_1_30", label: "1-30 days overdue", invoiceCount: 1, outstandingMinor: "3500" },
      { key: "DAYS_31_60", label: "31-60 days overdue", invoiceCount: 0, outstandingMinor: "0" },
      { key: "DAYS_61_90", label: "61-90 days overdue", invoiceCount: 0, outstandingMinor: "0" },
      { key: "DAYS_90_PLUS", label: "90+ days overdue", invoiceCount: 0, outstandingMinor: "0" },
      { key: "NO_DUE_DATE", label: "No due date", invoiceCount: 1, outstandingMinor: "6000" },
    ],
    customers: [{
      customerId: "customer-1", customerName: "Jane Wanjiku", outstandingMinor: "9500",
      invoices: [
        { invoiceId: "i1", invoiceNumber: "INV-100", customerId: "customer-1", customerName: "Jane Wanjiku", issueDate: "2026-11-01", dueDate: "2026-11-30", outstandingMinor: "3500", bucket: "DAYS_1_30", daysOverdue: 5 },
        { invoiceId: "i2", invoiceNumber: "INV-101", customerId: "customer-1", customerName: "Jane Wanjiku", issueDate: "2026-12-01", dueDate: null, outstandingMinor: "6000", bucket: "NO_DUE_DATE", daysOverdue: null },
      ],
    }],
    promises: [{ id: "p1", customerId: "customer-1", customerName: "Jane Wanjiku", invoiceId: "i1", invoiceNumber: "INV-100", promisedAmountMinor: "3000", promisedDate: "2026-12-01", status: "OPEN", note: null, isOverdue: true }],
    ...overrides,
  };
}

function setup(payload: AgeingResponse) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { ageing: payload } }), { status: 200, headers: { "content-type": "application/json" } })));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ReceivablesAgeingPanel businessId="business-1" canManage /></QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

describe("ReceivablesAgeingPanel", () => {
  it("shows server-calculated buckets, customer exposure, promises and invoice detail", async () => {
    setup(ageing());
    expect((await screen.findAllByText("KES 95.00")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("1-30 days overdue").length).toBeGreaterThan(0);
    expect(screen.getAllByText("No due date").length).toBeGreaterThan(0);
    expect(screen.getByText("INV-100")).toBeInTheDocument();
    expect(screen.getByText("INV-101")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("No due date", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByText(/KES 30.00 by 2026-12-01 \(overdue\)/)).toBeInTheDocument();
    expect(screen.getByText("1 overdue promises")).toBeInTheDocument();
  });

  it("filters invoice detail by bucket without recomputing business totals in the browser", async () => {
    const user = userEvent.setup();
    setup(ageing());
    await screen.findByText("INV-100");
    const bucket = screen.getByRole("button", { name: /1-30 days overdue/ });
    await user.click(bucket);
    expect(bucket).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("INV-100")).toBeInTheDocument();
    expect(screen.queryByText("INV-101")).not.toBeInTheDocument();
    expect(screen.getAllByText("KES 95.00").length).toBeGreaterThan(0);
  });

  it("renders useful empty states when nothing is outstanding", async () => {
    setup(ageing({
      totals: { outstandingMinor: "0", invoiceCount: 0, customerCount: 0 },
      buckets: ageing().buckets.map((bucket) => ({ ...bucket, invoiceCount: 0, outstandingMinor: "0" })),
      customers: [], promises: [],
    }));
    expect(await screen.findByText("No outstanding customer balance matches the current filter.")).toBeInTheDocument();
    expect(screen.getByText("No outstanding invoice matches the current filters.")).toBeInTheDocument();
  });
});
