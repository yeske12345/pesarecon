import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useArchiveCustomer, useCreateCustomer, useCustomers, useRestoreCustomer, useUpdateCustomer } from "./use-customers";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("customer API hooks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads customer search results scoped to the selected business", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { customers: [{ id: "customer-1", name: "Jane" }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCustomers("business-1", "Jane W", false), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/customers?search=Jane+W&includeArchived=false");
  });

  it("sends create, update, archive and restore mutations to business-scoped routes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { customer: { id: "customer-1" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const create = renderHook(() => useCreateCustomer("business-1"), { wrapper });
    await act(async () => { await create.result.current.mutateAsync({ name: "Jane", phone: null, email: null, externalReference: null }); });
    const update = renderHook(() => useUpdateCustomer("business-1"), { wrapper });
    await act(async () => { await update.result.current.mutateAsync({ customerId: "customer-1", changes: { name: "Jane Wanjiku" } }); });
    const archive = renderHook(() => useArchiveCustomer("business-1"), { wrapper });
    await act(async () => { await archive.result.current.mutateAsync("customer-1"); });
    const restore = renderHook(() => useRestoreCustomer("business-1"), { wrapper });
    await act(async () => { await restore.result.current.mutateAsync("customer-1"); });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/customers");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/businesses/business-1/customers/customer-1");
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain("/businesses/business-1/customers/customer-1/archive");
    expect(String(fetchMock.mock.calls[3]?.[0])).toContain("/businesses/business-1/customers/customer-1/restore");
  });
});
