import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBusinessDirectory } from "./use-business-directory";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useBusinessDirectory", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads active and archived businesses across every workspace so archived data can be restored", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { workspaces: [
        { id: "workspace-1", name: "Practice", role: "OWNER", createdAt: "2026-11-28T00:00:00.000Z" },
        { id: "workspace-2", name: "Second Practice", role: "MEMBER", createdAt: "2026-11-29T00:00:00.000Z" },
      ] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { businesses: [{ id: "business-1", workspaceId: "workspace-1", name: "Client One", businessType: "Retail", registrationNumber: null, currency: "KES", timezone: "Africa/Nairobi", isActive: true, role: "BUSINESS_ADMIN", createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z" }] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { businesses: [{ id: "business-2", workspaceId: "workspace-2", name: "Client Two", businessType: "Services", registrationNumber: null, currency: "KES", timezone: "Africa/Nairobi", isActive: true, role: "ACCOUNTANT", createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z" }, { id: "business-archived", workspaceId: "workspace-2", name: "Old Client", businessType: "Services", registrationNumber: null, currency: "KES", timezone: "Africa/Nairobi", isActive: false, role: "BUSINESS_ADMIN", createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z" }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useBusinessDirectory(), { wrapper });
    await waitFor(() => expect(result.current.businessesQuery.isSuccess).toBe(true));

    expect(result.current.workspaceId).toBe("workspace-1");
    expect(result.current.businessesQuery.data).toEqual([
      expect.objectContaining({ id: "business-1", name: "Client One", workspaceId: "workspace-1", workspaceRole: "OWNER", isActive: true }),
      expect.objectContaining({ id: "business-2", name: "Client Two", workspaceId: "workspace-2", workspaceRole: "MEMBER", isActive: true }),
      expect.objectContaining({ id: "business-archived", name: "Old Client", isActive: false }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/workspaces/workspace-1/businesses");
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain("/workspaces/workspace-2/businesses");
  });
});
