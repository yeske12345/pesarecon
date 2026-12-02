import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { ReconciliationPage } from "./ReconciliationPage";

function installApi(){
  const requests:Array<{url:string;method:string;headers:Headers;body:string|null}> = [];
  let proposalStatus="SUGGESTED";
  let runs=[{id:"run-1",businessId:"biz-1",initiatedBy:"user-1",status:"COMPLETED",idempotencyKey:"run-key-1",rulesVersion:"v1",periodStart:null,periodEnd:null,transactionCount:1,invoiceCount:1,matchedCount:0,suggestedCount:1,unmatchedCount:0,startedAt:"2026-11-28T08:00:00.000Z",completedAt:"2026-11-28T08:00:01.000Z"}];
  const detail=(run=runs[0]!)=>({run,proposals:[{id:"proposal-1",transactionId:"transaction-1",invoiceId:"invoice-1",proposedAmountMinor:"5000",matchRule:"COMBINED_EVIDENCE",confidence:"MEDIUM",status:proposalStatus,explanation:{reasons:["Amount and payer evidence agree; review before allocating."]},transaction:{receiptCode:"RCP-100",accountReference:"INV-100",payerName:"Jane Wanjiku",transactionAt:"2026-11-10T08:00:00.000Z"},invoice:{invoiceNumber:"INV-100",paymentReference:"INV-100",customerName:"Jane Wanjiku",amountDueMinor:"10000",projectedOutstandingMinor:"10000",dueDate:"2026-11-30"},createdAt:"2026-11-28T08:00:00.000Z"}],results:[{id:"result-1",transactionId:"transaction-1",invoiceId:null,outcome:"SUGGESTED",reasonCode:"COMBINED_EVIDENCE",reason:"The invoice retains an outstanding balance after automatically accepted match proposals.",proposedMatchCount:1,outstandingMinor:null,sourceSnapshot:{},explanation:{},createdAt:"2026-11-28T08:00:00.000Z"}]});
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL,init:RequestInit={})=>{
    const url=new URL(String(input),"http://localhost");const headers=new Headers(init.headers);const method=init.method??"GET";requests.push({url:url.pathname+url.search,method,headers,body:typeof init.body==="string"?init.body:null});
    let data:unknown;
    if(url.pathname==="/api/v1/workspaces")data={workspaces:[{id:"workspace-1",name:"Test Workspace",role:"OWNER",createdAt:"2026-11-01T00:00:00.000Z"}]};
    else if(url.pathname==="/api/v1/workspaces/workspace-1/businesses")data={businesses:[{id:"biz-1",workspaceId:"workspace-1",name:"Live Client",registrationNumber:null,currency:"KES",isActive:true,role:"WORKSPACE_OWNER"}]};
    else if(url.pathname==="/api/v1/businesses/biz-1/reconciliation-runs"&&method==="POST"){
      const run={...runs[0]!,id:"run-2",idempotencyKey:headers.get("idempotency-key")??"",startedAt:"2026-11-28T09:00:00.000Z"};runs=[run,...runs];data=detail(run);
    }else if(url.pathname==="/api/v1/businesses/biz-1/reconciliation-runs")data={runs,total:runs.length};
    else if(url.pathname.endsWith("/proposals/proposal-1/accept")){proposalStatus="MANUALLY_ACCEPTED";data={allocation:{id:"allocation-1"}};}
    else if(url.pathname.endsWith("/proposals/proposal-1/reject")){proposalStatus="REJECTED";data={proposalId:"proposal-1",status:"REJECTED"};}
    else if(url.pathname.startsWith("/api/v1/businesses/biz-1/reconciliation-runs/"))data=detail(runs.find(run=>url.pathname.endsWith(run.id))??runs[0]!);
    else return new Response(JSON.stringify({error:{message:"Not found"}}),{status:404,headers:{"content-type":"application/json"}});
    return new Response(JSON.stringify({data}),{status:200,headers:{"content-type":"application/json"}});
  }));
  return requests;
}
afterEach(()=>vi.unstubAllGlobals());
describe("ReconciliationPage",()=>{
  it("blocks a rapid second run even after the first request succeeds",async()=>{
    const requests=installApi();const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    render(<QueryClientProvider client={client}><MemoryRouter><BusinessContextProvider><ReconciliationPage/></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Run explainable payment-to-invoice matching for Live Client");
    const runButton=screen.getByRole("button",{name:/^Run$/i});
    fireEvent.click(runButton);
    await waitFor(()=>expect(requests.filter(request=>request.url.startsWith("/api/v1/businesses/biz-1/reconciliation-runs")&&request.method==="POST")).toHaveLength(1));
    await new Promise(resolve=>setTimeout(resolve,100));
    fireEvent.click(runButton);
    await new Promise(resolve=>setTimeout(resolve,5100));
    expect(requests.filter(request=>request.url.startsWith("/api/v1/businesses/biz-1/reconciliation-runs")&&request.method==="POST")).toHaveLength(1);
  },15_000);

  it("loads persisted run details and accepts a suggestion through the API",async()=>{
    const user=userEvent.setup();const requests=installApi();const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    render(<QueryClientProvider client={client}><MemoryRouter><BusinessContextProvider><ReconciliationPage/></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
    await user.click(screen.getByRole("tab",{name:"Run history"}));
    expect(await screen.findByText("COMPLETED", {}, { timeout: 10_000 })).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Open"}));
    expect(await screen.findByText("Amount and payer evidence agree; review before allocating.")).toBeInTheDocument();
    expect(screen.getByText("RCP-100")).toBeInTheDocument();
    expect(screen.getByText("INV-100", { selector: "p.text-sm" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab",{name:"Results"}));
    expect(await screen.findByText("The invoice retains an outstanding balance because no suggested payment has been approved and allocated.")).toBeInTheDocument();
    expect(screen.queryByText("The invoice retains an outstanding balance after automatically accepted match proposals.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab",{name:"Run details"}));
    await user.click(screen.getByRole("button",{name:/Accept and allocate/i}));
    await waitFor(()=>expect(requests.some(request=>request.url.endsWith("/proposals/proposal-1/accept")&&request.method==="POST"&&Boolean(request.headers.get("idempotency-key")))).toBe(true));
  }, 15_000);
});
