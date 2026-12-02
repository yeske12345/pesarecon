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

  it("waits for authentication before loading the workspace directory", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { workspaces: [
        { id: "workspace-1", name: "Practice", role: "OWNER", createdAt: "2026-11-28T00:00:00.000Z" },
      ] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { businesses: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useBusinessDirectory(undefined, enabled),
      { initialProps: { enabled: false }, wrapper }
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.workspacesQuery.isPending).toBe(true);

    rerender({ enabled: true });
    await waitFor(() => expect(result.current.businessesQuery.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/workspaces");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/workspaces/workspace-1/businesses");
  });

  it("loads only the selected practice so client records stay isolated by account", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { workspaces: [
        { id: "workspace-1", name: "Practice", role: "OWNER", createdAt: "2026-11-28T00:00:00.000Z" },
        { id: "workspace-2", name: "Second Practice", role: "MEMBER", createdAt: "2026-11-29T00:00:00.000Z" },
      ] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { businesses: [{ id: "business-1", workspaceId: "workspace-1", name: "Client One", businessType: "Retail", registrationNumber: null, currency: "KES", timezone: "Africa/Nairobi", isActive: true, role: "BUSINESS_ADMIN", createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z" }] } }), { status: 200 }))
;
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useBusinessDirectory(), { wrapper });
    await waitFor(() => expect(result.current.businessesQuery.isSuccess).toBe(true));

    expect(result.current.workspaceId).toBe("workspace-1");
    expect(result.current.businessesQuery.data).toEqual([
      expect.objectContaining({ id: "business-1", name: "Client One", workspaceId: "workspace-1", workspaceRole: "OWNER", isActive: true }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/workspaces/workspace-1/businesses");
  });
});
