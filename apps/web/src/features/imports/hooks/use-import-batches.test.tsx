import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCancelImport, useConfirmImport, useImportBatches, useImportDetails, useUploadStatement, useValidateImport, useResolvePotentialDuplicate } from "./use-import-batches";

const batch = { id: "batch-1", businessId: "business-1", paymentAccountId: "account-1", importType: "MPESA_TRANSACTIONS", originalFilename: "statement.csv", fileSizeBytes: 30, status: "UPLOADED", totalRows: 1, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0, sourceHeaders: ["Receipt", "Amount"], worksheetName: null, createdAt: "2026-11-28T00:00:00.000Z", completedAt: null };
function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("import batch hooks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the selected business import history from the API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { imports: [batch] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useImportBatches("business-1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.originalFilename).toBe("statement.csv");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/imports");
  });

  it("uploads a statement as multipart FormData without setting a JSON content type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { batch, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }] } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useUploadStatement("business-1"), { wrapper: createWrapper() });
    const file = new File(["Receipt,Amount\nQX123,1500\n"], "statement.csv", { type: "text/csv" });
    await act(async () => { await result.current.mutateAsync({ file, paymentAccountId: "account-1" }); });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("paymentAccountId")).toBe("account-1");
    expect(((init.body as FormData).get("file") as File).name).toBe("statement.csv");
    expect(new Headers(init.headers).has("content-type")).toBe(false);
  });

  it("saves a column mapping and requests row validation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { batch: { ...batch, status: "READY_FOR_CONFIRMATION" }, previewRows: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useValidateImport("business-1"), { wrapper: createWrapper() });
    await act(async () => { await result.current.mutateAsync({ batchId: "batch-1", mapping: { receiptCode: 0, paidIn: 1 } }); });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/imports/batch-1/mapping");
    expect(JSON.parse(String(init.body))).toEqual({ mapping: { receiptCode: 0, paidIn: 1 } });
  });

  it("records the human decision for a possible duplicate row", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { batch: { ...batch, possibleDuplicateRows: 0 } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useResolvePotentialDuplicate("business-1"), { wrapper: createWrapper() });
    await act(async () => { await result.current.mutateAsync({ batchId: "batch-1", rowId: "row-1", decision: "SKIP" }); });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/rows/row-1/duplicate-resolution");
    expect(JSON.parse(String(init.body))).toEqual({ decision: "SKIP" });
  });

  it("confirms a validated import through the business-scoped API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { batch: { ...batch, status: "COMPLETED" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useConfirmImport("business-1"), { wrapper: createWrapper() });
    await act(async () => { await result.current.mutateAsync("batch-1"); });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/imports/batch-1/confirm");
  });

  it("loads a selected import preview and cancels an unprocessed batch", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { batch, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { batch: { ...batch, status: "CANCELLED" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const wrapper = createWrapper();
    const details = renderHook(() => useImportDetails("business-1", "batch-1"), { wrapper });
    await waitFor(() => expect(details.result.current.isSuccess).toBe(true));
    expect(details.result.current.data?.previewRows[0]?.values[0]).toBe("QX123");
    const cancel = renderHook(() => useCancelImport("business-1"), { wrapper });
    await act(async () => { await cancel.result.current.mutateAsync("batch-1"); });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/businesses/business-1/imports/batch-1/cancel");
  });
});
