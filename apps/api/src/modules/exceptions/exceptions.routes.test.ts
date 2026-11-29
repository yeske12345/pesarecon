import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ExceptionsService, ExceptionView } from "./exceptions.service.js";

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
  return {app:await buildApp({env,logger:false,authService,exceptionsService:service}),service};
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
