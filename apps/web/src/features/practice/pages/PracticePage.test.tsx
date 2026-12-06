import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PracticePage } from "./PracticePage";

vi.mock("@/hooks/use-business-context", () => ({
  useBusinessContext: () => ({
    selectedWorkspaceId: "workspace-1",
    selectedWorkspace: { id: "workspace-1", name: "North Star Accountants", role: "OWNER" },
    businesses: [{ id: "business-1", name: "Demo Client Ltd" }],
    setSelectedBusinessId: vi.fn(),
  }),
}));

const activity = {
  clients: [{
    businessId: "business-1", businessName: "Demo Client Ltd", lastActivityAt: "2026-11-28T10:00:00.000Z",
    openExceptions: 2, lastReconciliationAt: "2026-11-28T09:00:00.000Z", lastImportAt: "2026-11-27T09:00:00.000Z",
  }],
  events: [{
    id: "event-1", businessId: "business-1", businessName: "Demo Client Ltd", action: "RECONCILIATION_RUN_COMPLETED",
    entityType: "RECONCILIATION_RUN", entityId: "run-1", actorName: "Accountant One", createdAt: "2026-11-28T10:00:00.000Z", requestId: "req-1",
  }],
};
const analytics = {
  workspaceId: "workspace-1", workspaceName: "North Star Accountants", from: null, to: null,
  businesses: [{
    businessId: "business-1", businessName: "Demo Client Ltd", currency: "KES", paymentVolumeMinor: "10000",
    allocatedMinor: "5000", unallocatedMinor: "5000", outstandingInvoicesMinor: "3000", openExceptions: 2, reconciliationRuns: 1, lastReconciliationAt: "2026-11-28T09:00:00.000Z",
  }],
  totals: { paymentVolumeMinor: "10000", allocatedMinor: "5000", unallocatedMinor: "5000", outstandingInvoicesMinor: "3000", openExceptions: 2, reconciliationRuns: 1 },
  exceptionBreakdown: [{ type: "UNPAID_INVOICE", count: 2 }],
};

afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    headers: { get: () => null },
    json: async () => ({ data: String(url).includes("/activity") ? activity : analytics }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><PracticePage /></QueryClientProvider>);
  return fetchMock;
}

describe("PracticePage", () => {
  it("shows accessible clients in the practice overview", async () => {
    renderPage();
    expect(await screen.findByText("Demo Client Ltd")).toBeInTheDocument();
    expect(screen.getByText("Accessible clients")).toBeInTheDocument();
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);
  });

  it("filters activity and shows safe event metadata", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Demo Client Ltd");
    await user.click(screen.getByRole("tab", { name: /activity/i }));
    expect(await screen.findByText(/reconciliation run completed/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /view reconciliation run completed detail/i }));
    expect(screen.getByText("req-1")).toBeInTheDocument();
    expect(screen.getByText(/payloads are never shown/i)).toBeInTheDocument();
  });
});
