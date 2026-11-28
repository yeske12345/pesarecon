import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { DashboardPage } from "./DashboardPage";

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessContextProvider>
          <DashboardPage />
        </BusinessContextProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("DashboardPage", () => {
  it("shows realistic figures with a clear synthetic-data notice", async () => {
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Reconciliation Dashboard" })
    ).toBeInTheDocument();
    expect(screen.getByText("Demonstration Data Active")).toBeInTheDocument();
    expect(screen.getByText(/synthetic demonstration records for UI preview only/i)).toBeInTheDocument();
    expect(await screen.findByText("KES 1,845,200.00")).toBeInTheDocument();
    expect(await screen.findByText("KES 1,582,000.00")).toBeInTheDocument();
  });

  it("identifies the metrics section and marks each figure as demo data", async () => {
    renderDashboard();

    expect(await screen.findByLabelText("Key Financial Metrics")).toBeInTheDocument();
    expect(screen.getAllByText("DEMO")).toHaveLength(4);
  });
});
