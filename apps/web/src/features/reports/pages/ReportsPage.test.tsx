import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { ReportsPage } from "./ReportsPage";

const originalCreateObjectURL = window.URL.createObjectURL;
const originalRevokeObjectURL = window.URL.revokeObjectURL;
afterEach(() => {
  vi.unstubAllGlobals();
  if (originalCreateObjectURL) Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
  else Reflect.deleteProperty(window.URL, "createObjectURL");
  if (originalRevokeObjectURL) Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
  else Reflect.deleteProperty(window.URL, "revokeObjectURL");
});

describe("ReportsPage", () => {
  it("uses live business totals and downloads the selected report as CSV", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/v1/workspaces") return new Response(JSON.stringify({ data: { workspaces: [{ id: "workspace-1", name: "Workspace", role: "OWNER", createdAt: "2026-11-01T00:00:00.000Z" }] } }), { status: 200 });
      if (url.pathname === "/api/v1/workspaces/workspace-1/businesses") return new Response(JSON.stringify({ data: { businesses: [{ id: "biz-1", workspaceId: "workspace-1", name: "Live Client", registrationNumber: null, currency: "KES", isActive: true, role: "WORKSPACE_OWNER" }] } }), { status: 200 });
      if (url.pathname === "/api/v1/businesses/biz-1/dashboard") return new Response(JSON.stringify({ data: { summary: { businessId: "biz-1", periodLabel: "All time", totalImportedMinor: "100000", reversedMinor: "5000", matchedMinor: "75000", unmatchedMinor: "15000", outstandingInvoicesMinor: "25000", partialInvoicesCount: 2, overpaymentsMinor: "10000", openExceptionsCount: 3, completionBasisPoints: 7500 }, recentTransactions: [], openExceptions: [] } }), { status: 200 });
      if (url.pathname === "/api/v1/businesses/biz-1/reports/SUMMARY/export") return new Response("Metric,Value\\r\\nImported,KES 1000.00", { status: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="ujumu-summary-all-time.csv"' } });
      return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:report") });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><BusinessContextProvider><ReportsPage /></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText("KES 1,000.00")).toBeInTheDocument();
    expect(await screen.findByText("KES 750.00")).toBeInTheDocument();
    expect(await screen.findByText("KES 50.00")).toBeInTheDocument();
    expect(screen.getByText("Gross Imported Volume")).toBeInTheDocument();
    expect(screen.getByText("Reversed Volume")).toBeInTheDocument();
    expect(screen.getByText("Live Summary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "XLSX" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "CSV" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/reports/SUMMARY/export?format=csv"), expect.objectContaining({ credentials: "include" })));
    expect(await screen.findByRole("status")).toHaveTextContent("Downloaded ujumu-summary-all-time.csv.");
    expect(screen.queryByText("DEMO")).not.toBeInTheDocument();
    await new Promise((resolve) => window.setTimeout(resolve, 1_050));
  });

  it("disables exports when no client business is selected", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { workspaces: [] } }), { status: 200 })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><BusinessContextProvider><ReportsPage /></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    await screen.findByRole("heading", { name: "Add a client business to view reports" });
    expect(screen.getByRole("link", { name: "Go to Client Businesses" })).toHaveAttribute("href", "/businesses");
    expect(screen.getByRole("button", { name: "CSV" })).toBeDisabled();
  });
});
