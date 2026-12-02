import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useConfirmAccountantImport, useUploadAccountantFile, useMonthEndCloses, useUpdateMonthEndClose, useReviewAccountantEvidence } from "./use-accountant-operations";

function wrapper() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  return ({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
afterEach(()=>vi.unstubAllGlobals());

describe("accountant operations hooks",()=>{
  it("uploads bank and eTIMS source files as multipart without JSON content type",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{batch:{id:"batch-1"}}}),{status:201}));
    vi.stubGlobal("fetch",fetchMock);
    const {result}=renderHook(()=>useUploadAccountantFile("business-1"),{wrapper:wrapper()});
    const file=new File(["Date,Narration\n02/11/2026,Deposit"],"bank.csv",{type:"text/csv"});
    await act(async()=>{await result.current.mutateAsync({file,sourceType:"BANK_STATEMENT"});});
    const init=fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/accountant-imports");
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("sourceType")).toBe("BANK_STATEMENT");
    expect(((init.body as FormData).get("file") as File).name).toBe("bank.csv");
    expect(new Headers(init.headers).has("content-type")).toBe(false);
  });

  it("confirms only the explicit batch ID",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{batch:{id:"batch-9",status:"COMPLETED"}}}),{status:200}));
    vi.stubGlobal("fetch",fetchMock);
    const {result}=renderHook(()=>useConfirmAccountantImport("business-2"),{wrapper:wrapper()});
    await act(async()=>{await result.current.mutateAsync("batch-9");});
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-2/accountant-imports/batch-9/confirm");
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).method).toBe("POST");
  });

  it("loads a month close using workspace and YYYY-MM period",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{period:"2026-11",businesses:[],readyCount:0,closedCount:0}}),{status:200}));
    vi.stubGlobal("fetch",fetchMock);
    const {result}=renderHook(()=>useMonthEndCloses("workspace-1","2026-11"),{wrapper:wrapper()});
    await waitFor(()=>expect(result.current.isSuccess).toBe(true));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/workspaces/workspace-1/month-end-closes?period=2026-11");
  });

  it("updates status with an explicit business, workspace and period",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{status:"IN_REVIEW"}}),{status:200}));
    vi.stubGlobal("fetch",fetchMock);
    const {result}=renderHook(()=>useUpdateMonthEndClose(),{wrapper:wrapper()});
    await act(async()=>{await result.current.mutateAsync({businessId:"business-1",workspaceId:"workspace-1",period:"2026-11",status:"IN_REVIEW",notes:"Bank pending"});});
    const init=fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/month-end-closes/2026-11");
    expect(JSON.parse(String(init.body))).toEqual({workspaceId:"workspace-1",status:"IN_REVIEW",notes:"Bank pending"});
  });
});

  it("posts an explicit evidence review and refreshes month-end data",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:"review-1",status:"CONFIRMED",reviewedAt:"2026-12-01T00:00:00.000Z"}}),{status:200}));
    vi.stubGlobal("fetch",fetchMock);
    const {result}=renderHook(()=>useReviewAccountantEvidence(),{wrapper:wrapper()});
    await act(async()=>{await result.current.mutateAsync({
      businessId:"business-1",period:"2026-11",reviewType:"MPESA_SETTLEMENT",status:"CONFIRMED",
      bankEntryId:"bank-1",matchedMpesaTransactionIds:["receipt-1"],note:"Verified against receipt codes",
    });});
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/businesses/business-1/accountant-operations/reviews");
    const init=fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({period:"2026-11",reviewType:"MPESA_SETTLEMENT",status:"CONFIRMED"});
  });
