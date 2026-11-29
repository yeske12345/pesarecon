import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExceptionsPage } from "./ExceptionsPage";
import type { ExceptionRecord } from "../hooks/use-exceptions";

vi.mock("@/hooks/use-business-context", () => ({
  useBusinessContext: () => ({
    selectedBusinessId: "business-1",
    selectedBusiness: { id: "business-1", name: "Demo Client Ltd", accessRole: "BUSINESS_ADMIN" },
  }),
}));
vi.mock("@/features/auth/auth-context", () => ({
  useAuth: () => ({ user: { id: "user-1", fullName: "Accountant One" } }),
}));

const baseException = {
  id: "exception-1",
  businessId: "business-1",
  reconciliationRunId: "run-1",
  transactionId: "transaction-12345678",
  invoiceId: null,
  exceptionType: "UNMATCHED_PAYMENT" as const,
  status: "OPEN" as const,
  priority: "HIGH",
  description: "Receipt ABC123 has no matching invoice.",
  resolutionNote: null,
  assignedTo: null,
  assignedToName: null,
  resolvedBy: null,
  createdAt: "2026-11-28T12:00:00.000Z",
  resolvedAt: null,
};

afterEach(() => vi.unstubAllGlobals());

function renderPage(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}><ExceptionsPage /></QueryClientProvider>);
}

describe("ExceptionsPage", () => {
  it("loads real business-scoped exceptions without synthetic demo rows", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { exceptions: [baseException] } }),
    });
    renderPage(fetchMock);

    expect(await screen.findByText("Receipt ABC123 has no matching invoice.")).toBeInTheDocument();
    expect(screen.getByText("HIGH")).toBeInTheDocument();
    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    expect(screen.queryByText(/synthetic/i)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/businesses/business-1/exceptions"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("shows the recorded resolution note on a resolved exception", async () => {
    const resolvedException: ExceptionRecord = {
      ...baseException,
      status: "RESOLVED",
      resolutionNote: "The reversal was linked to the original payment. No effective invoice allocations remain to review.",
      resolvedBy: null,
      resolvedAt: "2026-11-29T12:00:00.000Z",
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { exceptions: [resolvedException] } }),
    });
    renderPage(fetchMock);

    expect(await screen.findByText(/Resolution: The reversal was linked to the original payment/)).toBeInTheDocument();
    expect(screen.getByText("No further actions")).toBeInTheDocument();
  });

  it("assigns a case to the current accountant and resolves it with an audit note", async () => {
    const user = userEvent.setup();
    let current: ExceptionRecord = { ...baseException };
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/exceptions/exception-1/assign") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ assignedTo: "user-1" });
        current = { ...current, assignedTo: "user-1", assignedToName: "Accountant One", status: "IN_REVIEW" };
        return { ok: true, json: async () => ({ data: { exception: current } }) };
      }
      if (url.includes("/exceptions/exception-1/resolve") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ note: "Checked the receipt against the client records." });
        current = { ...current, status: "RESOLVED", resolutionNote: "Checked the receipt against the client records.", resolvedBy: "user-1" };
        return { ok: true, json: async () => ({ data: { exception: current } }) };
      }
      return { ok: true, json: async () => ({ data: { exceptions: [current] } }) };
    });
    renderPage(fetchMock);

    await user.click(await screen.findByRole("button", { name: "Assign to me" }));
    await waitFor(() => expect(screen.getByText("IN REVIEW")).toBeInTheDocument());
    expect(screen.getByText("Accountant One")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Resolution note for exception-1"), "Checked the receipt against the client records.");
    await user.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(screen.getByText("RESOLVED")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/businesses/business-1/exceptions/exception-1/resolve"),
      expect.objectContaining({ method: "POST" }),
    );
  }, 15_000);

  it("dismisses a case with a required note", async () => {
    const user = userEvent.setup();
    let current: ExceptionRecord = { ...baseException };
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/exceptions/exception-1/dismiss") && init?.method === "POST") {
        current = { ...current, status: "DISMISSED", resolutionNote: "Confirmed as a legitimate duplicate entry." };
        return { ok: true, json: async () => ({ data: { exception: current } }) };
      }
      return { ok: true, json: async () => ({ data: { exceptions: [current] } }) };
    });
    renderPage(fetchMock);

    await screen.findByText("Receipt ABC123 has no matching invoice.");
    await user.type(screen.getByLabelText("Resolution note for exception-1"), "Confirmed as a legitimate duplicate entry.");
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByText("DISMISSED")).toBeInTheDocument());
  });
});
