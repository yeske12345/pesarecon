import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ExceptionsService, ExceptionView } from "./exceptions.service.js";
import type { ExceptionEvidenceService } from "./exception-evidence.service.js";
import type { ExceptionEvidenceSummary } from "./exception-evidence.repository.js";

const env=loadEnv({NODE_ENV:"test",LOG_LEVEL:"silent"});
const businessId="11111111-1111-4111-8111-111111111111";
const exceptionId="22222222-2222-4222-8222-222222222222";
const ownerException:ExceptionView={
  id:exceptionId,businessId,reconciliationRunId:null,transactionId:null,invoiceId:"33333333-3333-4333-8333-333333333333",
  exceptionType:"UNPAID_INVOICE",status:"OPEN",priority:"LOW",description:"Invoice remains unpaid.",
  resolutionNote:null,assignedTo:null,assignedToName:null,resolvedBy:null,createdAt:"2026-11-28T10:00:00.000Z",resolvedAt:null,
};
async function setup(){
  const service:ExceptionsService={
    listForBusiness:vi.fn(async (_businessId,userId,filters)=>userId==="outsider"?null:[{...ownerException,...(filters?.status?{status:filters.status}:{})}]),
    assign:vi.fn(async (input)=>input.userId==="viewer"?null:{...ownerException,status:"IN_REVIEW" as const,assignedTo:input.assignedTo}),
    resolve:vi.fn(async (input)=>({...ownerException,status:input.status,resolutionNote:input.note,resolvedBy:input.userId,resolvedAt:"2026-11-28T11:00:00.000Z"})),
  };
  const authService:AuthService={
    async register(){throw new Error("Not used");},async login(){throw new Error("Not used");},
    async authenticateSession(token){if(["owner","viewer","outsider"].includes(token))return {userId:token,sessionId:"session-"+token};throw new Error("Invalid session");},
    async logout(){},async getCurrentUser(){throw new Error("Not used");},
  };
  const evidence:ExceptionEvidenceSummary={
    id:"55555555-5555-4555-8555-555555555555",businessId,exceptionId,
    fileName:"statement.pdf",contentType:"application/pdf",fileHash:"a".repeat(64),sizeBytes:24,
    uploadedBy:"owner",createdAt:new Date("2026-12-06T10:00:00.000Z"),
    voidedAt:null,voidedBy:null,voidReason:null,
  };
  const evidenceService:ExceptionEvidenceService={
    list:vi.fn(async (_businessId,_exceptionId,userId)=>userId==="outsider"?[]:[evidence]),
    upload:vi.fn(async (input)=>input.userId==="viewer"?evidence:evidence),
    getFile:vi.fn(async ()=>({buffer:Buffer.from("%PDF-1.7\nfixture"),fileName:"statement.pdf",contentType:"application/pdf",sizeBytes:16})),
    voidFile:vi.fn(async (input)=>({...evidence,voidedAt:new Date(),voidedBy:input.userId,voidReason:input.reason})),
  };
  const app=await buildApp({
    env,logger:false,authService,exceptionsService:service,
    exceptionEvidenceService:evidenceService,
    exceptionEvidenceUploadLimiter:{async check(){return {allowed:true,remaining:19,retryAfterSeconds:60};}},
  });
  return {app,service,evidenceService};
}
describe("exception routes",()=>{
  it("lists business-scoped exceptions with validated filters",async()=>{
    const {app,service}=await setup();
    try{
      const response=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/exceptions?status=OPEN&type=UNPAID_INVOICE`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(response.statusCode).toBe(200);
      expect(response.json().data.exceptions).toHaveLength(1);
      expect(service.listForBusiness).toHaveBeenCalledWith(businessId,"owner",{status:"OPEN",type:"UNPAID_INVOICE"});
    }finally{await app.close();}
  });
  it("assigns and resolves an exception with an audit-ready note",async()=>{
    const {app,service}=await setup();
    try{
      const assigned=await app.inject({method:"POST",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/assign`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`},payload:{assignedTo:"33333333-3333-4333-8333-333333333333"}});
      expect(assigned.statusCode).toBe(200);
      expect(assigned.json().data.exception.status).toBe("IN_REVIEW");
      const resolved=await app.inject({method:"POST",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/resolve`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`},payload:{note:"Confirmed payment was received outside the imported period."}});
      expect(resolved.statusCode).toBe(200);
      expect(resolved.json().data.exception.status).toBe("RESOLVED");
      expect(service.resolve).toHaveBeenCalled();
    }finally{await app.close();}
  });
  it("lists, uploads, downloads and soft-voids exception-specific evidence",async()=>{
    const {app,evidenceService}=await setup();
    try{
      const list=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/evidence`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(list.statusCode).toBe(200);
      expect(list.json().data.evidence[0]).toMatchObject({fileName:"statement.pdf",contentType:"application/pdf"});

      const boundary="----ujumu-exception-evidence";
      const payload=Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="statement.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.7\nfixture\r\n--${boundary}--\r\n`);
      const uploaded=await app.inject({
        method:"POST",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/evidence`,
        headers:{cookie:`${SESSION_COOKIE_NAME}=owner`,"content-type":`multipart/form-data; boundary=${boundary}`},
        payload,
      });
      expect(uploaded.statusCode).toBe(201);
      expect(evidenceService.upload).toHaveBeenCalledWith(expect.objectContaining({
        businessId,exceptionId,userId:"owner",filename:"statement.pdf",mimetype:"application/pdf",
      }));

      const downloaded=await app.inject({
        method:"GET",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/evidence/55555555-5555-4555-8555-555555555555`,
        headers:{cookie:`${SESSION_COOKIE_NAME}=owner`},
      });
      expect(downloaded.statusCode).toBe(200);
      expect(downloaded.headers["cache-control"]).toBe("private, no-store");
      expect(downloaded.headers["x-content-type-options"]).toBe("nosniff");
      expect(downloaded.headers["content-disposition"]).toContain("statement.pdf");

      const voided=await app.inject({
        method:"POST",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/evidence/55555555-5555-4555-8555-555555555555/void`,
        headers:{cookie:`${SESSION_COOKIE_NAME}=owner`},payload:{reason:"Wrong statement period, retain original for audit."},
      });
      expect(voided.statusCode).toBe(200);
      expect(voided.json().data.evidence).toMatchObject({voidedBy:"owner",voidReason:"Wrong statement period, retain original for audit."});
    }finally{await app.close();}
  });

  it("rejects unauthenticated requests, invalid filters and inaccessible business updates",async()=>{
    const {app}=await setup();
    try{
      const url=`/api/v1/businesses/${businessId}/exceptions`;
      expect((await app.inject({method:"GET",url})).statusCode).toBe(401);
      expect((await app.inject({method:"GET",url:url+"?status=WRONG",headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}})).statusCode).toBe(400);
      const denied=await app.inject({method:"POST",url:`/api/v1/businesses/${businessId}/exceptions/${exceptionId}/assign`,headers:{cookie:`${SESSION_COOKIE_NAME}=viewer`},payload:{assignedTo:"33333333-3333-4333-8333-333333333333"}});
      expect(denied.statusCode).toBe(404);
    }finally{await app.close();}
  });
});
