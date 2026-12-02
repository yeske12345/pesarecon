import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { AccountantOperationsService } from "./accountant-operations.service.js";

const workspaceId="11111111-1111-4111-8111-111111111111";
const businessId="22222222-2222-4222-8222-222222222222";
const batchId="33333333-3333-4333-8333-333333333333";
const closeSummary={
  businessId,businessName:"Acacia Hardware",status:"IN_REVIEW" as const,notes:null,signedOffAt:null,
  readiness:{ready:false,blockers:[{code:"BANK_STATEMENT_MISSING",label:"Bank statement has not been imported."}]},
  counts:{mpesaTransactions:3,bankStatements:0,etimsSalesReports:1,etimsPurchaseReports:1,bankEntries:0,unmatchedBankEntries:0,etimsRecords:5,etimsReviewFindings:0,openExceptions:0,bankBalanceMismatches:0,rejectedImportRows:0},
};
function multipartUpload(sourceType="BANK_STATEMENT",filename="bank.csv",content="Account Name: Demo\nDate,Narration,Reference,Debit,Credit,Running Balance\n02/11/2026,MPESA PAYBILL SETTLEMENT 123,ABC123,,100.00,100.00\n") {
  const boundary="----UjumuTestBoundary";
  const body=Buffer.from(
    "--"+boundary+"\r\n"+
    "Content-Disposition: form-data; name=\"sourceType\"\r\n\r\n"+
    sourceType+"\r\n"+
    "--"+boundary+"\r\n"+
    "Content-Disposition: form-data; name=\"file\"; filename=\""+filename+"\"\r\n"+
    "Content-Type: text/csv\r\n\r\n"+
    content+"\r\n"+
    "--"+boundary+"--\r\n",
  );
  return {body,contentType:"multipart/form-data; boundary="+boundary};
}
function setup() {
  const authService:AuthService={
    async register(){throw new Error("not used");},async login(){throw new Error("not used");},
    async authenticateSession(token){if(token==="session")return {userId:"user-a",sessionId:"session-a"};throw new Error("invalid session");},
    async logout(){},async getCurrentUser(){throw new Error("not used");},
  };
  const accountantOperationsService:AccountantOperationsService={
    upload:vi.fn().mockResolvedValue({batch:{id:batchId,status:"UPLOADED",totalRows:1},previewRows:[],balanceSummary:null}),
    list:vi.fn().mockResolvedValue([]),get:vi.fn().mockResolvedValue({batch:{id:batchId},rows:[]}),
    confirm:vi.fn().mockResolvedValue({id:batchId,status:"COMPLETED"}),
    reconcile:vi.fn().mockResolvedValue({period:"2026-11",findings:[],mpesaSettlementFindings:[]}),
    reviewEvidence:vi.fn().mockResolvedValue({id:"review-1",status:"CONFIRMED",reviewedAt:"2026-12-01T00:00:00.000Z"}),
    closeOverview:vi.fn().mockResolvedValue([closeSummary]),
    updateClose:vi.fn().mockResolvedValue({businessId,period:"2026-11",status:"IN_REVIEW",readiness:closeSummary.readiness}),
  };
  const appPromise=buildApp({env:loadEnv({NODE_ENV:"test",LOG_LEVEL:"silent"}),logger:false,authService,accountantOperationsService});
  return {appPromise,accountantOperationsService};
}
describe("accountant operations routes",()=>{
  it("requires authentication for imports",async()=>{
    const {appPromise}=setup();const app=await appPromise;
    try {
      const form=multipartUpload();
      const response=await app.inject({method:"POST",url:"/api/v1/businesses/"+businessId+"/accountant-imports",headers:{"content-type":form.contentType},payload:form.body});
      expect(response.statusCode).toBe(401);
    } finally {await app.close();}
  });
  it("routes an authenticated bank statement upload to the service",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const form=multipartUpload();
      const response=await app.inject({method:"POST",url:"/api/v1/businesses/"+businessId+"/accountant-imports",headers:{cookie:SESSION_COOKIE_NAME+"=session","content-type":form.contentType},payload:form.body});
      expect(response.statusCode).toBe(201);
      expect(response.json().data.batch).toMatchObject({id:batchId,status:"UPLOADED"});
      expect(accountantOperationsService.upload).toHaveBeenCalledWith(expect.objectContaining({businessId,userId:"user-a",sourceType:"BANK_STATEMENT",filename:"bank.csv"}));
    } finally {await app.close();}
  });
  it("rejects a PDF instead of attempting unsafe parsing",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const form=multipartUpload("ETIMS_SALES","report.pdf","not really a PDF");
      const response=await app.inject({method:"POST",url:"/api/v1/businesses/"+businessId+"/accountant-imports",headers:{cookie:SESSION_COOKIE_NAME+"=session","content-type":form.contentType.replace("text/csv","application/pdf")},payload:form.body});
      expect(response.statusCode).toBe(400);
      expect(accountantOperationsService.upload).not.toHaveBeenCalled();
    } finally {await app.close();}
  });
  it("returns period-scoped reconciliation findings",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const response=await app.inject({method:"GET",url:"/api/v1/businesses/"+businessId+"/accountant-operations/reconciliation?period=2026-11",headers:{cookie:SESSION_COOKIE_NAME+"=session"}});
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({period:"2026-11",findings:[]});
      expect(accountantOperationsService.reconcile).toHaveBeenCalledWith(businessId,"2026-11","user-a");
    } finally {await app.close();}
  });
  it("records an explicit evidence review using the authenticated business scope",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const response=await app.inject({
        method:"POST",url:"/api/v1/businesses/"+businessId+"/accountant-operations/reviews",
        headers:{cookie:SESSION_COOKIE_NAME+"=session"},
        payload:{period:"2026-11",reviewType:"MPESA_SETTLEMENT",status:"CONFIRMED",bankEntryId:batchId,matchedMpesaTransactionIds:[batchId],note:"Verified against the listed receipt codes"},
      });
      expect(response.statusCode).toBe(200);
      expect(accountantOperationsService.reviewEvidence).toHaveBeenCalledWith(expect.objectContaining({
        businessId,userId:"user-a",period:"2026-11",reviewType:"MPESA_SETTLEMENT",status:"CONFIRMED",
      }));
    } finally {await app.close();}
  });
  it("routes a statement-balance explanation with the bank import batch",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const response=await app.inject({
        method:"POST",url:"/api/v1/businesses/"+businessId+"/accountant-operations/reviews",
        headers:{cookie:SESSION_COOKIE_NAME+"=session"},
        payload:{period:"2026-11",reviewType:"BANK_STATEMENT",status:"EXPLAINED",batchId:batchId,note:"Statement carries a bank-side correction not reflected in the row export"},
      });
      expect(response.statusCode).toBe(200);
      expect(accountantOperationsService.reviewEvidence).toHaveBeenCalledWith(expect.objectContaining({
        businessId,userId:"user-a",period:"2026-11",reviewType:"BANK_STATEMENT",status:"EXPLAINED",batchId,
      }));
    } finally {await app.close();}
  });
  it("aggregates practice-wide close readiness by business",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const response=await app.inject({method:"GET",url:"/api/v1/workspaces/"+workspaceId+"/month-end-closes?period=2026-11",headers:{cookie:SESSION_COOKIE_NAME+"=session"}});
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({period:"2026-11",readyCount:0,closedCount:0});
      expect(response.json().data.businesses[0].readiness.ready).toBe(false);
      expect(accountantOperationsService.closeOverview).toHaveBeenCalledWith(workspaceId,"2026-11","user-a");
    } finally {await app.close();}
  });
  it("updates a month-end close through the authenticated service",async()=>{
    const {appPromise,accountantOperationsService}=setup();const app=await appPromise;
    try {
      const response=await app.inject({method:"PUT",url:"/api/v1/businesses/"+businessId+"/month-end-closes/2026-11",headers:{cookie:SESSION_COOKIE_NAME+"=session"},payload:{workspaceId,status:"IN_REVIEW",notes:"Statement import pending"}});
      expect(response.statusCode).toBe(200);
      expect(accountantOperationsService.updateClose).toHaveBeenCalledWith(expect.objectContaining({businessId,workspaceId,period:"2026-11",status:"IN_REVIEW",userId:"user-a"}));
    } finally {await app.close();}
  });
});
