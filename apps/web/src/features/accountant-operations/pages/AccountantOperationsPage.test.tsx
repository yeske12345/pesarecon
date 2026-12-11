import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountantOperationsPage } from "./AccountantOperationsPage";

const mocks=vi.hoisted(()=>({
  useAccountantImports:vi.fn(),useAccountantImport:vi.fn(),useAccountantReconciliation:vi.fn(),useReviewAccountantEvidence:vi.fn(),
  useMonthEndCloses:vi.fn(),useUpdateMonthEndClose:vi.fn(),useUploadAccountantFile:vi.fn(),useConfirmAccountantImport:vi.fn(),
  useBankReconciliation:vi.fn(),useConfirmBankMatch:vi.fn(),useUnlinkBankMatch:vi.fn(),
}));
const context=vi.hoisted(()=>({business:{accessRole:"BUSINESS_ADMIN",id:"business-1",name:"Acacia Hardware"},workspaceId:"workspace-1"}));
vi.mock("@/hooks/use-business-context",()=>({useBusinessContext:()=>({
  selectedBusiness:context.business,selectedBusinessId:"business-1",selectedWorkspaceId:context.workspaceId,
  isLoading:false,isUnavailable:false,retryBusinessDirectory:vi.fn(),
})}));
vi.mock("../hooks/use-accountant-operations",()=>({
  useAccountantImports:mocks.useAccountantImports,useAccountantImport:mocks.useAccountantImport,
  useAccountantReconciliation:mocks.useAccountantReconciliation,useMonthEndCloses:mocks.useMonthEndCloses,
  useUpdateMonthEndClose:mocks.useUpdateMonthEndClose,useUploadAccountantFile:mocks.useUploadAccountantFile,
  useReviewAccountantEvidence:mocks.useReviewAccountantEvidence,
  useConfirmAccountantImport:mocks.useConfirmAccountantImport,
  useBankReconciliation:mocks.useBankReconciliation,useConfirmBankMatch:mocks.useConfirmBankMatch,useUnlinkBankMatch:mocks.useUnlinkBankMatch,
}));
vi.mock("../hooks/use-close-workflow",()=>({
  useWorkspaceCloseAssignees:()=>({data:[],isPending:false,isError:false}),
  useCloseWorkload:()=>({data:[],isPending:false,isError:false}),
}));
beforeEach(()=>{
  mocks.useAccountantImports.mockReturnValue({data:[],isPending:false,isError:false,refetch:vi.fn()});
  mocks.useAccountantImport.mockReturnValue({data:undefined,isPending:false,isError:false,refetch:vi.fn()});
  mocks.useAccountantReconciliation.mockReturnValue({data:{period:"2026-11",bankEntryCount:0,etimsRecordCount:0,findings:[]},isPending:false,isError:false,refetch:vi.fn()});
  mocks.useMonthEndCloses.mockReturnValue({data:{period:"2026-11",businesses:[],readyCount:0,closedCount:0},isPending:false,isError:false,refetch:vi.fn()});
  mocks.useUpdateMonthEndClose.mockReturnValue({mutateAsync:vi.fn(),isPending:false,isError:false});
  mocks.useUploadAccountantFile.mockReturnValue({mutateAsync:vi.fn(),isPending:false});
  mocks.useConfirmAccountantImport.mockReturnValue({mutateAsync:vi.fn(),isPending:false});
  mocks.useReviewAccountantEvidence.mockReturnValue({mutateAsync:vi.fn(),isPending:false});
  mocks.useBankReconciliation.mockReturnValue({data:{period:"2026-11",bankEntries:[],invoices:[],expenses:[],matches:[],suggestions:[]},isPending:false,isError:false,refetch:vi.fn()});
  mocks.useConfirmBankMatch.mockReturnValue({mutateAsync:vi.fn(),isPending:false});
  mocks.useUnlinkBankMatch.mockReturnValue({mutateAsync:vi.fn(),isPending:false});
});
describe("AccountantOperationsPage",()=>{
  it("shows bank, eTIMS and month-end workflows with synthetic sample files",async()=>{
    const {default:userEvent}=await import("@testing-library/user-event");
    const user=userEvent.setup();render(<AccountantOperationsPage/>);
    expect(screen.getByRole("heading",{name:"Bank & eTIMS"})).toBeInTheDocument();
    expect(screen.getByRole("tab",{name:/Bank & eTIMS/})).toBeInTheDocument();
    expect(screen.getByRole("tab",{name:/Month-end close/})).toBeInTheDocument();
    await user.click(screen.getByRole("tab",{name:/How it works/}));
    expect(screen.getByRole("link",{name:"Synthetic bank sample"})).toHaveAttribute("href","/sample-bank-statement.csv");
  });
  it("renders the practice-wide month-end tab",async()=>{
    const {default: userEvent}=await import("@testing-library/user-event");
    const user=userEvent.setup();render(<AccountantOperationsPage/>);
    await user.click(screen.getByRole("tab",{name:/Month-end close/}));
    expect(screen.getByText("Practice month-end")).toBeInTheDocument();
    expect(screen.getByText("No client businesses in this workspace")).toBeInTheDocument();
  });
  it("does not offer write actions to a read-only viewer",async()=>{
    context.business={accessRole:"VIEWER",id:"business-1",name:"Acacia Hardware"};
    const {default:userEvent}=await import("@testing-library/user-event");
    const user=userEvent.setup();render(<AccountantOperationsPage/>);
    await user.click(screen.getByRole("tab",{name:/Month-end close/}));
    expect(screen.getByText(/read-only access/)).toBeInTheDocument();
    context.business={accessRole:"BUSINESS_ADMIN",id:"business-1",name:"Acacia Hardware"};
  });
});
