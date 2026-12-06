import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportBrandingPanel } from "./ReportBrandingPanel";

vi.mock("@/hooks/use-business-context", () => ({
  useBusinessContext: () => ({
    selectedWorkspaceId: "workspace-1",
    selectedWorkspace: { id: "workspace-1", name: "North Star", role: "OWNER" },
  }),
}));

const branding = {
  workspaceId: "workspace-1", practiceName: "North Star", accentColor: "#123D4A",
  footerNote: null, isDefault: false, updatedAt: "2026-11-28T10:00:00.000Z",
};

afterEach(() => vi.unstubAllGlobals());

function renderPanel(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ReportBrandingPanel /></QueryClientProvider>);
}

describe("ReportBrandingPanel", () => {
  it("previews the practice identity before saving", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { branding } }) });
    renderPanel(fetchMock);
    expect(await screen.findByDisplayValue("North Star")).toBeInTheDocument();
    expect(screen.getByText(/NORTH STAR \/ FINANCIAL REPORTING/i)).toBeInTheDocument();
    expect(screen.getByText(/logos are not supported/i)).toBeInTheDocument();
  });

  it("blocks saving an unreadable accent colour and saves a valid one", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true,
      json: async () => init?.method === "PUT" ? { data: { branding: { ...branding, practiceName: "New Practice", accentColor: "#0B4F6C" } } } : { data: { branding } },
    }));
    renderPanel(fetchMock);
    await screen.findByDisplayValue("North Star");
    const hex = await screen.findByLabelText(/accent colour hex/i);
    fireEvent.change(hex, { target: { value: "#777777" } });
    await waitFor(() => expect(hex).toHaveValue("#777777"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/white header text/i);
    expect(screen.getByRole("button", { name: /save branding/i })).toBeDisabled();
    fireEvent.change(hex, { target: { value: "#0B4F6C" } });
    await user.click(screen.getByRole("button", { name: /save branding/i }));
    await waitFor(() => expect(screen.getByText(/Branding saved/i)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/workspaces/workspace-1/report-branding"),
      expect.objectContaining({ method: "PUT" })
    );
  });
});
