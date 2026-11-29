import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBusinessMembers, useWorkspaceMembers } from "./use-business-members";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("business membership queries", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads assigned business members from the selected business endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { members: [{ userId: "u1", email: "a@example.test", fullName: "Accountant A", role: "ACCOUNTANT" }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useBusinessMembers("business-1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ userId: "u1", email: "a@example.test", fullName: "Accountant A", role: "ACCOUNTANT" }]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/members");
  });

  it("loads eligible workspace members for the business member picker", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { members: [{ userId: "u2", email: "b@example.test", fullName: "Workspace Member", role: "MEMBER" }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useWorkspaceMembers("business-1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]).toMatchObject({ userId: "u2", role: "MEMBER" });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/eligible-members");
  });
});
