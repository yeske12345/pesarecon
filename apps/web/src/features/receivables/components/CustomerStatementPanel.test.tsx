import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerStatementPanel } from "./CustomerStatementPanel";
import type { CustomerStatement } from "../hooks/use-receivables";

const statement: CustomerStatement = {
  business: { id: "business-1", name: "Acme Traders", registrationNumber: "BN-1", currency: "KES", timezone: "Africa/Nairobi" },
  customer: { id: "customer-1", name: "Jane Wanjiku", phone: "254712345678", email: null },
  range: { from: "2026-11-01", to: "2026-11-30" },
  openingBalanceMinor: "10000", totalDebitsMinor: "15000", totalCreditsMinor: "4000", closingBalanceMinor: "21000",
  entries: [
    { id: "i1", kind: "INVOICE", occurredOn: "2026-11-02", reference: "INV-100", description: "Invoice INV-100 issued", debitMinor: "15000", creditMinor: "0", runningBalanceMinor: "25000" },
    { id: "a1", kind: "ALLOCATION", occurredOn: "2026-11-10", reference: "QWE123", description: "Payment allocated to INV-100", debitMinor: "0", creditMinor: "4000", runningBalanceMinor: "21000" },
  ],
  generatedAt: "2026-12-05T10:00:00.000Z",
};

const originalCreateObjectURL = window.URL.createObjectURL;
const originalRevokeObjectURL = window.URL.revokeObjectURL;
afterEach(() => {
  vi.unstubAllGlobals();
  if (originalCreateObjectURL) Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
  else Reflect.deleteProperty(window.URL, "createObjectURL");
  if (originalRevokeObjectURL) Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
  else Reflect.deleteProperty(window.URL, "revokeObjectURL");
});

function setup() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/statement/export")) {
      return new Response("csv", { status: 200, headers: { "content-disposition": 'attachment; filename="statement-jane.csv"', "content-type": "text/csv" } });
    }
    return new Response(JSON.stringify({ data: { statement } }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:statement") });
  Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CustomerStatementPanel businessId="business-1" customer={{ id: "customer-1", name: "Jane Wanjiku" }} onClose={vi.fn()} /></QueryClientProvider>);
  return fetchMock;
}

describe("CustomerStatementPanel", () => {
  it("shows opening, period totals, closing and every statement entry", async () => {
    setup();
    expect(await screen.findByText("KES 100.00")).toBeInTheDocument();
    expect(screen.getAllByText("KES 150.00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("KES 40.00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("KES 210.00").length).toBeGreaterThan(0);
    expect(screen.getByText("INV-100")).toBeInTheDocument();
    expect(screen.getByText("QWE123")).toBeInTheDocument();
    expect(screen.getByText("Invoice INV-100 issued")).toBeInTheDocument();
  });

  it("downloads the statement as CSV with the selected range", async () => {
    const user = userEvent.setup();
    const fetchMock = setup();
    await screen.findByText("INV-100");
    await user.type(screen.getByLabelText("Statement from date"), "2026-11-01");
    await user.type(screen.getByLabelText("Statement to date"), "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Download CSV" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/statement/export?format=csv&from=2026-11-01&to=2026-11-30"), expect.objectContaining({ credentials: "include" })));
  });

  it("blocks exports when the date range is inverted", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("INV-100");
    await user.type(screen.getByLabelText("Statement from date"), "2026-12-01");
    await user.type(screen.getByLabelText("Statement to date"), "2026-11-01");
    expect(screen.getByRole("alert")).toHaveTextContent("end date must be on or after");
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  });
});
