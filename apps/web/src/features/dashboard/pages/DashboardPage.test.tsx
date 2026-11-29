import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { DashboardPage } from "./DashboardPage";

const dashboard={summary:{businessId:"biz-1",periodLabel:"All time",totalImportedMinor:"184520000",reversedMinor:"0",matchedMinor:"158200000",unmatchedMinor:"26320000",outstandingInvoicesMinor:"52000000",partialInvoicesCount:4,overpaymentsMinor:"1200000",openExceptionsCount:3,completionBasisPoints:8575},recentTransactions:[],openExceptions:[]};
function installApi(){
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
    const url=new URL(String(input),"http://localhost");
    if(url.pathname==="/api/v1/workspaces")return new Response(JSON.stringify({data:{workspaces:[{id:"workspace-1",name:"Test Workspace",role:"OWNER",createdAt:"2026-11-01T00:00:00.000Z"}]}}),{status:200,headers:{"content-type":"application/json"}});
    if(url.pathname==="/api/v1/workspaces/workspace-1/businesses")return new Response(JSON.stringify({data:{businesses:[{id:"biz-1",workspaceId:"workspace-1",name:"Live Client",registrationNumber:null,currency:"KES",isActive:true,role:"WORKSPACE_OWNER"}]}}),{status:200,headers:{"content-type":"application/json"}});
    if(url.pathname==="/api/v1/businesses/biz-1/dashboard")return new Response(JSON.stringify({data:dashboard}),{status:200,headers:{"content-type":"application/json"}});
    return new Response(JSON.stringify({error:{message:"Not found"}}),{status:404,headers:{"content-type":"application/json"}});
  }));
}
function renderDashboard(){
  const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={queryClient}><MemoryRouter><BusinessContextProvider><DashboardPage/></BusinessContextProvider></MemoryRouter></QueryClientProvider>);
}
afterEach(()=>vi.unstubAllGlobals());
describe("DashboardPage",()=>{
  it("loads server-calculated figures for the selected live business",async()=>{
    installApi();renderDashboard();
    expect(await screen.findByRole("heading",{name:"Reconciliation Dashboard"})).toBeInTheDocument();
    expect(await screen.findByText("KES 1,845,200.00")).toBeInTheDocument();
    expect(await screen.findByText("KES 1,582,000.00")).toBeInTheDocument();
    expect(screen.getByText("Reversed Payments")).toBeInTheDocument();
    expect(screen.getByText("Live Data")).toBeInTheDocument();
    expect(screen.queryByText("Demonstration Data Active")).not.toBeInTheDocument();
    expect(screen.queryByText("DEMO")).not.toBeInTheDocument();
  });
  it("labels the metrics section for assistive technology",async()=>{
    installApi();renderDashboard();
    expect(await screen.findByLabelText("Key Financial Metrics")).toBeInTheDocument();
  });
});
